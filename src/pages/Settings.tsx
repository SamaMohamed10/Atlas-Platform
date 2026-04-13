import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';
import { useAppStore } from '../store/appStore';
import {
  Settings as SettingsIcon, Database, Server,
  Shield, Palette, Key, Save
} from 'lucide-react';

export function Settings() {
  const { state, setState } = useAppStore();
  const darkMode = state.theme === 'dark';
  const [notifications, setNotifications] = useState(true);
  const [autoSave, setAutoSave] = useState(true);
  const [telemetry, setTelemetry] = useState(false);

  return (
    <PageLayout title="Settings" subtitle="Configure your Atlas workspace preferences">
      <div className="max-w-3xl mx-auto space-y-6">

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Palette size={16} className="text-cyan-400" />
            <p className="text-sm font-semibold text-slate-200">Appearance</p>
          </div>
          <div className="space-y-4">
            <Toggle
              checked={darkMode}
              onChange={(checked) => setState({ theme: checked ? 'dark' : 'light' })}
              label="Dark Mode"
              description={darkMode ? 'Deep-space dark theme optimised for long analysis sessions' : 'High-contrast light theme for bright environments'}
              color="cyan"
            />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <SettingsIcon size={16} className="text-blue-400" />
            <p className="text-sm font-semibold text-slate-200">Workspace</p>
          </div>
          <div className="space-y-4">
            <Toggle checked={autoSave} onChange={setAutoSave} label="Auto-save pipeline configs" description="Automatically save pipeline and model configurations on change" color="blue" />
            <Toggle checked={notifications} onChange={setNotifications} label="Run completion notifications" description="Get notified when experiments finish or fail" color="blue" />
            <Toggle checked={telemetry} onChange={setTelemetry} label="Anonymous telemetry" description="Help improve Atlas by sharing anonymised usage statistics" color="blue" />
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Server size={16} className="text-violet-400" />
            <p className="text-sm font-semibold text-slate-200">Compute Backend</p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1.5 block">MLflow Tracking URI</label>
              <input defaultValue="http://localhost:5000" className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-violet-500/50 font-mono" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1.5 block">Max Parallel Workers</label>
              <input type="number" defaultValue={4} className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-violet-500/50 w-32" />
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Database size={16} className="text-emerald-400" />
            <p className="text-sm font-semibold text-slate-200">Data Storage</p>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-300">Workspace Storage</p>
                <p className="text-xs text-slate-500">Used: 2.4 GB of 50 GB</p>
              </div>
              <div className="w-40 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full w-[4.8%] bg-emerald-500 rounded-full" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 mb-1.5 block">Default Output Directory</label>
              <input defaultValue="/workspace/atlas-outputs" className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 font-mono focus:outline-none focus:border-emerald-500/50" />
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <Key size={16} className="text-amber-400" />
            <p className="text-sm font-semibold text-slate-200">API Keys</p>
            <Badge variant="amber">Admin only</Badge>
          </div>
          <p className="text-xs text-slate-500 mb-3">Manage API keys for external integrations (NCBI, EBI, custom databases).</p>
          <Button variant="outline" size="sm" icon={<Key size={13} />}>Manage Keys</Button>
        </Card>

        <Card className="p-5 border-rose-500/20">
          <div className="flex items-center gap-2 mb-4">
            <Shield size={16} className="text-rose-400" />
            <p className="text-sm font-semibold text-slate-200">Privacy & Data</p>
          </div>
          <div className="space-y-3">
            <p className="text-xs text-slate-500 leading-relaxed">
              All analysis data remains on your local infrastructure. Atlas does not transmit raw microbiome data to external servers.
            </p>
            <div className="flex gap-3">
              <Button variant="danger" size="sm">Clear All Data</Button>
              <Button variant="secondary" size="sm">Export Audit Log</Button>
            </div>
          </div>
        </Card>

        <div className="flex justify-end">
          <Button variant="primary" size="md" icon={<Save size={14} />}>Save Settings</Button>
        </div>
      </div>
    </PageLayout>
  );
}
