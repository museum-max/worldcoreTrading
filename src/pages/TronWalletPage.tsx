import React from 'react';
import { ArrowUpRight, ShieldCheck, Layers, Cpu, Coins } from 'lucide-react';
import { TronLinkWalletCard } from '../components/TronLinkWalletCard.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { TRON_NETWORKS } from '../config/tronNetwork.ts';

export const TronWalletPage: React.FC = () => {
  const { markets, setActiveSymbol, setActivePage } = useTrading();
  const { tronAccount } = useAuth();
  const trxMarket = markets.find((m) => m.symbol === 'TRX/USDT');
  const activeNet = TRON_NETWORKS[tronAccount?.network || 'mainnet'];

  return (
    <div className="min-h-screen bg-[#07090E] text-white py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Hero Header */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#1B1018] via-[#0B101B] to-[#07090E] border border-rose-500/40 rounded-3xl p-6 sm:p-8 shadow-2xl">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-rose-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold">
                TRON BLOCKCHAIN CONNECTOR
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#111726] border border-[#1A2234] text-gray-300">
                {activeNet.name}
              </span>
            </div>

            <h1 className="font-brand text-3xl sm:text-4xl font-extrabold text-white tracking-wide">
              TronLink <span className="text-rose-400">Wallet</span> &amp; TRC-20 Telemetry
            </h1>
            <p className="text-xs sm:text-sm font-sans text-gray-300 leading-relaxed">
              Connect your TronLink browser extension, generate a checksum-verified TRON Base58Check address, or inspect any TRON account across Mainnet, Shasta, and Nile testnets with real-time TRX, TRC-20, Bandwidth, and Energy monitoring.
            </p>
          </div>

          {/* Live TRX/USDT Spot Card */}
          <div className="bg-[#090D14]/90 border border-[#1A2234] rounded-2xl p-4 sm:p-5 min-w-[260px] font-mono space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-400">TRX / USDT Spot</span>
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded ${
                  (trxMarket?.change24h ?? 0) >= 0
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-rose-500/15 text-rose-400'
                }`}
              >
                {(trxMarket?.change24h ?? 0) >= 0 ? '+' : ''}
                {(trxMarket?.change24h ?? 2.85).toFixed(2)}%
              </span>
            </div>
            <div className="text-2xl font-bold text-white tabular-nums">
              ${(trxMarket?.price ?? 0.245).toFixed(4)}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveSymbol('TRX/USDT');
                  setActivePage('terminal');
                }}
                className="flex-1 py-2 px-3 bg-gradient-to-r from-[#D4AF37] to-[#F59E0B] text-black font-bold text-xs rounded-xl flex items-center justify-center gap-1"
              >
                <span>Trade TRX/USDT</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setActivePage('token')}
                className="py-2 px-3 bg-[#141C2C] hover:bg-[#1E283D] border border-[#1A2234] text-gray-200 text-xs rounded-xl flex items-center gap-1"
              >
                <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>CT</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Full TronLink Connector Wallet */}
      <TronLinkWalletCard variant="full" />

      {/* TRON Protocol Architecture Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 font-mono text-xs">
        <div className="bg-[#090D14] border border-[#1A2234] rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-rose-400 font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Base58Check Address Validation</span>
          </div>
          <p className="text-gray-400 font-sans leading-relaxed">
            Every TRON <code className="text-gray-200">T...</code> address is verified using double SHA-256 Base58Check checksums and <code className="text-gray-200">0x41</code> TVM prefix decoding before querying FullNode endpoints.
          </p>
        </div>

        <div className="bg-[#090D14] border border-[#1A2234] rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-cyan-400 font-bold">
            <Layers className="w-4 h-4" />
            <span>Stake 2.0 Bandwidth &amp; Energy</span>
          </div>
          <p className="text-gray-400 font-sans leading-relaxed">
            Monitor free daily 600 Bandwidth alongside staked Stake 2.0 TRX allocations and smart contract Energy budgets in real time.
          </p>
        </div>

        <div className="bg-[#090D14] border border-[#1A2234] rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#D4AF37] font-bold">
            <Cpu className="w-4 h-4" />
            <span>Multi-Chain Ready (ETH + TRON)</span>
          </div>
          <p className="text-gray-400 font-sans leading-relaxed">
            Bind both your Ethereum Sepolia MetaMask wallet and your TRON TronLink address to your WORLCORE TRADE profile with Cloud Firestore synchronization.
          </p>
        </div>
      </div>
    </div>
  );
};
