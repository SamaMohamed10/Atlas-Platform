import { Menu, Moon, Sun } from 'lucide-react';
import { useLayout } from './LayoutContext';
import { useAppStore } from '../../store/appStore';

type Props = {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
};

export function TopBar({ title, subtitle, actions }: Props) {
  const { sidebarOpen, toggleSidebar } = useLayout();
  const { state, setState } = useAppStore();
  const darkMode = state.theme === 'dark';

  return (
    <header className="h-16 flex items-center justify-between px-6 border-b border-border bg-bg-primary/80 backdrop-blur-sm sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggleSidebar}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
          aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <Menu size={16} />
        </button>
        <div>
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setState({ theme: darkMode ? 'light' : 'dark' })}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-500 hover:text-slate-200 hover:bg-slate-800/60 transition-colors"
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {darkMode ? <Sun size={13} /> : <Moon size={13} />}
          {darkMode ? 'Light' : 'Dark'}
        </button>
        {actions}
      </div>
    </header>
  );
}
