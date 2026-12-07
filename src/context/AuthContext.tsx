import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { auth, googleAuthProvider, firestoreDb, OperationType, handleFirestoreError } from '../lib/firebase.ts';
import { getActiveSepoliaContractAddress } from '../config/coreTokenContract.ts';
import { UserProfile, TotpSecurityConfig } from '../types/index.ts';
import { verifyTotpToken, verifyAndConsumeBackupCode } from '../utils/totp.ts';

const ROOT_ADMIN_EMAIL = 'joaquineleonardo@gmail.com';
const HIGH_VALUE_STEPUP_TTL_MS = 15 * 60 * 1000; // 15 minutes

function getSessionVerifiedUid(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem('worlcore_totp_verified_uid');
  } catch {
    return null;
  }
}

function setSessionVerifiedUid(uid: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.sessionStorage.setItem('worlcore_totp_verified_uid', uid);
    } else {
      window.sessionStorage.removeItem('worlcore_totp_verified_uid');
    }
  } catch {
    // Ignore storage restrictions
  }
}

async function fetchWithRetry(url: string, options: RequestInit = {}, retries = 2): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetch(url, options);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

interface Web3Account {
  address: string;
  signature: string;
  chainId: string;
}

export interface TotpVerificationOutcome {
  ok: boolean;
  usedBackupCode?: boolean;
  remainingBackupCodes?: number;
  error?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  firebaseUser: FirebaseUser | null;
  web3Account: Web3Account | null;
  loading: boolean;
  isAdmin: boolean;
  adminVerified: boolean;
  verifyAdminSession: () => Promise<boolean>;
  loginWithGoogle: () => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  resetPasswordWithEmail: (email: string) => Promise<void>;
  connectWeb3Wallet: (preferredAddress?: string) => Promise<void>;
  registerWeb3Wallet: (address?: string, customDisplayName?: string) => Promise<void>;
  linkWeb3Wallet: (address?: string) => Promise<void>;
  disconnectWallet: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateBalancesLocally: (balances: { demoUsdBalance?: string; demoEthBalance?: string; demoCtBalance?: string }) => void;
  updateCtContractLocally: (ctContractAddress: string) => void;
  getAuthHeader: () => Promise<Record<string, string>>;

  // Firebase Auth + TOTP Two-Factor Authentication
  totpConfig: TotpSecurityConfig | null;
  totpLoading: boolean;
  totpLoginChallengePending: boolean;
  highValueVerifiedUntil: number;
  isHighValueStepUpRequired: (orderTotalUsd: number) => boolean;
  verifyTotpCodeForSession: (code: string) => Promise<TotpVerificationOutcome>;
  saveTotpSecurityConfig: (config: TotpSecurityConfig) => Promise<void>;
  disableTotpSecurity: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [web3Account, setWeb3Account] = useState<Web3Account | null>(() => {
    try {
      const saved = localStorage.getItem('worlcore_web3_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [adminVerified, setAdminVerified] = useState<boolean>(false);

  // TOTP 2FA State
  const [totpConfig, setTotpConfig] = useState<TotpSecurityConfig | null>(null);
  const [totpLoading, setTotpLoading] = useState<boolean>(false);
  const [verifiedSessionUid, setVerifiedSessionUid] = useState<string | null>(getSessionVerifiedUid);
  const [highValueVerifiedUntil, setHighValueVerifiedUntil] = useState<number>(0);

  const verifyAdminSession = useCallback(async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      setAdminVerified(false);
      return false;
    }
    try {
      const token = await fbUser.getIdToken();
      const res = await fetchWithRetry('/api/admin/session', {
        headers: { Authorization: `Bearer ${token}` },
      }, 1);
      if (res.ok) {
        const data = await res.json();
        const ok = Boolean(data?.isAdmin);
        setAdminVerified(ok);
        return ok;
      }
    } catch {
      // Fallback to verified root admin email or Firestore /admins grant if backend is restarting
    }

    const isRootEmailAdmin =
      fbUser.emailVerified && fbUser.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL;
    if (isRootEmailAdmin) {
      setAdminVerified(true);
      return true;
    }
    try {
      const adminSnap = await getDoc(doc(firestoreDb, 'admins', fbUser.uid));
      const hasAdminGrant = adminSnap.exists();
      setAdminVerified(hasAdminGrant);
      return hasAdminGrant;
    } catch {
      setAdminVerified(false);
      return false;
    }
  }, []);

  // Firestore-primary + Cloud SQL mirror sync helper
  const syncAndFetchUser = useCallback(async (
    uid: string,
    email?: string,
    name?: string,
    photo?: string,
    wallet?: string,
    headers: Record<string, string> = {}
  ) => {
    const isFirebaseSession = Boolean(auth.currentUser && auth.currentUser.uid === uid);

    if (isFirebaseSession) {
      const path = `users/${uid}`;
      const nowIso = new Date().toISOString();
      let firestoreUser: UserProfile | null = null;

      // 1. Read authoritative Firestore user record first
      try {
        const userDocRef = doc(firestoreDb, 'users', uid);
        const existingSnap = await getDoc(userDocRef);

        if (existingSnap.exists()) {
          firestoreUser = existingSnap.data() as UserProfile;
          setUser(firestoreUser);
        }

        // 2. Non-blocking mirror sync to backend Cloud SQL (seed legacy SQL balances if Firestore doc is brand new)
        let sqlUser: UserProfile | null = null;
        try {
          const resSync = await fetchWithRetry('/api/auth/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              uid,
              email,
              displayName: name,
              photoURL: photo,
              walletAddress: wallet,
            }),
          }, 1);
          if (resSync.ok) {
            const syncData = await resSync.json();
            if (syncData?.user) sqlUser = syncData.user;
          }
        } catch {
          // SQL backend optional fallback if transiently unavailable
        }

        const isRootAdmin =
          auth.currentUser?.emailVerified &&
          auth.currentUser?.email?.trim().toLowerCase() === ROOT_ADMIN_EMAIL;

        const resolvedPayload: Record<string, string> = {
          uid,
          email: email || firestoreUser?.email || sqlUser?.email || '',
          displayName:
            name ||
            firestoreUser?.displayName ||
            sqlUser?.displayName ||
            (wallet ? `Trader ${wallet.slice(0, 6)}` : 'Institutional Trader'),
          photoURL: photo || firestoreUser?.photoURL || sqlUser?.photoURL || '',
          walletAddress: wallet || firestoreUser?.walletAddress || sqlUser?.walletAddress || '',
          demoUsdBalance: firestoreUser?.demoUsdBalance || sqlUser?.demoUsdBalance || '100000.00',
          demoEthBalance: firestoreUser?.demoEthBalance || sqlUser?.demoEthBalance || '10.00',
          demoCtBalance: firestoreUser?.demoCtBalance || sqlUser?.demoCtBalance || '25000.00',
          updatedAt: nowIso,
        };

        const resolvedCtAddress = firestoreUser?.ctContractAddress || sqlUser?.ctContractAddress;
        if (resolvedCtAddress && /^0x[0-9a-fA-F]{40}$/.test(resolvedCtAddress)) {
          resolvedPayload.ctContractAddress = resolvedCtAddress;
        }

        if (!existingSnap.exists()) {
          resolvedPayload.createdAt = nowIso;
          resolvedPayload.role = isRootAdmin ? 'admin' : 'user';
        }

        await setDoc(userDocRef, resolvedPayload, { merge: true });

        const finalProfile: UserProfile = {
          ...(sqlUser || {}),
          ...(firestoreUser || {}),
          uid,
          email: resolvedPayload.email,
          displayName: resolvedPayload.displayName,
          photoURL: resolvedPayload.photoURL,
          walletAddress: resolvedPayload.walletAddress,
          ctContractAddress: resolvedCtAddress || firestoreUser?.ctContractAddress || sqlUser?.ctContractAddress,
          demoUsdBalance: resolvedPayload.demoUsdBalance,
          demoEthBalance: resolvedPayload.demoEthBalance,
          demoCtBalance: resolvedPayload.demoCtBalance,
          createdAt: firestoreUser?.createdAt || sqlUser?.createdAt || resolvedPayload.createdAt,
          role:
            (firestoreUser?.role === 'admin' || isRootAdmin)
              ? 'admin'
              : 'user',
        };
        setUser(finalProfile);

        // Sync ct_contracts doc if CT contract exists
        if (resolvedCtAddress && /^0x[0-9a-fA-F]{40}$/.test(resolvedCtAddress)) {
          const contractDocRef = doc(firestoreDb, 'ct_contracts', uid);
          const existingContractSnap = await getDoc(contractDocRef);
          const contractPayload: Record<string, unknown> = {
            uid,
            ctContractAddress: resolvedCtAddress,
            tokenContract: getActiveSepoliaContractAddress(),
            network: 'Ethereum Sepolia Testnet (Staged)',
            chainId: 11155111,
            updatedAt: nowIso,
          };
          if (!existingContractSnap.exists()) {
            contractPayload.assignedAt = nowIso;
          }
          await setDoc(contractDocRef, contractPayload, { merge: true });
        }
        return;
      } catch (firestoreErr) {
        try {
          handleFirestoreError(firestoreErr, OperationType.WRITE, path);
        } catch {
          console.warn('Firestore user profile sync notice:', firestoreErr);
        }
      }
    }

    // Guest / Web3-only session fallback via backend API
    try {
      const resSync = await fetchWithRetry('/api/auth/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          uid,
          email,
          displayName: name,
          photoURL: photo,
          walletAddress: wallet,
        }),
      });

      let syncedUser: UserProfile | null = null;
      if (resSync.ok) {
        const syncData = await resSync.json();
        if (syncData.user) {
          syncedUser = syncData.user;
        }
      }

      const res = await fetchWithRetry('/api/user/profile', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          syncedUser = data.user;
        }
      }

      if (syncedUser) {
        setUser(syncedUser);
      }
    } catch (err) {
      console.warn('Profile sync fallback active:', err instanceof Error ? err.message : err);
      setUser((prev) => prev || {
        uid,
        email: email || '',
        displayName: name || 'Demo Institutional Trader',
        role: 'user',
        walletAddress: wallet,
        demoUsdBalance: '100000.00',
        demoEthBalance: '10.00',
        demoCtBalance: '25000.00',
      });
    }
  }, []);

  // Build authorization header
  const getAuthHeader = useCallback(async (): Promise<Record<string, string>> => {
    if (firebaseUser) {
      try {
        const token = await firebaseUser.getIdToken();
        return { Authorization: `Bearer ${token}` };
      } catch (e) {
        console.warn('Failed to retrieve Firebase ID token:', e);
      }
    }
    if (web3Account) {
      return { Authorization: `Web3 ${web3Account.address}:${web3Account.signature}` };
    }
    return { Authorization: `Web3 0x000000000000000000000000000000000000demo:demo` };
  }, [firebaseUser, web3Account]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          await syncAndFetchUser(
            fbUser.uid,
            fbUser.email || undefined,
            fbUser.displayName || undefined,
            fbUser.photoURL || undefined,
            web3Account?.address,
            { Authorization: `Bearer ${token}` }
          );
          await verifyAdminSession();
        } catch (e) {
          console.warn('Deferred user sync after auth state changed:', e);
        }
      } else {
        setAdminVerified(false);
        setTotpConfig(null);
        setHighValueVerifiedUntil(0);
        if (!web3Account) {
          const guestUid = 'demo_trader_genesis';
          await syncAndFetchUser(guestUid, 'demo@worlcore.trade', 'Institutional Guest', '', undefined, {
            Authorization: 'Web3 0x000000000000000000000000000000000000demo:demo',
          });
        } else {
          const web3Uid = `web3_${web3Account.address.toLowerCase()}`;
          await syncAndFetchUser(
            web3Uid,
            `${web3Account.address.slice(0, 6)}...${web3Account.address.slice(-4)}@web3.eth`,
            `Whale_${web3Account.address.slice(2, 6).toUpperCase()}`,
            '',
            web3Account.address,
            { Authorization: `Web3 ${web3Account.address}:${web3Account.signature}` }
          );
        }
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [web3Account, syncAndFetchUser, verifyAdminSession]);

  // Real-time Firestore User Profile Listener
  useEffect(() => {
    if (!firebaseUser?.uid) return;

    const path = `users/${firebaseUser.uid}`;
    try {
      const userRef = doc(firestoreDb, 'users', firebaseUser.uid);
      const unsubFirestore = onSnapshot(
        userRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setUser((prev) => {
              if (!prev) return data as UserProfile;
              return {
                ...prev,
                ...data,
              };
            });
          }
        },
        (error) => {
          console.warn(`Firestore listener notice (${path}):`, error.message);
        }
      );

      return () => unsubFirestore();
    } catch (e) {
      console.warn('Could not attach Firestore user listener:', e);
    }
  }, [firebaseUser]);

  // Real-time Firestore TOTP Security Configuration Listener (owner-only subcollection)
  useEffect(() => {
    if (!firebaseUser?.uid) {
      setTotpConfig(null);
      setTotpLoading(false);
      return;
    }

    setTotpLoading(true);
    const path = `users/${firebaseUser.uid}/security/totp`;
    const totpRef = doc(firestoreDb, 'users', firebaseUser.uid, 'security', 'totp');

    const unsubTotp = onSnapshot(
      totpRef,
      (snap) => {
        if (snap.exists()) {
          setTotpConfig(snap.data() as TotpSecurityConfig);
        } else {
          setTotpConfig(null);
        }
        setTotpLoading(false);
      },
      (error) => {
        console.warn(`Firestore TOTP listener notice (${path}):`, error.message);
        setTotpLoading(false);
      }
    );

    return () => unsubTotp();
  }, [firebaseUser?.uid]);

  // 1. Login or Register with Google Sign-In Popup
  const loginWithGoogle = async () => {
    try {
      setLoading(true);
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      await syncAndFetchUser(
        cred.user.uid,
        cred.user.email || undefined,
        cred.user.displayName || undefined,
        cred.user.photoURL || undefined,
        web3Account?.address,
        { Authorization: `Bearer ${token}` }
      );
      await verifyAdminSession();
    } catch (err: any) {
      console.error('Google Sign-in/Register failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // 2. Register with Email & Password
  const registerWithEmail = async (email: string, password: string, displayName?: string) => {
    try {
      setLoading(true);
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName) {
        await updateProfile(cred.user, { displayName });
      }
      // Freshly registered users have not enrolled TOTP yet; mark current session verified
      setSessionVerifiedUid(cred.user.uid);
      setVerifiedSessionUid(cred.user.uid);
      const token = await cred.user.getIdToken();
      await syncAndFetchUser(
        cred.user.uid,
        cred.user.email || undefined,
        displayName || cred.user.displayName || email.split('@')[0],
        cred.user.photoURL || undefined,
        web3Account?.address,
        { Authorization: `Bearer ${token}` }
      );
    } catch (err: any) {
      console.error('Email Registration failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // 3. Login with Email & Password
  const loginWithEmail = async (email: string, password: string) => {
    try {
      setLoading(true);
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const token = await cred.user.getIdToken();
      await syncAndFetchUser(
        cred.user.uid,
        cred.user.email || undefined,
        cred.user.displayName || undefined,
        cred.user.photoURL || undefined,
        web3Account?.address,
        { Authorization: `Bearer ${token}` }
      );
      await verifyAdminSession();
    } catch (err: any) {
      console.error('Email Sign-in failed:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // 3b. Password Reset via Firebase Auth
  const resetPasswordWithEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  // 4. Register Web3 Wallet
  const registerWeb3Wallet = async (preferredAddress?: string, customDisplayName?: string) => {
    try {
      setLoading(true);
      let address = preferredAddress;
      let signature = '0x_simulated_sig_' + Math.random().toString(36).substring(2);

      if (!address && typeof window !== 'undefined' && (window as any).ethereum) {
        try {
          const eth = (window as any).ethereum;
          const accounts = await eth.request({ method: 'eth_requestAccounts' });
          if (accounts && accounts[0]) {
            address = accounts[0];
            const msg = `WORLCORE TRADE Realtime Web3 Registration\nAccount: ${address}\nChain: Sepolia (11155111)\nTimestamp: ${Date.now()}`;
            try {
              signature = await eth.request({
                method: 'personal_sign',
                params: [msg, address],
              });
            } catch {
              signature = '0x_signed_sig_' + Date.now();
            }
          }
        } catch (metamaskErr) {
          console.warn('MetaMask request rejected or unavailable:', metamaskErr);
        }
      }

      if (!address) {
        const hex = Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
        address = `0x${hex}`;
      }

      const session: Web3Account = {
        address,
        signature,
        chainId: '11155111',
      };

      setWeb3Account(session);
      localStorage.setItem('worlcore_web3_session', JSON.stringify(session));

      const uid = `web3_${address.toLowerCase()}`;
      const authHeader = { Authorization: `Web3 ${session.address}:${session.signature}` };
      const traderName = customDisplayName || `Whale_${address.slice(2, 6).toUpperCase()}`;

      await syncAndFetchUser(
        uid,
        `${address.slice(0, 6)}...${address.slice(-4)}@web3.eth`,
        traderName,
        '',
        address,
        authHeader
      );
    } catch (err: any) {
      console.error('Web3 registration error:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const connectWeb3Wallet = async (preferredAddress?: string) => {
    await registerWeb3Wallet(preferredAddress);
  };

  const linkWeb3Wallet = async (preferredAddress?: string) => {
    try {
      setLoading(true);
      let address = preferredAddress;

      if (!address && typeof window !== 'undefined' && (window as any).ethereum) {
        const eth = (window as any).ethereum;
        const accounts = await eth.request({ method: 'eth_requestAccounts' });
        if (accounts && accounts[0]) {
          address = accounts[0];
        }
      }

      if (!address) {
        const hex = Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
        address = `0x${hex}`;
      }

      if (auth.currentUser && user?.uid && auth.currentUser.uid === user.uid) {
        const path = `users/${user.uid}`;
        try {
          const userDocRef = doc(firestoreDb, 'users', user.uid);
          await setDoc(
            userDocRef,
            { uid: user.uid, walletAddress: address, updatedAt: new Date().toISOString() },
            { merge: true }
          );
          setUser((prev) => (prev ? { ...prev, walletAddress: address } : prev));
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, path);
        }
      }

      try {
        const headers = await getAuthHeader();
        const res = await fetch('/api/user/link-wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ walletAddress: address }),
        });
        if (res.ok && !auth.currentUser) {
          const data = await res.json();
          setUser(data.user);
        }
      } catch {
        // Non-blocking SQL mirror
      }
    } catch (err: any) {
      console.error('Failed to link Web3 wallet:', err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const disconnectWallet = () => {
    setWeb3Account(null);
    localStorage.removeItem('worlcore_web3_session');
    if (!firebaseUser) {
      syncAndFetchUser('demo_trader_genesis', 'demo@worlcore.trade', 'Institutional Guest', '', undefined, {
        Authorization: 'Web3 0x000000000000000000000000000000000000demo:demo',
      });
    }
  };

  const logout = async () => {
    try {
      await fbSignOut(auth);
      setFirebaseUser(null);
      setAdminVerified(false);
      setTotpConfig(null);
      setSessionVerifiedUid(null);
      setVerifiedSessionUid(null);
      setHighValueVerifiedUntil(0);
      disconnectWallet();
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    if (auth.currentUser && auth.currentUser.uid === user.uid) {
      const path = `users/${user.uid}`;
      try {
        const snap = await getDoc(doc(firestoreDb, 'users', user.uid));
        if (snap.exists()) {
          setUser((prev) => ({ ...(prev || {}), ...(snap.data() as UserProfile) }));
          return;
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, path);
        } catch {
          // Fall through to backend API if needed
        }
      }
    }
    try {
      const headers = await getAuthHeader();
      const res = await fetchWithRetry('/api/user/profile', { headers });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      }
    } catch (e) {
      console.warn('Profile refresh deferred:', e instanceof Error ? e.message : e);
    }
  }, [user, getAuthHeader]);

  const updateBalancesLocally = useCallback((balances: { demoUsdBalance?: string; demoEthBalance?: string; demoCtBalance?: string }) => {
    setUser((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        demoUsdBalance: balances.demoUsdBalance !== undefined ? balances.demoUsdBalance : prev.demoUsdBalance,
        demoEthBalance: balances.demoEthBalance !== undefined ? balances.demoEthBalance : prev.demoEthBalance,
        demoCtBalance: balances.demoCtBalance !== undefined ? balances.demoCtBalance : prev.demoCtBalance,
      };
    });
  }, []);

  const updateCtContractLocally = useCallback((ctContractAddress: string) => {
    if (!ctContractAddress || !/^0x[0-9a-fA-F]{40}$/.test(ctContractAddress)) return;
    setUser((prev) => (prev ? { ...prev, ctContractAddress } : prev));
    const currentFbUser = auth.currentUser;
    if (currentFbUser) {
      const nowIso = new Date().toISOString();
      setDoc(
        doc(firestoreDb, 'users', currentFbUser.uid),
        { uid: currentFbUser.uid, ctContractAddress, updatedAt: nowIso },
        { merge: true }
      ).catch((err) => console.warn('Firestore user ctContract sync notice:', err));

      const contractDocRef = doc(firestoreDb, 'ct_contracts', currentFbUser.uid);
      getDoc(contractDocRef)
        .then((snap) =>
          setDoc(
            contractDocRef,
            {
              uid: currentFbUser.uid,
              ctContractAddress,
              tokenContract: getActiveSepoliaContractAddress(),
              network: 'Ethereum Sepolia Testnet (Staged)',
              chainId: 11155111,
              updatedAt: nowIso,
              ...(snap.exists() ? {} : { assignedAt: nowIso }),
            },
            { merge: true }
          )
        )
        .catch((err) => {
          try {
            handleFirestoreError(err, OperationType.WRITE, `ct_contracts/${currentFbUser.uid}`);
          } catch {
            console.warn('Firestore ct_contracts sync notice:', err);
          }
        });
    }
  }, []);

  // TOTP Security Helpers
  const saveTotpSecurityConfig = useCallback(async (config: TotpSecurityConfig) => {
    const currentFb = auth.currentUser;
    if (!currentFb) {
      throw new Error('Firebase Authentication (Email/Password or Google) is required to configure 2FA.');
    }
    const path = `users/${currentFb.uid}/security/totp`;
    const payload: TotpSecurityConfig = {
      ...config,
      uid: currentFb.uid,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(firestoreDb, 'users', currentFb.uid, 'security', 'totp'), payload);
      setTotpConfig(payload);
      setSessionVerifiedUid(currentFb.uid);
      setVerifiedSessionUid(currentFb.uid);
      setHighValueVerifiedUntil(Date.now() + HIGH_VALUE_STEPUP_TTL_MS);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }, []);

  const disableTotpSecurity = useCallback(async () => {
    const currentFb = auth.currentUser;
    if (!currentFb) return;
    const path = `users/${currentFb.uid}/security/totp`;
    try {
      await deleteDoc(doc(firestoreDb, 'users', currentFb.uid, 'security', 'totp'));
      setTotpConfig(null);
      setSessionVerifiedUid(null);
      setVerifiedSessionUid(null);
      setHighValueVerifiedUntil(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, []);

  const verifyTotpCodeForSession = useCallback(
    async (rawCode: string): Promise<TotpVerificationOutcome> => {
      const currentFb = auth.currentUser;
      if (!currentFb || !totpConfig?.enabled) {
        return { ok: false, error: 'TOTP two-factor authentication is not active for this session.' };
      }

      const trimmed = rawCode.trim();
      if (!trimmed) {
        return { ok: false, error: 'Enter your 6-digit authenticator code or a recovery backup code.' };
      }

      // 1. Standard 6-digit RFC 6238 TOTP validation
      if (/^\d{6}$/.test(trimmed.replace(/\s+/g, ''))) {
        const isValid = verifyTotpToken(
          totpConfig.secret,
          trimmed,
          totpConfig.accountLabel,
          totpConfig.issuer
        );
        if (isValid) {
          setSessionVerifiedUid(currentFb.uid);
          setVerifiedSessionUid(currentFb.uid);
          setHighValueVerifiedUntil(Date.now() + HIGH_VALUE_STEPUP_TTL_MS);
          return { ok: true, usedBackupCode: false };
        }
        return { ok: false, error: 'Invalid or expired 6-digit authenticator code.' };
      }

      // 2. Single-use backup recovery code validation
      const hashes = Array.isArray(totpConfig.backupCodeHashes) ? totpConfig.backupCodeHashes : [];
      const backupRes = await verifyAndConsumeBackupCode(trimmed, hashes);
      if (backupRes.valid) {
        const path = `users/${currentFb.uid}/security/totp`;
        const updated: TotpSecurityConfig = {
          ...totpConfig,
          backupCodeHashes: backupRes.remainingHashes,
          updatedAt: new Date().toISOString(),
        };
        try {
          await setDoc(doc(firestoreDb, 'users', currentFb.uid, 'security', 'totp'), updated);
          setTotpConfig(updated);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
        setSessionVerifiedUid(currentFb.uid);
        setVerifiedSessionUid(currentFb.uid);
        setHighValueVerifiedUntil(Date.now() + HIGH_VALUE_STEPUP_TTL_MS);
        return {
          ok: true,
          usedBackupCode: true,
          remainingBackupCodes: backupRes.remainingHashes.length,
        };
      }

      return { ok: false, error: 'Invalid authenticator token or recovery code.' };
    },
    [totpConfig]
  );

  const isHighValueStepUpRequired = useCallback(
    (orderTotalUsd: number): boolean => {
      if (!firebaseUser || !totpConfig?.enabled || !totpConfig?.enforceOnHighValueTrades) {
        return false;
      }
      const threshold = Number(totpConfig.highValueThresholdUsd || 0);
      if (orderTotalUsd < threshold) {
        return false;
      }
      return Date.now() > highValueVerifiedUntil;
    },
    [firebaseUser, totpConfig, highValueVerifiedUntil]
  );

  const totpLoginChallengePending = Boolean(
    firebaseUser &&
      totpConfig?.enabled &&
      totpConfig?.enforceOnLogin &&
      verifiedSessionUid !== firebaseUser.uid
  );

  const isAdmin = Boolean(firebaseUser && user?.role === 'admin' && adminVerified);

  const value = useMemo(
    () => ({
      user,
      firebaseUser,
      web3Account,
      loading,
      isAdmin,
      adminVerified,
      verifyAdminSession,
      loginWithGoogle,
      registerWithEmail,
      loginWithEmail,
      resetPasswordWithEmail,
      connectWeb3Wallet,
      registerWeb3Wallet,
      linkWeb3Wallet,
      disconnectWallet,
      logout,
      refreshProfile,
      updateBalancesLocally,
      updateCtContractLocally,
      getAuthHeader,
      totpConfig,
      totpLoading,
      totpLoginChallengePending,
      highValueVerifiedUntil,
      isHighValueStepUpRequired,
      verifyTotpCodeForSession,
      saveTotpSecurityConfig,
      disableTotpSecurity,
    }),
    [
      user,
      firebaseUser,
      web3Account,
      loading,
      isAdmin,
      adminVerified,
      verifyAdminSession,
      refreshProfile,
      updateBalancesLocally,
      updateCtContractLocally,
      getAuthHeader,
      totpConfig,
      totpLoading,
      totpLoginChallengePending,
      highValueVerifiedUntil,
      isHighValueStepUpRequired,
      verifyTotpCodeForSession,
      saveTotpSecurityConfig,
      disableTotpSecurity,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
