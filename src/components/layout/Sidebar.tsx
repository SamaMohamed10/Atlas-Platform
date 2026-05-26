import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../../utils/cn';
import { signOutUser, useAuthStore } from '../../store/authStore';
import { useLayout } from './LayoutContext';
import {
  LayoutDashboard,
  Upload,
  Sliders,
  BarChart3,
  FlaskConical,
  Settings,
  HelpCircle,
  ChevronRight,
  LogOut,
} from 'lucide-react';

const navItems = [
  {
    group: 'WORKSPACE',
    items: [
      { path: '/', label: 'Dashboard', icon: LayoutDashboard },
      { path: '/ingest', label: 'Data Ingestion', icon: Upload, badge: '1' },
      { path: '/pipeline', label: 'Pipeline Builder', icon: Sliders, badge: '2' },
      { path: '/evaluation', label: 'Evaluation', icon: BarChart3, badge: '3' },
    ],
  },
  {
    group: 'EXPERIMENTS',
    items: [
      { path: '/experiments', label: 'MLflow Runs', icon: FlaskConical },
    ],
  },
  {
    group: 'SYSTEM',
    items: [
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/docs', label: 'Documentation', icon: HelpCircle },
    ],
  },
];

export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser } = useAuthStore();
  const { sidebarOpen, toggleSidebar } = useLayout();

  const handleSignOut = () => {
    signOutUser();
    navigate('/signin', { replace: true });
  };

  const initials = (currentUser?.name ?? 'AT')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <aside
      className={cn(
        'flex flex-col w-64 min-h-screen bg-bg-primary border-r border-border fixed left-0 top-0 bottom-0 z-40 transition-transform duration-200 ease-out',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 h-16 border-b border-[#1e2d45] bg-[#080c14]/80 backdrop-blur-sm">
        <button
          type="button"
          onClick={toggleSidebar}
          className="flex items-center gap-3 text-left group"
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <div className="relative w-9 h-9 shrink-0">
            <div className="absolute inset-0 rounded-xl bg-linear-to-br from-cyan-400 to-blue-600 opacity-20 blur-sm" />
            <div className="relative w-9 h-9 rounded-xl bg-linear-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 group-hover:shadow-cyan-500/40 transition-shadow">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="3" fill="white" />
                <circle cx="12" cy="4" r="2" fill="white" opacity="0.7" />
                <circle cx="12" cy="20" r="2" fill="white" opacity="0.7" />
                <circle cx="4" cy="12" r="2" fill="white" opacity="0.7" />
                <circle cx="20" cy="12" r="2" fill="white" opacity="0.7" />
                <line x1="12" y1="7" x2="12" y2="9" stroke="white" strokeWidth="1.5" opacity="0.5" />
                <line x1="12" y1="15" x2="12" y2="17" stroke="white" strokeWidth="1.5" opacity="0.5" />
                <line x1="7" y1="12" x2="9" y2="12" stroke="white" strokeWidth="1.5" opacity="0.5" />
                <line x1="15" y1="12" x2="17" y2="12" stroke="white" strokeWidth="1.5" opacity="0.5" />
              </svg>
            </div>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">Atlas</h1>
            <p className="text-[10px] text-slate-500 font-medium tracking-widest uppercase">Microbiome Platform</p>
          </div>
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
        {navItems.map(group => (
          <div key={group.group}>
            <p className="text-[10px] font-bold tracking-widest text-slate-600 px-3 mb-2">
              {group.group}
            </p>
            <div className="space-y-0.5">
              {group.items.map(item => {
                const Icon = item.icon;
                const isActive = location.pathname === item.path;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={cn(
                      'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group',
                      isActive
                        ? 'bg-linear-to-r from-cyan-500/15 to-blue-500/10 text-cyan-300 border border-cyan-500/20'
                        : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/50 border border-transparent'
                    )}
                  >
                    {isActive && (
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-cyan-400 rounded-r-full" />
                    )}
                    <Icon
                      size={17}
                      className={cn(
                        'shrink-0 transition-colors',
                        isActive ? 'text-cyan-400' : 'text-slate-600 group-hover:text-slate-400'
                      )}
                    />
                    <span className="flex-1">{item.label}</span>
                    {'badge' in item && item.badge && (
                      <span className={cn(
                        'w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0',
                        isActive
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'bg-slate-800 text-slate-600 group-hover:bg-slate-700'
                      )}>
                        {item.badge}
                      </span>
                    )}
                    {!('badge' in item) && isActive && (
                      <ChevronRight size={14} className="text-cyan-500/50" />
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-border">
        <div className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-slate-800/40 transition-colors">
          <div className="w-7 h-7 rounded-full bg-linear-to-br from-violet-500 to-blue-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
            {initials || 'AT'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-300 truncate">{currentUser?.name ?? 'Atlas User'}</p>
            <p className="text-[10px] text-slate-600 truncate">{currentUser?.email ?? 'No email'}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-300 hover:bg-slate-800/70 transition-colors"
            title="Sign out"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
