import React, { useState, useRef, useEffect } from 'react';
import {
  TrendingUp,
  LayoutDashboard,
  Coins,
  Star,
  Clock,
  User,
  Shield,
  Settings as SettingsIcon,
  LogOut,
  Menu,
  X,
  Wallet,
  Sparkles,
  Info,
  Bell,
  Gem,
  ChevronDown,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTrading } from '../context/TradingContext.tsx';
import { PageView } from '../types/index.ts';
import { SendWalletModal } from './SendWalletModal.tsx';

export const Navbar: React.FC = () => {
  const { user, isAdmin, logout, lastBalanceDelta } = useAuth();
  const {
    activePage,
    setActivePage,
    setAuthModalOpen,
    unreadAlertsCount,
    clearUnreadAlerts,
  } = useTrading();
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [sendModalOpen, setSendModalOpen] = useState<boolean>(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const primaryNavItems: { id: PageView; label: string }[] = [
    { id: 'home', label: 'Desk' },
    { id: 'terminal', label: 'Terminal' },
    { id: 'markets', label: 'Markets' },
    { id: 'portfolio', label: 'Portfolio' },
    { id: 'token', label: 'CoreToken' },
  ];

  const secondaryNavItems: { id: PageView; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: 'tron', label: 'TRON Wallet', icon: <Wallet className="w-4 h-4 text-rose-400" /> },
    { id: 'rewards', label: 'CT Rewards', icon: <Sparkles className="w-4 h-4 text-[#D4AF37]" /> },
    { id: 'nfts', label: 'NFT Vault', icon: <Gem className="w-4 h-4 text-[#D4AF37]" /> },
    { id: 'watchlist', label: 'Watchlist', icon: <Star className="w-4 h-4 text-slate-400" /> },
    { id: 'alerts', label: 'Price Alerts', icon: <Bell className="w-4 h-4 text-slate-400" />, badge: unreadAlertsCount > 0 ? `${unreadAlertsCount}` : undefined },
    { id: 'history', label: 'Trade History', icon: <Clock className="w-4 h-4 text-slate-400" /> },
    ...(isAdmin ? [{ id: 'admin' as PageView, label: 'Admin Console', icon: <Shield className="w-4 h-4 text-[#D4AF37]" /> }] : []),
    { id: 'about', label: 'About', icon: <Info className="w-4 h-4 text-slate-400" /> },
  ];

  const allMobileItems: { id: PageView; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: 'home', label: 'My Desk', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'terminal', label: 'Terminal', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'markets', label: 'Markets', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'portfolio', label: 'Portfolio', icon: <Wallet className="w-4 h-4" /> },
    { id: 'token', label: 'CoreToken', icon: <Coins className="w-4 h-4 text-[#D4AF37]" /> },
    ...secondaryNavItems,
  ];

  const isSecondaryActive = secondaryNavItems.some((item) => item.id === activePage);

  const handleNav = (id: PageView) => {
    setActivePage(id);
    if (id === 'alerts') {
      clearUnreadAlerts();
    }
    setMoreOpen(false);
    setProfileOpen(false);
    setMobileMenuOpen(false);
  };

  const displayFirstName = user?.displayName?.trim().split(/\s+/)[0] || user?.email?.split('@')[0] || 'Trader';

  return (
    <>
    <header className="sticky top-0 z-40 w-full bg-[#07090E]/95 backdrop-blur-md border-b border-[#1A2234]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 group"
        >
          <div className="w-8 h-8 rounded-lg overflow-hidden bg-black border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/WorldCore_Sovereign_Relic__937021.png__1__a71ea953.jpg"
              alt="Worlcore Trade"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-110"
            />
          </div>
          <span className="font-brand text-base sm:text-[17px] font-bold tracking-wider text-white whitespace-nowrap shrink-0">
            WORLCORE <span className="text-[#D4AF37]">TRADE</span>
          </span>
        </button>

        {/* Zone 2: Concise Single-Line Text Navigation */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
          {primaryNavItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-white font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#D4AF37]" />
                )}
              </button>
            );
          })}

          <div ref={moreRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className={`relative flex items-center gap-1 py-1 whitespace-nowrap shrink-0 transition-colors ${
                isSecondaryActive || moreOpen
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <span>Tools</span>
              {unreadAlertsCount > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-[#D4AF37]">
                  ({unreadAlertsCount})
                </span>
              )}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              {isSecondaryActive && (
                <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#D4AF37]" />
              )}
            </button>

            {moreOpen && (
              <div className="absolute left-0 mt-4 w-56 bg-[#0D121D] border border-[#1E293B] rounded-xl shadow-2xl py-1.5 z-50">
                {secondaryNavItems.map((item) => {
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#161D2C] text-[#D4AF37]'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="text-[11px] font-mono tabular-nums text-rose-400 font-semibold">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Single Primary Action / Personal Account Control */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 bg-[#0D121D] border border-[#1E293B] hover:border-[#D4AF37]/50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={displayFirstName}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-[#D4AF37]/40 object-cover"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[#1A2338] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] text-xs font-bold">
                    {displayFirstName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="hidden sm:block text-left">
                  <div className="text-xs font-semibold text-white leading-tight truncate max-w-[110px]">
                    {displayFirstName}
                  </div>
                  <div
                    className={`text-[11px] font-mono tabular-nums leading-tight transition-colors duration-300 ${
                      lastBalanceDelta && lastBalanceDelta.usd > 0
                        ? 'text-emerald-300 font-semibold'
                        : lastBalanceDelta && lastBalanceDelta.usd < 0
                        ? 'text-rose-300 font-semibold'
                        : 'text-emerald-400'
                    }`}
                  >
                    ${parseFloat(user.demoUsdBalance || '100000').toLocaleString()}
                    {lastBalanceDelta && Math.abs(lastBalanceDelta.usd) > 0 && (
                      <span className="ml-1 text-[10px]">
                        ({lastBalanceDelta.usd > 0 ? '+' : ''}
                        {lastBalanceDelta.usd.toLocaleString(undefined, { maximumFractionDigits: 2 })})
                      </span>
                    )}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2.5 w-64 bg-[#0D121D] border border-[#1E293B] rounded-xl shadow-2xl py-2 z-50 divide-y divide-[#1A2234]">
                  <div className="px-4 py-2.5 space-y-2">
                    <div>
                      <p className="text-xs font-semibold text-white truncate">
                        {user.displayName || 'Personal Account'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {user.email || user.walletAddress}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1">
                      <span className="text-slate-400">Cash Balance</span>
                      <span className="text-emerald-400 font-semibold">
                        ${parseFloat(user.demoUsdBalance || '100000').toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">CoreToken</span>
                      <span className="text-[#D4AF37] font-semibold">
                        {parseFloat(user.demoCtBalance || '25000').toLocaleString()} CT
                      </span>
                    </div>
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSendModalOpen(true);
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors font-semibold"
                    >
                      <Send className="w-4 h-4" />
                      Send Demo Credits
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav('profile')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <User className="w-4 h-4 text-[#D4AF37]" />
                      Profile & Wallets
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav('tron')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <Wallet className="w-4 h-4 text-rose-400" />
                      TRON Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav('alerts')}
                      className="w-full flex items-center justify-between px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <Bell className="w-4 h-4 text-slate-400" />
                        Price Alerts
                      </span>
                      {unreadAlertsCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-rose-400 font-semibold">
                          {unreadAlertsCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav('settings')}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <SettingsIcon className="w-4 h-4 text-slate-400" />
                      Settings
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleNav('admin')}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors font-medium"
                      >
                        <Shield className="w-4 h-4" />
                        Admin Console
                      </button>
                    )}
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalOpen(true);
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                      Switch Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 bg-[#D4AF37] hover:bg-[#E5C150] text-black font-semibold text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#0A0D15] border-t border-[#1A2234] px-4 py-3 space-y-1 max-h-[75vh] overflow-y-auto">
          {allMobileItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activePage === item.id
                  ? 'bg-[#161D2C] text-[#D4AF37] font-semibold'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.badge && (
                <span className="text-xs font-mono tabular-nums text-rose-400 font-semibold">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSendModalOpen(true);
              setMobileMenuOpen(false);
            }}
            className="w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 mt-2 rounded-lg text-sm font-semibold bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#D4AF37] hover:bg-[#D4AF37]/20 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>Send Demo Credits</span>
          </button>
        </div>
      )}
    </header>
    <SendWalletModal
      open={sendModalOpen}
      onClose={() => setSendModalOpen(false)}
      initialAsset="CT"
    />
    </>
  );
};
