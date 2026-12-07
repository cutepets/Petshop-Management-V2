import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageContainer } from '@/components/layout/PageLayout';
import { FinanceWorkspace } from '../_components/finance-workspace';

export const metadata: Metadata = {
  title: 'Chi tiết phiếu',
  description: 'Mở trực tiếp phiếu thu chi theo mã chứng từ',
};

export default function FinanceVoucherPage() {
  return (
    <PageContainer maxWidth="full" variant="data-list">
      <Suspense
        fallback={
          <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
            Đang tải chi tiết phiếu...
          </div>
        }
      >
        <FinanceWorkspace />
      </Suspense>
    </PageContainer>
  );
}
