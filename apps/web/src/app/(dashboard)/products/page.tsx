import { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { PageContainer } from '@/components/layout/PageLayout';
import { SapoManagedBanner } from '@/components/sapo/SapoManagedBanner';

const ProductList = dynamic(() =>
  import('./_components/product-list').then((mod) => mod.ProductList),
);

export const metadata: Metadata = {
  title: 'Sản phẩm',
  description: 'Quản lý sản phẩm',
};

export default function InventoryPage() {
  return (
    <PageContainer maxWidth="full" variant="data-list">
      <SapoManagedBanner surface="products" />
      <ProductList />
    </PageContainer>
  );
}
