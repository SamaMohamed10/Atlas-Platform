import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getState } from '../store/appStore';
import { Download, FlaskConical } from 'lucide-react';

type Metric = {
  name: string;
  value: number | null;
  description: string;
  unit?: string;
};

type ExportPreviewProps = {
  open: boolean;
  datasetName: string;
  datasetDescription: string;
  pipelineSteps: string[];
  modelLabel: string;
  metrics: Metric[];
  onClose: () => void;
};

function ExportPreview({
  open,
  datasetName,
  datasetDescription,
  pipelineSteps,
  modelLabel,
  metrics,
  onClose,
}: ExportPreviewProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">Export PDF Preview</h3>
            <p className="text-xs text-slate-500">Includes dataset, pipeline, and evaluation metrics.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Dataset</p>
            <p className="text-sm font-semibold text-slate-200">{datasetName}</p>
            <p className="text-xs text-slate-500 mt-1">{datasetDescription}</p>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-slate-500">Pipeline Used</p>
            <p className="text-sm font-semibold text-slate-200">{modelLabel}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              {pipelineSteps.length === 0 && <Badge variant="muted">No steps</Badge>}
              {pipelineSteps.map(step => (
                <Badge key={step} variant="muted">{step}</Badge>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-slate-500 mb-2">Evaluation Metrics</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {metrics.map(metric => (
                <div key={metric.name} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
                  <div>
                    <p className="text-xs text-slate-500">{metric.name}</p>
                    <p className="text-sm font-semibold text-slate-200">{metric.description}</p>
                  </div>
                  <p className="text-sm font-bold text-cyan-400">
                    {metric.value != null ? metric.value.toFixed(2) : '--'}
                    {metric.unit ? <span className="text-xs text-slate-500 ml-1">{metric.unit}</span> : null}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="outline" size="sm" icon={<Download size={12} />}>
            Download PDF
          </Button>
        </div>
      </div>
    </div>
  );
}

const metricsByExperiment: Record<string, Metric[]> = {
  'exp-001': [
    {
      name: 'ARI',
      value: 0.71,
      description: 'Measures clustering agreement corrected for chance. Range: [-1, 1]. Higher is better.',
    },
    {
      name: 'NMI',
      value: 0.68,
      description: 'Information-theoretic cluster agreement. Range: [0, 1]. Higher is better.',
    },
    {
      name: 'Silhouette',
      value: 0.54,
      description: 'Cohesion vs separation of clusters. Range: [-1, 1]. Higher is better.',
    },
  ],
  'exp-002': [
    {
      name: 'ARI',
      value: 0.84,
      description: 'Measures clustering agreement corrected for chance. Range: [-1, 1]. Higher is better.',
    },
    {
      name: 'NMI',
      value: 0.79,
      description: 'Information-theoretic cluster agreement. Range: [0, 1]. Higher is better.',
    },
    {
      name: 'Silhouette',
      value: 0.62,
      description: 'Cohesion vs separation of clusters. Range: [-1, 1]. Higher is better.',
    },
  ],
  'exp-003': [
    {
      name: 'Stability',
      value: 0.74,
      description: 'Consistency of clusters across resampling. Higher is better.',
    },
    {
      name: 'Convergence',
      value: 0.88,
      description: 'Model optimization convergence score. Higher is better.',
    },
    {
      name: 'Silhouette',
      value: 0.58,
      description: 'Cohesion vs separation of clusters. Range: [-1, 1]. Higher is better.',
    },
  ],
};

export function Evaluation() {
  const { experiments } = getState();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const initialId = params.get('experiment') ?? experiments[0]?.id ?? '';
  const [selectedExperimentId, setSelectedExperimentId] = useState(initialId);

  const selectedExperiment = useMemo(
    () => experiments.find(exp => exp.id === selectedExperimentId) ?? experiments[0],
    [experiments, selectedExperimentId]
  );
  const [exportOpen, setExportOpen] = useState(false);

  const datasetName = 'Atlas Dataset';
  const datasetDescription = 'Uploaded cohort ready for evaluation.';

  const metrics = metricsByExperiment[selectedExperiment?.id ?? ''] ?? [
    {
      name: 'ARI',
      value: selectedExperiment?.ari ?? null,
      description: 'Measures clustering agreement corrected for chance. Range: [-1, 1]. Higher is better.',
    },
    {
      name: 'NMI',
      value: selectedExperiment?.nmi ?? null,
      description: 'Information-theoretic cluster agreement. Range: [0, 1]. Higher is better.',
    },
    {
      name: 'Silhouette',
      value: selectedExperiment?.silhouette ?? null,
      description: 'Cohesion vs separation of clusters. Range: [-1, 1]. Higher is better.',
    },
  ];

  const pipelineInfo = selectedExperiment
    ? {
        preprocessing: selectedExperiment.steps.map(step => step.replace('_', ' ')),
        model: selectedExperiment.model,
      }
    : {
        preprocessing: [],
        model: 'Unknown',
      };

  const handleExportPdf = () => {
    setExportOpen(true);
  };

  return (
    <PageLayout
      title="Evaluation"
      subtitle="Review results for a specific experiment"
      actions={
        <Button variant="primary" size="sm" icon={<Download size={13} />} onClick={handleExportPdf}>
          Export PDF
        </Button>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <Card className="p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs text-slate-500">Select Experiment</p>
              <div className="flex items-center gap-2 mt-1">
                <FlaskConical size={16} className="text-cyan-400" />
                <p className="text-sm font-semibold text-slate-200">Evaluation Setup</p>
              </div>
            </div>
            <select
              value={selectedExperimentId}
              onChange={event => setSelectedExperimentId(event.target.value)}
              className="w-full md:w-80 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
            >
              {experiments.map(exp => (
                <option key={exp.id} value={exp.id}>
                  {exp.name} · {exp.id}
                </option>
              ))}
            </select>
          </div>
        </Card>

        <div>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Evaluation Metrics</h3>
              <p className="text-xs text-slate-600">Metric names and descriptions are provided by the backend.</p>
            </div>
            <Badge variant="muted">{metrics.length} metrics</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {metrics.map(metric => (
              <Card key={metric.name} className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-slate-500">{metric.name}</p>
                    <p className="text-2xl font-bold text-cyan-400">
                      {metric.value != null ? metric.value.toFixed(2) : '--'}
                      {metric.unit ? <span className="text-sm text-slate-500 ml-1">{metric.unit}</span> : null}
                    </p>
                  </div>
                  <Badge variant="cyan">Metric</Badge>
                </div>
                <p className="text-[11px] text-slate-500 mt-3 leading-relaxed">{metric.description}</p>
              </Card>
            ))}
          </div>
        </div>
      </div>

      <ExportPreview
        open={exportOpen}
        datasetName={datasetName}
        datasetDescription={datasetDescription}
        pipelineSteps={pipelineInfo.preprocessing}
        modelLabel={pipelineInfo.model}
        metrics={metrics}
        onClose={() => setExportOpen(false)}
      />
    </PageLayout>
  );
}
