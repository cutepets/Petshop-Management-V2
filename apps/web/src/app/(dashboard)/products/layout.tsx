'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Boxes, Clock3, Package } from 'lucide-react';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';

const PRODUCT_TABS: PageTabItem[] = [
  { id: '/products', label: 'Sản phẩm', icon: Package },
  { id: '/products/services', label: 'Dịch vụ', icon: Clock3 },
  { id: '/products/combos', label: 'Combo', icon: Boxes },
];

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const router = useRouter();

  const activeTab = pathname.startsWith('/products/services')
    ? '/products/services'
    : pathname.startsWith('/products/combos')
      ? '/products/combos'
      : '/products';

  return (
    <div
      data-datalist-page
      className="bg-background-base flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
    >
      <PageTabs
        tabs={PRODUCT_TABS}
        activeTab={activeTab}
        onChange={(tabId) => router.push(tabId)}
        sticky={false}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {children}
      </div>
    </div>
  );
}
