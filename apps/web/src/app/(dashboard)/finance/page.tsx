import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageContainer } from '@/components/layout/PageLayout';
import { FinanceWorkspace } from './_components/finance-workspace';

export const metadata: Metadata = {
  title: 'Sổ quỹ',
  description: 'Theo dõi thu chi và dòng tiền tại quầy',
};

export default function FinancePage() {
  return (
    <PageContainer maxWidth="full" variant="data-list">
      <Suspense
        fallback={
          <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
            Đang tải sổ quỹ...
          </div>
        }
      >
        <FinanceWorkspace />
      </Suspense>
    </PageContainer>
  );
}
