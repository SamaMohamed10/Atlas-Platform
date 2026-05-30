import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';

export function Home() {
  return (
    <PageLayout title="Home" subtitle="Atlas for microbiome analysis">
      <div className="max-w-3xl mx-auto">
        <Card className="p-6">
          <p className="text-sm text-slate-300">Atlas for microbiome analysis for now.</p>
        </Card>
      </div>
    </PageLayout>
  );
}
