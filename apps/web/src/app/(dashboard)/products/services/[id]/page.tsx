import { ServiceDetailView } from './_components/service-detail-view';

export default async function ServiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <ServiceDetailView serviceId={resolvedParams.id} />;
}
