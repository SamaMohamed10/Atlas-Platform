import { useNavigate } from 'react-router-dom';
import { ArrowRight, Database, FlaskConical, Layers3, PlayCircle, UploadCloud } from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { cn } from '../utils/cn';

export function Home() {
  const navigate = useNavigate();

  const steps = [
    {
      title: 'Upload your data',
      description: 'Bring in microbiome abundance tables and optional metadata from the ingestion flow.',
      icon: UploadCloud,
      accent: 'cyan',
    },
    {
      title: 'Shape the pipeline',
      description: 'Pick preprocessing steps, choose a model family, and tune the experiment before running it.',
      icon: Layers3,
      accent: 'violet',
    },
    {
      title: 'Run experiments',
      description: 'Launch supervised, unsupervised, self-supervised, or statistical workflows from one place.',
      icon: FlaskConical,
      accent: 'emerald',
    },
    {
      title: 'Review results',
      description: 'Inspect dashboard health, compare experiments, and share public runs when they are ready.',
      icon: Database,
      accent: 'blue',
    },
  ] as const;

  const highlights = [
    'Dataset ingestion with abundance and metadata support',
    'Pipeline building with preprocessing and model selection',
    'Experiment tracking, dashboard summaries, and public sharing',
    'Evaluation tools for comparing runs and reading results',
  ];

  return (
    <PageLayout title="Home" subtitle="A quick overview of how Atlas works">
      <div className="space-y-6 pb-6">
        <section className="relative overflow-hidden rounded-3xl border border-[#243553] bg-linear-to-br from-[#08111f] via-[#0b1322] to-[#04070f] shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
          <div className="absolute inset-0 grid-bg opacity-20" />
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="absolute -bottom-20 left-1/4 h-72 w-72 rounded-full bg-violet-500/10 blur-3xl" />
          <div className="relative grid gap-8 p-6 lg:grid-cols-[1.15fr_0.85fr] lg:p-8">
            <div className="space-y-5">
              <Badge variant="cyan" dot className="bg-cyan-500/10 backdrop-blur-sm">
                Atlas overview
              </Badge>
              <div className="space-y-3 max-w-2xl">
                <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                  A platform for microbiome analysis from raw data to experiment results.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-slate-300">
                  Atlas helps you upload datasets, prepare them for analysis, build pipelines,
                  run experiments, and inspect outcomes without jumping between disconnected tools.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button variant="primary" iconRight={<ArrowRight size={14} />} onClick={() => navigate('/ingest')}>
                  Start with data
                </Button>
                <Button variant="secondary" onClick={() => navigate('/dashboard')}>
                  Open dashboard
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {highlights.map(item => (
                  <div key={item} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-sm">
                    <p className="text-sm text-slate-200">{item}</p>
                  </div>
                ))}
              </div>
            </div>

            <Card className="border-white/10 bg-white/5 shadow-2xl shadow-cyan-950/20 backdrop-blur-md">
              <CardHeader className="px-5 py-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Workflow</p>
                  <h2 className="mt-1 text-lg font-semibold text-white">How Atlas moves work forward</h2>
                </div>
                <Badge variant="emerald">4 steps</Badge>
              </CardHeader>
              <CardBody className="space-y-4 p-5">
                {steps.map((step, index) => {
                  const Icon = step.icon;
                  return (
                    <div key={step.title} className="relative flex gap-4 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                      <div className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border',
                        step.accent === 'cyan' && 'border-cyan-500/20 bg-cyan-500/10 text-cyan-300',
                        step.accent === 'violet' && 'border-violet-500/20 bg-violet-500/10 text-violet-300',
                        step.accent === 'emerald' && 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
                        step.accent === 'blue' && 'border-blue-500/20 bg-blue-500/10 text-blue-300',
                      )}>
                        <Icon size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Step {index + 1}</span>
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-white">{step.title}</h3>
                        <p className="mt-1 text-sm leading-6 text-slate-400">{step.description}</p>
                      </div>
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          </div>
        </section>

        <section className="w-full">
          <Card className="w-full overflow-hidden border border-[#243553] bg-[#08111f]">
            <CardHeader className="items-start gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Video Demo</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Video demo to understand how Atlas works</h2>
              </div>
            </CardHeader>
            <CardBody className="p-0">
              <div className="relative aspect-video w-full overflow-hidden border-t border-dashed border-slate-700 bg-gradient-to-br from-slate-950 to-slate-900">
                <div className="absolute inset-0 grid-bg opacity-20" />
                <div className="absolute -right-20 -top-20 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl" />
                <div className="absolute -bottom-24 left-1/4 h-48 w-48 rounded-full bg-violet-500/10 blur-3xl" />
                <div className="relative flex h-full flex-col items-center justify-center px-6 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-cyan-500/20 bg-cyan-500/10 text-cyan-300 shadow-[0_0_30px_rgba(0,200,212,0.12)]">
                    <PlayCircle size={30} />
                  </div>
                  <h3 className="text-xl font-semibold text-white">Drop your video embed here</h3>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
                    Use this space for a short intro, demo video, or onboarding clip that explains Atlas to new users.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500">
                    <span className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1">YouTube iframe</span>
                    <span className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1">MP4 upload</span>
                    <span className="rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1">Demo walkthrough</span>
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>

        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Where to begin</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Suggested first move</h2>
              </div>
            </CardHeader>
            <CardBody>
              <p className="text-sm leading-6 text-slate-400">
                If you already have a dataset, go to ingestion first. If not, start by exploring the dashboard to see what exists.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">After upload</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Pipeline builder</h2>
              </div>
            </CardHeader>
            <CardBody>
              <p className="text-sm leading-6 text-slate-400">
                Combine preprocessing steps with the right model family to turn raw tables into experiments that can be compared.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Final output</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Experiment review</h2>
              </div>
            </CardHeader>
            <CardBody>
              <p className="text-sm leading-6 text-slate-400">
                Use the experiments area to inspect results, compare runs, and track what is ready to share.
              </p>
            </CardBody>
          </Card>
        </section>
      </div>
    </PageLayout>
  );
}
