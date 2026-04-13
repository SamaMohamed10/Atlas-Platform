import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getState } from '../store/appStore';
import {
  FlaskConical, Plus, CheckCircle, Clock, AlertCircle,
  ChevronDown, ChevronUp, BarChart3, Cpu, Copy, Trash2, Play,
  GitBranch, Filter, Search, SlidersHorizontal
} from 'lucide-react';
import { cn } from '../utils/cn';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  RadarChart, Radar, PolarGrid, PolarAngleAxis
} from 'recharts';
import type { ExperimentRun } from '../types';

function statusBadge(status: ExperimentRun['status']) {
  if (status === 'completed') return <Badge variant="emerald" dot>Completed</Badge>;
  if (status === 'running') return <Badge variant="amber" dot>Running</Badge>;
  return <Badge variant="rose" dot>Failed</Badge>;
}

function StatusIcon({ status }: { status: ExperimentRun['status'] }) {
  if (status === 'completed') return <CheckCircle size={16} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={16} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={16} className="text-rose-400" />;
}

const modelLabel: Record<string, string> = {
  supervised_classification: 'Supervised',
  contrastive_clustering: 'Contrastive',
  statistical: 'Statistical',
  time_series: 'Time Series',
};

const modelColor: Record<string, 'cyan' | 'blue' | 'violet' | 'emerald'> = {
  supervised_classification: 'cyan',
  contrastive_clustering: 'blue',
  statistical: 'violet',
  time_series: 'emerald',
};

const comparisonData = [
  { name: 'exp-001', ARI: 0.71, NMI: 0.68, SIL: 0.54 },
  { name: 'exp-002', ARI: 0.84, NMI: 0.79, SIL: 0.62 },
  { name: 'exp-003', ARI: 0, NMI: 0, SIL: 0 },
];

const radarData = [
  { metric: 'ARI', 'exp-001': 71, 'exp-002': 84 },
  { metric: 'NMI', 'exp-001': 68, 'exp-002': 79 },
  { metric: 'Silhouette', 'exp-001': 54, 'exp-002': 62 },
  { metric: 'Stability', 'exp-001': 70, 'exp-002': 88 },
  { metric: 'Conv.', 'exp-001': 65, 'exp-002': 75 },
];

export function Experiments() {
  const { experiments } = getState();
  const [expandedId, setExpandedId] = useState<string | null>('exp-002');
  const [searchQuery, setSearchQuery] = useState('');
  const [showComparison, setShowComparison] = useState(true);

  const filtered = experiments.filter(e =>
    e.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <PageLayout
      title="MLflow Experiments"
      subtitle={`${experiments.length} runs tracked · ${experiments.filter(e => e.status === 'completed').length} completed`}
      actions={
        <Button variant="primary" size="sm" icon={<Plus size={13} />}>
          New Experiment
        </Button>
      }
    >
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Toolbar */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" />
            <input
              type="text"
              placeholder="Search experiments..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-300 placeholder:text-slate-700 focus:outline-none focus:border-slate-700"
            />
          </div>
          <Button variant="secondary" size="sm" icon={<Filter size={13} />}>Filter</Button>
          <Button variant="secondary" size="sm" icon={<SlidersHorizontal size={13} />}>Sort by Metric</Button>
          <Button
            variant={showComparison ? 'outline' : 'secondary'}
            size="sm"
            icon={<BarChart3 size={13} />}
            onClick={() => setShowComparison(c => !c)}
          >
            Compare View
          </Button>
        </div>

        {/* Comparison Panel */}
        {showComparison && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <p className="text-sm font-semibold text-slate-200">Metric Comparison</p>
                <Badge variant="muted">All runs</Badge>
              </CardHeader>
              <CardBody className="pt-2">
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={comparisonData} barGap={4}>
                    <XAxis dataKey="name" tick={{ fill: '#475569', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 1]} tick={{ fill: '#475569', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8, fontSize: 11 }} />
                    <Bar dataKey="ARI" fill="#00c8d4" fillOpacity={0.8} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="NMI" fill="#3b82f6" fillOpacity={0.8} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="SIL" fill="#8b5cf6" fillOpacity={0.8} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="flex items-center gap-4 justify-center mt-1">
                  {[{ l: 'ARI', c: 'bg-cyan-500' }, { l: 'NMI', c: 'bg-blue-500' }, { l: 'SIL', c: 'bg-violet-500' }].map(m => (
                    <div key={m.l} className="flex items-center gap-1.5">
                      <div className={`w-2.5 h-2.5 rounded-sm ${m.c}`} />
                      <span className="text-xs text-slate-500">{m.l}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <p className="text-sm font-semibold text-slate-200">Radar Overlay</p>
                <Badge variant="muted">exp-001 vs exp-002</Badge>
              </CardHeader>
              <CardBody className="pt-0 flex justify-center">
                <ResponsiveContainer width="100%" height={200}>
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#1e2d45" />
                    <PolarAngleAxis dataKey="metric" tick={{ fill: '#475569', fontSize: 10 }} />
                    <Radar name="exp-001" dataKey="exp-001" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.1} strokeWidth={1.5} strokeDasharray="5 5" />
                    <Radar name="exp-002" dataKey="exp-002" stroke="#00c8d4" fill="#00c8d4" fillOpacity={0.15} strokeWidth={2} />
                    <Tooltip contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8, fontSize: 11 }} />
                  </RadarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>
        )}

        {/* Experiment runs */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest">All Runs</h3>
          {filtered.map(exp => {
            const isExpanded = expandedId === exp.id;
            const mc = modelColor[exp.model];

            return (
              <Card key={exp.id} className={cn('transition-all duration-200', isExpanded && 'border-slate-700')}>
                {/* Row header */}
                <div
                  className="flex items-center gap-4 px-5 py-4 cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : exp.id)}
                >
                  <StatusIcon status={exp.status} />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                      <p className="text-sm font-semibold text-slate-200">{exp.name}</p>
                      <Badge variant={mc}>{modelLabel[exp.model]}</Badge>
                      {statusBadge(exp.status)}
                    </div>
                    <p className="text-xs text-slate-600 font-mono">{exp.id}</p>
                  </div>

                  {/* Metrics inline */}
                  {exp.ari != null && (
                    <div className="hidden md:flex items-center gap-4">
                      {[
                        { l: 'ARI', v: exp.ari, c: 'text-cyan-400' },
                        { l: 'NMI', v: exp.nmi, c: 'text-blue-400' },
                        { l: 'SIL', v: exp.silhouette, c: 'text-violet-400' },
                      ].map(m => (
                        <div key={m.l} className="text-center">
                          <p className="text-[10px] text-slate-600">{m.l}</p>
                          <p className={`text-sm font-bold ${m.c}`}>{m.v?.toFixed(2)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {exp.status === 'running' && (
                    <div className="hidden md:flex items-center gap-2">
                      <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full w-2/3 bg-gradient-to-r from-amber-500 to-amber-400 rounded-full animate-pulse" />
                      </div>
                      <span className="text-xs text-amber-400">65%</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs text-slate-700">
                      {new Date(exp.createdAt).toLocaleDateString()}
                      {exp.duration && ` · ${exp.duration}`}
                    </span>
                    {isExpanded ? <ChevronUp size={14} className="text-slate-600" /> : <ChevronDown size={14} className="text-slate-600" />}
                  </div>
                </div>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="border-t border-[#1e2d45] px-5 pb-5 pt-4 space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {/* Steps */}
                      <div className="md:col-span-2">
                        <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-2">Pipeline Steps</p>
                        <div className="flex flex-wrap gap-1.5">
                          {exp.steps.map(s => (
                            <Badge key={s} variant="muted">{s.replace(/_/g, ' ')}</Badge>
                          ))}
                        </div>
                      </div>

                      {/* Compute */}
                      <div>
                        <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-2">Compute</p>
                        <div className="flex items-center gap-1.5">
                          <Cpu size={13} className="text-slate-600" />
                          <span className="text-xs text-slate-400">4 vCPU · 16 GB RAM</span>
                        </div>
                      </div>

                      {/* Version */}
                      <div>
                        <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider mb-2">Version Hash</p>
                        <span className="text-[10px] font-mono text-slate-500">{`atlas-pipeline-${exp.id.slice(-3)}f2c9b`}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-900">
                      <Button variant="secondary" size="sm" icon={<BarChart3 size={12} />}>View Results</Button>
                      <Button variant="secondary" size="sm" icon={<GitBranch size={12} />}>Fork Config</Button>
                      <Button variant="secondary" size="sm" icon={<Copy size={12} />}>Clone Run</Button>
                      <Button variant="secondary" size="sm" icon={<Play size={12} />}>Re-run</Button>
                      <div className="ml-auto">
                        <Button variant="danger" size="sm" icon={<Trash2 size={12} />}>Delete</Button>
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}

          {filtered.length === 0 && (
            <div className="text-center py-16 text-slate-600">
              <FlaskConical size={40} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">No experiments match your search</p>
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}
