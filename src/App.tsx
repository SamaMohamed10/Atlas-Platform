import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Sidebar } from './components/layout/Sidebar';
import { LayoutProvider, useLayout } from './components/layout/LayoutContext';
import { Dashboard } from './pages/Dashboard';
import { Home } from './pages/Home';
import { DataIngestion } from './pages/DataIngestion';
import { Pipeline } from './pages/Pipeline';
import { Evaluation } from './pages/Evaluation';
import { Experiments } from './pages/Experiments';
import { SignIn } from './pages/SignIn';
import { SignUp } from './pages/SignUp';
import { getAccessTokenExpiryMs, refreshAuthSession, useAuthStore } from './store/authStore';
import { cn } from './utils/cn';

function AppShellBody() {
  const { sidebarOpen, setSidebarOpen } = useLayout();

  return (
    <div className="min-h-screen bg-bg-primary text-slate-200">
      <Sidebar />
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          className="fixed inset-0 bg-slate-950/60 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div className={cn(
        'min-h-screen transition-all duration-200',
        sidebarOpen ? 'lg:ml-64' : 'lg:ml-0'
      )}>
        <Routes>
          <Route path="/"            element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard"   element={<Dashboard />} />
          <Route path="/home"        element={<Home />} />
          <Route path="/ingest"      element={<DataIngestion />} />
          <Route path="/pipeline"    element={<Pipeline />} />
          {/* /models now goes to Pipeline — model selection is embedded there */}
          <Route path="/models"      element={<Navigate to="/pipeline" replace />} />
          <Route path="/evaluation"  element={<Evaluation />} />
          <Route path="/experiments" element={<Experiments />} />
          <Route path="/copilot"     element={<Navigate to="/experiments" replace />} />
          <Route path="*"            element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}

function AppShell() {
  return (
    <LayoutProvider>
      <AppShellBody />
    </LayoutProvider>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuthStore();
  if (!currentUser) return <Navigate to="/signin" replace />;
  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuthStore();
  if (currentUser) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function SessionRefreshManager() {
  const { currentUser, accessToken } = useAuthStore();

  useEffect(() => {
    if (!currentUser || !accessToken) return;

    const expiryMs = getAccessTokenExpiryMs(accessToken);
    if (!expiryMs) return;

    const refreshLeadMs = 5 * 60 * 1000;
    const delayMs = Math.max(expiryMs - Date.now() - refreshLeadMs, 30_000);

    const timerId = window.setTimeout(() => {
      void refreshAuthSession();
    }, delayMs);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [currentUser, accessToken]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionRefreshManager />
      <Routes>
        <Route path="/signin" element={<PublicOnlyRoute><SignIn /></PublicOnlyRoute>} />
        <Route path="/signup" element={<PublicOnlyRoute><SignUp /></PublicOnlyRoute>} />
        <Route path="/*"      element={<ProtectedRoute><AppShell /></ProtectedRoute>} />
      </Routes>
    </BrowserRouter>
  );
}
