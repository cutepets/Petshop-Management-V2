import { Metadata } from 'next';

import { ComboCatalog } from '../_components/combo-catalog';

export const metadata: Metadata = {
  title: 'Combo',
  description: 'Quản lý gói Combo và tồn kho thành phần',
};

export default function CombosPage() {
  return <ComboCatalog />;
}
