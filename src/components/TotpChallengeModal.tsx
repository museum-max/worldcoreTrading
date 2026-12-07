import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Lock, Loader2, AlertCircle, LogOut, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import { getTotpSecondsRemaining } from '../utils/totp.ts';

export const TotpChallengeModal: React.FC = () => {
  const {
    firebaseUser,
    totpConfig,
    totpLoginChallengePending,
    verifyTotpCodeForSession,
    logout,
  } = useAuth();
  const {
    highValueChallenge,
    resolveHighValueChallenge,
    addToast,
  } = useTrading();

  const [code, setCode] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(getTotpSecondsRemaining());

  const isVisible = Boolean(firebaseUser && (totpLoginChallengePending || highValueChallenge));

  useEffect(() => {
    if (!isVisible) return;
    setCode('');
    setError(null);
    const timer = setInterval(() => {
      setSecondsLeft(getTotpSecondsRemaining());
    }, 1000);
    return () => clearInterval(timer);
  }, [isVisible, totpLoginChallengePending, highValueChallenge]);

  if (!isVisible) return null;

  const isHighValueMode = !totpLoginChallengePending && Boolean(highValueChallenge);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Enter your 6-digit authenticator code or a recovery backup code.');
      return;
    }

    setError(null);
    setVerifying(true);
    try {
      const outcome = await verifyTotpCodeForSession(code);
      if (!outcome.ok) {
        setError(outcome.error || 'Verification failed. Check your authenticator clock and code.');
        return;
      }

      if (outcome.usedBackupCode) {
        addToast(
          'info',
          'Backup Recovery Code Used',
          `Verified with single-use backup code. ${outcome.remainingBackupCodes ?? 0} recovery codes remaining.`
        );
      } else {
        addToast(
          'success',
          '2FA Verification Passed',
          isHighValueMode
            ? 'High-value order step-up unlocked for 15 minutes.'
            : 'Two-factor authenticator check completed.'
        );
      }

      if (isHighValueMode) {
        resolveHighValueChallenge(true);
      }
      setCode('');
    } catch (err: any) {
      setError(err?.message || 'Unable to verify TOTP code.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCancel = async () => {
    if (isHighValueMode) {
      resolveHighValueChallenge(false);
    } else {
      await logout();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-md bg-[#090D15] border border-[#D4AF37]/50 rounded-2xl shadow-2xl p-6 sm:p-7 font-mono text-xs space-y-5">
        {isHighValueMode && (
          <button
            type="button"
            onClick={handleCancel}
            className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
            aria-label="Cancel step-up verification"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
            {isHighValueMode ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#D4AF37]">
              Firebase Auth + RFC 6238 TOTP
            </p>
            <h3 className="font-brand text-lg font-bold text-white mt-0.5">
              {isHighValueMode
                ? 'High-Value Order Verification'
                : 'Two-Factor Authentication Required'}
            </h3>
          </div>
        </div>

        {isHighValueMode && highValueChallenge ? (
          <div className="p-3.5 rounded-xl bg-[#0D121D] border border-[#1A2234] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Order Action:</span>
              <span
                className={`font-bold uppercase ${
                  highValueChallenge.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {highValueChallenge.side} {highValueChallenge.symbol} ({highValueChallenge.type})
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Estimated Notional:</span>
              <span className="text-white font-bold tabular-nums">
                ${highValueChallenge.totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">2FA Threshold:</span>
              <span className="text-[#D4AF37] tabular-nums">
                ${Number(totpConfig?.highValueThresholdUsd || 10000).toLocaleString()}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-gray-300 leading-relaxed">
            Signed in as <span className="text-white font-bold">{firebaseUser?.email || firebaseUser?.uid}</span>. Enter the 6-digit code from your authenticator app to unlock your trading terminal.
          </p>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="totp-challenge-input" className="text-gray-400 text-[11px]">
                6-Digit TOTP or Recovery Code
              </label>
              <span className="text-[10px] text-cyan-300 tabular-nums">
                Refreshes in {secondsLeft}s
              </span>
            </div>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-gray-500 absolute left-3 top-3" />
              <input
                id="totp-challenge-input"
                type="text"
                autoFocus
                autoComplete="one-time-code"
                placeholder="123456 or XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37] rounded-xl pl-9 pr-3 py-2.5 text-sm text-white tracking-widest placeholder-gray-600 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCancel}
              disabled={verifying}
              className="px-4 py-2.5 bg-[#0D121D] hover:bg-[#141C2C] border border-[#1A2234] text-gray-300 rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {!isHighValueMode && <LogOut className="w-3.5 h-3.5" />}
              <span>{isHighValueMode ? 'Cancel Order' : 'Sign Out'}</span>
            </button>
            <button
              type="submit"
              disabled={verifying || !code.trim()}
              className="flex-1 py-2.5 px-4 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] hover:from-[#E6BE44] hover:to-[#FBBF24] text-black font-bold rounded-xl inline-flex items-center justify-center gap-2 shadow-lg shadow-[#D4AF37]/20 disabled:opacity-50"
            >
              {verifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isHighValueMode ? 'Authorize & Execute' : 'Verify & Unlock'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
