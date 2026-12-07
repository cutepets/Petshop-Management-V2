'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Building2, ClipboardCheck, FileText, Package } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageLayout';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';

const TABS: PageTabItem[] = [
  { id: '/inventory/receipts', label: 'Phiếu nhập', icon: FileText },
  { id: '/inventory/stock', label: 'Tồn kho', icon: Package },
  { id: '/inventory/suppliers', label: 'Nhà cung cấp', icon: Building2 },
  { id: '/inventory/counting', label: 'Kiểm kho', icon: ClipboardCheck },
];

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();

  const activeTab = TABS.find((tab) => pathname.startsWith(tab.id))?.id ?? '/inventory/receipts';

  return (
    <PageContainer maxWidth="full" variant="data-list">
      <PageTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={(href) => router.push(href)}
        sticky={false}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {children}
      </div>
    </PageContainer>
  );
}
