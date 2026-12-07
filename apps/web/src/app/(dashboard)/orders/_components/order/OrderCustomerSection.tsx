'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Medal, Pencil, Plus, Search, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useCustomerSearch } from '@/components/search/use-commerce-search';
import { CustomerSearchResults } from '@/components/search/customer-search-results';
import { OrderStatusBadge, PaymentStatusBadge } from './order-badges';

const PosAddCustomerModal = dynamic(
  () =>
    import('@/app/(dashboard)/_shared/customer/components/AddCustomerModal').then(
      (mod) => mod.AddCustomerModal,
    ),
  { ssr: false },
);

const PetFormModal = dynamic(
  () => import('@/app/(dashboard)/pets/_components/pet-form-modal').then((mod) => mod.PetFormModal),
  { ssr: false },
);

const UnifiedPetProfile = dynamic(
  () => import('@/components/pet/UnifiedPetProfile').then((mod) => mod.UnifiedPetProfile),
  { ssr: false },
);

type Props = {
  customerId?: string;
  customerName?: string;
  cartItems?: any[];
  isEditing: boolean;
  onSelectCustomer: (id: string, name: string) => void;
  onRemoveCustomer: () => void;
  onSelectSuggestedService?: (service: any, petId: string, petName?: string) => void;
  col1HeaderNode?: React.ReactNode;
};

const CLOSED_ORDER_STATUSES = new Set([
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
  'FULLY_REFUNDED',
  'PARTIALLY_REFUNDED',
]);
const SETTLED_PAYMENT_STATUSES = new Set(['PAID', 'COMPLETED', 'REFUNDED']);

function formatMoney(value?: number | null) {
  return `${Number(value ?? 0).toLocaleString('vi-VN')}đ`;
}

export function OrderCustomerSection({
  customerId,
  customerName,
  cartItems,
  onSelectCustomer,
  onRemoveCustomer,
  onSelectSuggestedService,
  col1HeaderNode,
}: Props) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalData, setAddModalData] = useState<any>(null);
  const [showPetModal, setShowPetModal] = useState(false);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);

  const hasCustomer = !!customerId;
  const { data: customers = [] } = useCustomerSearch(query);

  const { data: customerDetail, refetch } = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: async () => {
      if (!customerId) return null;
      const res = await api.get(`/customers/${customerId}`);
      return res.data?.data || res.data;
    },
    enabled: !!customerId,
  });

  const handleSelectCustomer = (customer: any) => {
    onSelectCustomer(customer.id, customer.fullName || customer.name || 'Khách lẻ');
    setShowSearch(false);
    setQuery('');
  };

  const handleQuickAdd = () => {
    const isPhone = /^[0-9\-+\s]+$/.test(query);
    setAddModalData({
      fullName: isPhone ? '' : query,
      phone: isPhone ? query.replace(/[^0-9]/g, '') : '',
      address: '',
    });
    setShowSearch(false);
    setShowAddModal(true);
  };

  const handleCustomerSaved = (saved: any) => {
    onSelectCustomer(saved.id, saved.fullName);
    refetch();
    setShowAddModal(false);
    setQuery('');
  };

  const handlePetSaved = () => {
    refetch();
    setShowPetModal(false);
  };

  const handleSelectService = (service: any, petId: string, petName?: string) => {
    onSelectSuggestedService?.(service, petId, petName);
  };

  if (!hasCustomer) {
    return (
      <>
        <div className="flex min-w-0 flex-col justify-center gap-2 px-3.5 py-2.5 lg:min-w-[260px] lg:px-4 lg:py-3">
          {col1HeaderNode}
          <div className="relative">
            <div className="border-input-border bg-input focus-within:border-primary-500 focus-within:ring-primary-500/20 flex h-9 items-center gap-2 rounded-lg border px-2.5 transition-colors focus-within:ring-2">
              <Search size={14} className="text-foreground-muted shrink-0" />
              <input
                className="text-foreground-base placeholder:text-foreground-muted/75 min-w-0 flex-1 bg-transparent text-[13px] outline-none"
                placeholder="Tìm khách hàng (F4)"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setShowSearch(true);
                }}
                onFocus={() => setShowSearch(true)}
              />
            </div>

            {showSearch ? (
              <div className="border-border bg-background-secondary absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border shadow-xl">
                <CustomerSearchResults
                  customers={customers as any[]}
                  query={query}
                  variant="pos"
                  showGuest={false}
                  guestLabel="Khách lẻ"
                  onSelectGuest={() => {
                    onSelectCustomer('', 'Khách lẻ');
                    setShowSearch(false);
                  }}
                  onSelectCustomer={handleSelectCustomer}
                  onQuickAdd={handleQuickAdd}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="hidden flex-col justify-center px-4 py-3 lg:flex" />

        {showAddModal ? (
          <PosAddCustomerModal
            isOpen={showAddModal}
            onClose={() => setShowAddModal(false)}
            initialData={addModalData}
            onSaved={handleCustomerSaved}
          />
        ) : null}
      </>
    );
  }

  const pets: any[] = customerDetail?.pets ?? [];
  const openOrders: any[] = (customerDetail?.orders ?? []).filter((order: any) => {
    const isClosed = CLOSED_ORDER_STATUSES.has(String(order?.status ?? ''));
    const isSettled = SETTLED_PAYMENT_STATUSES.has(String(order?.paymentStatus ?? ''));
    return !isClosed || !isSettled;
  });
  const imgBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  return (
    <>
      <div className="relative flex min-w-0 flex-col justify-center gap-2 px-3.5 py-2.5 lg:min-w-[260px] lg:px-4 lg:py-3 xl:min-w-[290px]">
        <button
          type="button"
          onClick={onRemoveCustomer}
          className="text-foreground-muted absolute right-2.5 top-2.5 rounded-full p-1 transition-colors hover:bg-rose-500/10 hover:text-rose-600"
          title="Xóa khách hàng"
        >
          <X size={13} />
        </button>

        {col1HeaderNode}

        <div className="flex items-start gap-2.5 pr-5">
          <div className="bg-primary-600 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold uppercase text-white">
            {customerName?.charAt(0) || 'U'}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-foreground-base truncate text-[13.5px] font-bold leading-tight">
                {customerName}
              </span>
              {customerName?.toLowerCase() !== 'khách lẻ' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddModalData(customerDetail);
                    setShowAddModal(true);
                  }}
                  className="text-foreground-muted hover:text-primary-600 shrink-0 transition-colors"
                  title="Chỉnh sửa"
                >
                  <Pencil size={11} />
                </button>
              ) : null}
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                <Medal size={10} />
                {customerDetail?.points ?? 0} điểm
              </span>
              {!!customerDetail?.debtAmount && customerDetail.debtAmount > 0 ? (
                <span className="whitespace-nowrap text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  · Nợ {customerDetail.debtAmount.toLocaleString('vi-VN')}đ
                </span>
              ) : null}
            </div>

            {customerDetail?.phone ? (
              <div className="text-foreground-muted mt-0.5 text-[12px] leading-tight">
                {customerDetail.phone}
              </div>
            ) : null}

            {customerDetail?.address ? (
              <div className="text-foreground-muted mt-0.5 truncate text-[12px] leading-tight">
                {customerDetail.address}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-center gap-2 px-3.5 py-2.5 lg:min-w-[200px] lg:px-4 lg:py-3 xl:min-w-[240px]">
        <div className="flex flex-wrap items-start gap-1.5">
          {pets.map((pet: any) => (
            <button
              key={pet.id}
              type="button"
              onClick={() => setSelectedPetId(pet.id)}
              className="hover:border-border hover:bg-background-base flex items-center gap-1.5 rounded-lg border border-transparent px-1.5 py-1 text-left transition-colors"
              title={pet.name}
            >
              <div className="border-border bg-background-tertiary h-8 w-8 shrink-0 overflow-hidden rounded-full border">
                {pet.avatar ? (
                  <Image
                    src={
                      String(pet.avatar).startsWith('http') ? pet.avatar : `${imgBase}${pet.avatar}`
                    }
                    alt={pet.name}
                    className="h-full w-full object-cover"
                    width={64}
                    height={64}
                    unoptimized
                  />
                ) : (
                  <span className="text-foreground-muted flex h-full w-full items-center justify-center text-[13px] font-bold">
                    {pet.name?.charAt(0)?.toUpperCase()}
                  </span>
                )}
              </div>
              <span className="flex min-w-0 flex-col items-start gap-0.5 text-[11px] leading-tight">
                <span className="text-foreground-base max-w-[78px] truncate font-semibold">
                  {pet.name}
                </span>
                {pet.weight ? (
                  <span className="rounded bg-amber-500/10 px-1 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    {pet.weight}kg
                  </span>
                ) : null}
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowPetModal(true)}
            className="border-border hover:border-primary-500/60 hover:bg-background-base group flex items-center gap-1.5 rounded-lg border border-dashed px-2 py-1 transition-colors"
          >
            <div className="border-border text-foreground-muted group-hover:border-primary-500/60 group-hover:text-primary-600 flex h-8 w-8 items-center justify-center rounded-full border border-dashed transition-colors">
              <Plus size={14} />
            </div>
            <span className="text-foreground-muted group-hover:text-primary-600 text-[11px] font-medium transition-colors">
              Thêm
            </span>
          </button>
        </div>

        {openOrders.length > 0 ? (
          <div className="border-border space-y-1.5 border-t pt-2">
            <div className="text-foreground-muted text-[10px] font-semibold uppercase tracking-wider">
              Đơn chưa hoàn tất
            </div>
            <div className="space-y-1">
              {openOrders.slice(0, 4).map((order: any) => (
                <Link
                  key={order.id}
                  href={`/orders/${order.id}`}
                  className="border-border bg-background-base hover:border-primary-500/40 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-primary-600 dark:text-primary-400 truncate font-mono text-[11.5px] font-semibold">
                        {order.orderNumber || order.id}
                      </span>
                      <span className="text-foreground-muted text-[11px] tabular-nums">
                        {formatMoney(order.total)}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <OrderStatusBadge status={order.status} />
                    <PaymentStatusBadge status={order.paymentStatus} />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {showAddModal ? (
        <PosAddCustomerModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          initialData={addModalData}
          onSaved={handleCustomerSaved}
        />
      ) : null}

      {hasCustomer && customerDetail && showPetModal ? (
        <PetFormModal
          isOpen={showPetModal}
          onClose={() => setShowPetModal(false)}
          customerId={customerDetail.id}
          customerName={customerDetail.fullName}
          customerPhone={customerDetail.phone}
          onSaved={handlePetSaved}
        />
      ) : null}

      {hasCustomer && customerDetail && selectedPetId
        ? createPortal(
            <UnifiedPetProfile
              isOpen
              petId={selectedPetId}
              ownerName={customerDetail.fullName}
              onClose={() => setSelectedPetId(null)}
              onSelectService={handleSelectService}
              cartItemsOverride={cartItems}
              mode="pos"
            />,
            document.body,
          )
        : null}
    </>
  );
}
