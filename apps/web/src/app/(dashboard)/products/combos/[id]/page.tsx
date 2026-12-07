import { ComboDetailView } from './_components/combo-detail-view';

export default async function ComboDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <ComboDetailView comboId={resolvedParams.id} />;
}
