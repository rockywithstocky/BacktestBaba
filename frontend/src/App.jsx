import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[AppErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white p-6">
          <div className="max-w-md w-full rounded-2xl border border-red-500/30 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-red-600 dark:text-red-400">Unable to display report view</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {this.state.error?.message || 'An unexpected rendering error occurred.'}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem('backtest_report');
                    sessionStorage.removeItem('backtest_report_id');
                  } catch {
                    // ignore
                  }
                  window.location.href = '/dashboard/backtester';
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
              >
                Reset View &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
import PublicNavbar, { WorkspaceShell } from './components/Navbar';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import Footer from './components/Footer';
import DashboardHub from './pages/DashboardHub';
import BacktesterPage from './pages/BacktesterPage';
import FundamentalAnalysis from './pages/FundamentalAnalysis';
import LiveMarketScanner from './pages/LiveMarketScanner';
import PortfolioTrackerPage from './pages/PortfolioTrackerPage';
import ChartTerminalPage from './pages/ChartTerminalPage';
import AdminPage from './pages/AdminPage';
import AITradeCheck from './analyzer/AITradeCheck';
import { ThemeProvider } from './context/ThemeContext';

// Protected Route Wrapper
const ProtectedRoute = ({ children }) => {
  const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
  const location = useLocation();

  useEffect(() => {
    import('./services/auth').then(({ getToken, validate }) => {
      if (getToken() && isLoggedIn) {
        validate().catch(() => {});
      }
    });
  }, []);

  if (!isLoggedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

function AppLayout() {
  const location = useLocation();
  const isWorkspaceRoute = location.pathname.startsWith('/dashboard');

  const routes = (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />

      {/* Protected Routes */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardHub />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/backtester"
        element={
          <ProtectedRoute>
            <BacktesterPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/fundamental"
        element={
          <ProtectedRoute>
            <FundamentalAnalysis />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/fundamental/:symbol"
        element={
          <ProtectedRoute>
            <FundamentalAnalysis />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/scanner"
        element={
          <ProtectedRoute>
            <LiveMarketScanner />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/model-portfolio"
        element={
          <ProtectedRoute>
            <LiveMarketScanner defaultTab="portfolio" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/screener"
        element={<Navigate to="/dashboard/scanner" replace />}
      />
      <Route
        path="/dashboard/tracker"
        element={
          <ProtectedRoute>
            <PortfolioTrackerPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/terminal"
        element={
          <ProtectedRoute>
            <ChartTerminalPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard/admin"
        element={
          <ProtectedRoute>
            <AdminPage />
          </ProtectedRoute>
        }
      />

      {/* Catch all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  if (isWorkspaceRoute) {
    return (
      <WorkspaceShell footer={<Footer />}>
        {routes}
        <AITradeCheck />
      </WorkspaceShell>
    );
  }

  return (
    <div className="app-container min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-sans flex flex-col transition-colors">
      <PublicNavbar />
      <div className="flex-grow flex flex-col">
        {routes}
      </div>
      <Footer />
      <AITradeCheck />
    </div>
  );
}

function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AppLayout />
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
