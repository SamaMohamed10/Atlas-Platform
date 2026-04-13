import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  Download, Share2, BookOpen, TrendingUp, Award,
  BarChart2, Target, Sigma, ScatterChart, GitCompare,
  Microscope, Lock, CheckCircle, Info
} from 'lucide-react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, ResponsiveContainer,
  ScatterChart as ReScatterChart, Scatter, XAxis, YAxis, ZAxis,
  Tooltip, BarChart, Bar, Cell, ReferenceLine, Legend,
  LineChart, Line, CartesianGrid
} from 'recharts';
import { cn } from '../utils/cn';

const radarData = [
  { metric: 'ARI', value: 84, benchmark: 70 },
  { metric: 'NMI', value: 79, benchmark: 65 },
  { metric: 'Silhouette', value: 62, benchmark: 50 },
  { metric: 'Stability', value: 88, benchmark: 72 },
  { metric: 'Convergence', value: 75, benchmark: 60 },
];

const scatterData = Array.from({ length: 80 }, (_, i) => ({
  x: (Math.sin(i * 0.3) * 2 + (i % 4 < 2 ? 3 : -3)) + Math.random() * 1.2 - 0.6,
  y: (Math.cos(i * 0.3) * 2 + (i % 4 < 2 ? (i % 2 === 0 ? 2 : -2) : (i % 2 === 0 ? -1 : 1))) + Math.random() * 1.2 - 0.6,
  cluster: i % 4,
  subject: `S${String(Math.floor(i / 4) + 1).padStart(2, '0')}`,
}));

const clusterColors = ['#00c8d4', '#3b82f6', '#8b5cf6', '#10b981'];
const clusterNames = ['IBD-Active', 'IBD-Remission', 'Control', 'Transit'];

const daData = [
  { taxon: 'Faecalibacterium prausnitzii', log2fc: -2.8, pval: 0.0001, sig: true, direction: 'down' },
  { taxon: 'Akkermansia muciniphila', log2fc: 1.9, pval: 0.002, sig: true, direction: 'up' },
  { taxon: 'Bacteroides fragilis', log2fc: -1.4, pval: 0.031, sig: true, direction: 'down' },
  { taxon: 'Ruminococcus gnavus', log2fc: 2.3, pval: 0.0008, sig: true, direction: 'up' },
  { taxon: 'Bifidobacterium longum', log2fc: 1.1, pval: 0.08, sig: false, direction: 'up' },
  { taxon: 'Prevotella copri', log2fc: -0.9, pval: 0.12, sig: false, direction: 'down' },
  { taxon: 'Lachnospiraceae NK4A136', log2fc: -1.7, pval: 0.015, sig: true, direction: 'down' },
  { taxon: 'Roseburia intestinalis', log2fc: 2.1, pval: 0.003, sig: true, direction: 'up' },
];

const trajectoryData = [
  { tp: 'BL', s1: 2.1, s2: 3.8, s3: 1.6, s4: 4.1 },
  { tp: 'W2', s1: 1.8, s2: 3.5, s3: 1.9, s4: 3.8 },
  { tp: 'W4', s1: 1.4, s2: 3.9, s3: 2.3, s4: 3.5 },
  { tp: 'W8', s1: 1.9, s2: 4.2, s3: 2.7, s4: 3.2 },
  { tp: 'W12', s1: 2.4, s2: 4.5, s3: 3.1, s4: 3.0 },
  { tp: 'W24', s1: 2.8, s2: 4.3, s3: 3.4, s4: 2.9 },
];

const metricCards = [
  {
    label: 'Adjusted Rand Index',
    abbr: 'ARI',
    value: 0.84,
    benchmark: 0.70,
    icon: Target,
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/20',
    description: 'Measures clustering agreement corrected for chance. Range: [-1, 1]. Higher is better.',
    interpretation: 'Excellent — well above benchmark',
  },
  {
    label: 'Normalised Mutual Information',
    abbr: 'NMI',
    value: 0.79,
    benchmark: 0.65,
    icon: Sigma,
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    border: 'border-blue-500/20',
    description: 'Information-theoretic measure of cluster quality. Range: [0, 1]. Higher is better.',
    interpretation: 'Very good — strong cluster structure',
  },
  {
    label: 'Silhouette Score',
    abbr: 'SIL',
    value: 0.62,
    benchmark: 0.50,
    icon: BarChart2,
    color: 'text-violet-400',
    bg: 'bg-violet-500/10',
    border: 'border-violet-500/20',
    description: 'Measures intra-cluster cohesion vs inter-cluster separation. Range: [-1, 1].',
    interpretation: 'Good — clusters are well-separated',
  },
];

type Tab = 'metrics' | 'trajectory' | 'da' | 'report';

export function Evaluation() {
  const [activeTab, setActiveTab] = useState<Tab>('metrics');
  const [pinnedVersion] = useState('atlas-v1.0.0-pipeline-hash-a4f2c9b');

  const tabs: { id: Tab; label: string; icon: typeof Target }[] = [
    { id: 'metrics', label: 'Cluster Metrics', icon: Target },
    { id: 'trajectory', label: 'Trajectories', icon: ScatterChart },
    { id: 'da', label: 'Diff. Abundance', icon: GitCompare },
    { id: 'report', label: 'Report & Export', icon: BookOpen },
  ];

  return (
    <PageLayout
      title="Evaluation & Output"
      subtitle="Full Pipeline + Time Series · Run exp-002 · Completed in 11m 38s"
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<Share2 size={13} />}>Share</Button>
          <Button variant="primary" size="sm" icon={<Download size={13} />}>Export PDF</Button>
        </div>
      }
    >
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Metric Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {metricCards.map(m => {
            const Icon = m.icon;
            const delta = m.value - m.benchmark;
            return (
              <Card key={m.abbr} className={`p-5 ${m.border}`}>
                <div className="flex items-start justify-between mb-3">
                  <div className={`w-10 h-10 rounded-xl ${m.bg} flex items-center justify-center`}>
                    <Icon size={20} className={m.color} />
                  </div>
                  <Badge variant="emerald" dot>+{(delta * 100).toFixed(0)}% vs benchmark</Badge>
                </div>
                <p className="text-xs text-slate-500 mb-0.5">{m.label}</p>
                <div className="flex items-end gap-3">
                  <span className={`text-3xl font-black ${m.color}`}>{m.value.toFixed(2)}</span>
                  <div className="mb-1 text-xs text-slate-600">
                    <span>bench: </span>
                    <span className="text-slate-500">{m.benchmark.toFixed(2)}</span>
                  </div>
                </div>
                {/* Bar */}
                <div className="mt-3 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${m.color.replace('text', 'bg')}`}
                    style={{ width: `${m.value * 100}%` }}
                  />
                </div>
                <p className="text-[10px] text-slate-600 mt-2 flex items-center gap-1">
                  <TrendingUp size={10} className="text-emerald-500" />
                  {m.interpretation}
                </p>
              </Card>
            );
          })}
        </div>

        {/* Tab bar */}
        <div className="flex items-center gap-1 p-1 bg-slate-900/60 border border-[#1e2d45] rounded-2xl w-fit">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-150',
                  activeTab === tab.id
                    ? 'bg-gradient-to-r from-cyan-500/15 to-blue-500/10 text-cyan-300 border border-cyan-500/20'
                    : 'text-slate-500 hover:text-slate-300'
                )}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        {activeTab === 'metrics' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Radar */}
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Performance Radar</p>
                  <p className="text-xs text-slate-500">vs. HMP2 published benchmark</p>
                </div>
              </CardHeader>
              <CardBody className="flex justify-center">
                <ResponsiveContainer width="100%" height={280}>
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#1e2d45" />
                    <PolarAngleAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                    <Radar name="Atlas" dataKey="value" stroke="#00c8d4" fill="#00c8d4" fillOpacity={0.18} strokeWidth={2} />
                    <Radar name="Benchmark" dataKey="benchmark" stroke="#3b82f6" fill="none" strokeWidth={1.5} strokeDasharray="5 5" />
                    <Legend formatter={(v) => <span className="text-xs text-slate-400">{v}</span>} />
                    <Tooltip contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8 }} />
                  </RadarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            {/* Cluster quality bar */}
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Cluster Quality Breakdown</p>
                  <p className="text-xs text-slate-500">Per-cluster silhouette scores</p>
                </div>
              </CardHeader>
              <CardBody>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={clusterNames.map((n, i) => ({ name: n, score: [0.71, 0.68, 0.54, 0.55][i], color: clusterColors[i] }))} layout="vertical">
                    <XAxis type="number" domain={[0, 1]} tick={{ fill: '#475569', fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={false} width={90} />
                    <ReferenceLine x={0.5} stroke="#1e2d45" strokeDasharray="4 4" />
                    <Tooltip contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8 }} formatter={(v: number) => [v.toFixed(3), 'Silhouette']} />
                    <Bar dataKey="score" radius={[0, 6, 6, 0]}>
                      {clusterNames.map((_, i) => (
                        <Cell key={i} fill={clusterColors[i]} fillOpacity={0.8} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === 'trajectory' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Scatter / UMAP */}
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">UMAP Projection</p>
                  <p className="text-xs text-slate-500">Coloured by cluster assignment</p>
                </div>
                <div className="flex gap-1">
                  {clusterNames.map((n, i) => (
                    <span key={n} className="text-[10px] px-2 py-0.5 rounded-full border border-slate-800" style={{ color: clusterColors[i] }}>{n}</span>
                  ))}
                </div>
              </CardHeader>
              <CardBody>
                <ResponsiveContainer width="100%" height={280}>
                  <ReScatterChart>
                    <XAxis type="number" dataKey="x" name="UMAP-1" tick={{ fill: '#475569', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis type="number" dataKey="y" name="UMAP-2" tick={{ fill: '#475569', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <ZAxis range={[30, 30]} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3', stroke: '#1e2d45' }}
                      contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8, fontSize: 11 }}
                      formatter={(_v: unknown, _n: unknown, p: { payload?: { subject?: string; cluster?: number } }) => [p.payload?.subject, 'Subject']}
                    />
                    {[0, 1, 2, 3].map(c => (
                      <Scatter
                        key={c}
                        data={scatterData.filter(d => d.cluster === c)}
                        fill={clusterColors[c]}
                        fillOpacity={0.7}
                        name={clusterNames[c]}
                      />
                    ))}
                  </ReScatterChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            {/* Trajectory lines */}
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Subject Trajectories</p>
                  <p className="text-xs text-slate-500">Shannon diversity over time — 4 representative subjects</p>
                </div>
              </CardHeader>
              <CardBody>
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={trajectoryData}>
                    <CartesianGrid stroke="#1e2d45" strokeDasharray="4 4" />
                    <XAxis dataKey="tp" tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[1, 5]} tick={{ fill: '#475569', fontSize: 11 }} axisLine={false} tickLine={false} width={25} />
                    <Tooltip contentStyle={{ background: '#111827', border: '1px solid #1e2d45', borderRadius: 8, fontSize: 11 }} />
                    {['s1', 's2', 's3', 's4'].map((s, i) => (
                      <Line
                        key={s}
                        type="monotone"
                        dataKey={s}
                        stroke={clusterColors[i]}
                        strokeWidth={2}
                        dot={{ r: 3, fill: clusterColors[i] }}
                        name={`Subject ${i + 1}`}
                      />
                    ))}
                    <Legend formatter={(v) => <span className="text-xs text-slate-400">{v}</span>} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>
        )}

        {activeTab === 'da' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            <div className="lg:col-span-3">
              <Card>
                <CardHeader>
                  <div>
                    <p className="text-sm font-semibold text-slate-200">Differential Abundance</p>
                    <p className="text-xs text-slate-500">IBD-Active vs Control · DESeq2 · BH correction</p>
                  </div>
                  <Badge variant="rose">6 significant taxa</Badge>
                </CardHeader>
                <CardBody className="overflow-x-auto p-0">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#1e2d45]">
                        <th className="text-left text-slate-500 px-5 py-3 font-semibold">Taxon</th>
                        <th className="text-right text-slate-500 px-4 py-3 font-semibold">Log₂FC</th>
                        <th className="text-right text-slate-500 px-4 py-3 font-semibold">adj. p-val</th>
                        <th className="text-center text-slate-500 px-4 py-3 font-semibold">Sig.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {daData.map(row => (
                        <tr key={row.taxon} className="border-b border-[#0d1220] hover:bg-slate-900/30 transition-colors">
                          <td className="px-5 py-3 text-slate-300 font-medium italic">{row.taxon}</td>
                          <td className={cn('px-4 py-3 text-right font-mono font-semibold', row.direction === 'up' ? 'text-emerald-400' : 'text-rose-400')}>
                            {row.log2fc > 0 ? '+' : ''}{row.log2fc.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-400">
                            {row.pval < 0.001 ? row.pval.toExponential(1) : row.pval.toFixed(3)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {row.sig
                              ? <span className="text-emerald-400">✓</span>
                              : <span className="text-slate-700">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardBody>
              </Card>
            </div>

            <div className="lg:col-span-2">
              <Card className="p-5 h-full">
                <div className="flex items-center gap-2 mb-4">
                  <Microscope size={16} className="text-rose-400" />
                  <p className="text-sm font-semibold text-slate-200">Interpretation</p>
                </div>
                <div className="space-y-3 text-xs text-slate-400 leading-relaxed">
                  <p>
                    <span className="text-emerald-400 font-semibold">F. prausnitzii</span> is significantly depleted (log₂FC = −2.8) in IBD-Active patients, consistent with its known anti-inflammatory role.
                  </p>
                  <p>
                    <span className="text-emerald-400 font-semibold">R. gnavus</span> is elevated (log₂FC = +2.3), a known bloom-forming species in IBD flares.
                  </p>
                  <p>
                    Results are corrected using Benjamini-Hochberg FDR at α = 0.05. All 6 significant taxa pass the log₂FC threshold of ±1.5.
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2 p-3 bg-slate-900/50 rounded-xl">
                  <Info size={13} className="text-cyan-400 flex-shrink-0" />
                  <p className="text-[10px] text-slate-500">Method: DESeq2 with variance-stabilising transformation and Wald test.</p>
                </div>
              </Card>
            </div>
          </div>
        )}

        {activeTab === 'report' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              {/* Pipeline pin */}
              <Card className="p-5 border-violet-500/20">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center flex-shrink-0">
                    <Lock size={17} className="text-violet-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-200">Pipeline Version Pinned</p>
                    <p className="text-xs text-slate-500 mt-0.5">Reproducibility guaranteed — freeze & share this exact analysis state</p>
                  </div>
                  <Badge variant="violet" className="ml-auto flex-shrink-0">Pinned</Badge>
                </div>
                <div className="bg-slate-950/60 rounded-xl p-3 font-mono text-xs text-slate-400 break-all">
                  {pinnedVersion}
                </div>
                <div className="flex gap-3 mt-3">
                  <Button variant="outline" size="sm" icon={<Share2 size={12} />}>Share Pin</Button>
                  <Button variant="secondary" size="sm" icon={<BookOpen size={12} />}>View Manifest</Button>
                </div>
              </Card>

              {/* Report sections */}
              <Card>
                <CardHeader>
                  <p className="text-sm font-semibold text-slate-200">PDF Report Contents</p>
                  <Badge variant="cyan">Auto-generated</Badge>
                </CardHeader>
                <CardBody className="space-y-2">
                  {[
                    'Executive Summary',
                    'Dataset Description (312 samples, 2847 taxa)',
                    'Pipeline Configuration & Version Hash',
                    'Cluster Metrics (ARI, NMI, Silhouette)',
                    'UMAP Visualisation',
                    'Subject Trajectories',
                    'Differential Abundance Table',
                    'Methods Section (publication-ready)',
                    'References',
                  ].map((section, i) => (
                    <div key={i} className="flex items-center gap-3 py-2 border-b border-slate-900/60 last:border-0">
                      <CheckCircle size={14} className="text-emerald-400 flex-shrink-0" />
                      <span className="text-sm text-slate-400">{section}</span>
                    </div>
                  ))}
                </CardBody>
              </Card>
            </div>

            <div className="space-y-4">
              {/* Export */}
              <Card className="p-5">
                <p className="text-sm font-semibold text-slate-200 mb-4">Export Options</p>
                <div className="space-y-2">
                  {[
                    { label: 'Full PDF Report', desc: 'All metrics, charts & methods', format: 'PDF', icon: Download, primary: true },
                    { label: 'Metrics CSV', desc: 'Numerical results table', format: 'CSV', icon: Download, primary: false },
                    { label: 'Processed Data', desc: 'CLR-transformed matrix', format: 'TSV', icon: Download, primary: false },
                    { label: 'Cluster Labels', desc: 'Per-sample assignments', format: 'CSV', icon: Download, primary: false },
                    { label: 'UMAP Coordinates', desc: '2D embedding per sample', format: 'CSV', icon: Download, primary: false },
                  ].map(e => {
                    const Icon = e.icon;
                    return (
                      <button key={e.label} className={cn(
                        'w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all hover:scale-[1.01]',
                        e.primary
                          ? 'border-cyan-500/30 bg-cyan-500/5 hover:bg-cyan-500/10'
                          : 'border-slate-800 hover:border-slate-700 hover:bg-slate-900/40'
                      )}>
                        <Icon size={15} className={e.primary ? 'text-cyan-400' : 'text-slate-600'} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs font-semibold ${e.primary ? 'text-slate-200' : 'text-slate-400'}`}>{e.label}</p>
                          <p className="text-[10px] text-slate-600">{e.desc}</p>
                        </div>
                        <Badge variant="muted" className="text-[9px] flex-shrink-0">{e.format}</Badge>
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* Award / benchmark */}
              <Card className="p-4 border-emerald-500/20">
                <div className="flex items-center gap-2 mb-2">
                  <Award size={16} className="text-emerald-400" />
                  <p className="text-xs font-semibold text-emerald-300">Top 10% Performance</p>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  This run's ARI (0.84) ranks in the top 10% of published microbiome clustering benchmarks on HMP2-equivalent datasets.
                </p>
              </Card>
            </div>
          </div>
        )}
      </div>
    </PageLayout>
  );
}
