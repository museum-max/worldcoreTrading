import React, { useEffect, useState } from 'react';
import {
  Shield,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Download,
  Lock,
  Loader2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import { TotpSecurityConfig } from '../types/index.ts';
import {
  TOTP_DIGITS,
  TOTP_ISSUER,
  TOTP_PERIOD,
  DEFAULT_HIGH_VALUE_THRESHOLD_USD,
  TotpEnrollmentDraft,
  createTotpEnrollment,
  verifyTotpToken,
  getTotpSecondsRemaining,
} from '../utils/totp.ts';

export const TotpSecurityCard: React.FC = () => {
  const {
    user,
    firebaseUser,
    totpConfig,
    totpLoading,
    highValueVerifiedUntil,
    saveTotpSecurityConfig,
    disableTotpSecurity,
  } = useAuth();
  const { setAuthModalOpen, addToast } = useTrading();

  const [draft, setDraft] = useState<TotpEnrollmentDraft | null>(null);
  const [generating, setGenerating] = useState<boolean>(false);
  const [verifyInput, setVerifyInput] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedBackupCodes, setRevealedBackupCodes] = useState<string[] | null>(null);

  const [thresholdInput, setThresholdInput] = useState<string>(
    String(totpConfig?.highValueThresholdUsd ?? DEFAULT_HIGH_VALUE_THRESHOLD_USD)
  );
  const [enforceLogin, setEnforceLogin] = useState<boolean>(totpConfig?.enforceOnLogin ?? true);
  const [enforceHighValue, setEnforceHighValue] = useState<boolean>(
    totpConfig?.enforceOnHighValueTrades ?? true
  );

  const [disablePromptOpen, setDisablePromptOpen] = useState<boolean>(false);
  const [disableCode, setDisableCode] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(getTotpSecondsRemaining());

  useEffect(() => {
    if (totpConfig) {
      setThresholdInput(String(totpConfig.highValueThresholdUsd));
      setEnforceLogin(totpConfig.enforceOnLogin);
      setEnforceHighValue(totpConfig.enforceOnHighValueTrades);
    }
  }, [totpConfig]);

  useEffect(() => {
    if (!draft && !totpConfig?.enabled) return;
    const timer = setInterval(() => {
      setSecondsLeft(getTotpSecondsRemaining());
    }, 1000);
    return () => clearInterval(timer);
  }, [draft, totpConfig?.enabled]);

  const copyText = (label: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    addToast('info', `${label} Copied`, `${label} copied to clipboard.`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleStartEnrollment = async () => {
    if (!firebaseUser) return;
    setError(null);
    setGenerating(true);
    try {
      const accountLabel =
        firebaseUser.email || user?.email || user?.displayName || firebaseUser.uid;
      const enrollment = await createTotpEnrollment(accountLabel, TOTP_ISSUER);
      setDraft(enrollment);
      setVerifyInput('');
      setRevealedBackupCodes(null);
    } catch (err: any) {
      setError(err?.message || 'Could not generate TOTP secret.');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !draft) return;

    const accountLabel =
      firebaseUser.email || user?.email || user?.displayName || firebaseUser.uid;
    const isValid = verifyTotpToken(draft.secretBase32, verifyInput, accountLabel, TOTP_ISSUER);
    if (!isValid) {
      setError('Invalid 6-digit code. Scan the QR code with Google Authenticator / Authy and enter the active code.');
      return;
    }

    const parsedThreshold = Math.max(0, Number(thresholdInput) || DEFAULT_HIGH_VALUE_THRESHOLD_USD);
    setSaving(true);
    setError(null);
    try {
      const nowIso = new Date().toISOString();
      const config: TotpSecurityConfig = {
        uid: firebaseUser.uid,
        enabled: true,
        secret: draft.secretBase32,
        issuer: TOTP_ISSUER,
        accountLabel,
        algorithm: 'SHA1',
        digits: TOTP_DIGITS,
        period: TOTP_PERIOD,
        highValueThresholdUsd: parsedThreshold,
        enforceOnLogin: enforceLogin,
        enforceOnHighValueTrades: enforceHighValue,
        backupCodeHashes: draft.backupCodeHashes,
        verifiedAt: nowIso,
        updatedAt: nowIso,
      };
      await saveTotpSecurityConfig(config);
      setRevealedBackupCodes(draft.backupCodes);
      setDraft(null);
      setVerifyInput('');
      addToast(
        'success',
        'TOTP 2FA Enabled',
        'Two-factor authentication is now protecting your Firebase account and high-value orders.'
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to save TOTP configuration to Firestore.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePolicies = async () => {
    if (!totpConfig || !firebaseUser) return;
    const parsedThreshold = Math.max(0, Number(thresholdInput) || 0);
    setSaving(true);
    setError(null);
    try {
      await saveTotpSecurityConfig({
        ...totpConfig,
        highValueThresholdUsd: parsedThreshold,
        enforceOnLogin: enforceLogin,
        enforceOnHighValueTrades: enforceHighValue,
        updatedAt: new Date().toISOString(),
      });
      addToast(
        'success',
        '2FA Policies Updated',
        `High-value step-up threshold set to $${parsedThreshold.toLocaleString()}.`
      );
    } catch (err: any) {
      setError(err?.message || 'Could not update 2FA policies.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpConfig) return;
    const isValid = verifyTotpToken(
      totpConfig.secret,
      disableCode,
      totpConfig.accountLabel,
      totpConfig.issuer
    );
    if (!isValid) {
      setError('Enter a valid current 6-digit authenticator code to disable 2FA.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await disableTotpSecurity();
      setDisablePromptOpen(false);
      setDisableCode('');
      setRevealedBackupCodes(null);
      addToast('info', 'TOTP 2FA Disabled', 'Two-factor authentication has been removed from your profile.');
    } catch (err: any) {
      setError(err?.message || 'Failed to disable TOTP 2FA.');
    } finally {
      setSaving(false);
    }
  };

  const downloadBackupCodes = (codes: string[]) => {
    const content = [
      'WORLCORE TRADE — TOTP 2FA SINGLE-USE RECOVERY CODES',
      `Account: ${firebaseUser?.email || firebaseUser?.uid || 'Trader'}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
      '',
      'Store these codes offline. Each code can only be used once.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'worlcore-totp-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[#090D14] border border-[#1A2234] rounded-2xl p-6 shadow-xl font-mono text-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37]">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-brand text-base font-bold text-white">
              Two-Factor Authentication (TOTP 2FA)
            </h3>
            <p className="text-[11px] text-gray-400">
              RFC 6238 authenticator protection for Firebase sign-in &amp; high-value orders
            </p>
          </div>
        </div>

        {firebaseUser && (
          <span
            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase self-start sm:self-auto ${
              totpConfig?.enabled
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {totpLoading ? 'Checking...' : totpConfig?.enabled ? 'Active · Protected' : 'Not Enrolled'}
          </span>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!firebaseUser ? (
        <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1A2234] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-gray-300 leading-relaxed">
            Sign in with <strong className="text-white">Firebase Email/Password</strong> or{' '}
            <strong className="text-white">Google Sign-In</strong> to enroll TOTP two-factor authentication.
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] text-black font-bold rounded-xl shrink-0"
          >
            Sign In with Firebase
          </button>
        </div>
      ) : totpConfig?.enabled ? (
        <div className="space-y-4">
          {/* Active Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1A2234]">
              <span className="text-[10px] text-gray-400 uppercase block">Issuer &amp; Window</span>
              <span className="text-white font-bold mt-0.5 block">
                {totpConfig.issuer} · {secondsLeft}s
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1A2234]">
              <span className="text-[10px] text-gray-400 uppercase block">Recovery Codes Left</span>
              <span className="text-emerald-400 font-bold mt-0.5 block">
                {totpConfig.backupCodeHashes?.length ?? 0} unused codes
              </span>
            </div>
            <div className="p-3 rounded-xl bg-[#0D121D] border border-[#1A2234]">
              <span className="text-[10px] text-gray-400 uppercase block">Step-Up Session</span>
              <span className="text-cyan-300 font-bold mt-0.5 block">
                {Date.now() < highValueVerifiedUntil ? 'Unlocked (15m window)' : 'Locked (Prompts on Order)'}
              </span>
            </div>
          </div>

          {/* Newly revealed recovery codes after enrollment */}
          {revealedBackupCodes && (
            <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-emerald-400 font-bold">
                    Save Your Single-Use Recovery Backup Codes
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Each code can unlock one login or high-value order if your authenticator is unavailable.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText('Backup Codes', revealedBackupCodes.join('\n'))}
                    className="px-3 py-1.5 bg-[#0D121D] border border-[#1A2234] rounded-lg text-gray-200 inline-flex items-center gap-1"
                  >
                    {copiedKey === 'Backup Codes' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBackupCodes(revealedBackupCodes)}
                    className="px-3 py-1.5 bg-emerald-500 text-black font-bold rounded-lg inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .TXT</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {revealedBackupCodes.map((code) => (
                  <div
                    key={code}
                    className="py-1.5 px-2.5 bg-[#07090E] border border-[#1A2234] rounded-lg text-center text-white font-bold tracking-wider"
                  >
                    {code}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Policy Controls */}
          <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1A2234] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-2.5 bg-[#07090E] border border-[#1A2234] rounded-lg cursor-pointer">
                <span className="text-gray-200">Require TOTP on Firebase Sign-In</span>
                <input
                  type="checkbox"
                  checked={enforceLogin}
                  onChange={(e) => setEnforceLogin(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
              </label>

              <label className="flex items-center justify-between p-2.5 bg-[#07090E] border border-[#1A2234] rounded-lg cursor-pointer">
                <span className="text-gray-200">Step-Up on High-Value Orders</span>
                <input
                  type="checkbox"
                  checked={enforceHighValue}
                  onChange={(e) => setEnforceHighValue(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="block text-[11px] text-gray-400 mb-1">
                  High-Value Trade Step-Up Threshold (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  step="100"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-full bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37] rounded-xl px-3 py-2 text-white focus:outline-none tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleUpdatePolicies}
                disabled={saving}
                className="px-4 py-2 bg-[#182030] hover:bg-[#22304C] border border-[#D4AF37]/40 text-[#D4AF37] font-bold rounded-xl transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save 2FA Rules'}
              </button>
            </div>
          </div>

          {/* Disable Flow */}
          {!disablePromptOpen ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setDisablePromptOpen(true);
                  setError(null);
                }}
                className="px-3.5 py-2 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 rounded-xl transition-colors"
              >
                Disable Two-Factor Authentication
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleDisableTotp}
              className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/30 space-y-3"
            >
              <p className="text-rose-300 font-bold">
                Confirm your current 6-digit authenticator code to disable TOTP 2FA:
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="6-digit code"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  className="flex-1 bg-[#07090E] border border-[#1A2234] focus:border-rose-400 rounded-xl px-3 py-2 text-white tracking-widest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDisablePromptOpen(false);
                    setDisableCode('');
                  }}
                  className="px-3.5 py-2 bg-[#0D121D] border border-[#1A2234] text-gray-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl disabled:opacity-50"
                >
                  {saving ? 'Removing...' : 'Confirm Disable'}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : draft ? (
        <form onSubmit={handleConfirmEnrollment} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-[#0D121D] border border-[#1A2234]">
            <div className="flex flex-col items-center justify-center p-3 bg-white rounded-xl">
              <img
                src={draft.qrDataUrl}
                alt="WORLCORE TRADE TOTP QR Code"
                className="w-44 h-44 object-contain"
              />
            </div>

            <div className="space-y-3 flex flex-col justify-between">
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase text-[#D4AF37] font-bold">
                  Step 1 · Scan with Authenticator App
                </span>
                <p className="text-gray-300 leading-relaxed">
                  Scan using Google Authenticator, Authy, or 1Password. Or enter this Base32 key manually:
                </p>
                <div className="flex items-center justify-between gap-2 p-2.5 bg-[#07090E] border border-[#1A2234] rounded-lg">
                  <span className="text-cyan-300 font-bold break-all">{draft.secretBase32}</span>
                  <button
                    type="button"
                    onClick={() => copyText('Setup Key', draft.secretBase32)}
                    className="p-1.5 text-gray-400 hover:text-white shrink-0"
                    title="Copy Secret Key"
                  >
                    {copiedKey === 'Setup Key' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">
                  High-Value Order Step-Up Threshold (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  step="100"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  className="w-full bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37] rounded-lg px-3 py-1.5 text-white focus:outline-none tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-gray-400">
                  Step 2 · Enter 6-Digit Verification Code
                </label>
                <span className="text-[10px] text-cyan-300 tabular-nums">
                  Window: {secondsLeft}s
                </span>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-gray-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  required
                  placeholder="000000"
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value)}
                  className="w-full bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37] rounded-xl pl-9 pr-3 py-2 text-sm text-white tracking-widest focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDraft(null)}
              className="px-4 py-2.5 bg-[#0D121D] border border-[#1A2234] text-gray-300 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || verifyInput.trim().length < 6}
              className="px-5 py-2.5 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] text-black font-bold rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{saving ? 'Activating...' : 'Verify & Activate 2FA'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-4 rounded-xl bg-[#0D121D] border border-[#1A2234] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-white font-bold">
              <Lock className="w-4 h-4 text-[#D4AF37]" />
              <span>Protect High-Value Trades &amp; Sign-Ins</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Enroll an authenticator app (Google Authenticator / Authy) to enforce 6-digit RFC 6238 verification on login and orders above ${DEFAULT_HIGH_VALUE_THRESHOLD_USD.toLocaleString()}.
            </p>
          </div>

          <button
            type="button"
            onClick={handleStartEnrollment}
            disabled={generating}
            className="px-5 py-2.5 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] hover:from-[#E6BE44] hover:to-[#FBBF24] text-black font-bold rounded-xl inline-flex items-center gap-2 shrink-0 shadow-lg shadow-[#D4AF37]/20 disabled:opacity-50"
          >
            {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{generating ? 'Generating Key...' : 'Enable TOTP 2FA'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
