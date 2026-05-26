import { Bell, Menu, Search, Play } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useLayout } from './LayoutContext';

type Props = {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
};

export function TopBar({ title, subtitle, actions }: Props) {
  const { sidebarOpen, toggleSidebar } = useLayout();

  return (
    <header className="h-16 flex items-center justify-between px-6 border-b border-[#1e2d45] bg-[#080c14]/80 backdrop-blur-sm sticky top-0 z-30">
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
        {/* Search */}
        <div className="relative hidden md:flex items-center">
          <Search size={14} className="absolute left-3 text-slate-600" />
          <input
            type="text"
            placeholder="Search taxa, experiments..."
            className="pl-8 pr-4 py-1.5 text-xs bg-slate-900/60 border border-slate-800 rounded-lg text-slate-400 placeholder:text-slate-700 focus:outline-none focus:border-slate-700 w-52"
          />
        </div>

        {/* Pipeline status */}
        <Badge variant="emerald" dot>Pipeline Ready</Badge>

        {/* Notification */}
        <button className="relative w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800/60 transition-colors">
          <Bell size={16} />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400" />
        </button>

        {/* Run button */}
        {actions ?? (
          <Button variant="primary" size="sm" icon={<Play size={13} />}>
            Run Pipeline
          </Button>
        )}
      </div>
    </header>
  );
}
