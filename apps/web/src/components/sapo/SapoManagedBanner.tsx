'use client';

import { Link2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

type SapoConnection = {
  mode?: 'INDEPENDENT' | 'SAPO_LINKED';
  tenantDomain?: string;
  isActive?: boolean;
};

export function SapoManagedBanner({ surface }: { surface: 'products' | 'stock' }) {
  const { data } = useQuery({
    queryKey: ['sapo', 'connection', 'managed-banner'],
    queryFn: async () => {
      const response = await api.get('/sapo/connection');
      return response.data as SapoConnection | null;
    },
  });

  if (data?.mode !== 'SAPO_LINKED' || !data.isActive) return null;

  const label = surface === 'products' ? 'san pham va bien the' : 'ton kho';

  return (
    <div className="mb-4 flex items-center gap-3 rounded-2xl border border-primary-500/20 bg-primary-500/10 px-4 py-3 text-sm text-primary-600">
      <Link2 size={18} className="shrink-0" />
      <span className="font-semibold">Managed by Sapo:</span>
      <span className="text-foreground-secondary">
        {label} dang lay Sapo lam nguon chinh
        {data.tenantDomain ? ` (${data.tenantDomain})` : ''}.
      </span>
    </div>
  );
}
