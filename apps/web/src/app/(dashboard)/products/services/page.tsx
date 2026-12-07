import { Metadata } from 'next';

import { ServiceCatalog } from '../_components/service-catalog';

export const metadata: Metadata = {
  title: 'Dịch vụ',
  description: 'Quản lý dịch vụ không theo dõi tồn kho',
};

export default function ServicesPage() {
  return <ServiceCatalog />;
}
