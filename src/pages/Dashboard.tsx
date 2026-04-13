import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getState } from '../store/appStore';
import {
  Upload, Sliders, BrainCircuit, BarChart3,
  ArrowRight, TrendingUp, FlaskConical,
  CheckCircle, Clock, AlertCircle, Dna,
  Activity, Layers
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip
} from 'recharts';

const workflowSteps = [
  {
    step: '01',
    label: 'Data Ingestion',
    desc: 'Upload abundance tables & metadata',
    icon: Upload,
    path: '/ingest',
    color: 'cyan' as const,
    done: false,
  },
  {
    step: '02',
    label: 'Pre-processing',
    desc: 'CLR/ILR, denoising, batch correction',
    icon: Sliders,
    path: '/pipeline',
    color: 'blue' as const,
    done: false,
  },
  {
    step: '03',
    label: 'Model Selection',
    desc: 'Choose algorithm + tune hyperparams',
    icon: BrainCircuit,
    path: '/models',
    color: 'violet' as const,
    done: false,
  },
  {
    step: '04',
    label: 'Evaluation',
    desc: 'Metrics, trajectories & reports',
    icon: BarChart3,
    path: '/evaluation',
    color: 'emerald' as const,
    done: false,
  },
];

const radarData = [
  { metric: 'ARI', value: 84, benchmark: 70 },
  { metric: 'NMI', value: 79, benchmark: 65 },
  { metric: 'Silhouette', value: 62, benchmark: 50 },
  { metric: 'Stability', value: 88, benchmark: 72 },
  { metric: 'Convergence', value: 75, benchmark: 60 },
];

const timelineData = [
  { week: 'W1', diversity: 3.2, evenness: 0.71 },
  { week: 'W2', diversity: 3.8, evenness: 0.74 },
  { week: 'W4', diversity: 3.1, evenness: 0.68 },
  { week: 'W6', diversity: 4.2, evenness: 0.82 },
  { week: 'W8', diversity: 4.5, evenness: 0.85 },
  { week: 'W10', diversity: 4.1, evenness: 0.79 },
  { week: 'W12', diversity: 4.8, evenness: 0.88 },
];

const statsCards = [
  { label: 'Taxa Profiled', value: '2,847', delta: '+12%', icon: Dna, color: 'text-cyan-400', bg: 'bg-cyan-500/10' },
  { label: 'Experiments Run', value: '3', delta: '1 active', icon: FlaskConical, color: 'text-violet-400', bg: 'bg-violet-500/10' },
  { label: 'Avg. ARI Score', value: '0.78', delta: '+0.07 vs baseline', icon: Activity, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  { label: 'Pipeline Steps', value: '5 / 6', delta: 'configured', icon: Layers, color: 'text-blue-400', bg: 'bg-blue-500/10' },
];

const statusIcon = (status: string) => {
  if (status === 'completed') return <CheckCircle size={14} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={14} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={14} className="text-rose-400" />;
};

export function Dashboard() {
  const { experiments } = getState();
  const navigate = useNavigate();

  return (
    <PageLayout
      title="Dashboard"
      subtitle="Microbiome Intelligence Platform · Atlas v1.0.0-alpha"
    >
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Hero Banner */}
        <div className="relative rounded-2xl border border-[#1e2d45] overflow-hidden">
          <div className="absolute inset-0 grid-bg opacity-40" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#080c14] via-[#0d1220]/80 to-transparent" />
          <div className="absolute right-0 top-0 w-96 h-full bg-gradient-to-l from-cyan-500/5 to-transparent" />
          <div className="relative px-8 py-8 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Badge variant="cyan" dot>Active Session</Badge>
                <Badge variant="muted">HMP2 Dataset</Badge>
              </div>
              <h1 className="text-3xl font-bold text-white mb-2">
                Welcome back,{' '}
                <span className="gradient-text-cyan">Dr. Bakr</span>
              </h1>
              <p className="text-slate-400 max-w-xl text-sm leading-relaxed">
                Your latest experiment achieved <span className="text-emerald-400 font-semibold">ARI 0.84</span> on the full pipeline run.
                Continue where you left off or start a new analysis session.
              </p>
              <div className="flex items-center gap-3 mt-5">
                <Button variant="primary" size="md" icon={<ArrowRight size={15} />} onClick={() => navigate('/pipeline')}>
                  Continue Pipeline
                </Button>
                <Button variant="secondary" size="md" onClick={() => navigate('/ingest')}>
                  New Dataset
                </Button>
              </div>
            </div>
            <div className="hidden lg:flex items-center justify-center w-56 h-40 opacity-80">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#1e2d45" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#475569', fontSize: 10 }} />
                  <Radar name="Atlas" dataKey="value" stroke="#00c8d4" fill="#00c8d4" fillOpacity={0.15} strokeWidth={2} />
                  <Radar name="Benchmark" dataKey="benchmark" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.08} strokeWidth={1} strokeDasharray="4 4" />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statsCards.map(s => {
            const Icon = s.icon;
            return (
              <Card key={s.label} className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">{s.label}</p>
                    <p className="text-2xl font-bold text-white">{s.value}</p>
                    <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                      <TrendingUp size={10} className="text-emerald-500" />
                      {s.delta}
                    </p>
                  </div>
                  <div className={`w-9 h-9 rounded-xl ${s.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={18} className={s.color} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Workflow Steps */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Analysis Workflow</h3>
            <div className="grid grid-cols-2 gap-4">
              {workflowSteps.map((s, i) => {
                const Icon = s.icon;
                const colorMap = {
                  cyan: { border: 'hover:border-cyan-500/40', icon: 'text-cyan-400', bg: 'bg-cyan-500/10', num: 'text-cyan-500' },
                  blue: { border: 'hover:border-blue-500/40', icon: 'text-blue-400', bg: 'bg-blue-500/10', num: 'text-blue-500' },
                  violet: { border: 'hover:border-violet-500/40', icon: 'text-violet-400', bg: 'bg-violet-500/10', num: 'text-violet-500' },
                  emerald: { border: 'hover:border-emerald-500/40', icon: 'text-emerald-400', bg: 'bg-emerald-500/10', num: 'text-emerald-500' },
                };
                const c = colorMap[s.color];
                return (
                  <Card
                    key={i}
                    className={`p-5 cursor-pointer transition-all duration-200 hover:scale-[1.02] ${c.border}`}
                    onClick={() => navigate(s.path)}
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div className={`w-10 h-10 rounded-xl ${c.bg} flex items-center justify-center`}>
                        <Icon size={20} className={c.icon} />
                      </div>
                      <span className={`text-2xl font-black opacity-20 ${c.num}`}>{s.step}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-slate-200 mb-1">{s.label}</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">{s.desc}</p>
                    <div className="flex items-center gap-1 mt-3 text-xs text-slate-600">
                      <ArrowRight size={12} />
                      <span>Configure</span>
                    </div>
                  </Card>
                );
              })}
            </div>

            {/* Diversity timeline */}
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Alpha Diversity Timeline</p>
                  <p className="text-xs text-slate-500">Shannon index · HMP2 Cohort A</p>
                </div>
                <Badge variant="cyan">Latest Run</Badge>
              </CardHeader>
              <CardBody className="pt-2">
                <ResponsiveContainer width="100%" height={160}>
                  <AreaChart data={timelineData}>
                    <defs>
                      <linearGradient id="divGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00c8d4" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#00c8d4" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="evenGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="week" tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} width={30} />
                    <Tooltip
                      contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8, fontSize: 12 }}
                      labelStyle={{ color: '#94a3b8' }}
                    />
                    <Area type="monotone" dataKey="diversity" stroke="#00c8d4" fill="url(#divGrad)" strokeWidth={2} name="Shannon Diversity" />
                    <Area type="monotone" dataKey="evenness" stroke="#3b82f6" fill="url(#evenGrad)" strokeWidth={2} name="Pielou Evenness" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>

          {/* Right panel: experiments */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Recent Experiments</h3>
              <button onClick={() => navigate('/experiments')} className="text-xs text-cyan-500 hover:text-cyan-300 transition-colors flex items-center gap-1">
                View all <ArrowRight size={11} />
              </button>
            </div>

            <div className="space-y-3">
              {experiments.map(exp => (
                <Card key={exp.id} className="p-4 hover:border-slate-700 cursor-pointer transition-all" onClick={() => navigate('/experiments')}>
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {statusIcon(exp.status)}
                      <span className="text-xs font-semibold text-slate-300 leading-tight">{exp.name}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 mb-3">
                    {exp.steps.slice(0, 3).map(s => (
                      <Badge key={s} variant="muted" className="text-[9px] px-1.5 py-0.5">{s.replace('_', ' ')}</Badge>
                    ))}
                    {exp.steps.length > 3 && (
                      <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">+{exp.steps.length - 3}</Badge>
                    )}
                  </div>
                  {exp.ari != null && (
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { l: 'ARI', v: exp.ari },
                        { l: 'NMI', v: exp.nmi },
                        { l: 'SIL', v: exp.silhouette },
                      ].map(m => (
                        <div key={m.l} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[9px] text-slate-600">{m.l}</p>
                          <p className="text-xs font-bold text-cyan-400">{m.v?.toFixed(2)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {exp.status === 'running' && (
                    <div className="mt-2 h-1 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full animate-pulse-slow" style={{ width: '65%' }} />
                    </div>
                  )}
                  <p className="text-[10px] text-slate-700 mt-2">
                    {new Date(exp.createdAt).toLocaleDateString()}
                    {exp.duration && ` · ${exp.duration}`}
                  </p>
                </Card>
              ))}
            </div>

            {/* Quick tips */}
            <Card className="p-4 border-dashed border-slate-800">
              <p className="text-xs font-semibold text-slate-500 mb-2">💡 Pro Tip</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Use <span className="text-slate-400 font-medium">Phylogenetic ILR</span> to encode evolutionary structure before clustering for up to 15% better ARI on diverse cohorts.
              </p>
            </Card>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
