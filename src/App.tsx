import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Sidebar } from './components/layout/Sidebar';
import { Dashboard } from './pages/Dashboard';
import { DataIngestion } from './pages/DataIngestion';
import { Pipeline } from './pages/Pipeline';
import { Evaluation } from './pages/Evaluation';
import { Experiments } from './pages/Experiments';
import { Settings } from './pages/Settings';
import { SignIn } from './pages/SignIn';
import { SignUp } from './pages/SignUp';
import { useAuthStore } from './store/authStore';

function AppShell() {
  return (
    <div className="min-h-screen bg-bg-primary text-slate-200">
      <Sidebar />
      <div className="ml-64 min-h-screen">
        <Routes>
          <Route path="/"            element={<Dashboard />} />
          <Route path="/ingest"      element={<DataIngestion />} />
          <Route path="/pipeline"    element={<Pipeline />} />
          {/* /models now goes to Pipeline — model selection is embedded there */}
          <Route path="/models"      element={<Navigate to="/pipeline" replace />} />
          <Route path="/evaluation"  element={<Evaluation />} />
          <Route path="/experiments" element={<Experiments />} />
          <Route path="/settings"    element={<Settings />} />
          <Route path="/docs"        element={<Navigate to="/settings" replace />} />
          <Route path="*"            element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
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

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/signin" element={<PublicOnlyRoute><SignIn /></PublicOnlyRoute>} />
        <Route path="/signup" element={<PublicOnlyRoute><SignUp /></PublicOnlyRoute>} />
        <Route path="/*"      element={<ProtectedRoute><AppShell /></ProtectedRoute>} />
      </Routes>
    </BrowserRouter>
  );
}
