import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileCode2,
  Loader2,
  Network,
  QrCode,
  RotateCcw,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  CORETOKEN_COMPILER_METADATA,
  CORETOKEN_SPEC,
  SAMPLE_VERIFIED_SEPOLIA_ERC20,
  SepoliaChainTelemetry,
  SepoliaContractVerification,
  addCoreTokenToMetaMask,
  buildSepoliaEip681Uri,
  encodeConstructorAddressArg,
  formatShortAddress,
  getBrowserWalletChainId,
  isValidEip55Checksum,
  isValidEthereumAddress,
  resetActiveSepoliaContractAddress,
  setActiveSepoliaContractAddress,
  switchToSepoliaNetwork,
  verifySepoliaErc20Contract,
} from '../config/coreTokenContract.ts';
import { useTrading } from '../context/TradingContext.tsx';
import { fetchWithRetry } from '../utils/fetchWithRetry.ts';

interface SepoliaContractToolsProps {
  activeContractAddress: string;
  walletAddress: string;
  telemetry: SepoliaChainTelemetry | null;
  onContractAddressChange: (nextAddress: string) => void;
  variant?: 'compact' | 'full';
}

export const SepoliaContractTools: React.FC<SepoliaContractToolsProps> = ({
  activeContractAddress,
  walletAddress,
  telemetry,
  onContractAddressChange,
  variant = 'full',
}) => {
  const { addToast } = useTrading();

  const [candidateAddress, setCandidateAddress] = useState<string>(activeContractAddress);
  const [treasuryInput, setTreasuryInput] = useState<string>(CORETOKEN_SPEC.treasuryAddress);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [verification, setVerification] = useState<SepoliaContractVerification | null>(null);
  const [browserChainId, setBrowserChainId] = useState<number | null>(null);
  const [switchingChain, setSwitchingChain] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingFlattened, setDownloadingFlattened] = useState<boolean>(false);

  // Open-standard Ethereum Sepolia EIP-681 QR builder
  const [qrAmountCt, setQrAmountCt] = useState<string>('100');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setCandidateAddress(activeContractAddress);
  }, [activeContractAddress]);

  useEffect(() => {
    let mounted = true;
    getBrowserWalletChainId().then((id) => {
      if (mounted) setBrowserChainId(id);
    });

    const eth = typeof window !== 'undefined' ? (window as any).ethereum : null;
    if (eth && typeof eth.on === 'function') {
      const handleChainChanged = (hexId: string) => {
        const parsed = typeof hexId === 'string' ? parseInt(hexId, 16) : null;
        setBrowserChainId(parsed);
      };
      eth.on('chainChanged', handleChainChanged);
      return () => {
        mounted = false;
        if (typeof eth.removeListener === 'function') {
          eth.removeListener('chainChanged', handleChainChanged);
        }
      };
    }
    return () => {
      mounted = false;
    };
  }, []);

  const eip681Uri = buildSepoliaEip681Uri(
    walletAddress || CORETOKEN_SPEC.treasuryAddress,
    qrAmountCt,
    activeContractAddress
  );

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(eip681Uri, {
      width: 200,
      margin: 2,
      color: { dark: '#07090E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [eip681Uri]);

  const handleCopy = (key: string, label: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    addToast('info', 'Copied', `${label} copied to clipboard.`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const runVerification = async (targetAddress: string) => {
    setVerifying(true);
    try {
      const treasuryCandidate = isValidEthereumAddress(treasuryInput)
        ? treasuryInput.trim()
        : CORETOKEN_SPEC.treasuryAddress;
      const result = await verifySepoliaErc20Contract(targetAddress, treasuryCandidate);
      setVerification(result);
      if (result.hasBytecode) {
        addToast(
          'success',
          result.specChecks.isExactCoreTokenMatch
            ? 'CoreToken Contract Verified'
            : 'Live Sepolia Contract Verified',
          `${result.name || 'ERC-20'} (${result.symbol || 'TOKEN'}) verified with ${result.bytecodeBytes.toLocaleString()} bytes on Sepolia.`
        );
      } else {
        addToast(
          'info',
          'Sepolia Inspection Complete',
          result.error || 'No deployed bytecode found at that Sepolia address yet.'
        );
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyOnSepolia = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runVerification(candidateAddress);
  };

  const handleTestPreset = async (address: string) => {
    setCandidateAddress(address);
    await runVerification(address);
  };

  const handleBindContract = async () => {
    const clean = candidateAddress.trim();
    if (!isValidEthereumAddress(clean)) {
      addToast('error', 'Invalid Address', 'Enter a valid 0x Ethereum Sepolia contract address.');
      return;
    }
    setVerifying(true);
    try {
      const treasuryCandidate = isValidEthereumAddress(treasuryInput)
        ? treasuryInput.trim()
        : CORETOKEN_SPEC.treasuryAddress;
      const result = await verifySepoliaErc20Contract(clean, treasuryCandidate);
      setVerification(result);
      if (!result.hasBytecode) {
        addToast(
          'error',
          'Contract Not Deployed on Sepolia',
          'Only addresses with live smart contract bytecode on Ethereum Sepolia (Chain ID 11155111) can be bound.'
        );
        return;
      }
      const bound = setActiveSepoliaContractAddress(clean);
      onContractAddressChange(bound);
      addToast(
        'success',
        'Real Sepolia Contract Bound',
        `CoreToken dashboard is now reading live Sepolia state from ${formatShortAddress(bound)}.`
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleResetDefault = () => {
    const def = resetActiveSepoliaContractAddress();
    setCandidateAddress(def);
    setVerification(null);
    onContractAddressChange(def);
    addToast('info', 'Contract Reset', 'Restored default CoreToken staged Sepolia address.');
  };

  const handleSwitchSepolia = async () => {
    setSwitchingChain(true);
    try {
      const res = await switchToSepoliaNetwork();
      addToast(res.switched ? 'success' : 'info', 'Ethereum Sepolia', res.message);
      const id = await getBrowserWalletChainId();
      setBrowserChainId(id);
    } catch (err: any) {
      addToast('error', 'Network Switch Failed', err?.message || 'Wallet rejected network switch.');
    } finally {
      setSwitchingChain(false);
    }
  };

  const handleWatchToken = async () => {
    try {
      const symbol = telemetry?.onChainSymbol || CORETOKEN_SPEC.symbol;
      const decimals = telemetry?.onChainDecimals ?? CORETOKEN_SPEC.decimals;
      const res = await addCoreTokenToMetaMask(activeContractAddress, symbol, decimals);
      addToast(res.added ? 'success' : 'info', 'MetaMask ERC-20 Watch', res.message);
    } catch (err: any) {
      addToast('error', 'MetaMask Import Error', err?.message || 'Unable to add token to MetaMask.');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `sepolia_ct_eip681_qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadFlattenedSource = async () => {
    setDownloadingFlattened(true);
    try {
      const res = await fetchWithRetry('/api/token/coretoken/flattened', { timeoutMs: 7000 }, 1);
      if (!res.ok) throw new Error('Could not fetch flattened CoreToken source.');
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'CoreToken_flattened.sol';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      addToast('success', 'Flattened Source Saved', 'Downloaded CoreToken_flattened.sol for Etherscan/Sourcify verification.');
    } catch (err: any) {
      addToast('error', 'Download Failed', err?.message || 'Unable to download CoreToken_flattened.sol.');
    } finally {
      setDownloadingFlattened(false);
    }
  };

  const handleCopyFlattenedSource = async () => {
    setDownloadingFlattened(true);
    try {
      const res = await fetchWithRetry('/api/token/coretoken/flattened', { timeoutMs: 7000 }, 1);
      if (!res.ok) throw new Error('Could not fetch flattened CoreToken source.');
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      setCopiedKey('flattened');
      addToast('info', 'Copied', 'CoreToken_flattened.sol copied to clipboard.');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch (err: any) {
      addToast('error', 'Copy Failed', err?.message || 'Unable to copy CoreToken_flattened.sol.');
    } finally {
      setDownloadingFlattened(false);
    }
  };

  const isCustomBound =
    activeContractAddress.toLowerCase() !== CORETOKEN_SPEC.contractAddress.toLowerCase();
  const isWalletOnSepolia = browserChainId === CORETOKEN_SPEC.chain.chainId;
  const encodedTreasuryArg = encodeConstructorAddressArg(treasuryInput);
  const treasuryChecksumValid = isValidEip55Checksum(treasuryInput);

  if (variant === 'compact') {
    return (
      <div className="p-4 bg-[#0D121D] border border-[#1A2234] rounded-xl space-y-3 font-mono text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-sky-400" />
            <span className="font-bold text-white">Ethereum Sepolia Direct Bridge (Chain 11155111)</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
              isWalletOnSepolia
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
          >
            {browserChainId === null
              ? 'NO WALLET DETECTED'
              : isWalletOnSepolia
              ? 'METAMASK ON SEPOLIA'
              : `CHAIN ${browserChainId} ACTIVE`}
          </span>
        </div>

        <p className="text-[11px] text-gray-400 leading-relaxed font-sans">
          Direct EIP-1193 MetaMask &amp; Ethereum Sepolia JSON-RPC verification with no third-party payment intermediary.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSwitchSepolia}
            disabled={switchingChain}
            className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-sky-500/40 text-sky-300 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Network className="w-3.5 h-3.5" />
            <span>{switchingChain ? 'Switching...' : 'Activate Sepolia'}</span>
          </button>
          <a
            href={CORETOKEN_SPEC.chain.faucetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Sepolia Faucet</span>
            <ExternalLink className="w-3 h-3 text-[#D4AF37]" />
          </a>
          <a
            href={`${CORETOKEN_SPEC.chain.explorerUrl}/address/${activeContractAddress}#code`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-[#D4AF37] rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Verify on Etherscan</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#090D14] border border-[#1A2234] rounded-2xl p-6 shadow-xl space-y-6 font-mono text-xs">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#1A2234] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-sky-400">
            <Network className="w-4 h-4" />
            <span>Ethereum Sepolia Testnet • Chain ID 11155111</span>
          </div>
          <h2 className="font-brand text-xl font-extrabold text-white">
            CoreToken Contract Verifier, Sourcify Inspector &amp; EIP-681 Bridge
          </h2>
          <p className="text-xs text-gray-400 font-sans max-w-2xl">
            Verify live bytecode, EIP-55 checksum, CoreToken ERC-20 spec parity, MAX_SUPPLY(), and Sourcify v2 source verification on Ethereum Sepolia, or generate open-standard EIP-681 QR codes and flattened verification bundles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSwitchSepolia}
            disabled={switchingChain}
            className="px-3.5 py-2 bg-[#0D121D] hover:bg-[#141C2C] border border-sky-500/40 text-sky-300 font-bold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
          >
            <Network className="w-4 h-4" />
            <span>{isWalletOnSepolia ? 'Sepolia Connected' : 'Switch Wallet to Sepolia'}</span>
          </button>
          <a
            href={CORETOKEN_SPEC.chain.faucetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 bg-[#0D121D] hover:bg-[#141C2C] border border-[#1A2234] text-gray-200 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Get SepoliaETH</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Live Sepolia Contract Verifier & Spec Parity */}
        <div className="lg:col-span-7 bg-[#0D121D] border border-[#1A2234] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-brand text-base font-bold text-white flex items-center gap-2">
              <SearchCheck className="w-4 h-4 text-[#D4AF37]" />
              <span>Verify &amp; Bind Sepolia ERC-20 Contract</span>
            </h3>
            {isCustomBound && (
              <button
                type="button"
                onClick={handleResetDefault}
                className="px-2.5 py-1 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-gray-300 rounded-lg text-[11px] flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Default</span>
              </button>
            )}
          </div>

          {/* Quick-Test Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleTestPreset(CORETOKEN_SPEC.contractAddress)}
              className="px-2.5 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-[#D4AF37]/40 text-[#D4AF37] rounded-lg text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
            >
              <Sparkles className="w-3 h-3" />
              <span>Inspect Staged CoreToken</span>
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleTestPreset(SAMPLE_VERIFIED_SEPOLIA_ERC20.address)}
              className="px-2.5 py-1 bg-[#141C2C] hover:bg-[#1E283D] border border-emerald-500/40 text-emerald-300 rounded-lg text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50"
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Test Live Verified Sepolia ERC-20</span>
            </button>
          </div>

          <form onSubmit={handleVerifyOnSepolia} className="space-y-3">
            <div>
              <label htmlFor="sepolia-contract-input" className="block text-[11px] text-gray-400 mb-1">
                Deployed Sepolia ERC-20 Contract Address (from Remix IDE, Hardhat, or Foundry)
              </label>
              <input
                id="sepolia-contract-input"
                type="text"
                value={candidateAddress}
                onChange={(e) => setCandidateAddress(e.target.value)}
                placeholder="0x..."
                className="w-full bg-[#090D14] border border-[#1E293B] focus:border-[#D4AF37] rounded-xl px-3.5 py-2.5 text-xs font-bold text-white tabular-nums outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={verifying}
                className="px-4 py-2 bg-[#141C2C] hover:bg-[#1E283D] border border-sky-500/40 text-sky-300 font-bold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SearchCheck className="w-3.5 h-3.5" />}
                <span>Verify on Sepolia</span>
              </button>

              <button
                type="button"
                onClick={handleBindContract}
                disabled={verifying}
                className="px-4 py-2 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] text-black font-bold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Verify &amp; Bind Live Contract</span>
              </button>

              <a
                href="https://remix.ethereum.org"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-gray-300 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Deploy via Remix IDE</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
              </a>
            </div>
          </form>

          {/* Inspection Output */}
          {verification ? (
            <div
              className={`p-4 rounded-xl border space-y-3 ${
                verification.hasBytecode
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-amber-500/10 border-amber-500/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5 text-white">
                  {verification.hasBytecode ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                  )}
                  <span>
                    {verification.specChecks.isExactCoreTokenMatch
                      ? 'Exact CoreToken (CT) Deployment Verified'
                      : verification.hasBytecode
                      ? 'Deployed Smart Contract Verified on Sepolia'
                      : 'Not Yet Deployed on Ethereum Sepolia'}
                  </span>
                </span>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-[#090D14] border border-[#1A2234] text-sky-300 uppercase">
                    {verification.verificationSource === 'server' ? 'Server RPC' : 'Direct RPC'}
                  </span>
                  {verification.blockNumber && (
                    <span className="text-gray-300 tabular-nums">
                      Block #{verification.blockNumber.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* Checksum & Source Verification Badges */}
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${
                    verification.validEip55Checksum
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  }`}
                >
                  {verification.validEip55Checksum ? 'EIP-55 Checksum Valid' : 'Checksummed -> ' + formatShortAddress(verification.checksumAddress)}
                </span>

                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${
                    verification.sourcifyStatus === 'exact_match' || verification.sourcifyStatus === 'match'
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-[#090D14] border-[#1A2234] text-gray-300'
                  }`}
                >
                  Sourcify v2:{' '}
                  {verification.sourcifyStatus === 'exact_match'
                    ? 'EXACT MATCH'
                    : verification.sourcifyStatus === 'match'
                    ? 'PARTIAL MATCH'
                    : verification.sourcifyStatus === 'unavailable'
                    ? 'UNAVAILABLE'
                    : 'NOT VERIFIED'}
                </span>

                {verification.etherscanVerified !== null && (
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      verification.etherscanVerified
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-[#090D14] border-[#1A2234] text-gray-300'
                    }`}
                  >
                    Etherscan Source: {verification.etherscanVerified ? `Verified (${verification.etherscanContractName || 'ERC20'})` : 'Unverified'}
                  </span>
                )}
              </div>

              {verification.hasBytecode ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 text-[11px]">
                  <div>
                    <span className="text-gray-400 block">name()</span>
                    <span className="text-white font-bold">{verification.name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">symbol() / decimals()</span>
                    <span className="text-[#D4AF37] font-bold">
                      {verification.symbol || '—'} ({verification.decimals ?? '—'})
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">totalSupply()</span>
                    <span className="text-emerald-300 font-bold tabular-nums">
                      {verification.totalSupplyFormatted || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">MAX_SUPPLY()</span>
                    <span className="text-white font-bold tabular-nums">
                      {verification.maxSupplyFormatted || 'N/A (Standard ERC-20)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Treasury balanceOf()</span>
                    <span className="text-cyan-300 font-bold tabular-nums">
                      {verification.treasuryBalanceFormatted ?? '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Runtime Bytecode</span>
                    <span className="text-white font-bold tabular-nums">
                      {verification.bytecodeBytes.toLocaleString()} bytes
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-amber-200 leading-relaxed font-sans">
                  {verification.error} Deploy <code className="text-white">contracts/CoreToken.sol</code> (or <code className="text-white">CoreToken_flattened.sol</code> below) with your own wallet on Remix IDE or Hardhat (Sepolia Testnet), then paste the resulting contract address above to bind real on-chain telemetry.
                </p>
              )}

              {/* CoreToken Spec Parity Checklist */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <span className="text-[10px] uppercase tracking-wider text-gray-300 block font-bold">
                  CoreToken (CT) ERC-20 Spec Parity Scorecard
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
                  {[
                    { label: 'EIP-55 Address', ok: verification.specChecks.checksumMatches },
                    { label: 'Sepolia Bytecode', ok: verification.specChecks.hasBytecode },
                    { label: 'name() = CoreToken', ok: verification.specChecks.nameMatches },
                    { label: 'symbol() = CT', ok: verification.specChecks.symbolMatches },
                    { label: 'decimals() = 18', ok: verification.specChecks.decimalsMatch },
                    { label: 'Supply = 100M', ok: verification.specChecks.totalSupplyMatchesCap },
                    { label: 'MAX_SUPPLY = 100M', ok: verification.specChecks.maxSupplyConstantMatches },
                    { label: 'Source Verified', ok: verification.specChecks.sourceVerified },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`px-2 py-1 rounded border flex items-center gap-1 ${
                        item.ok
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-[#090D14]/80 border-[#1A2234] text-gray-400'
                      }`}
                    >
                      {item.ok ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3 h-3 text-gray-500 shrink-0" />
                      )}
                      <span className="truncate">{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Explorer Links */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <a
                  href={verification.etherscanExplorerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-[#D4AF37] rounded-lg flex items-center gap-1"
                >
                  <span>Etherscan Code &amp; ABI</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={`${CORETOKEN_SPEC.chain.explorerUrl}/token/${verification.checksumAddress}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-sky-300 rounded-lg flex items-center gap-1"
                >
                  <span>Token Transfers</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={
                    verification.sourcifyStatus === 'exact_match' || verification.sourcifyStatus === 'match'
                      ? verification.sourcifyExplorerUrl
                      : 'https://sourcify.dev/#/verifier'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-emerald-300 rounded-lg flex items-center gap-1"
                >
                  <span>
                    {verification.sourcifyStatus === 'exact_match' || verification.sourcifyStatus === 'match'
                      ? 'View on Sourcify Repo'
                      : 'Verify on Sourcify'}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ) : (
            <div className="p-3.5 bg-[#090D14] border border-[#1A2234] rounded-xl text-[11px] text-gray-400 leading-relaxed font-sans">
              Active Sepolia status:{' '}
              <strong className={telemetry?.contractDeployedOnChain ? 'text-emerald-400' : 'text-amber-300'}>
                {telemetry?.contractDeployedOnChain
                  ? `Live on Sepolia (${telemetry.bytecodeBytes.toLocaleString()} bytes)`
                  : 'Staged EIP-55 address (no bytecode deployed on Sepolia yet)'}
              </strong>
              . Click <strong>Verify on Sepolia</strong> above to inspect any contract or test against a live verified Sepolia ERC-20.
            </div>
          )}
        </div>

        {/* Right: Open-Standard Ethereum Sepolia EIP-681 QR */}
        <div className="lg:col-span-5 bg-[#0D121D] border border-[#1A2234] rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-brand text-base font-bold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#D4AF37]" />
                <span>Sepolia EIP-681 ERC-20 QR</span>
              </h3>
              <span className="text-[10px] text-emerald-400 font-bold">OPEN STANDARD</span>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="eip681-amount" className="text-[11px] text-gray-400 shrink-0">
                Request CT Amount:
              </label>
              <input
                id="eip681-amount"
                type="number"
                min="0"
                step="any"
                value={qrAmountCt}
                onChange={(e) => setQrAmountCt(e.target.value)}
                className="w-full bg-[#090D14] border border-[#1E293B] focus:border-[#D4AF37] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white tabular-nums outline-none"
              />
            </div>

            <div className="flex justify-center py-2">
              {qrDataUrl ? (
                <div className="p-2.5 bg-white rounded-xl">
                  <img src={qrDataUrl} alt="Ethereum Sepolia EIP-681 QR" className="w-40 h-40" />
                </div>
              ) : (
                <div className="w-40 h-40 bg-[#090D14] border border-[#1A2234] rounded-xl flex items-center justify-center text-gray-500">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="p-2.5 bg-[#090D14] border border-[#1A2234] rounded-lg text-[10px] text-gray-300 break-all">
              {eip681Uri}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleCopy('eip681', 'EIP-681 Sepolia URI', eip681Uri)}
              className="py-2 px-2 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-gray-200 rounded-lg flex items-center justify-center gap-1 text-[11px] whitespace-nowrap"
            >
              {copiedKey === 'eip681' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
              )}
              <span>Copy URI</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadQr}
              className="py-2 px-2 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-gray-200 rounded-lg flex items-center justify-center gap-1 text-[11px] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Save QR</span>
            </button>

            <button
              type="button"
              onClick={handleWatchToken}
              className="py-2 px-2 bg-[#D4AF37] hover:bg-[#E6BE44] text-black font-bold rounded-lg flex items-center justify-center gap-1 text-[11px] whitespace-nowrap"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Watch CT</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: CoreToken Etherscan & Sourcify Verification Bundle Generator */}
      <div className="bg-[#0D121D] border border-[#1A2234] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#1A2234] pb-3">
          <div>
            <h3 className="font-brand text-base font-bold text-white flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#D4AF37]" />
              <span>CoreToken Etherscan &amp; Sourcify Verification Bundle</span>
            </h3>
            <p className="text-[11px] text-gray-400 font-sans mt-0.5">
              Exact compiler metadata, OpenZeppelin {CORETOKEN_COMPILER_METADATA.openZeppelinVersion} flattened Solidity, and ABI-encoded <code className="text-gray-200">constructor(address treasury)</code> arguments for verifying CoreToken on Sepolia explorers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyFlattenedSource}
              disabled={downloadingFlattened}
              className="px-3 py-1.5 bg-[#090D14] hover:bg-[#141C2C] border border-[#1A2234] text-gray-200 rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              {copiedKey === 'flattened' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
              )}
              <span>Copy Flattened .sol</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadFlattenedSource}
              disabled={downloadingFlattened}
              className="px-3 py-1.5 bg-[#D4AF37] hover:bg-[#E6BE44] text-black font-bold rounded-xl flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CoreToken_flattened.sol</span>
            </button>
            <a
              href={`${CORETOKEN_SPEC.chain.explorerUrl}/verifyContract`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-[#090D14] hover:bg-[#141C2C] border border-sky-500/40 text-sky-300 font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Etherscan Verify</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Compiler Parameters */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 bg-[#090D14] border border-[#1A2234] rounded-xl p-3.5 text-[11px]">
            <div>
              <span className="text-gray-400 block">Contract Name</span>
              <span className="text-white font-bold">{CORETOKEN_COMPILER_METADATA.contractName}</span>
            </div>
            <div>
              <span className="text-gray-400 block">License</span>
              <span className="text-emerald-400 font-bold">{CORETOKEN_COMPILER_METADATA.license}</span>
            </div>
            <div className="col-span-2">
              <span className="text-gray-400 block">Compiler Version</span>
              <span className="text-[#D4AF37] font-bold">{CORETOKEN_COMPILER_METADATA.compilerVersion}</span>
            </div>
            <div>
              <span className="text-gray-400 block">OpenZeppelin</span>
              <span className="text-white font-bold">{CORETOKEN_COMPILER_METADATA.openZeppelinVersion}</span>
            </div>
            <div>
              <span className="text-gray-400 block">EVM / Optimizer</span>
              <span className="text-white font-bold">
                {CORETOKEN_COMPILER_METADATA.evmVersion} • {CORETOKEN_COMPILER_METADATA.optimizerEnabled ? `On (${CORETOKEN_COMPILER_METADATA.optimizerRuns})` : 'Off (Default)'}
              </span>
            </div>
          </div>

          {/* ABI-Encoded Constructor Argument Encoder */}
          <div className="lg:col-span-7 bg-[#090D14] border border-[#1A2234] rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="treasury-abi-input" className="text-[11px] text-gray-300 font-bold">
                Constructor Argument: <code className="text-[#D4AF37]">treasury (address)</code>
              </label>
              <span
                className={`text-[10px] px-2 py-0.5 rounded border ${
                  treasuryChecksumValid
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : isValidEthereumAddress(treasuryInput)
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                }`}
              >
                {treasuryChecksumValid
                  ? 'Valid EIP-55 Treasury'
                  : isValidEthereumAddress(treasuryInput)
                  ? 'Valid Hex (Non-Checksummed)'
                  : 'Invalid Address'}
              </span>
            </div>

            <input
              id="treasury-abi-input"
              type="text"
              value={treasuryInput}
              onChange={(e) => setTreasuryInput(e.target.value)}
              placeholder="0x71C8..."
              className="w-full bg-[#0D121D] border border-[#1E293B] focus:border-[#D4AF37] rounded-lg px-3 py-1.5 text-[11px] text-white tabular-nums outline-none"
            />

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-gray-400">
                <span>ABI-Encoded Constructor Arguments (64-hex Etherscan format)</span>
                {encodedTreasuryArg && (
                  <button
                    type="button"
                    onClick={() => handleCopy('ctor-abi', 'ABI-Encoded Constructor Argument', encodedTreasuryArg)}
                    className="text-[#D4AF37] hover:underline flex items-center gap-1 font-bold"
                  >
                    {copiedKey === 'ctor-abi' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>Copy ABI Arg</span>
                  </button>
                )}
              </div>
              <div className="p-2 bg-[#0D121D] border border-[#1A2234] rounded-lg text-[10px] text-cyan-300 break-all select-all tabular-nums">
                {encodedTreasuryArg || 'Enter a valid 0x treasury address above to generate ABI-encoded constructor arguments.'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
