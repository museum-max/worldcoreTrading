import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Gem,
  Send,
  Star,
  Wallet,
} from 'lucide-react';
import { useTrading } from '../context/TradingContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { MarketNewsFeed } from '../components/MarketNewsFeed.tsx';
import { MarketSentimentWidget } from '../components/MarketSentimentWidget.tsx';
import { SendWalletModal } from '../components/SendWalletModal.tsx';
import {
  CORETOKEN_SPEC,
  addCoreTokenToMetaMask,
  formatShortAddress,
  getActiveSepoliaContractAddress,
} from '../config/coreTokenContract.ts';

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export const HomePage: React.FC = () => {
  const {
    markets,
    watchlist,
    alerts,
    orders,
    setActiveSymbol,
    setActivePage,
    setAuthModalOpen,
    addToast,
  } = useTrading();
  const { user, lastBalanceDelta, lastBalanceUpdatedAt } = useAuth();
  const [copiedContract, setCopiedContract] = useState(false);
  const [sendModalOpen, setSendModalOpen] = useState(false);

  const activeContractAddress = getActiveSepoliaContractAddress();
  const firstName =
    user?.displayName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    null;

  const usdBalance = parseFloat(user?.demoUsdBalance || '100000');
  const ctBalance = parseFloat(user?.demoCtBalance || '25000');
  const ethBalance = parseFloat(user?.demoEthBalance || '10');
  const ctPrice = markets.find((m) => m.symbol === 'CT/USDT')?.price || 1.84;
  const ethPrice = markets.find((m) => m.symbol === 'ETH/USDT')?.price || 3410.8;
  const totalEstimatedUsd = usdBalance + ctBalance * ctPrice + ethBalance * ethPrice;

  const activeAlertsCount = alerts.filter((a) => a.status === 'ACTIVE').length;
  const recentOrders = orders.slice(0, 4);

  // Prioritize the user's watchlist symbols on their personal desk
  const deskMarkets = useMemo(() => {
    const pinned = markets.filter((m) => watchlist.includes(m.symbol));
    const others = markets.filter((m) => !watchlist.includes(m.symbol));
    return [...pinned, ...others].slice(0, 6);
  }, [markets, watchlist]);

  const handleCopyContract = () => {
    navigator.clipboard.writeText(activeContractAddress);
    setCopiedContract(true);
    addToast('info', 'Contract Address Copied', activeContractAddress);
    setTimeout(() => setCopiedContract(false), 2000);
  };

  const handleAddCtToMetaMask = async () => {
    try {
      const res = await addCoreTokenToMetaMask();
      addToast(res.added ? 'success' : 'info', 'MetaMask Asset Watch', res.message);
    } catch (err: any) {
      addToast(
        'error',
        'MetaMask Import Error',
        err?.message || 'Could not import CoreToken in MetaMask.'
      );
    }
  };

  const handleTradePair = (symbol: string) => {
    setActiveSymbol(symbol);
    setActivePage('terminal');
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100">
      {/* Personal Desk Hero */}
      <section className="border-b border-[#1A2234] bg-[#07090E]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <p className="text-xs font-mono text-slate-400">
                Personal Paper-Trading Desk
                <span aria-hidden="true" className="mx-2">·</span>
                Sepolia Testnet Ready
              </p>
              <h1
                className="font-brand text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {firstName
                  ? `${getTimeGreeting()}, ${firstName}.`
                  : 'Your personal trading desk.'}
              </h1>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-xl">
                {user
                  ? 'Track your balances, watch favorite pairs, test strategies risk-free, and manage your CoreToken and TRON wallets from one quiet workspace.'
                  : 'Sign in to sync your personal paper balances, saved watchlists, alerts, and multi-chain wallet addresses across sessions.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActivePage('terminal')}
                className="px-5 py-2.5 bg-[#D4AF37] hover:bg-[#E5C150] text-black font-semibold text-sm rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Open Terminal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSendModalOpen(true)}
                className="px-5 py-2.5 bg-[#0D121D] hover:bg-[#141C2C] border border-[#D4AF37]/40 text-[#D4AF37] font-semibold text-sm rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
              {user ? (
                <button
                  type="button"
                  onClick={() => setActivePage('portfolio')}
                  className="px-5 py-2.5 bg-[#0D121D] hover:bg-[#141C2C] border border-[#1E293B] text-slate-100 font-medium text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  View Portfolio
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="px-5 py-2.5 bg-[#0D121D] hover:bg-[#141C2C] border border-[#1E293B] text-slate-100 font-medium text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In to Sync
                </button>
              )}
            </div>
          </div>

          {/* Flat Single-Elevation Personal Balance Strip */}
          <div className="mt-10 pt-6 border-t border-[#1A2234] space-y-3">
            {lastBalanceUpdatedAt && (
              <div className="flex items-center justify-end text-[11px] font-mono text-slate-500 tabular-nums">
                Balances synced · {new Date(lastBalanceUpdatedAt).toLocaleTimeString([], { hour12: false })}
              </div>
            )}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-6">
              <div>
                <span className="text-xs text-slate-400 block mb-1">Estimated Equity</span>
                <span className="text-xl sm:text-2xl font-mono font-semibold text-white tabular-nums">
                  ${totalEstimatedUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block mb-1">Paper Cash</span>
                <span className="text-xl sm:text-2xl font-mono font-semibold text-emerald-400 tabular-nums">
                  ${usdBalance.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
                {lastBalanceDelta && Math.abs(lastBalanceDelta.usd) > 0 && (
                  <span className={`block text-[11px] font-mono tabular-nums mt-0.5 ${lastBalanceDelta.usd > 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    {lastBalanceDelta.usd > 0 ? '+' : ''}{lastBalanceDelta.usd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                )}
              </div>
              <div>
                <span className="text-xs text-slate-400 block mb-1">CoreToken Balance</span>
                <span className="text-xl sm:text-2xl font-mono font-semibold text-[#D4AF37] tabular-nums">
                  {ctBalance.toLocaleString(undefined, { maximumFractionDigits: 0 })} CT
                </span>
                {lastBalanceDelta && Math.abs(lastBalanceDelta.ct) > 0 && (
                  <span className={`block text-[11px] font-mono tabular-nums mt-0.5 ${lastBalanceDelta.ct > 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    {lastBalanceDelta.ct > 0 ? '+' : ''}{lastBalanceDelta.ct.toLocaleString(undefined, { maximumFractionDigits: 2 })} CT
                  </span>
                )}
              </div>
              <div>
                <span className="text-xs text-slate-400 block mb-1">Paper ETH</span>
                <span className="text-xl sm:text-2xl font-mono font-semibold text-slate-100 tabular-nums">
                  {ethBalance.toLocaleString(undefined, { maximumFractionDigits: 4 })} ETH
                </span>
                {lastBalanceDelta && Math.abs(lastBalanceDelta.eth) > 0 && (
                  <span className={`block text-[11px] font-mono tabular-nums mt-0.5 ${lastBalanceDelta.eth > 0 ? 'text-emerald-300' : 'text-rose-400'}`}>
                    {lastBalanceDelta.eth > 0 ? '+' : ''}{lastBalanceDelta.eth} ETH
                  </span>
                )}
              </div>
              <div>
                <span className="text-xs text-slate-400 block mb-1">Watchlist / Alerts</span>
                <span className="text-xl sm:text-2xl font-mono font-semibold text-slate-100 tabular-nums">
                  {watchlist.length} / {activeAlertsCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Personal Workspace Grid */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Personal Market Watchlist Table */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Your Markets</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {watchlist.length > 0
                  ? 'Pinned pairs appear first — click any row to open the chart.'
                  : 'Star pairs inside the terminal to pin them to the top of your desk.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('markets')}
              className="text-xs font-medium text-[#D4AF37] hover:text-[#F3E5AB] flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>All markets</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="border border-[#1A2234] rounded-xl overflow-hidden bg-[#0A0E16]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1A2234] text-[11px] font-medium text-slate-400">
                    <th className="py-3 px-4">Pair</th>
                    <th className="py-3 px-4 hidden sm:table-cell">Category</th>
                    <th className="py-3 px-4 text-right">Last Price</th>
                    <th className="py-3 px-4 text-right">24h</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#141B29] text-sm">
                  {deskMarkets.map((m) => {
                    const pinned = watchlist.includes(m.symbol);
                    return (
                      <tr
                        key={m.symbol}
                        onClick={() => handleTradePair(m.symbol)}
                        className="hover:bg-[#101624] cursor-pointer transition-colors group"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {pinned && <Star className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 fill-[#D4AF37]" />}
                            <div>
                              <span className="font-semibold text-white group-hover:text-[#D4AF37] transition-colors block">
                                {m.symbol}
                              </span>
                              <span className="text-xs text-slate-500">{m.name}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-400 capitalize">
                          {m.category}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-white font-medium">
                          ${m.price.toLocaleString(undefined, { minimumFractionDigits: m.price < 10 ? 4 : 2 })}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                            m.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {m.change24h >= 0 ? '+' : ''}
                          {m.change24h}%
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTradePair(m.symbol);
                            }}
                            className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#141C2C] text-slate-200 group-hover:bg-[#D4AF37] group-hover:text-black transition-colors whitespace-nowrap"
                          >
                            Trade
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Personal Activity */}
          <div className="pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Recent Activity</h2>
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className="text-xs font-medium text-slate-400 hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>Full ledger</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentOrders.length > 0 ? (
              <div className="border border-[#1A2234] rounded-xl divide-y divide-[#141B29] bg-[#0A0E16]">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono font-semibold uppercase ${
                          order.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {order.side}
                      </span>
                      <span className="font-semibold text-white">{order.symbol}</span>
                      <span className="text-slate-500 hidden sm:inline font-mono tabular-nums">
                        {order.amount} @ ${Number(order.price).toLocaleString()}
                      </span>
                    </div>
                    <span className="text-slate-400 font-mono tabular-nums capitalize shrink-0">
                      {order.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border border-[#1A2234] rounded-xl p-6 bg-[#0A0E16] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-slate-400">
                  No simulated orders placed yet. Open the terminal to log your first trade.
                </p>
                <button
                  type="button"
                  onClick={() => setActivePage('terminal')}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#141C2C] hover:bg-[#1E293B] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Place First Order
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: CoreToken Desk & Quick Links */}
        <div className="lg:col-span-4 space-y-6">
          {/* CoreToken (CT) Staged Contract Card */}
          <div className="border border-[#1A2234] rounded-xl p-5 bg-[#0A0E16] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">ERC-20 · Sepolia Testnet</p>
                <h3 className="text-base font-semibold text-white mt-0.5">CoreToken (CT)</h3>
              </div>
              <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#D4AF37]/40 bg-black shrink-0">
                <img
                  src={CORETOKEN_SPEC.logoPath}
                  alt="CoreToken emblem"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-110"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs font-mono tabular-nums border-t border-[#1A2234] pt-3">
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Max Supply</span>
                <span className="text-white">100,000,000 CT</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-sans">Demo Grant</span>
                <span className="text-[#D4AF37]">25,000 CT</span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-slate-400 font-sans">Staged Contract</span>
                <span className="text-slate-200" title={activeContractAddress}>
                  {formatShortAddress(activeContractAddress, 6, 4)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 break-all select-all bg-[#07090E] px-2.5 py-2 rounded-lg border border-[#141B29]">
                {activeContractAddress}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSendModalOpen(true)}
                className="flex-1 px-3 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] hover:bg-[#E5C150] text-black flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send CT</span>
              </button>
              <button
                type="button"
                onClick={handleCopyContract}
                className="flex-1 px-3 py-2 text-xs font-medium rounded-lg bg-[#141C2C] hover:bg-[#1E293B] text-slate-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copiedContract ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedContract ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleAddCtToMetaMask}
                className="px-3 py-2 text-xs font-medium rounded-lg bg-[#141C2C] hover:bg-[#1E293B] text-[#D4AF37] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>MetaMask</span>
              </button>
              <a
                href={`${CORETOKEN_SPEC.chain.explorerUrl}/address/${activeContractAddress}#code`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open staged contract on Sepolia Etherscan"
                className="p-2 rounded-lg bg-[#141C2C] hover:bg-[#1E293B] text-slate-300 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Personal Tool Shortcuts */}
          <div className="border border-[#1A2234] rounded-xl divide-y divide-[#141B29] bg-[#0A0E16]">
            <button
              type="button"
              onClick={() => setActivePage('tron')}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#101624] transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-white">
                <Wallet className="w-4 h-4 text-rose-400" />
                <span>TRON Wallet & Key Tools</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setActivePage('token')}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#101624] transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-white">
                <Coins className="w-4 h-4 text-[#D4AF37]" />
                <span>CoreToken Verification Tools</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setActivePage('rewards')}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#101624] transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-white">
                <Bell className="w-4 h-4 text-slate-400" />
                <span>CT Rewards Center</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => setActivePage('nfts')}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#101624] transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-white">
                <Gem className="w-4 h-4 text-[#D4AF37]" />
                <span>NFT Relic Vault</span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        </div>
      </section>

      {/* Market Sentiment & News Wire */}
      <MarketSentimentWidget />
      <MarketNewsFeed />
      <SendWalletModal
        open={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        initialAsset="CT"
      />
    </div>
  );
};
