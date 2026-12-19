import React, { useState, useEffect, useCallback } from 'react';
import {
  Wallet,
  Link2,
  Unlink,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  QrCode,
  Activity,
  Zap,
  Cpu,
  SearchCheck,
  Loader2,
  KeyRound,
  ArrowUpRight,
  Download,
  Sparkles,
  Fingerprint,
  ArrowLeftRight,
  Eye,
  EyeOff,
  Trash2,
  Key,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import {
  TRON_NETWORKS,
  TRONLINK_INSTALL_URL,
  SAMPLE_TRON_WATCH_ADDRESSES,
  TronNetworkId,
  getTronExplorerAddressUrl,
  getTronExplorerTxUrl,
  getTronExplorerContractUrl,
} from '../config/tronNetwork.ts';
import {
  detectTronProvider,
  isValidTronAddress,
  tronBase58ToHex,
  normalizeTronAddress,
  formatShortTronAddress,
  generateTronReceiveQr,
  generateTronBase58Address,
  deriveDeterministicTronAddress,
  inspectTronAddressFormat,
  GeneratedTronAddress,
  TronProviderStatus,
  TronAccountTelemetry,
} from '../utils/tronWallet.ts';
import {
  createTronAccount,
  maskTronHexSecret,
  GeneratedTronKeypairAccount,
} from '../utils/tronAccountGenerator.ts';
import { fetchWithRetry } from '../utils/fetchWithRetry.ts';

interface TronLinkWalletCardProps {
  variant?: 'compact' | 'full';
  onOpenFullPage?: () => void;
}

export const TronLinkWalletCard: React.FC<TronLinkWalletCardProps> = ({
  variant = 'full',
  onOpenFullPage,
}) => {
  const {
    user,
    tronAccount,
    connectTronWallet,
    verifyTronWalletOwnership,
    switchTronNetwork,
    disconnectTronWallet,
  } = useAuth();
  const { addToast, markets } = useTrading();

  const [provider, setProvider] = useState<TronProviderStatus>(() => detectTronProvider());
  const [selectedNetwork, setSelectedNetwork] = useState<TronNetworkId>(
    tronAccount?.network || 'mainnet'
  );
  const [watchAddressInput, setWatchAddressInput] = useState<string>('');
  const [customTrc20Input, setCustomTrc20Input] = useState<string>('');
  const [connecting, setConnecting] = useState<boolean>(false);
  const [verifyingSig, setVerifyingSig] = useState<boolean>(false);
  const [loadingAccount, setLoadingAccount] = useState<boolean>(false);
  const [accountTelemetry, setAccountTelemetry] = useState<TronAccountTelemetry | null>(null);
  const [networkTelemetry, setNetworkTelemetry] = useState<{
    online: boolean;
    blockNumber: number | null;
    error?: string;
  } | null>(null);
  const [receiveQrUrl, setReceiveQrUrl] = useState<string>('');
  const [showQrPanel, setShowQrPanel] = useState<boolean>(false);
  const [showGeneratorDrawer, setShowGeneratorDrawer] = useState<boolean>(false);
  const [generatedAddress, setGeneratedAddress] = useState<GeneratedTronAddress | null>(null);
  const [createdKeypair, setCreatedKeypair] = useState<GeneratedTronKeypairAccount | null>(null);
  const [revealPrivateKey, setRevealPrivateKey] = useState<boolean>(false);
  const [converterInput, setConverterInput] = useState<string>('TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastTrxDelta, setLastTrxDelta] = useState<number | null>(null);

  const activeAddress = tronAccount?.address || (user?.tronAddress && isValidTronAddress(user.tronAddress) ? user.tronAddress : '');
  const activeHexAddress = (tronAccount?.hexAddress || (activeAddress ? tronBase58ToHex(activeAddress) || '' : '')).toUpperCase();
  const activeAddressInfo = activeAddress ? inspectTronAddressFormat(activeAddress) : null;
  const convertedResult = normalizeTronAddress(converterInput);
  const activeNetwork: TronNetworkId = tronAccount?.network || selectedNetwork;
  const networkConfig = TRON_NETWORKS[activeNetwork];
  const trxPriceUsd = markets.find((m) => m.symbol === 'TRX/USDT')?.price || 0.245;

  // Poll briefly after mount because TronLink injects window.tronLink asynchronously
  useEffect(() => {
    setProvider(detectTronProvider());
    const t1 = setTimeout(() => setProvider(detectTronProvider()), 450);
    const t2 = setTimeout(() => setProvider(detectTronProvider()), 1400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    if (tronAccount?.network && tronAccount.network !== selectedNetwork) {
      setSelectedNetwork(tronAccount.network);
    }
  }, [tronAccount?.network]);

  const loadTronData = useCallback(
    async (addr: string, net: TronNetworkId, trc20Contract?: string, silent = false) => {
      try {
        const netRes = await fetchWithRetry(`/api/tron/telemetry?network=${net}`, { timeoutMs: 6000 }, 1);
        if (netRes.ok) {
          const netJson = await netRes.json();
          setNetworkTelemetry({
            online: Boolean(netJson.online),
            blockNumber: netJson.blockNumber ?? null,
            error: netJson.error,
          });
        }
      } catch {
        setNetworkTelemetry({ online: false, blockNumber: null });
      }

      if (!addr || !isValidTronAddress(addr)) {
        setAccountTelemetry(null);
        return;
      }

      if (!silent) setLoadingAccount(true);
      try {
        const params = new URLSearchParams({
          address: addr,
          network: net,
        });
        if (trc20Contract && isValidTronAddress(trc20Contract)) {
          params.set('trc20', trc20Contract);
        }
        const res = await fetchWithRetry(`/api/tron/account?${params.toString()}`, { timeoutMs: 7000 }, 1);
        if (res.ok) {
          const data: TronAccountTelemetry = await res.json();
          setAccountTelemetry((prev) => {
            if (prev && prev.address === data.address && prev.network === data.network) {
              const delta = Number((Number(data.trxBalance || 0) - Number(prev.trxBalance || 0)).toFixed(6));
              if (Math.abs(delta) > 0) {
                setLastTrxDelta(delta);
              }
            }
            return data;
          });
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour12: false }));
        }
      } catch (err: any) {
        if (!silent) {
          addToast('error', 'TRON RPC Lookup Error', err?.message || 'Could not refresh TRON account data.');
        }
      } finally {
        if (!silent) setLoadingAccount(false);
      }
    },
    [addToast]
  );

  useEffect(() => {
    loadTronData(activeAddress, activeNetwork, customTrc20Input.trim() || undefined);
  }, [activeAddress, activeNetwork, loadTronData]);

  // Real-time visibility-aware TRON wallet balance polling (15s interval, respects 8s server RPC cache)
  useEffect(() => {
    if (!autoSync || !activeAddress || !isValidTronAddress(activeAddress)) return;
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadTronData(activeAddress, activeNetwork, customTrc20Input.trim() || undefined, true);
    };
    const intervalId = window.setInterval(poll, 15000);
    const onVisibility = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [autoSync, activeAddress, activeNetwork, customTrc20Input, loadTronData]);

  useEffect(() => {
    if (lastTrxDelta === null) return;
    const t = window.setTimeout(() => setLastTrxDelta(null), 4500);
    return () => window.clearTimeout(t);
  }, [lastTrxDelta]);

  useEffect(() => {
    if (!activeAddress || !isValidTronAddress(activeAddress)) {
      setReceiveQrUrl('');
      return;
    }
    let cancelled = false;
    generateTronReceiveQr(activeAddress)
      .then((url) => {
        if (!cancelled) setReceiveQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setReceiveQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeAddress]);

  const handleCopy = (label: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(label);
    addToast('info', 'Copied to Clipboard', `${label} copied.`);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleConnectTronLink = async () => {
    setConnecting(true);
    try {
      const latestProvider = detectTronProvider();
      setProvider(latestProvider);
      const session = await connectTronWallet(undefined, undefined);
      setSelectedNetwork(session.network);
      addToast(
        'success',
        'TronLink Connected',
        `Bound ${formatShortTronAddress(session.address)} on ${TRON_NETWORKS[session.network].name}.`
      );
    } catch (err: any) {
      addToast('error', 'TronLink Connection Failed', err?.message || 'Could not connect TronLink wallet.');
    } finally {
      setConnecting(false);
    }
  };

  const handleBindWatchAddress = async (e?: React.FormEvent, presetAddr?: string) => {
    if (e) e.preventDefault();
    const rawTarget = (presetAddr ?? watchAddressInput).trim();
    const normalized = normalizeTronAddress(rawTarget);
    if (!normalized) {
      addToast(
        'error',
        'Invalid TRON Address',
        'Enter a valid TRON Base58Check address (T...) or 41-prefixed TVM hex address.'
      );
      return;
    }
    setConnecting(true);
    try {
      const session = await connectTronWallet(normalized.base58, selectedNetwork);
      setWatchAddressInput('');
      setConverterInput(session.address);
      addToast(
        'success',
        'TRON Watch Wallet Linked',
        `Inspecting ${formatShortTronAddress(session.address)} on ${TRON_NETWORKS[session.network].name}.`
      );
    } catch (err: any) {
      addToast('error', 'TRON Binding Failed', err?.message || 'Failed to bind TRON address.');
    } finally {
      setConnecting(false);
    }
  };

  const handleVerifySignature = async () => {
    setVerifyingSig(true);
    try {
      await verifyTronWalletOwnership();
      addToast(
        'success',
        'TronLink Ownership Verified',
        'Cryptographic signMessageV2 challenge signed without exposing private keys.'
      );
    } catch (err: any) {
      addToast('error', 'Signature Verification Cancelled', err?.message || 'TronLink rejected message signing.');
    } finally {
      setVerifyingSig(false);
    }
  };

  const handleSwitchNetwork = (net: TronNetworkId) => {
    setSelectedNetwork(net);
    if (tronAccount) {
      switchTronNetwork(net);
    }
    addToast('info', 'TRON Network Switched', `Active inspection network set to ${TRON_NETWORKS[net].name}.`);
  };

  const handleDisconnect = async () => {
    await disconnectTronWallet();
    setAccountTelemetry(null);
    setShowQrPanel(false);
    setCreatedKeypair(null);
    setRevealPrivateKey(false);
    addToast('info', 'TRON Wallet Disconnected', 'TronLink session unbound from this profile.');
  };

  const handleLookupCustomTrc20 = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customTrc20Input.trim();
    if (!isValidTronAddress(clean)) {
      addToast('error', 'Invalid TRC-20 Contract', 'Enter a valid T... TRC-20 contract address.');
      return;
    }
    loadTronData(activeAddress, activeNetwork, clean);
  };

  const handleGenerateTronAddress = async (mode: 'random' | 'deterministic', autoBind = false) => {
    try {
      const seed = user?.uid || user?.email || user?.walletAddress || 'worlcore_trader';
      const generated =
        mode === 'deterministic'
          ? deriveDeterministicTronAddress(seed)
          : generateTronBase58Address();
      setGeneratedAddress(generated);
      setWatchAddressInput(generated.address);

      if (autoBind) {
        setConnecting(true);
        try {
          await connectTronWallet(generated.address, activeNetwork);
          setShowGeneratorDrawer(false);
          addToast(
            'success',
            'TRON Address Created & Linked',
            `${formatShortTronAddress(generated.address)} bound to your profile on ${TRON_NETWORKS[activeNetwork].name}.`
          );
        } finally {
          setConnecting(false);
        }
      } else {
        addToast(
          'success',
          mode === 'deterministic' ? 'Profile TRON Address Derived' : 'New TRON Address Generated',
          `${formatShortTronAddress(generated.address)} passed double-SHA256 Base58Check validation.`
        );
      }
    } catch (err: any) {
      addToast('error', 'TRON Address Generation Error', err?.message || 'Could not generate TRON address.');
    }
  };

  const handleCreateKeypairAccount = () => {
    try {
      const account = createTronAccount();
      setRevealPrivateKey(false);
      setCreatedKeypair(account);
      setConverterInput(account.address.base58);
      setWatchAddressInput(account.address.base58);
      addToast(
        'success',
        'TRON Keypair Created Locally',
        `${formatShortTronAddress(account.address.base58)} generated in browser memory only (keys never leave your device).`
      );
    } catch (err: any) {
      addToast('error', 'Keypair Generation Failed', err?.message || 'Could not create secp256k1 TRON account.');
    }
  };

  const handleWipeKeypair = () => {
    setCreatedKeypair(null);
    setRevealPrivateKey(false);
    addToast('info', 'Keypair Wiped', 'Ephemeral private and public keys cleared from memory.');
  };

  const handleDownloadKeypairJson = () => {
    if (!createdKeypair) return;
    const payload = {
      address: createdKeypair.address,
      publicKey: createdKeypair.publicKey,
      privateKey: createdKeypair.privateKey,
      createdAt: createdKeypair.createdAt,
      warning: 'Self-custody backup generated locally in-browser. Never share your privateKey.',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tron-account-${createdKeypair.address.base58.slice(0, 8)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast('success', 'JSON Keypair Exported', 'Saved local keypair backup JSON file.');
  };

  const bandwidthPct =
    accountTelemetry && accountTelemetry.bandwidthLimit > 0
      ? Math.min(100, Math.round(((accountTelemetry.bandwidthLimit - accountTelemetry.bandwidthUsed) / accountTelemetry.bandwidthLimit) * 100))
      : 100;
  const energyRemaining =
    accountTelemetry ? Math.max(0, accountTelemetry.energyLimit - accountTelemetry.energyUsed) : 0;
  const energyPct =
    accountTelemetry && accountTelemetry.energyLimit > 0
      ? Math.min(100, Math.round((energyRemaining / accountTelemetry.energyLimit) * 100))
      : 0;

  return (
    <div className="bg-[#090D14] border border-rose-500/30 rounded-2xl p-5 sm:p-6 shadow-xl space-y-5 font-mono text-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1A2234] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600/30 via-rose-500/15 to-[#0D121D] border border-rose-500/50 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 32 32" className="w-5 h-5 text-rose-400" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="5,6 27,10 15,27" strokeLinejoin="round" />
              <polyline points="5,6 17,15 27,10" strokeLinejoin="round" />
              <line x1="17" y1="15" x2="15" y2="27" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-brand text-base sm:text-lg font-bold text-white">
                TronLink Connector Wallet
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                TRON • TVM
              </span>
            </div>
            <p className="text-[11px] text-gray-400 font-sans mt-0.5">
              Non-custodial TronLink extension connector &amp; read-only TRC-20 / Energy telemetry
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1.5 ${
              provider.installed
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                provider.installed ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            {provider.installed ? 'TronLink Detected' : 'Extension Not Detected'}
          </span>

          {onOpenFullPage && variant === 'compact' && (
            <button
              type="button"
              onClick={onOpenFullPage}
              className="px-3 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-rose-500/40 text-rose-300 rounded-lg flex items-center gap-1 transition-colors"
            >
              <span>Full TRON Wallet</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Network Switcher Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0D121D] border border-[#1A2234] rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['mainnet', 'shasta', 'nile'] as TronNetworkId[]).map((netId) => {
            const cfg = TRON_NETWORKS[netId];
            const active = activeNetwork === netId;
            return (
              <button
                key={netId}
                type="button"
                onClick={() => handleSwitchNetwork(netId)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  active
                    ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                    : 'bg-[#090D14] text-gray-400 hover:text-white border border-[#1A2234]'
                }`}
              >
                {cfg.shortName}
              </button>
            );
          })}
          {networkConfig.faucetUrl && (
            <a
              href={networkConfig.faucetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 text-[11px] text-sky-400 hover:underline flex items-center gap-1"
            >
              <span>Testnet Faucet</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
          <span className={networkTelemetry?.online ? 'text-emerald-400' : 'text-amber-400'}>
            {networkTelemetry?.online && networkTelemetry?.blockNumber
              ? `Block #${networkTelemetry.blockNumber.toLocaleString()}`
              : 'TRON RPC Standby'}
          </span>
          {lastSyncedAt && (
            <span className="text-gray-500 tabular-nums hidden sm:inline">
              · {lastSyncedAt}
            </span>
          )}
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors whitespace-nowrap ${
              autoSync
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#141C2C] border-[#1A2234] text-gray-400 hover:text-white'
            }`}
            title="Toggle automatic 15-second TRON balance refresh"
          >
            {autoSync ? 'Live 15s' : 'Paused'}
          </button>
          <button
            type="button"
            onClick={() => loadTronData(activeAddress, activeNetwork, customTrc20Input.trim() || undefined)}
            disabled={loadingAccount}
            className="p-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] rounded-lg text-gray-300"
            title="Refresh TRON Telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-rose-400 ${loadingAccount ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Connected State vs Disconnected State */}
      {activeAddress ? (
        <div className="space-y-5">
          {/* Connected Address Card */}
          <div className="p-4 bg-[#0D121D] border border-rose-500/35 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] uppercase tracking-wider text-gray-400">
                    Connected TRON Address ({tronAccount?.mode === 'tronlink' ? 'TronLink Extension' : 'Watch-Only'})
                  </span>
                  {tronAccount?.signature && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      Signed Verified
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-white break-all">{activeAddress}</div>
                {(activeHexAddress || activeAddressInfo?.checksumHex) && (
                  <div className="text-[10px] text-gray-500 break-all flex flex-wrap gap-x-3 gap-y-0.5">
                    {activeHexAddress && <span>Hex (TVM): {activeHexAddress}</span>}
                    {activeAddressInfo?.checksumHex && <span>Checksum: 0x{activeAddressInfo.checksumHex}</span>}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy('TRON Address', activeAddress)}
                  className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-lg flex items-center gap-1.5"
                >
                  {copiedField === 'TRON Address' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  <span>{copiedField === 'TRON Address' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrPanel((v) => !v)}
                  className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-lg flex items-center gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{showQrPanel ? 'Hide QR' : 'Receive QR'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGeneratorDrawer((v) => !v)}
                  className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-rose-500/35 text-rose-300 rounded-lg flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{showGeneratorDrawer ? 'Hide Generator' : 'Make New T...'}</span>
                </button>
                <a
                  href={getTronExplorerAddressUrl(activeAddress, activeNetwork)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-sky-500/30 text-sky-300 rounded-lg flex items-center gap-1.5"
                >
                  <span>TronScan</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {provider.installed && !tronAccount?.signature && (
                  <button
                    type="button"
                    onClick={handleVerifySignature}
                    disabled={verifyingSig}
                    className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {verifyingSig ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    <span>Verify Ownership</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 rounded-lg flex items-center gap-1.5"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              </div>
            </div>

            {showGeneratorDrawer && (
              <div className="pt-3 border-t border-[#1A2234] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                      <span>Make a Valid TRON Base58Check Address</span>
                    </div>
                    <p className="text-[11px] text-gray-400 font-sans">
                      Generate a new 34-character <code className="text-rose-300">T...</code> watch/demo address (no private key created or stored).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateTronAddress('random', false)}
                      className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold rounded-lg flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Random T...</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateTronAddress('deterministic', false)}
                      className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#D4AF37]/40 text-[#D4AF37] font-bold rounded-lg flex items-center gap-1.5"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>Derive Account T...</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateKeypairAccount}
                      className="px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold rounded-lg flex items-center gap-1.5"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>Create Full Account (createAccount)</span>
                    </button>
                  </div>
                </div>

                {generatedAddress && (
                  <div className="p-3 bg-[#07090E] border border-rose-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-bold">
                          {generatedAddress.source === 'deterministic' ? 'Deterministic Account ID' : 'Fresh Random Base58Check'}
                        </span>
                        <span className="text-[10px] text-emerald-400">Checksum: 0x{generatedAddress.checksum}</span>
                      </div>
                      <div className="text-xs font-bold text-white break-all">{generatedAddress.address}</div>
                      <div className="text-[10px] text-gray-500 break-all">Hex: {generatedAddress.hexAddress}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy('Generated TRON Address', generatedAddress.address)}
                        className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-lg flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5 text-rose-400" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBindWatchAddress(undefined, generatedAddress.address)}
                        disabled={connecting}
                        className="px-3 py-1.5 bg-gradient-to-r from-rose-600 to-rose-500 text-white font-bold rounded-lg disabled:opacity-50"
                      >
                        Switch &amp; Bind
                      </button>
                    </div>
                  </div>
                )}

                {createdKeypair && (
                  <div className="p-3.5 bg-[#07090E] border border-cyan-500/40 rounded-xl space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold">
                          Ephemeral Local Keypair (secp256k1 + Keccak-256)
                        </span>
                        <span className="text-[10px] text-amber-400">
                          Stored in browser RAM only — never saved to server or database
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDownloadKeypairJson}
                          className="px-2.5 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-sky-300 rounded-lg flex items-center gap-1 text-[10px]"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleWipeKeypair}
                          className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 rounded-lg flex items-center gap-1 text-[10px]"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Wipe</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
                      <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-gray-400">
                          <span>address.base58</span>
                          <button type="button" onClick={() => handleCopy('address.base58', createdKeypair.address.base58)} className="text-cyan-400 hover:underline">Copy</button>
                        </div>
                        <div className="font-bold text-white break-all">{createdKeypair.address.base58}</div>
                      </div>
                      <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-gray-400">
                          <span>address.hex</span>
                          <button type="button" onClick={() => handleCopy('address.hex', createdKeypair.address.hex)} className="text-cyan-400 hover:underline">Copy</button>
                        </div>
                        <div className="font-bold text-cyan-300 break-all">{createdKeypair.address.hex}</div>
                      </div>
                      <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-gray-400">
                          <span>publicKey (130-char hex)</span>
                          <button type="button" onClick={() => handleCopy('publicKey', createdKeypair.publicKey)} className="text-sky-400 hover:underline">Copy</button>
                        </div>
                        <div className="text-gray-300 break-all text-[10px]">{createdKeypair.publicKey}</div>
                      </div>
                      <div className="p-2.5 bg-[#0D121D] border border-amber-500/30 rounded-lg space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-amber-300">
                          <span>privateKey (64-char hex)</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setRevealPrivateKey((v) => !v)}
                              className="text-amber-300 hover:underline flex items-center gap-1"
                            >
                              {revealPrivateKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              <span>{revealPrivateKey ? 'Hide' : 'Reveal'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy('Private Key', createdKeypair.privateKey)}
                              className="text-rose-300 hover:underline"
                            >
                              Copy
                            </button>
                          </div>
                        </div>
                        <div className="font-bold text-amber-200 break-all text-[10px]">
                          {revealPrivateKey ? createdKeypair.privateKey : maskTronHexSecret(createdKeypair.privateKey)}
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleBindWatchAddress(undefined, createdKeypair.address.base58)}
                        disabled={connecting}
                        className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-600 to-sky-500 text-white font-bold rounded-lg disabled:opacity-50"
                      >
                        Bind Public Address to Profile
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {showQrPanel && receiveQrUrl && (
              <div className="pt-3 border-t border-[#1A2234] flex flex-col sm:flex-row items-center gap-4">
                <div className="p-2 bg-white rounded-xl shrink-0">
                  <img src={receiveQrUrl} alt="TRON Receive QR Code" className="w-32 h-32" />
                </div>
                <div className="space-y-2 text-[11px] text-gray-300">
                  <div className="font-bold text-white">TRON Receive Address QR ({networkConfig.name})</div>
                  <p className="text-gray-400 font-sans leading-relaxed">
                    Scan with TronLink Mobile or any TRON-compatible wallet to view or receive TRX and TRC-20 assets on {networkConfig.name}.
                  </p>
                  <a
                    href={receiveQrUrl}
                    download={`tron_${activeAddress.slice(0, 8)}_qr.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-white rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Download QR PNG</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Native TRX + Staked TRX + Resources Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 bg-[#0D121D] border border-rose-500/30 rounded-xl space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase text-gray-400 block">Available TRX</span>
                {lastTrxDelta !== null && (
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      lastTrxDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {lastTrxDelta > 0 ? '+' : ''}
                    {lastTrxDelta.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                  </span>
                )}
              </div>
              <span className="text-lg font-bold text-white tabular-nums block">
                {loadingAccount && !accountTelemetry ? '...' : `${Number(accountTelemetry?.trxBalance || 0).toLocaleString(undefined, { maximumFractionDigits: 4 })} TRX`}
              </span>
              <span className="text-[10px] text-gray-400 block">
                ≈ ${(Number(accountTelemetry?.trxBalance || 0) * trxPriceUsd).toLocaleString(undefined, { maximumFractionDigits: 2 })} USD
              </span>
            </div>

            <div className="p-3.5 bg-[#0D121D] border border-[#1A2234] rounded-xl space-y-1">
              <span className="text-[10px] uppercase text-gray-400 block">Staked TRX (Stake 2.0)</span>
              <span className="text-lg font-bold text-[#D4AF37] tabular-nums block">
                {loadingAccount && !accountTelemetry ? '...' : `${Number(accountTelemetry?.stakedTrx || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} TRX`}
              </span>
              <span className="text-[10px] text-gray-400 block">
                {accountTelemetry?.activated ? 'Account Activated' : 'Unactivated (0 TXs)'}
              </span>
            </div>

            <div className="p-3.5 bg-[#0D121D] border border-[#1A2234] rounded-xl space-y-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase text-gray-400">
                <span className="flex items-center gap-1">
                  <Activity className="w-3 h-3 text-cyan-400" />
                  Bandwidth
                </span>
                <span className="text-cyan-300 font-bold">{bandwidthPct}% free</span>
              </div>
              <div className="text-sm font-bold text-white tabular-nums">
                {accountTelemetry
                  ? `${Math.max(0, accountTelemetry.bandwidthLimit - accountTelemetry.bandwidthUsed).toLocaleString()} / ${accountTelemetry.bandwidthLimit.toLocaleString()}`
                  : '—'}
              </div>
              <div className="w-full h-1.5 bg-[#141C2C] rounded-full overflow-hidden">
                <div className="h-full bg-cyan-400 rounded-full transition-all" style={{ width: `${bandwidthPct}%` }} />
              </div>
            </div>

            <div className="p-3.5 bg-[#0D121D] border border-[#1A2234] rounded-xl space-y-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase text-gray-400">
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-400" />
                  Energy
                </span>
                <span className="text-amber-300 font-bold">{energyPct}% free</span>
              </div>
              <div className="text-sm font-bold text-white tabular-nums">
                {accountTelemetry
                  ? `${energyRemaining.toLocaleString()} / ${accountTelemetry.energyLimit.toLocaleString()}`
                  : '—'}
              </div>
              <div className="w-full h-1.5 bg-[#141C2C] rounded-full overflow-hidden">
                <div className="h-full bg-amber-400 rounded-full transition-all" style={{ width: `${energyPct}%` }} />
              </div>
            </div>
          </div>

          {/* Full Variant Sections: TRC-20 Balances & Recent Transactions */}
          {variant === 'full' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* TRC-20 Holdings + Custom TRC-20 Reader */}
              <div className="lg:col-span-5 bg-[#0D121D] border border-[#1A2234] rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-brand text-sm font-bold text-white flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-rose-400" />
                    <span>TRC-20 Token Balances</span>
                  </h4>
                  <span className="text-[10px] text-gray-400">triggerconstantcontract</span>
                </div>

                <form onSubmit={handleLookupCustomTrc20} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Custom TRC-20 contract (T...)"
                    value={customTrc20Input}
                    onChange={(e) => setCustomTrc20Input(e.target.value)}
                    className="flex-1 min-w-0 bg-[#07090E] border border-[#1A2234] focus:border-rose-400 rounded-lg px-3 py-1.5 text-[11px] text-white placeholder-gray-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loadingAccount}
                    className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 rounded-lg flex items-center gap-1 shrink-0"
                  >
                    <SearchCheck className="w-3.5 h-3.5" />
                    <span>Query</span>
                  </button>
                </form>

                <div className="space-y-2">
                  {(accountTelemetry?.trc20Balances || []).map((tok) => (
                    <div
                      key={tok.contractAddress}
                      className="p-3 bg-[#07090E] border border-[#1A2234] rounded-xl flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <span>{tok.symbol}</span>
                          <span className="text-[10px] text-gray-500 font-normal truncate">{tok.name}</span>
                        </div>
                        <a
                          href={getTronExplorerContractUrl(tok.contractAddress, activeNetwork)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{formatShortTronAddress(tok.contractAddress)}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-emerald-400 tabular-nums">
                          {Number(tok.balanceFormatted).toLocaleString(undefined, { maximumFractionDigits: 4 })} {tok.symbol}
                        </div>
                      </div>
                    </div>
                  ))}
                  {(!accountTelemetry || accountTelemetry.trc20Balances.length === 0) && (
                    <div className="text-center py-4 text-gray-500">
                      {loadingAccount ? 'Querying TRC-20 contracts...' : 'No TRC-20 balances loaded yet.'}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent On-Chain TRON Transactions */}
              <div className="lg:col-span-7 bg-[#0D121D] border border-[#1A2234] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-brand text-sm font-bold text-white">
                    Recent On-Chain TRON Transactions
                  </h4>
                  <a
                    href={getTronExplorerAddressUrl(activeAddress, activeNetwork)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-sky-400 hover:underline flex items-center gap-1"
                  >
                    <span>Full History on TronScan</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {accountTelemetry?.recentTransactions && accountTelemetry.recentTransactions.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="text-gray-400 border-b border-[#1A2234]">
                          <th className="py-2 pr-3">Tx Hash</th>
                          <th className="py-2 pr-3">Contract Type</th>
                          <th className="py-2 pr-3">Amount</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#141C2C]">
                        {accountTelemetry.recentTransactions.map((tx) => (
                          <tr key={tx.txId} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pr-3">
                              <a
                                href={getTronExplorerTxUrl(tx.txId, activeNetwork)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-400 hover:underline inline-flex items-center gap-1"
                              >
                                <span>{tx.txId.slice(0, 8)}...{tx.txId.slice(-6)}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </td>
                            <td className="py-2.5 pr-3 text-gray-200">{tx.type}</td>
                            <td className="py-2.5 pr-3 text-[#D4AF37] tabular-nums">
                              {tx.amountTrx ? `${tx.amountTrx} TRX` : 'Contract Call'}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  tx.status === 'FAILED'
                                    ? 'bg-rose-500/15 text-rose-400'
                                    : 'bg-emerald-500/15 text-emerald-400'
                                }`}
                              >
                                {tx.status}
                              </span>
                            </td>
                            <td className="py-2.5 text-right text-gray-400 whitespace-nowrap">
                              {new Date(tx.timestamp).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 bg-[#07090E] border border-[#1A2234] rounded-xl text-center text-gray-400 space-y-2">
                    <p>
                      {loadingAccount
                        ? 'Fetching TRON ledger history...'
                        : 'No recent transactions returned for this address on the selected TRON network.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Disconnected State: Connect TronLink OR Bind Watch-Only T... Address */
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Option 1: Browser TronLink Extension */}
            <div className="p-4 bg-[#0D121D] border border-rose-500/35 rounded-xl flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-brand text-sm font-bold text-white">1. TronLink Browser Extension</span>
                  <span className="text-[10px] text-rose-300 font-bold">tron_requestAccounts</span>
                </div>
                <p className="text-[11px] text-gray-400 font-sans leading-relaxed">
                  Connect directly with your TronLink Chrome/Brave wallet to sync your active Base58 address, network, and read-only TRX &amp; TRC-20 balances.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleConnectTronLink}
                  disabled={connecting}
                  className="flex-1 py-2.5 px-4 bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white font-bold rounded-xl shadow-lg shadow-rose-500/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                >
                  {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                  <span>{connecting ? 'Requesting TronLink...' : 'Connect TronLink'}</span>
                </button>
                {!provider.installed && (
                  <a
                    href={TRONLINK_INSTALL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-xl flex items-center gap-1"
                  >
                    <span>Install</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>

            {/* Option 2: Watch-Only TRON Base58 Address */}
            <form
              onSubmit={(e) => handleBindWatchAddress(e)}
              className="p-4 bg-[#0D121D] border border-[#1A2234] rounded-xl flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-brand text-sm font-bold text-white">2. Watch-Only TRON Address</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleBindWatchAddress(undefined, SAMPLE_TRON_WATCH_ADDRESSES[activeNetwork].address)
                    }
                    className="text-[10px] text-sky-400 hover:underline"
                  >
                    Load {networkConfig.shortName} Sample
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 font-sans leading-relaxed">
                  Paste any valid TRON Base58Check (<code className="text-rose-300">T...</code>) or TVM Hex (<code className="text-rose-300">41...</code>) address to inspect TRX, TRC-20, Bandwidth, and Energy.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="T... or 41... TRON hex address"
                  value={watchAddressInput}
                  onChange={(e) => setWatchAddressInput(e.target.value)}
                  className="flex-1 min-w-0 bg-[#07090E] border border-[#1A2234] focus:border-rose-400 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={connecting}
                  className="px-4 py-2 bg-[#141C2C] hover:bg-[#1E283D] border border-rose-500/40 text-rose-200 font-bold rounded-xl flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Bind</span>
                </button>
              </div>
            </form>
          </div>

          {/* Option 3: Make / Generate a Valid TRON Base58Check Address */}
          <div className="p-4 bg-[#0D121D] border border-rose-500/25 rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-rose-400" />
                  <span className="font-brand text-sm font-bold text-white">3. Make a TRON Address (Base58Check)</span>
                </div>
                <p className="text-[11px] text-gray-400 font-sans">
                  Generate a checksum-verified <code className="text-rose-300">T...</code> TRON address or derive a consistent watch address from your WORLCORE account (no private keys generated or stored).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleGenerateTronAddress('random', false)}
                  className="px-3.5 py-2 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold rounded-xl flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate TRON Address</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateTronAddress('deterministic', true)}
                  disabled={connecting}
                  className="px-3.5 py-2 bg-[#141C2C] hover:bg-[#1E283D] border border-[#D4AF37]/40 text-[#D4AF37] font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Fingerprint className="w-3.5 h-3.5" />
                  <span>Derive &amp; Bind Mine</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateKeypairAccount}
                  className="px-3.5 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-bold rounded-xl flex items-center gap-1.5"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>Create Full Account (createAccount)</span>
                </button>
              </div>
            </div>

            {generatedAddress && (
              <div className="p-3 bg-[#07090E] border border-rose-500/35 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
                      Valid TRON Base58Check (0x41)
                    </span>
                    <span className="text-[10px] text-gray-400">
                      Checksum: <code className="text-gray-200">0x{generatedAddress.checksum}</code>
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white break-all">{generatedAddress.address}</div>
                  <div className="text-[10px] text-gray-500 break-all">TVM Hex: {generatedAddress.hexAddress}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy('Generated TRON Address', generatedAddress.address)}
                    className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-lg flex items-center gap-1.5"
                  >
                    {copiedField === 'Generated TRON Address' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-rose-400" />
                    )}
                    <span>{copiedField === 'Generated TRON Address' ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBindWatchAddress(undefined, generatedAddress.address)}
                    disabled={connecting}
                    className="px-3.5 py-1.5 bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white font-bold rounded-lg disabled:opacity-50"
                  >
                    Bind to Profile
                  </button>
                </div>
              </div>
            )}

            {createdKeypair && (
              <div className="p-3.5 bg-[#07090E] border border-cyan-500/40 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold">
                      tronWeb.createAccount() Local Keypair
                    </span>
                    <span className="text-[10px] text-amber-400">
                      Browser RAM only — never uploaded to server or Firestore
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleDownloadKeypairJson}
                      className="px-2.5 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-sky-300 rounded-lg flex items-center gap-1 text-[10px]"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleWipeKeypair}
                      className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 rounded-lg flex items-center gap-1 text-[10px]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Wipe from Memory</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px]">
                  <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span>address.base58</span>
                      <button type="button" onClick={() => handleCopy('address.base58', createdKeypair.address.base58)} className="text-cyan-400 hover:underline">Copy</button>
                    </div>
                    <div className="font-bold text-white break-all">{createdKeypair.address.base58}</div>
                  </div>
                  <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span>address.hex</span>
                      <button type="button" onClick={() => handleCopy('address.hex', createdKeypair.address.hex)} className="text-cyan-400 hover:underline">Copy</button>
                    </div>
                    <div className="font-bold text-cyan-300 break-all">{createdKeypair.address.hex}</div>
                  </div>
                  <div className="p-2.5 bg-[#0D121D] border border-[#1A2234] rounded-lg space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span>publicKey (130-char hex)</span>
                      <button type="button" onClick={() => handleCopy('publicKey', createdKeypair.publicKey)} className="text-sky-400 hover:underline">Copy</button>
                    </div>
                    <div className="text-gray-300 break-all text-[10px]">{createdKeypair.publicKey}</div>
                  </div>
                  <div className="p-2.5 bg-[#0D121D] border border-amber-500/30 rounded-lg space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-amber-300">
                      <span>privateKey (64-char hex)</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRevealPrivateKey((v) => !v)}
                          className="text-amber-300 hover:underline flex items-center gap-1"
                        >
                          {revealPrivateKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          <span>{revealPrivateKey ? 'Hide' : 'Reveal'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy('Private Key', createdKeypair.privateKey)}
                          className="text-rose-300 hover:underline"
                        >
                          Copy
                        </button>
                      </div>
                    </div>
                    <div className="font-bold text-amber-200 break-all text-[10px]">
                      {revealPrivateKey ? createdKeypair.privateKey : maskTronHexSecret(createdKeypair.privateKey)}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleBindWatchAddress(undefined, createdKeypair.address.base58)}
                    disabled={connecting}
                    className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-600 to-sky-500 hover:from-cyan-500 hover:to-sky-400 text-white font-bold rounded-lg disabled:opacity-50"
                  >
                    Bind Public Address to Profile
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bidirectional Base58 <-> Hex Address Converter (toHex / fromHex) */}
      {variant === 'full' && (
        <div className="p-4 bg-[#0D121D] border border-[#1A2234] rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
              <h4 className="font-brand text-sm font-bold text-white">
                TRON Address Converter (<code className="text-cyan-300">toHex</code> / <code className="text-cyan-300">fromHex</code>)
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <button
                type="button"
                onClick={() => setConverterInput('TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL')}
                className="px-2 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-sky-300 rounded"
              >
                Sample Base58 (T...)
              </button>
              <button
                type="button"
                onClick={() => setConverterInput('418840E6C55B9ADA326D211D818C34A994AECED808')}
                className="px-2 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-cyan-300 rounded"
              >
                Sample Hex (41...)
              </button>
              {activeAddress && (
                <button
                  type="button"
                  onClick={() => setConverterInput(activeAddress)}
                  className="px-2 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-rose-500/30 text-rose-300 rounded"
                >
                  Use Active
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            value={converterInput}
            onChange={(e) => setConverterInput(e.target.value)}
            placeholder="Paste T... Base58 address or 41... / 0x... hex address"
            className="w-full bg-[#07090E] border border-[#1A2234] focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-600 focus:outline-none"
          />

          {convertedResult ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
              <div className="p-3 bg-[#07090E] border border-[#1A2234] rounded-xl space-y-1">
                <div className="flex items-center justify-between text-[10px] text-gray-400 uppercase">
                  <span>Base58Check (fromHex)</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('Base58 Address', convertedResult.base58)}
                    className="text-sky-400 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <div className="font-bold text-white break-all">{convertedResult.base58}</div>
              </div>

              <div className="p-3 bg-[#07090E] border border-[#1A2234] rounded-xl space-y-1">
                <div className="flex items-center justify-between text-[10px] text-gray-400 uppercase">
                  <span>TVM Hex (toHex)</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('TVM Hex Address', convertedResult.hexUpper)}
                    className="text-cyan-400 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <div className="font-bold text-cyan-300 break-all">{convertedResult.hexUpper}</div>
              </div>

              <div className="p-3 bg-[#07090E] border border-[#1A2234] rounded-xl space-y-1">
                <div className="flex items-center justify-between text-[10px] text-gray-400 uppercase">
                  <span>20-Byte EVM Format</span>
                  <button
                    type="button"
                    onClick={() => handleBindWatchAddress(undefined, convertedResult.base58)}
                    className="text-rose-400 hover:underline font-bold"
                  >
                    Bind &amp; Inspect
                  </button>
                </div>
                <div className="font-bold text-[#D4AF37] break-all">{convertedResult.evmHex}</div>
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-amber-400">
              Enter a valid 34-character TRON <code className="text-white">T...</code> address or 42-character <code className="text-white">41...</code> TVM hex string.
            </div>
          )}
        </div>
      )}

      {/* Security & Non-Custodial Guard Banner */}
      <div className="p-3 bg-[#0D1422] border border-sky-500/25 rounded-xl flex items-start gap-2.5 text-[11px] text-gray-300 font-sans">
        <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-sky-300">Non-Custodial Client-Side Architecture:</strong> TronLink keys and ephemeral <code className="text-sky-300">createAccount</code> private keys stay strictly in browser RAM and are never stored in Firestore, localStorage, or sent to any server. Live TRX/TRC-20 queries run read-only against TRON FullNode APIs; real on-chain transfers and automated deployments remain disabled.
        </p>
      </div>
    </div>
  );
};
