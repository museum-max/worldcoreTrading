import React, { useEffect, useMemo, useState } from 'react';
import {
  Send,
  X,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Trash2,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { firestoreDb } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import { isValidEthereumAddress } from '../utils/ethereumAddress.ts';
import { isValidTronAddress } from '../utils/tronWallet.ts';

export type SendableAsset = 'CT' | 'ETH' | 'USD';

interface DemoTransferRecord {
  id: string;
  asset: SendableAsset;
  amount: number;
  recipient: string;
  recipientType: 'ethereum' | 'tron' | 'handle';
  note?: string;
  createdAt: string;
  mode: 'demo-offchain';
}

interface SendWalletModalProps {
  open: boolean;
  onClose: () => void;
  initialAsset?: SendableAsset;
}

const MAX_TRANSFER_HISTORY = 25;

function getStorageKey(uid?: string): string {
  return `worlcore_demo_transfers_${uid || 'guest'}`;
}

function loadTransfers(uid?: string): DemoTransferRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_TRANSFER_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveTransfers(uid: string | undefined, records: DemoTransferRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getStorageKey(uid),
      JSON.stringify(records.slice(0, MAX_TRANSFER_HISTORY))
    );
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

function classifyRecipient(
  value: string
): { valid: boolean; type: 'ethereum' | 'tron' | 'handle'; label: string } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: false, type: 'handle', label: '' };
  }
  if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) {
    const valid = isValidEthereumAddress(trimmed);
    return {
      valid,
      type: 'ethereum',
      label: valid ? 'Valid Ethereum address (0x...)' : 'Invalid Ethereum address (expect 40 hex chars after 0x)',
    };
  }
  if (trimmed.startsWith('T') && trimmed.length >= 26) {
    const valid = isValidTronAddress(trimmed);
    return {
      valid,
      type: 'tron',
      label: valid ? 'Valid TRON Base58Check address' : 'Invalid TRON address checksum',
    };
  }
  const validHandle = trimmed.length >= 3 && trimmed.length <= 64 && /^[a-zA-Z0-9._@\- ]+$/.test(trimmed);
  return {
    valid: validHandle,
    type: 'handle',
    label: validHandle
      ? 'Internal account tag'
      : 'Enter a 0x Ethereum address, T... TRON address, or account tag (3+ chars)',
  };
}

function formatAssetBalance(asset: SendableAsset, value: number): string {
  if (asset === 'USD') {
    return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (asset === 'ETH') {
    return `${value.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 6 })} ETH`;
  }
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} CT`;
}

function formatBalanceForStorage(asset: SendableAsset, value: number): string {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  if (asset === 'ETH') {
    return safe.toFixed(6).replace(/\.?0+$/, '') || '0';
  }
  return safe.toFixed(2);
}

export const SendWalletModal: React.FC<SendWalletModalProps> = ({
  open,
  onClose,
  initialAsset = 'CT',
}) => {
  const { user, firebaseUser, updateBalancesLocally } = useAuth();
  const { addToast } = useTrading();

  const [asset, setAsset] = useState<SendableAsset>(initialAsset);
  const [recipient, setRecipient] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<DemoTransferRecord | null>(null);
  const [transfers, setTransfers] = useState<DemoTransferRecord[]>([]);

  useEffect(() => {
    if (open) {
      setAsset(initialAsset);
      setFormError(null);
      setLastReceipt(null);
      setTransfers(loadTransfers(user?.uid));
    }
  }, [open, initialAsset, user?.uid]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  const balances = useMemo<Record<SendableAsset, number>>(
    () => ({
      CT: parseFloat(user?.demoCtBalance || '25000'),
      ETH: parseFloat(user?.demoEthBalance || '10'),
      USD: parseFloat(user?.demoUsdBalance || '100000'),
    }),
    [user?.demoCtBalance, user?.demoEthBalance, user?.demoUsdBalance]
  );

  const available = Number.isFinite(balances[asset]) ? balances[asset] : 0;
  const recipientCheck = classifyRecipient(recipient);
  const numericAmount = parseFloat(amount);
  const amountValid =
    amount.trim() !== '' &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0 &&
    numericAmount <= available;

  if (!open) return null;

  const handleSelectPercent = (fraction: number) => {
    setFormError(null);
    const decimals = asset === 'ETH' ? 4 : 2;
    const raw = available * fraction;
    const floored = Math.floor(raw * 10 ** decimals) / 10 ** decimals;
    setAmount(floored > 0 ? String(floored) : '');
  };

  const handleClearHistory = () => {
    setTransfers([]);
    saveTransfers(user?.uid, []);
    addToast('info', 'Demo Transfer Log Cleared', 'Cleared local off-chain demo transfer entries.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!recipientCheck.valid) {
      setFormError(
        recipientCheck.label ||
          'Please enter a valid Ethereum address, TRON address, or account tag.'
      );
      return;
    }

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Enter an amount greater than 0.');
      return;
    }

    if (numericAmount > available) {
      setFormError(`Insufficient demo balance. Available: ${formatAssetBalance(asset, available)}.`);
      return;
    }

    setSubmitting(true);
    try {
      const nextBalanceStr = formatBalanceForStorage(asset, available - numericAmount);
      const updatedAt = new Date().toISOString();

      const balanceUpdate =
        asset === 'CT'
          ? { demoCtBalance: nextBalanceStr }
          : asset === 'ETH'
            ? { demoEthBalance: nextBalanceStr }
            : { demoUsdBalance: nextBalanceStr };

      updateBalancesLocally(balanceUpdate);

      // Persist owner-allowed string balances in Firestore when signed in via Firebase Auth
      if (firebaseUser?.uid && user?.uid === firebaseUser.uid) {
        try {
          await setDoc(
            doc(firestoreDb, 'users', firebaseUser.uid),
            {
              ...balanceUpdate,
              updatedAt,
            },
            { merge: true }
          );
        } catch (fsErr) {
          console.warn('Firestore balance update notice:', fsErr);
        }
      }

      const record: DemoTransferRecord = {
        id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        asset,
        amount: numericAmount,
        recipient: recipient.trim(),
        recipientType: recipientCheck.type,
        note: note.trim() ? note.trim().slice(0, 120) : undefined,
        createdAt: updatedAt,
        mode: 'demo-offchain',
      };

      const nextList = [record, ...transfers].slice(0, MAX_TRANSFER_HISTORY);
      setTransfers(nextList);
      saveTransfers(user?.uid, nextList);
      setLastReceipt(record);
      setAmount('');
      setNote('');

      addToast(
        'success',
        'Demo Credits Sent (Off-Chain)',
        `Deducted ${formatAssetBalance(asset, numericAmount)} from your demo balance. No real blockchain transaction was sent.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const assetMeta: { id: SendableAsset; label: string; colorClass: string }[] = [
    { id: 'CT', label: 'CoreToken (CT)', colorClass: 'text-[#D4AF37]' },
    { id: 'ETH', label: 'Demo ETH', colorClass: 'text-sky-400' },
    { id: 'USD', label: 'Demo USD', colorClass: 'text-emerald-400' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-wallet-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#0A0E16] border border-[#1A2234] rounded-2xl shadow-2xl text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1A2234] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#D4AF37] shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <h2 id="send-wallet-modal-title" className="font-brand text-base font-bold text-white">
                Send Demo Credits
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                Off-chain paper wallet ledger transfer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close send modal"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Honest Disclosure Banner */}
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong className="font-semibold text-amber-300">Demo credits only:</strong> this action
              updates your off-chain paper balance in real time. It does{' '}
              <strong>not</strong> broadcast an Ethereum or TRON transaction and transfers no real assets.
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Asset Selector */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block">
                Asset to Send
              </span>
              <div className="grid grid-cols-3 gap-2">
                {assetMeta.map((item) => {
                  const selected = asset === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setAsset(item.id);
                        setFormError(null);
                        setLastReceipt(null);
                      }}
                      className={`px-3 py-2.5 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-[#141C2C] border-[#D4AF37]/60 text-white'
                          : 'bg-[#07090E] border-[#1A2234] text-slate-400 hover:text-white hover:border-[#2A354D]'
                      }`}
                    >
                      <span className={`block text-xs font-bold ${selected ? item.colorClass : ''}`}>
                        {item.id}
                      </span>
                      <span className="block text-[10px] font-mono tabular-nums text-slate-400 truncate mt-0.5">
                        {formatAssetBalance(item.id, balances[item.id])}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Recipient */}
            <div className="space-y-1.5">
              <label
                htmlFor="send-recipient-input"
                className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block"
              >
                Recipient Address or Account Tag
              </label>
              <input
                id="send-recipient-input"
                type="text"
                value={recipient}
                onChange={(e) => {
                  setRecipient(e.target.value);
                  setFormError(null);
                }}
                placeholder="0x... / T... / @teammate"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37]/60 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none"
              />
              {recipient.trim() !== '' && (
                <p
                  className={`text-[11px] font-mono ${
                    recipientCheck.valid ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {recipientCheck.label}
                </p>
              )}
            </div>

            {/* Amount */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <label
                  htmlFor="send-amount-input"
                  className="uppercase tracking-wider text-slate-400"
                >
                  Amount ({asset})
                </label>
                <span className="text-slate-400 tabular-nums">
                  Available: <span className="text-white">{formatAssetBalance(asset, available)}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="send-amount-input"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={asset === 'ETH' ? '0.25' : '100'}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37]/60 text-sm font-mono tabular-nums text-white placeholder:text-slate-600 focus:outline-none"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {[
                    { label: '25%', frac: 0.25 },
                    { label: '50%', frac: 0.5 },
                    { label: 'Max', frac: 1 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => handleSelectPercent(btn.frac)}
                      className="px-2.5 py-2.5 rounded-lg bg-[#141C2C] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] font-mono font-semibold text-slate-200 transition-colors whitespace-nowrap"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Note */}
            <div className="space-y-1.5">
              <label
                htmlFor="send-note-input"
                className="text-[11px] font-mono uppercase tracking-wider text-slate-400 block"
              >
                Memo / Note (Optional)
              </label>
              <input
                id="send-note-input"
                type="text"
                maxLength={120}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Demo allocation test"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07090E] border border-[#1A2234] focus:border-[#D4AF37]/60 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none"
              />
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 font-mono">
                {formError}
              </div>
            )}

            {lastReceipt && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <p className="font-semibold text-emerald-300">
                    Off-chain demo balance updated
                  </p>
                  <p className="font-mono tabular-nums text-[11px] text-emerald-100/90 break-all">
                    -{formatAssetBalance(lastReceipt.asset, lastReceipt.amount)} → {lastReceipt.recipient}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl bg-[#141C2C] hover:bg-[#1E293B] border border-[#1E293B] text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting || !recipientCheck.valid || !amountValid}
                className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C150] disabled:opacity-45 disabled:hover:bg-[#D4AF37] text-black text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Sending...' : `Send ${asset} Demo Credits`}</span>
              </button>
            </div>
          </form>

          {/* Local Off-Chain Transfer Log */}
          {transfers.length > 0 && (
            <div className="pt-4 border-t border-[#1A2234] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Recent Demo Sends (Local Log)</span>
                </h3>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="text-[11px] font-mono text-slate-400 hover:text-rose-300 flex items-center gap-1 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
              <div className="divide-y divide-[#141B29] border border-[#1A2234] rounded-xl bg-[#07090E]">
                {transfers.slice(0, 5).map((tx) => (
                  <div
                    key={tx.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px] font-mono"
                  >
                    <div className="min-w-0">
                      <span className="text-white block truncate">{tx.recipient}</span>
                      <span className="text-slate-500 text-[10px] block truncate">
                        {new Date(tx.createdAt).toLocaleString()}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </span>
                    </div>
                    <span className="text-rose-300 font-semibold tabular-nums shrink-0">
                      -{formatAssetBalance(tx.asset, tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
