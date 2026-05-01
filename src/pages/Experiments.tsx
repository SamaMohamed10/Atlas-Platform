import { useMemo, useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getState } from '../store/appStore';
import {
  FlaskConical, Plus, Minus, CheckCircle, Clock, AlertCircle, Search
} from 'lucide-react';
import type { ExperimentRun, ModelType, PipelineStep } from '../types';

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

type ExperimentVisibility = 'user' | 'public';

type ExperimentCard = ExperimentRun & {
  owner: string;
  visibility: ExperimentVisibility;
  description: string;
  tags: string[];
  templateLabel?: string;
};

const publicExperiments: ExperimentCard[] = [
  {
    id: 'pub-001',
    name: 'IBD Cohort Preprocess v2',
    model: 'contrastive_clustering' as ModelType,
    steps: ['clr_ilr', 'batch_correction', 'prevalence', 'rarefaction'] as PipelineStep[],
    status: 'completed',
    ari: 0.76,
    nmi: 0.7,
    silhouette: 0.58,
    createdAt: '2025-05-28T10:12:00Z',
    duration: '9m 10s',
    owner: 'Dr. Chen',
    visibility: 'public',
    description: 'Optimized preprocessing flow for IBD multi-site cohorts with CLR + batch correction.',
    tags: ['ibd', 'multi-site', 'preprocess'],
    templateLabel: 'Preprocess v2',
  },
  {
    id: 'pub-002',
    name: 'CRC Time-Series Atlas',
    model: 'time_series' as ModelType,
    steps: ['zero_inflation', 'phylogenetic_ilr', 'prevalence'] as PipelineStep[],
    status: 'completed',
    ari: 0.69,
    nmi: 0.64,
    silhouette: 0.51,
    createdAt: '2025-05-22T08:44:00Z',
    duration: '13m 40s',
    owner: 'GenomeLab',
    visibility: 'public',
    description: 'Longitudinal CRC model tuned for seasonal microbiome patterns.',
    tags: ['crc', 'time-series', 'longitudinal'],
    templateLabel: 'Temporal CRC',
  },
  {
    id: 'pub-003',
    name: 'Neonatal Gut Pipeline',
    model: 'supervised_classification' as ModelType,
    steps: ['rarefaction', 'prevalence', 'clr_ilr'] as PipelineStep[],
    status: 'completed',
    ari: 0.73,
    nmi: 0.66,
    silhouette: 0.55,
    createdAt: '2025-05-18T16:05:00Z',
    duration: '7m 02s',
    owner: 'BioAtlas',
    visibility: 'public',
    description: 'Template for neonatal gut signatures with mild batch correction.',
    tags: ['neonatal', 'signature', 'template'],
    templateLabel: 'Neonatal v1',
  },
];

export function Experiments() {
  const { experiments } = getState();
  const [userQuery, setUserQuery] = useState('');
  const [publicQuery, setPublicQuery] = useState('');
  const [userStatus, setUserStatus] = useState<'all' | ExperimentRun['status']>('all');
  const [publicStatus, setPublicStatus] = useState<'all' | ExperimentRun['status']>('all');
  const [attachedIds, setAttachedIds] = useState<string[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<string[]>([]);

  const userExperiments = useMemo<ExperimentCard[]>(() => (
    experiments.map(exp => ({
      ...exp,
      owner: 'You',
      visibility: 'user',
      description: 'Private run from your workspace timeline.',
      tags: [exp.model, ...exp.steps].map(tag => tag.replace('_', ' ')),
    }))
  ), [experiments]);

  const matchesFilters = (exp: ExperimentCard, query: string, status: 'all' | ExperimentRun['status']) => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || [
      exp.name,
      exp.owner,
      exp.description,
      exp.model,
      exp.tags.join(' '),
    ].some(value => value.toLowerCase().includes(q));
    const matchesStatus = status === 'all' ? true : exp.status === status;
    return matchesQuery && matchesStatus;
  };

  const filteredUserExperiments = useMemo(
    () => userExperiments.filter(exp => matchesFilters(exp, userQuery, userStatus)),
    [userExperiments, userQuery, userStatus]
  );

  const filteredPublicExperiments = useMemo(
    () => publicExperiments.filter(exp => matchesFilters(exp, publicQuery, publicStatus)),
    [publicQuery, publicStatus]
  );

  const attachedExperiments = useMemo(() => {
    const all = [...userExperiments, ...publicExperiments];
    const map = new Map(all.map(exp => [exp.id, exp]));
    return attachedIds.map(id => map.get(id)).filter(Boolean) as ExperimentCard[];
  }, [attachedIds, userExperiments]);

  const toggleAttach = (id: string) => {
    setAttachedIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  };

  const toggleSave = (id: string) => {
    setSavedTemplates(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  };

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
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">MLflow Runs</h3>
            <p className="text-xs text-slate-600">Private experiments and public templates from the Atlas community.</p>
          </div>
          <Badge variant="muted">MLflow Sync</Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">Your Experiments</h4>
                <Badge variant="cyan">{filteredUserExperiments.length} runs</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
                  <input
                    value={userQuery}
                    onChange={event => setUserQuery(event.target.value)}
                    placeholder="Search your runs, models, tags..."
                    className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <select
                  value={userStatus}
                  onChange={event => setUserStatus(event.target.value as ExperimentRun['status'] | 'all')}
                  className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50"
                >
                  <option value="all">All statuses</option>
                  <option value="running">Running</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
              <div className="space-y-3">
                {filteredUserExperiments.map(exp => (
                  <Card key={exp.id} className="p-4 border-slate-800/80">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <StatusIcon status={exp.status} />
                          <p className="text-sm font-semibold text-slate-200">{exp.name}</p>
                          <Badge variant="muted" className="text-[10px]">Private</Badge>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{exp.description}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={attachedIds.includes(exp.id) ? <Minus size={14} /> : <Plus size={14} />}
                        onClick={() => toggleAttach(exp.id)}
                      >
                        {attachedIds.includes(exp.id) ? 'Detach' : 'Attach'}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-3">
                      {exp.tags.map(tag => (
                        <Badge key={tag} variant="muted" className="text-[9px] px-1.5 py-0.5">{tag}</Badge>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      {[
                        { l: 'ARI', v: exp.ari },
                        { l: 'NMI', v: exp.nmi },
                        { l: 'SIL', v: exp.silhouette },
                      ].map(metric => (
                        <div key={metric.l} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[9px] text-slate-600">{metric.l}</p>
                          <p className="text-xs font-bold text-cyan-400">{metric.v?.toFixed(2) ?? '--'}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                      <span>{new Date(exp.createdAt).toLocaleDateString()}</span>
                      <span>{exp.duration ?? 'Active run'}</span>
                    </div>
                  </Card>
                ))}

                {filteredUserExperiments.length === 0 && (
                  <div className="text-center py-10 text-slate-600">
                    <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No experiments match your search</p>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">Public Experiments</h4>
                <Badge variant="blue">{filteredPublicExperiments.length} templates</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
                  <input
                    value={publicQuery}
                    onChange={event => setPublicQuery(event.target.value)}
                    placeholder="Search public experiments..."
                    className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/50"
                  />
                </div>
                <select
                  value={publicStatus}
                  onChange={event => setPublicStatus(event.target.value as ExperimentRun['status'] | 'all')}
                  className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500/50"
                >
                  <option value="all">All statuses</option>
                  <option value="running">Running</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
              <div className="space-y-3">
                {filteredPublicExperiments.map(exp => (
                  <Card key={exp.id} className="p-4 border-slate-800/80">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <StatusIcon status={exp.status} />
                          <p className="text-sm font-semibold text-slate-200">{exp.name}</p>
                          <Badge variant="muted" className="text-[10px]">Public</Badge>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{exp.description}</p>
                        <p className="text-[10px] text-slate-600 mt-2">Shared by {exp.owner}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={attachedIds.includes(exp.id) ? <Minus size={14} /> : <Plus size={14} />}
                          onClick={() => toggleAttach(exp.id)}
                        >
                          {attachedIds.includes(exp.id) ? 'Detach' : 'Attach'}
                        </Button>
                        <Button
                          variant={savedTemplates.includes(exp.id) ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => toggleSave(exp.id)}
                        >
                          {savedTemplates.includes(exp.id) ? 'Saved' : 'Save for me'}
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 mt-3">
                      {exp.tags.map(tag => (
                        <Badge key={tag} variant="muted" className="text-[9px] px-1.5 py-0.5">{tag}</Badge>
                      ))}
                      {exp.templateLabel && (
                        <Badge variant="cyan" className="text-[9px] px-1.5 py-0.5">{exp.templateLabel}</Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      {[
                        { l: 'ARI', v: exp.ari },
                        { l: 'NMI', v: exp.nmi },
                        { l: 'SIL', v: exp.silhouette },
                      ].map(metric => (
                        <div key={metric.l} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                          <p className="text-[9px] text-slate-600">{metric.l}</p>
                          <p className="text-xs font-bold text-blue-400">{metric.v?.toFixed(2) ?? '--'}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                      <span>{new Date(exp.createdAt).toLocaleDateString()}</span>
                      <span>{exp.duration ?? 'Active run'}</span>
                    </div>
                  </Card>
                ))}

                {filteredPublicExperiments.length === 0 && (
                  <div className="text-center py-10 text-slate-600">
                    <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No public experiments match your search</p>
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-200">Atlas Copilot (Mock)</h4>
                  <p className="text-xs text-slate-600">Attach experiments to ask questions or run actions.</p>
                </div>
                <Badge variant="muted">Beta</Badge>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] text-slate-500">Attached experiments</p>
                {attachedExperiments.length === 0 && (
                  <p className="text-xs text-slate-600">No experiments attached yet.</p>
                )}
                {attachedExperiments.map(exp => (
                  <div key={exp.id} className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                    <div>
                      <p className="text-xs text-slate-200 font-semibold">{exp.name}</p>
                      <p className="text-[10px] text-slate-600">{exp.visibility === 'public' ? 'Public' : 'Private'} · {exp.owner}</p>
                    </div>
                    <Button variant="ghost" size="sm" icon={<Minus size={12} />} onClick={() => toggleAttach(exp.id)}>
                      Detach
                    </Button>
                  </div>
                ))}
              </div>
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="text-xs text-slate-500">Atlas Copilot</div>
                <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
                  I can summarize attached experiments, compare runs, or draft a pipeline preset.
                </div>
                <div className="text-xs text-slate-600">Try: “Compare ARI across attached experiments.”</div>
              </div>
              <div className="space-y-2">
                <textarea
                  rows={3}
                  placeholder="Ask Atlas Copilot about the attached experiments..."
                  className="w-full resize-none bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                />
                <Button variant="primary" size="sm">Send</Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
