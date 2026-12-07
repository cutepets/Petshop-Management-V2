'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Medal, Pencil, Plus, Search, UserRound, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useActiveTab, usePosStore } from '@/stores/pos.store';
import { CustomerSearchResults } from '@/components/search/customer-search-results';
import { useCustomerSearch } from '@/components/search/use-commerce-search';
import { AddCustomerModal as PosAddCustomerModal } from '@/app/(dashboard)/_shared/customer/components/AddCustomerModal';
import { PetFormModal } from '../../pets/_components/pet-form-modal';
import { UnifiedPetProfile } from '@/components/pet/UnifiedPetProfile';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from '@/app/(dashboard)/orders/_components/order/order-badges';

export type CustomerCallbacks = {
  customerId?: string;
  customerName?: string;
  onSelectCustomer: (id: string, name: string) => void;
  onRemoveCustomer: () => void;
};

export interface PosCustomerV1Props {
  onSelectSuggestedService?: (service: any, petId: string, petName?: string) => void;
  callbacks?: CustomerCallbacks;
  theme?: 'pos' | 'system';
}

const CLOSED_ORDER_STATUSES = new Set([
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
  'FULLY_REFUNDED',
  'PARTIALLY_REFUNDED',
]);
const SETTLED_PAYMENT_STATUSES = new Set(['PAID', 'COMPLETED', 'REFUNDED']);

function formatCustomerPoints(value?: number | null) {
  const points = Number(value ?? 0);
  const safePoints = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  return safePoints.toLocaleString('vi-VN');
}

function formatMoney(value?: number | null) {
  return `${Number(value ?? 0).toLocaleString('vi-VN')}đ`;
}

export function PosCustomerV1({
  onSelectSuggestedService,
  callbacks,
  theme = 'system',
}: PosCustomerV1Props) {
  const [showCustomerSearch, setShowCustomerSearch] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [customerModalData, setCustomerModalData] = useState<any>(null);
  const [showPetModal, setShowPetModal] = useState(false);
  const [selectedPetId, setSelectedPetId] = useState<string | null>(null);

  const setCustomer = usePosStore((state) => state.setCustomer);
  const setCustomerPricing = usePosStore((state) => state.setCustomerPricing);
  const setCustomerPoints = usePosStore((state) => state.setCustomerPoints);
  const activeTab = useActiveTab();

  const customerId = callbacks ? callbacks.customerId : activeTab?.customerId;
  const customerDisplayName = callbacks ? callbacks.customerName : activeTab?.customerName;

  const { data: customers = [] } = useCustomerSearch(customerQuery);

  const { data: customerDetail, refetch: refetchCustomerDetail } = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: async () => {
      if (!customerId) return null;
      const res = await api.get(`/customers/${customerId}`);
      return res.data?.data || res.data;
    },
    enabled: !!customerId,
  });

  const handleQuickAddClick = () => {
    const isPhone = /^[0-9\-+\s]+$/.test(customerQuery);
    setCustomerModalData({
      fullName: isPhone ? '' : customerQuery,
      phone: isPhone ? customerQuery.replace(/[^0-9]/g, '') : '',
      address: '',
    });
    setShowCustomerSearch(false);
    setShowCustomerModal(true);
  };

  const handleEditCustomerClick = () => {
    if (!customerDetail) return;
    setCustomerModalData(customerDetail);
    setShowCustomerModal(true);
  };

  const handleCustomerSaved = (savedCustomer: any) => {
    if (callbacks) {
      callbacks.onSelectCustomer(savedCustomer.id, savedCustomer.fullName);
    } else {
      setCustomer(savedCustomer.id, savedCustomer.fullName, null);
    }
    refetchCustomerDetail();
    setShowCustomerModal(false);
    setCustomerQuery('');
  };

  const handlePetSaved = () => {
    refetchCustomerDetail();
    setShowPetModal(false);
  };

  const handleOpenPetProfile = (petId: string) => {
    setSelectedPetId(petId);
  };

  const handleSelectServiceFromPet = (service: any, petId: string, petName?: string) => {
    onSelectSuggestedService?.(service, petId, petName);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F4') {
        event.preventDefault();
        const input = containerRef.current?.querySelector('input');
        input?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowCustomerSearch(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (callbacks) return;
    if (!customerId) {
      setCustomerPricing(null);
      setCustomerPoints(0);
      return;
    }
    if (!customerDetail) return;

    setCustomerPricing({
      groupId: customerDetail.group?.id,
      groupName: customerDetail.group?.name,
      groupColor: customerDetail.group?.color,
      priceBookId: customerDetail.group?.priceBookId,
      priceBookName: customerDetail.group?.priceBook?.name ?? customerDetail.group?.pricePolicy,
      discountRate: Number(customerDetail.group?.discount ?? 0),
    });
    setCustomerPoints(customerDetail.points || 0);
  }, [callbacks, customerDetail, customerId, setCustomerPricing, setCustomerPoints]);

  if (!callbacks && !activeTab) return null;

  const hasCustomer = !!customerId;
  const pets: any[] = customerDetail?.pets ?? [];
  const openOrders: any[] = (customerDetail?.orders ?? []).filter((order: any) => {
    const isClosed = CLOSED_ORDER_STATUSES.has(String(order?.status ?? ''));
    const isSettled = SETTLED_PAYMENT_STATUSES.has(String(order?.paymentStatus ?? ''));
    return !isClosed || !isSettled;
  });
  const imageBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  const handleSelectCustomer = (customer: any) => {
    if (callbacks) {
      callbacks.onSelectCustomer(customer.id, customer.fullName || customer.name || 'Khách lẻ');
    } else {
      setCustomer(customer.id, customer.fullName, null);
    }
    setShowCustomerSearch(false);
    setCustomerQuery('');
  };

  const handleRemoveCustomer = () => {
    if (callbacks) {
      callbacks.onRemoveCustomer();
    } else {
      setCustomer(undefined, 'Khách lẻ', null);
    }
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      {hasCustomer ? (
        <div
          className={
            theme === 'pos'
              ? 'border-b border-gray-200 bg-slate-50'
              : 'border-b border-border bg-background-secondary'
          }
        >
          <div className="relative p-4">
            <button
              onClick={handleRemoveCustomer}
              className={`absolute right-4 top-4 rounded-full p-1 text-gray-400 shadow-sm transition-colors hover:text-red-500 ${theme === 'pos' ? 'bg-white hover:bg-red-50' : 'bg-background hover:bg-red-500/10'}`}
              title="Xóa khách hàng"
            >
              <X size={16} />
            </button>
            <div className="flex items-start gap-3 pr-10">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <UserRound
                    size={17}
                    className={
                      theme === 'pos' ? 'shrink-0 text-cyan-600' : 'shrink-0 text-primary-500'
                    }
                  />
                  <Link
                    href={`/customers/${customerId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`min-w-0 truncate text-[17px] font-bold underline-offset-4 hover:underline ${theme === 'pos' ? 'text-slate-800' : 'text-foreground'}`}
                    title="Mở chi tiết khách hàng"
                  >
                    {customerDisplayName}
                  </Link>
                  {customerDisplayName?.toLowerCase() !== 'khách lẻ' && (
                    <button
                      onClick={handleEditCustomerClick}
                      className="text-gray-400 hover:text-primary-600"
                      title="Chỉnh sửa"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  <div className="flex items-center gap-1 rounded-full border border-orange-100 bg-orange-50 px-2 py-0.5 text-[13px] font-bold text-orange-500">
                    <Medal size={14} className="text-orange-500" />
                    {formatCustomerPoints(customerDetail?.points)}
                  </div>
                </div>
                {customerDetail?.phone ? (
                  <div
                    className={`text-[15px] ${theme === 'pos' ? 'text-slate-500' : 'text-foreground-muted'}`}
                  >
                    {customerDetail.phone}
                  </div>
                ) : null}
                {customerDetail?.address ? (
                  <div
                    className={`text-[15px] ${theme === 'pos' ? 'text-slate-500' : 'text-foreground-muted'}`}
                  >
                    {customerDetail.address}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div
            className={`p-3 shadow-[0_-1px_2px_rgba(0,0,0,0.02)] ${theme === 'pos' ? 'border-t border-white' : 'border-t border-border'}`}
          >
            <div className="flex flex-wrap gap-2">
              {pets.map((pet: any) => (
                <button
                  key={pet.id}
                  type="button"
                  onClick={() => handleOpenPetProfile(pet.id)}
                  className={`flex items-center gap-2 rounded-xl border border-transparent px-2 py-1.5 text-left transition active:scale-[0.97] ${theme === 'pos' ? 'hover:border-gray-200 hover:bg-white/70' : 'hover:border-border hover:bg-background'}`}
                  title={pet.name}
                >
                  <div
                    className={`h-9 w-9 shrink-0 overflow-hidden rounded-full shadow-sm ring-1 ${theme === 'pos' ? 'border border-white bg-slate-100 ring-gray-200' : 'border border-border bg-background-tertiary ring-border/50'}`}
                  >
                    {pet.avatar ? (
                      <Image
                        src={
                          String(pet.avatar).startsWith('http')
                            ? pet.avatar
                            : `${imageBaseUrl}${pet.avatar}`
                        }
                        alt={pet.name}
                        className="h-full w-full object-cover"
                        width={72}
                        height={72}
                        unoptimized
                      />
                    ) : (
                      <span
                        className={`flex h-full w-full items-center justify-center text-base font-bold ${theme === 'pos' ? 'text-slate-600' : 'text-foreground-muted'}`}
                      >
                        {pet.name?.charAt(0)?.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <span className="flex min-w-0 flex-col items-start gap-1 text-[12px] leading-tight">
                    <span
                      className={`max-w-[90px] truncate font-bold ${theme === 'pos' ? 'text-slate-800' : 'text-foreground'}`}
                    >
                      {pet.name}
                    </span>
                    {pet.weight ? (
                      <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-600 shadow-sm">
                        {pet.weight} kg
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}

              <button
                type="button"
                className={`group flex items-center gap-2 rounded-xl border border-dashed px-2 py-1.5 transition active:scale-[0.97] ${theme === 'pos' ? 'border-gray-300 text-slate-500 hover:border-primary-400 hover:bg-white hover:text-primary-500' : 'border-border text-foreground-muted hover:border-primary-500/50 hover:bg-background hover:text-primary-500'}`}
                onClick={() => setShowPetModal(true)}
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-current">
                  <Plus size={16} />
                </div>
                <span className="whitespace-nowrap text-[12px] font-medium group-hover:text-primary-600">
                  Thêm
                </span>
              </button>
            </div>

            {openOrders.length > 0 ? (
              <div
                className={`mt-3 space-y-2 border-t pt-2 ${theme === 'pos' ? 'border-gray-200' : 'border-border'}`}
              >
                <div
                  className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${theme === 'pos' ? 'text-slate-500' : 'text-foreground-muted'}`}
                >
                  Đơn chưa hoàn tất
                </div>
                <div className="space-y-1.5">
                  {openOrders.slice(0, 4).map((order: any) => (
                    <Link
                      key={order.id}
                      href={`/orders/${order.id}`}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${theme === 'pos' ? 'border-gray-200 bg-white/70 hover:border-primary-300 hover:bg-white' : 'border-border bg-background/70 hover:border-primary-500/40 hover:bg-background'}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-primary-500">
                            {order.orderNumber || order.id}
                          </span>
                          <span
                            className={
                              theme === 'pos'
                                ? 'text-[11px] text-slate-500'
                                : 'text-[11px] text-foreground-muted'
                            }
                          >
                            {formatMoney(order.total)}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <OrderStatusBadge status={order.status} />
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          className={`flex items-center border-b ${theme === 'pos' ? 'border-gray-200' : 'border-border'}`}
        >
          <div className="relative flex flex-1 items-center px-3 py-2.5">
            <Search
              size={16}
              className={theme === 'pos' ? 'text-gray-400' : 'text-foreground-muted'}
            />
            <input
              className={`w-full border-none bg-transparent pl-2 text-sm outline-none placeholder:text-gray-400 ${theme === 'pos' ? 'text-gray-800' : 'text-foreground'}`}
              placeholder="Tìm khách hàng (F4)"
              value={customerQuery}
              onChange={(event) => {
                setCustomerQuery(event.target.value);
                setShowCustomerSearch(true);
              }}
              onFocus={() => setShowCustomerSearch(true)}
            />
          </div>
        </div>
      )}

      {showCustomerSearch && !hasCustomer ? (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 flex flex-col overflow-hidden border border-border bg-surface shadow-xl">
          <CustomerSearchResults
            customers={customers as any[]}
            query={customerQuery}
            variant="pos"
            showGuest={false}
            guestLabel="Khách lẻ"
            onSelectGuest={() => {
              if (callbacks) {
                callbacks.onSelectCustomer('', 'Khách lẻ');
              } else {
                setCustomer(undefined, 'Khách lẻ', null);
              }
              setShowCustomerSearch(false);
            }}
            onSelectCustomer={handleSelectCustomer}
            onQuickAdd={handleQuickAddClick}
          />
        </div>
      ) : null}

      <PosAddCustomerModal
        isOpen={showCustomerModal}
        onClose={() => setShowCustomerModal(false)}
        initialData={customerModalData}
        onSaved={handleCustomerSaved}
      />

      {hasCustomer && customerDetail ? (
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
              onSelectService={handleSelectServiceFromPet}
              mode="pos"
            />,
            document.body,
          )
        : null}
    </div>
  );
}
