import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useTrading } from '../context/TradingContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { CORETOKEN_SPEC, getActiveSepoliaContractAddress } from '../config/coreTokenContract.ts';

export const Footer: React.FC = () => {
  const { setActivePage } = useTrading();
  const { isAdmin } = useAuth();
  const activeContractAddress = getActiveSepoliaContractAddress();

  return (
    <footer className="w-full bg-[#05070A] border-t border-[#1A2234] text-slate-400 text-xs">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg overflow-hidden bg-black border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
                <img
                  src={CORETOKEN_SPEC.logoPath}
                  alt="Worlcore Trade"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-110"
                />
              </div>
              <span className="font-brand text-base font-bold text-white tracking-wider">
                WORLCORE <span className="text-[#D4AF37]">TRADE</span>
              </span>
            </div>
            <p className="text-slate-400 text-xs leading-relaxed max-w-md">
              A personal cryptocurrency and equity paper-trading workspace with CoreToken (CT) tracking, multi-chain wallet inspection, and saved portfolio analytics.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-white mb-3">Workspace</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => setActivePage('terminal')} className="hover:text-white transition-colors">
                  Trading Terminal
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('markets')} className="hover:text-white transition-colors">
                  Markets
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('portfolio')} className="hover:text-white transition-colors">
                  Portfolio
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('history')} className="hover:text-white transition-colors">
                  Trade History
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-white mb-3">Wallets & Admin</h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => setActivePage('token')} className="hover:text-white transition-colors inline-flex items-center gap-1">
                  <span>CoreToken (CT)</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('tron')} className="hover:text-white transition-colors inline-flex items-center gap-1">
                  <span>TRON Wallet</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('rewards')} className="hover:text-white transition-colors">
                  Rewards Center
                </button>
              </li>
              <li>
                <button type="button" onClick={() => setActivePage('about')} className="hover:text-white transition-colors">
                  Disclosures
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setActivePage(isAdmin ? 'admin' : 'admin-login')}
                  className="hover:text-white transition-colors"
                >
                  {isAdmin ? 'Admin Console' : 'Admin Sign In'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-[#161C2A] text-[11px] text-slate-400 space-y-2">
          <p className="leading-relaxed">
            <strong className="text-slate-300">Paper Trading Notice:</strong> WORLCORE TRADE is a simulated personal trading desk and does not process real money deposits or live blockchain trades. CoreToken (CT) contract{' '}
            <span className="font-mono text-slate-300 break-all">{activeContractAddress}</span> is staged for Ethereum Sepolia testnet validation only.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1 text-slate-500">
            <span>© {new Date().getFullYear()} WORLCORE TRADE</span>
            <span>Simulated balances · Demo environment</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
