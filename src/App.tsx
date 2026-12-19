/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy } from 'react';
import { AuthProvider } from './context/AuthContext.tsx';
import { TradingProvider, useTrading } from './context/TradingContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { Footer } from './components/Footer.tsx';
import { AuthModal } from './pages/AuthModal.tsx';
import { TotpChallengeModal } from './components/TotpChallengeModal.tsx';
import { ToastContainer } from './components/ToastContainer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { PriceAlertModal } from './components/PriceAlertModal.tsx';
import { TriggeredAlertBanner } from './components/TriggeredAlertBanner.tsx';

const TerminalPage = lazy(() =>
  import('./pages/TerminalPage.tsx').then((m) => ({ default: m.TerminalPage }))
);
const MarketsPage = lazy(() =>
  import('./pages/MarketsPage.tsx').then((m) => ({ default: m.MarketsPage }))
);
const PortfolioPage = lazy(() =>
  import('./pages/PortfolioPage.tsx').then((m) => ({ default: m.PortfolioPage }))
);
const RewardsPage = lazy(() =>
  import('./pages/RewardsPage.tsx').then((m) => ({ default: m.RewardsPage }))
);
const WatchlistPage = lazy(() =>
  import('./pages/WatchlistPage.tsx').then((m) => ({ default: m.WatchlistPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage.tsx').then((m) => ({ default: m.HistoryPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage.tsx').then((m) => ({ default: m.AdminPage }))
);
const AdminLoginPage = lazy(() =>
  import('./pages/AdminLoginPage.tsx').then((m) => ({ default: m.AdminLoginPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage.tsx').then((m) => ({ default: m.AboutPage }))
);
const AlertsPage = lazy(() =>
  import('./pages/AlertsPage.tsx').then((m) => ({ default: m.AlertsPage }))
);
const NftVaultPage = lazy(() =>
  import('./pages/NftVaultPage.tsx').then((m) => ({ default: m.NftVaultPage }))
);
const CoreTokenPage = lazy(() =>
  import('./pages/CoreTokenPage.tsx').then((m) => ({ default: m.CoreTokenPage }))
);
const TronWalletPage = lazy(() =>
  import('./pages/TronWalletPage.tsx').then((m) => ({ default: m.TronWalletPage }))
);

const PageFallback: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center bg-[#07090E]">
    <div className="flex items-center gap-3 text-sm text-slate-400">
      <div className="w-4 h-4 rounded-full border-2 border-slate-700 border-t-[#D4AF37] animate-spin" />
      <span>Loading workspace…</span>
    </div>
  </div>
);

const AppContent: React.FC = () => {
  const { activePage } = useTrading();

  const renderPage = () => {
    switch (activePage) {
      case 'home':
        return <HomePage />;
      case 'terminal':
        return <TerminalPage />;
      case 'markets':
        return <MarketsPage />;
      case 'portfolio':
        return <PortfolioPage />;
      case 'rewards':
        return <RewardsPage />;
      case 'token':
        return <CoreTokenPage />;
      case 'tron':
        return <TronWalletPage />;
      case 'nfts':
        return <NftVaultPage />;
      case 'watchlist':
        return <WatchlistPage />;
      case 'history':
        return <HistoryPage />;
      case 'profile':
        return <ProfilePage />;
      case 'admin':
        return <AdminPage />;
      case 'admin-login':
        return <AdminLoginPage />;
      case 'settings':
        return <SettingsPage />;
      case 'about':
        return <AboutPage />;
      case 'alerts':
        return <AlertsPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col selection:bg-[#D4AF37]/30 selection:text-[#F3E5AB]">
      <Navbar />
      <TriggeredAlertBanner />
      <main className="flex-1">
        <Suspense fallback={<PageFallback />}>{renderPage()}</Suspense>
      </main>
      <Footer />
      <AuthModal />
      <TotpChallengeModal />
      <PriceAlertModal />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <TradingProvider>
        <AppContent />
      </TradingProvider>
    </AuthProvider>
  );
}
