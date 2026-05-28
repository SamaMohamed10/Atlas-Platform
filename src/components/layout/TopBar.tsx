import { Menu, Play } from 'lucide-react';
import { Button } from '../ui/Button';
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
