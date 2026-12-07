import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, firestoreDb, OperationType, handleFirestoreError } from '../lib/firebase.ts';
import { useAuth } from './AuthContext.tsx';
import { MarketAsset, Trade, TradeOrder, PageView, PriceAlert } from '../types/index.ts';
import { deriveUserCtContractAddress, isCtTradeSymbol } from '../utils/ctContractAddress.ts';
import { getActiveSepoliaContractAddress } from '../config/coreTokenContract.ts';

const DEFAULT_MAINTENANCE_NOTICE =
  'Scheduled institutional liquidity & protocol maintenance is in progress. Trading terminal access and new order execution are temporarily paused for non-admin accounts.';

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

interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

export interface HighValueChallengeInfo {
  symbol: string;
  type: 'market' | 'limit';
  side: 'buy' | 'sell';
  totalUsd: number;
}

interface TradingContextType {
  markets: MarketAsset[];
  activeSymbol: string;
  setActiveSymbol: (sym: string) => void;
  activeMarket: MarketAsset | null;
  orders: TradeOrder[];
  watchlist: string[];
  isWatchlisted: (symbol: string) => boolean;
  toggleWatchlist: (symbol: string) => Promise<void>;
  executeOrder: (order: {
    symbol: string;
    type: 'market' | 'limit';
    side: 'buy' | 'sell';
    price: string;
    amount: string;
  }) => Promise<boolean>;
  cancelOrder: (orderId: string | number) => Promise<boolean>;
  resetBalances: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  activePage: PageView;
  setActivePage: (page: PageView) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  toasts: Toast[];
  addToast: (type: 'success' | 'error' | 'info', title: string, message: string) => void;
  removeToast: (id: string) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  currency: 'USD' | 'EUR' | 'GBP';
  setCurrency: (c: 'USD' | 'EUR' | 'GBP') => void;
  formatPrice: (val: number | string) => string;

  // Price Alerts
  alerts: PriceAlert[];
  fetchAlerts: () => Promise<void>;
  addAlert: (symbol: string, targetPrice: string, condition: 'ABOVE' | 'BELOW', note?: string) => Promise<boolean>;
  deleteAlert: (id: string | number) => Promise<boolean>;
  resetAlert: (id: string | number) => Promise<boolean>;
  priceAlertModalOpen: boolean;
  setPriceAlertModalOpen: (open: boolean) => void;
  alertModalSymbol: string;
  setAlertModalSymbol: (symbol: string) => void;
  openPriceAlertModal: (symbol?: string) => void;
  unreadAlertsCount: number;
  clearUnreadAlerts: () => void;
  recentlyTriggeredAlert: PriceAlert | null;
  dismissTriggeredBanner: () => void;

  // High-Value Order TOTP Step-Up Verification
  highValueChallenge: HighValueChallengeInfo | null;
  resolveHighValueChallenge: (verified: boolean) => void;

  // Global Platform Maintenance Mode
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceUpdatedBy: string;
  maintenanceUpdatedAt: string | null;
  refreshPlatformStatus: () => Promise<void>;
  setMaintenanceStateLocally: (state: {
    maintenanceMode: boolean;
    maintenanceMessage?: string;
    updatedBy?: string;
    updatedAt?: string | null;
  }) => void;
}

const TradingContext = createContext<TradingContextType | undefined>(undefined);

function getInitialPageView(): PageView {
  if (typeof window === 'undefined') return 'home';
  const path = window.location.pathname.toLowerCase();
  const pageParam = new URLSearchParams(window.location.search).get('page')?.toLowerCase();
  if (path === '/admin-login' || pageParam === 'admin-login') return 'admin-login';
  if (path === '/admin' || pageParam === 'admin') return 'admin';
  return 'home';
}

export const TradingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    firebaseUser,
    isAdmin,
    loading: authLoading,
    getAuthHeader,
    updateBalancesLocally,
    updateCtContractLocally,
    isHighValueStepUpRequired,
  } = useAuth();
  const [markets, setMarkets] = useState<MarketAsset[]>([]);
  const [activeSymbol, setActiveSymbol] = useState<string>('BTC/USDT');
  const [orders, setOrders] = useState<TradeOrder[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>(['BTC/USDT', 'ETH/USDT', 'CT/USDT', 'NVDA/USD']);
  const [activePage, setActivePage] = useState<PageView>(getInitialPageView);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');

  // High-Value Order TOTP Step-Up Challenge
  const [highValueChallenge, setHighValueChallenge] = useState<HighValueChallengeInfo | null>(null);
  const highValueResolverRef = useRef<((verified: boolean) => void) | null>(null);

  // Global Maintenance Mode state
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState<string>(DEFAULT_MAINTENANCE_NOTICE);
  const [maintenanceUpdatedBy, setMaintenanceUpdatedBy] = useState<string>('system');
  const [maintenanceUpdatedAt, setMaintenanceUpdatedAt] = useState<string | null>(null);

  // Price Alerts state
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [priceAlertModalOpen, setPriceAlertModalOpen] = useState<boolean>(false);
  const [alertModalSymbol, setAlertModalSymbol] = useState<string>('BTC/USDT');
  const [unreadAlertsCount, setUnreadAlertsCount] = useState<number>(0);
  const [recentlyTriggeredAlert, setRecentlyTriggeredAlert] = useState<PriceAlert | null>(null);

  const triggeredAlertIdsRef = useRef<Set<string | number>>(new Set());

  const addToast = useCallback((type: 'success' | 'error' | 'info', title: string, message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const requestHighValueStepUp = useCallback((info: HighValueChallengeInfo): Promise<boolean> => {
    if (highValueResolverRef.current) {
      highValueResolverRef.current(false);
      highValueResolverRef.current = null;
    }
    setHighValueChallenge(info);
    return new Promise((resolve) => {
      highValueResolverRef.current = resolve;
    });
  }, []);

  const resolveHighValueChallenge = useCallback((verified: boolean) => {
    setHighValueChallenge(null);
    const resolver = highValueResolverRef.current;
    highValueResolverRef.current = null;
    if (resolver) {
      resolver(verified);
    }
  }, []);

  const playAlertSound = useCallback((isAlertChime = false) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      if (isAlertChime) {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, audioCtx.currentTime);
        osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.12);
        osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.24);
        osc.frequency.setValueAtTime(1046.5, audioCtx.currentTime + 0.36);
        gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.55);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.55);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      }
    } catch {
      // AudioContext blocked prior to user gesture
    }
  }, [soundEnabled]);

  const fetchMarkets = useCallback(async () => {
    try {
      const res = await fetch('/api/markets');
      if (res.ok) {
        const data = await res.json();
        setMarkets(data.markets || []);
      }
    } catch (e) {
      console.warn('Could not fetch markets:', e);
    }
  }, []);

  useEffect(() => {
    fetchMarkets();
    const interval = setInterval(fetchMarkets, 3500);
    return () => clearInterval(interval);
  }, [fetchMarkets]);

  const setMaintenanceStateLocally = useCallback(
    (state: {
      maintenanceMode: boolean;
      maintenanceMessage?: string;
      updatedBy?: string;
      updatedAt?: string | null;
    }) => {
      setMaintenanceMode(Boolean(state.maintenanceMode));
      if (state.maintenanceMessage) {
        setMaintenanceMessage(state.maintenanceMessage);
      }
      if (state.updatedBy) {
        setMaintenanceUpdatedBy(state.updatedBy);
      }
      if (state.updatedAt !== undefined) {
        setMaintenanceUpdatedAt(state.updatedAt);
      }
    },
    []
  );

  const refreshPlatformStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/platform/status');
      if (res.ok) {
        const data = await res.json();
        setMaintenanceMode(Boolean(data.maintenanceMode));
        if (typeof data.maintenanceMessage === 'string' && data.maintenanceMessage.trim()) {
          setMaintenanceMessage(data.maintenanceMessage);
        }
        if (typeof data.updatedBy === 'string') {
          setMaintenanceUpdatedBy(data.updatedBy);
        }
        if (typeof data.updatedAt === 'string') {
          setMaintenanceUpdatedAt(data.updatedAt);
        }
      }
    } catch (e) {
      console.warn('Platform status check notice:', e);
    }
  }, []);

  // Synchronize global Maintenance Mode
  useEffect(() => {
    refreshPlatformStatus();
    const statusInterval = setInterval(refreshPlatformStatus, 15000);

    let unsubscribeFirestore: (() => void) | undefined;
    try {
      const globalSettingRef = doc(firestoreDb, 'platform_settings', 'global');
      unsubscribeFirestore = onSnapshot(
        globalSettingRef,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (typeof data.maintenanceMode === 'boolean') {
              setMaintenanceMode(data.maintenanceMode);
            }
            if (typeof data.maintenanceMessage === 'string' && data.maintenanceMessage.trim()) {
              setMaintenanceMessage(data.maintenanceMessage);
            }
            if (typeof data.updatedBy === 'string') {
              setMaintenanceUpdatedBy(data.updatedBy);
            }
            if (typeof data.updatedAt === 'string') {
              setMaintenanceUpdatedAt(data.updatedAt);
            }
          }
        },
        (err) => {
          console.warn('Firestore maintenance listener notice:', err.message);
        }
      );
    } catch (err) {
      console.warn('Maintenance listener init notice:', err);
    }

    return () => {
      clearInterval(statusInterval);
      if (unsubscribeFirestore) unsubscribeFirestore();
    };
  }, [refreshPlatformStatus]);

  // Real-time Firestore Trades Listener for Firebase users (primary trade ledger)
  useEffect(() => {
    if (authLoading || !firebaseUser?.uid) return;

    const q = query(
      collection(firestoreDb, 'trades'),
      where('userUid', '==', firebaseUser.uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fsTrades: TradeOrder[] = snapshot.docs.map((d) => {
          const data = d.data() as Trade;
          return {
            id: d.id,
            userUid: data.userUid,
            symbol: data.symbol,
            type: data.type,
            side: data.side,
            price: data.price,
            amount: data.amount,
            total: data.total,
            status: data.status,
            pnl: data.pnl || '0.00',
            ctContractAddress: data.ctContractAddress,
            createdAt: data.createdAt || new Date().toISOString(),
          };
        });
        fsTrades.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setOrders(fsTrades);
      },
      (err) => {
        console.warn('Firestore trades listener error:', err.message);
      }
    );

    return () => unsubscribe();
  }, [authLoading, firebaseUser?.uid]);

  // Real-time Firestore Price Alerts Listener for Firebase users
  useEffect(() => {
    if (authLoading || !firebaseUser?.uid) return;

    const q = query(
      collection(firestoreDb, 'priceAlerts'),
      where('userUid', '==', firebaseUser.uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const fsAlerts: PriceAlert[] = snapshot.docs.map((d) => {
          const data = d.data() as Omit<PriceAlert, 'id'>;
          return {
            id: d.id,
            userUid: data.userUid,
            symbol: data.symbol,
            targetPrice: data.targetPrice,
            condition: data.condition,
            status: data.status,
            note: data.note,
            triggeredAt: data.triggeredAt,
            createdAt: data.createdAt || new Date().toISOString(),
          };
        });
        fsAlerts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setAlerts(fsAlerts);
      },
      (err) => {
        console.warn('Firestore priceAlerts listener error:', err.message);
      }
    );

    return () => unsubscribe();
  }, [authLoading, firebaseUser?.uid]);

  const fetchAlerts = useCallback(async () => {
    if (!user?.uid || firebaseUser?.uid) return;
    try {
      const headers = await getAuthHeader();
      const res = await fetchWithRetry('/api/alerts', { headers });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts || []);
      }
    } catch (e) {
      console.warn('Alerts fetch deferred:', e instanceof Error ? e.message : e);
    }
  }, [user?.uid, firebaseUser?.uid, getAuthHeader]);

  const refreshOrders = useCallback(async () => {
    if (!user?.uid || firebaseUser?.uid) return;
    try {
      const headers = await getAuthHeader();
      const res = await fetchWithRetry('/api/orders', { headers });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.trades || []);
      }
    } catch (e) {
      console.warn('Orders fetch deferred:', e instanceof Error ? e.message : e);
    }
  }, [user?.uid, firebaseUser?.uid, getAuthHeader]);

  const fetchWatchlist = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const headers = await getAuthHeader();
      const res = await fetchWithRetry('/api/watchlist', { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.watchlist && data.watchlist.length > 0) {
          setWatchlist(data.watchlist);
        }
      }
    } catch (e) {
      console.warn('Watchlist fetch notice:', e instanceof Error ? e.message : e);
    }
  }, [user?.uid, getAuthHeader]);

  useEffect(() => {
    if (!authLoading && user?.uid) {
      if (!firebaseUser?.uid) {
        refreshOrders();
        fetchAlerts();
      }
      fetchWatchlist();
    }
  }, [authLoading, user?.uid, firebaseUser?.uid, refreshOrders, fetchWatchlist, fetchAlerts]);

  // REAL-TIME PRICE ALERT MONITORING ENGINE
  useEffect(() => {
    if (markets.length === 0 || alerts.length === 0) return;

    alerts.forEach(async (alert) => {
      if (alert.status !== 'ACTIVE') return;
      if (triggeredAlertIdsRef.current.has(alert.id)) return;

      const market = markets.find((m) => m.symbol === alert.symbol);
      if (!market) return;

      const currentPrice = market.price;
      const targetPrice = parseFloat(alert.targetPrice);

      let triggered = false;
      if (alert.condition === 'ABOVE' && currentPrice >= targetPrice) {
        triggered = true;
      } else if (alert.condition === 'BELOW' && currentPrice <= targetPrice) {
        triggered = true;
      }

      if (triggered) {
        triggeredAlertIdsRef.current.add(alert.id);
        const nowIso = new Date().toISOString();

        setAlerts((prev) =>
          prev.map((a) => (a.id === alert.id ? { ...a, status: 'TRIGGERED', triggeredAt: nowIso } : a))
        );
        setUnreadAlertsCount((prev) => prev + 1);
        setRecentlyTriggeredAlert(alert);
        playAlertSound(true);

        confetti({
          particleCount: 50,
          spread: 70,
          origin: { y: 0.2, x: 0.8 },
          colors: ['#D4AF37', '#F59E0B', '#38BDF8', '#10B981'],
        });

        addToast(
          'info',
          `🎯 PRICE TARGET REACHED: ${alert.symbol}`,
          `Market price hit $${currentPrice.toLocaleString()} (${alert.condition === 'ABOVE' ? '≥' : '≤'} $${targetPrice.toLocaleString()}). ${alert.note ? `Note: "${alert.note}"` : ''}`
        );

        if (firebaseUser?.uid && typeof alert.id === 'string') {
          try {
            await updateDoc(doc(firestoreDb, 'priceAlerts', alert.id), {
              status: 'TRIGGERED',
              triggeredAt: nowIso,
            });
          } catch (err) {
            console.warn('Firestore alert trigger update notice:', err);
          }
        } else {
          try {
            const headers = await getAuthHeader();
            await fetchWithRetry(`/api/alerts/${alert.id}/trigger`, {
              method: 'POST',
              headers,
            });
          } catch (err) {
            console.warn('Alert trigger sync notice:', err instanceof Error ? err.message : err);
          }
        }
      }
    });
  }, [markets, alerts, firebaseUser?.uid, addToast, playAlertSound, getAuthHeader]);

  // Create new price alert
  const addAlert = async (
    symbol: string,
    targetPrice: string,
    condition: 'ABOVE' | 'BELOW',
    note?: string
  ): Promise<boolean> => {
    if (firebaseUser?.uid) {
      const path = 'priceAlerts';
      const nowIso = new Date().toISOString();
      const payload: Record<string, string> = {
        userUid: firebaseUser.uid,
        symbol,
        targetPrice: String(targetPrice),
        condition,
        status: 'ACTIVE',
        createdAt: nowIso,
      };
      if (note && note.trim()) {
        payload.note = note.trim().slice(0, 256);
      }

      try {
        await addDoc(collection(firestoreDb, 'priceAlerts'), payload);
        addToast(
          'success',
          'Price Alert Configured',
          `You will be notified when ${symbol} ${condition === 'ABOVE' ? 'rises above' : 'drops below'} $${parseFloat(targetPrice).toLocaleString()}`
        );
        return true;
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped: any) {
          addToast('error', 'Alert Creation Failed', wrapped?.message || 'Could not save Firestore alert.');
        }
        return false;
      }
    }

    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ symbol, targetPrice, condition, note }),
      });

      const data = await res.json();
      if (!res.ok) {
        addToast('error', 'Alert Creation Failed', data.error || 'Failed to save price alert');
        return false;
      }

      if (data.alert) {
        setAlerts((prev) => [data.alert, ...prev]);
      }

      addToast(
        'success',
        'Price Alert Configured',
        `You will be notified when ${symbol} ${condition === 'ABOVE' ? 'rises above' : 'drops below'} $${parseFloat(targetPrice).toLocaleString()}`
      );
      return true;
    } catch (err: any) {
      addToast('error', 'Alert Error', err.message);
      return false;
    }
  };

  const deleteAlert = async (id: string | number): Promise<boolean> => {
    try {
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      triggeredAlertIdsRef.current.delete(id);

      if (firebaseUser?.uid && typeof id === 'string') {
        const path = `priceAlerts/${id}`;
        try {
          await deleteDoc(doc(firestoreDb, 'priceAlerts', id));
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.DELETE, path);
        }
      } else {
        const headers = await getAuthHeader();
        await fetch(`/api/alerts/${id}`, {
          method: 'DELETE',
          headers,
        });
      }

      addToast('info', 'Alert Deleted', 'Price alert removed.');
      return true;
    } catch (err: any) {
      addToast('error', 'Delete Error', err.message);
      return false;
    }
  };

  const resetAlert = async (id: string | number): Promise<boolean> => {
    try {
      triggeredAlertIdsRef.current.delete(id);
      setAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: 'ACTIVE', triggeredAt: undefined } : a))
      );

      if (firebaseUser?.uid && typeof id === 'string') {
        const path = `priceAlerts/${id}`;
        try {
          const alertRef = doc(firestoreDb, 'priceAlerts', id);
          const snap = await getDoc(alertRef);
          if (snap.exists()) {
            const data = snap.data();
            const nextPayload: Record<string, string> = {
              userUid: data.userUid,
              symbol: data.symbol,
              targetPrice: data.targetPrice,
              condition: data.condition,
              status: 'ACTIVE',
              createdAt: data.createdAt || new Date().toISOString(),
            };
            if (data.note) nextPayload.note = data.note;
            await setDoc(alertRef, nextPayload);
          }
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, path);
        }
      } else {
        const headers = await getAuthHeader();
        await fetch(`/api/alerts/${id}/reset`, {
          method: 'POST',
          headers,
        });
      }

      addToast('success', 'Alert Re-Armed', 'Price alert is now active and monitoring market prices.');
      return true;
    } catch (err: any) {
      addToast('error', 'Reset Error', err.message);
      return false;
    }
  };

  const openPriceAlertModal = (symbol?: string) => {
    if (symbol) {
      setAlertModalSymbol(symbol);
    } else {
      setAlertModalSymbol(activeSymbol);
    }
    setPriceAlertModalOpen(true);
  };

  const clearUnreadAlerts = () => {
    setUnreadAlertsCount(0);
  };

  const dismissTriggeredBanner = () => {
    setRecentlyTriggeredAlert(null);
  };

  const isWatchlisted = useCallback(
    (symbol: string) => watchlist.includes(symbol),
    [watchlist]
  );

  const toggleWatchlist = async (symbol: string) => {
    setWatchlist((prev) =>
      prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol]
    );

    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/watchlist/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ symbol }),
      });
      if (res.ok) {
        const data = await res.json();
        addToast(
          'info',
          data.added ? 'Added to Watchlist' : 'Removed from Watchlist',
          `${symbol} ${data.added ? 'added to your favorites' : 'removed from your favorites'}`
        );
      }
    } catch {
      fetchWatchlist();
    }
  };

  // Order Execution (Firestore-primary for Firebase Auth sessions + TOTP Step-Up)
  const executeOrder = async (order: {
    symbol: string;
    type: 'market' | 'limit';
    side: 'buy' | 'sell';
    price: string;
    amount: string;
  }): Promise<boolean> => {
    if (maintenanceMode && !isAdmin) {
      addToast(
        'error',
        'Trading Suspended (Maintenance)',
        'Platform Maintenance Mode is active. New orders are temporarily disabled for non-admin accounts.'
      );
      return false;
    }

    const numPrice = parseFloat(order.price);
    const numAmount = parseFloat(order.amount);
    if (isNaN(numPrice) || isNaN(numAmount) || numPrice <= 0 || numAmount <= 0) {
      addToast('error', 'Invalid Order', 'Price and amount must be positive numbers.');
      return false;
    }

    const totalNum = numPrice * numAmount;
    const totalStr = totalNum.toFixed(2);

    // High-value order TOTP 2FA step-up check
    if (isHighValueStepUpRequired(totalNum)) {
      const verified = await requestHighValueStepUp({
        symbol: order.symbol,
        type: order.type,
        side: order.side,
        totalUsd: totalNum,
      });
      if (!verified) {
        addToast(
          'info',
          'Order Verification Cancelled',
          'High-value order was cancelled before 2FA TOTP authorization.'
        );
        return false;
      }
    }

    // Firestore-primary path for authenticated Firebase users
    if (firebaseUser?.uid && auth.currentUser?.uid === firebaseUser.uid && user) {
      let currentUsd = parseFloat(user.demoUsdBalance || '100000.00');
      let currentCt = parseFloat(user.demoCtBalance || '25000.00');
      let currentEth = parseFloat(user.demoEthBalance || '10.00');

      if (order.side === 'buy') {
        if (currentUsd + 1e-6 < totalNum) {
          addToast('error', 'Order Rejected', 'Insufficient simulated USD demo balance.');
          return false;
        }
        currentUsd -= totalNum;
        if (order.symbol.startsWith('CT/')) {
          currentCt += numAmount;
        } else if (order.symbol.startsWith('ETH/')) {
          currentEth += numAmount;
        }
      } else {
        if (order.symbol.startsWith('CT/')) {
          if (currentCt + 1e-6 < numAmount) {
            addToast('error', 'Order Rejected', 'Insufficient simulated CoreToken (CT) balance.');
            return false;
          }
          currentCt -= numAmount;
          currentUsd += totalNum;
        } else if (order.symbol.startsWith('ETH/')) {
          if (currentEth + 1e-6 < numAmount) {
            addToast('error', 'Order Rejected', 'Insufficient simulated ETH balance.');
            return false;
          }
          currentEth -= numAmount;
          currentUsd += totalNum;
        } else {
          currentUsd += totalNum;
        }
      }

      const ctTrade = isCtTradeSymbol(order.symbol);
      const existingCtContract = user.ctContractAddress;
      const resolvedCtAddress = ctTrade
        ? existingCtContract || deriveUserCtContractAddress(firebaseUser.uid)
        : existingCtContract;
      const newlyAssignedCt = Boolean(ctTrade && !existingCtContract && resolvedCtAddress);
      const nowIso = new Date().toISOString();

      const tradePayload: Trade = {
        userUid: firebaseUser.uid,
        symbol: order.symbol,
        type: order.type,
        side: order.side,
        price: numPrice.toString(),
        amount: numAmount.toString(),
        total: totalStr,
        status: order.type === 'limit' ? 'open' : 'filled',
        pnl: '0.00',
        createdAt: nowIso,
        ...(ctTrade && resolvedCtAddress ? { ctContractAddress: resolvedCtAddress } : {}),
      };

      const nextBalances = {
        demoUsdBalance: currentUsd.toFixed(2),
        demoCtBalance: currentCt.toFixed(2),
        demoEthBalance: currentEth.toFixed(2),
      };

      try {
        await addDoc(collection(firestoreDb, 'trades'), tradePayload);

        await setDoc(
          doc(firestoreDb, 'users', firebaseUser.uid),
          {
            uid: firebaseUser.uid,
            ...nextBalances,
            ...(ctTrade && resolvedCtAddress ? { ctContractAddress: resolvedCtAddress } : {}),
            updatedAt: nowIso,
          },
          { merge: true }
        );

        if (ctTrade && resolvedCtAddress) {
          const contractDocRef = doc(firestoreDb, 'ct_contracts', firebaseUser.uid);
          const contractSnap = await getDoc(contractDocRef);
          await setDoc(
            contractDocRef,
            {
              uid: firebaseUser.uid,
              ctContractAddress: resolvedCtAddress,
              tokenContract: getActiveSepoliaContractAddress(),
              network: 'Ethereum Sepolia Testnet (Staged)',
              chainId: 11155111,
              updatedAt: nowIso,
              ...(contractSnap.exists() ? {} : { assignedAt: nowIso }),
            },
            { merge: true }
          );
        }

        updateBalancesLocally(nextBalances);
        if (ctTrade && resolvedCtAddress) {
          updateCtContractLocally(resolvedCtAddress);
        }

        // Non-blocking mirror to Cloud SQL API for parity
        getAuthHeader()
          .then((headers) =>
            fetch('/api/orders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...headers },
              body: JSON.stringify(order),
            })
          )
          .catch(() => {
            // Non-blocking mirror
          });

        playAlertSound(false);
        confetti({
          particleCount: 45,
          spread: 60,
          origin: { y: 0.8 },
          colors: ['#D4AF37', '#F59E0B', '#10B981', '#38BDF8'],
        });

        addToast(
          'success',
          `${order.side.toUpperCase()} Order ${order.type === 'limit' ? 'Placed' : 'Filled'}`,
          newlyAssignedCt && resolvedCtAddress
            ? `Executed ${order.amount} ${order.symbol} @ $${order.price}. Assigned your CT Trader Contract: ${resolvedCtAddress.slice(0, 10)}...${resolvedCtAddress.slice(-6)}`
            : `Recorded ${order.amount} ${order.symbol} @ $${order.price} ($${totalNum.toFixed(2)}) in Firestore`
        );

        return true;
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.CREATE, 'trades');
        } catch (wrapped: any) {
          addToast('error', 'Firestore Execution Error', wrapped?.message || 'Failed to persist trade.');
        }
        return false;
      }
    }

    // Fallback Web3 / Guest Demo execution via backend API
    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(order),
      });

      const data = await res.json();

      if (!res.ok) {
        addToast('error', 'Order Rejected', data.error || 'Failed to simulate execution');
        return false;
      }

      if (data.updatedBalances) {
        updateBalancesLocally(data.updatedBalances);
      }

      if (data.ctContractAddress) {
        updateCtContractLocally(data.ctContractAddress);
      }

      if (data.trade) {
        setOrders((prev) => [data.trade, ...prev]);
      }

      playAlertSound(false);
      confetti({
        particleCount: 45,
        spread: 60,
        origin: { y: 0.8 },
        colors: ['#D4AF37', '#F59E0B', '#10B981', '#38BDF8'],
      });

      addToast(
        'success',
        `${order.side.toUpperCase()} Order Filled`,
        data.ctContractNewlyAssigned && data.ctContractAddress
          ? `Executed ${order.amount} ${order.symbol} @ $${order.price}. Assigned your CT Trader Contract: ${data.ctContractAddress.slice(0, 10)}...${data.ctContractAddress.slice(-6)}`
          : `Successfully simulated ${order.amount} ${order.symbol} @ $${order.price} ($${totalNum.toFixed(2)})`
      );

      return true;
    } catch (err: any) {
      addToast('error', 'Execution Error', err.message || 'Network error during execution');
      return false;
    }
  };

  // Cancel open limit order (Firestore)
  const cancelOrder = async (orderId: string | number): Promise<boolean> => {
    if (firebaseUser?.uid && typeof orderId === 'string') {
      const path = `trades/${orderId}`;
      try {
        await updateDoc(doc(firestoreDb, 'trades', orderId), {
          status: 'cancelled',
        });
        addToast('info', 'Limit Order Cancelled', 'Order status updated to cancelled in Firestore.');
        return true;
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped: any) {
          addToast('error', 'Cancel Order Failed', wrapped?.message || 'Unable to cancel order.');
        }
        return false;
      }
    }
    return false;
  };

  // Reset balances
  const resetBalances = async () => {
    const defaultBalances = {
      demoUsdBalance: '100000.00',
      demoEthBalance: '10.00',
      demoCtBalance: '25000.00',
    };

    if (firebaseUser?.uid && auth.currentUser?.uid === firebaseUser.uid) {
      const path = `users/${firebaseUser.uid}`;
      try {
        await setDoc(
          doc(firestoreDb, 'users', firebaseUser.uid),
          {
            uid: firebaseUser.uid,
            ...defaultBalances,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        updateBalancesLocally(defaultBalances);

        getAuthHeader()
          .then((headers) =>
            fetch('/api/user/reset-balance', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...headers },
            })
          )
          .catch(() => {});

        addToast(
          'success',
          'Demo Portfolio Restored',
          'Your paper account has been replenished to $100,000 USD, 10 ETH, and 25,000 CT.'
        );
        return;
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped: any) {
          addToast('error', 'Reset Failed', wrapped?.message || 'Could not reset Firestore balances.');
        }
        return;
      }
    }

    try {
      const headers = await getAuthHeader();
      const res = await fetch('/api/user/reset-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          updateBalancesLocally(data.user);
        }
        addToast(
          'success',
          'Demo Portfolio Restored',
          'Your paper account has been replenished to $100,000 USD, 10 ETH, and 25,000 CT.'
        );
      }
    } catch (err: any) {
      addToast('error', 'Reset Failed', err.message);
    }
  };

  const activeMarket = markets.find((m) => m.symbol === activeSymbol) || markets[0] || null;

  const formatPrice = useCallback(
    (val: number | string) => {
      const num = typeof val === 'string' ? parseFloat(val) : val;
      if (isNaN(num)) return '$0.00';

      const rates = { USD: 1, EUR: 0.92, GBP: 0.79 };
      const symbols = { USD: '$', EUR: '€', GBP: '£' };

      const converted = num * rates[currency];
      const prefix = symbols[currency];

      if (converted >= 1000) {
        return `${prefix}${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      }
      if (converted >= 1) {
        return `${prefix}${converted.toFixed(2)}`;
      }
      return `${prefix}${converted.toFixed(4)}`;
    },
    [currency]
  );

  return (
    <TradingContext.Provider
      value={{
        markets,
        activeSymbol,
        setActiveSymbol,
        activeMarket,
        orders,
        watchlist,
        isWatchlisted,
        toggleWatchlist,
        executeOrder,
        cancelOrder,
        resetBalances,
        refreshOrders,
        activePage,
        setActivePage,
        authModalOpen,
        setAuthModalOpen,
        toasts,
        addToast,
        removeToast,
        soundEnabled,
        setSoundEnabled,
        currency,
        setCurrency,
        formatPrice,

        // Alerts
        alerts,
        fetchAlerts,
        addAlert,
        deleteAlert,
        resetAlert,
        priceAlertModalOpen,
        setPriceAlertModalOpen,
        alertModalSymbol,
        setAlertModalSymbol,
        openPriceAlertModal,
        unreadAlertsCount,
        clearUnreadAlerts,
        recentlyTriggeredAlert,
        dismissTriggeredBanner,

        // TOTP Step-up
        highValueChallenge,
        resolveHighValueChallenge,

        // Maintenance Mode
        maintenanceMode,
        maintenanceMessage,
        maintenanceUpdatedBy,
        maintenanceUpdatedAt,
        refreshPlatformStatus,
        setMaintenanceStateLocally,
      }}
    >
      {children}
    </TradingContext.Provider>
  );
};

export const useTrading = () => {
  const context = useContext(TradingContext);
  if (!context) {
    throw new Error('useTrading must be used within a TradingProvider');
  }
  return context;
};
