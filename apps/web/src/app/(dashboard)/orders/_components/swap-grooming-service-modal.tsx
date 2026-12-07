'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Loader2, Scissors } from 'lucide-react';
import { toast } from 'sonner';
import { usePetPricingSuggestions } from '@/app/(dashboard)/pos/_hooks/use-pos-queries';
import { money, moneyRaw } from '@/app/(dashboard)/_shared/payment/payment.utils';
import { petApi } from '@/lib/api/pet.api';
import { orderApi } from '@/lib/api/order.api';
import { settingsApi } from '@/lib/api/settings.api';
import { filterVisiblePaymentMethods } from '@/lib/payment-methods';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

type SwapGroomingServiceModalProps = {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  itemId: string;
  branchId?: string;
  orderTotal: number;
  amountPaid: number;
  itemDescription: string;
  currentUnitPrice: number;
  quantity: number;
  discountItem: number;
  petId?: string;
  petName?: string;
  pricingRuleId?: string;
  packageCode?: string;
  sessionId?: string | null;
};

export function SwapGroomingServiceModal({
  isOpen,
  onClose,
  orderId,
  itemId,
  branchId,
  orderTotal,
  amountPaid,
  itemDescription,
  currentUnitPrice,
  quantity,
  discountItem,
  petId,
  petName,
  pricingRuleId,
  packageCode,
  sessionId,
}: SwapGroomingServiceModalProps) {
  const queryClient = useQueryClient();
  const [selectedPricingRuleId, setSelectedPricingRuleId] = useState<string>('');
  const [refundPaymentMethodId, setRefundPaymentMethodId] = useState<string>('');
  const [note, setNote] = useState('');

  const { data: pet, isLoading: petLoading } = useQuery({
    queryKey: ['pet', petId],
    queryFn: () => petApi.getPet(petId!),
    enabled: isOpen && Boolean(petId),
    staleTime: 60_000,
  });

  const { data: suggestions = [], isLoading: suggestionsLoading } = usePetPricingSuggestions(pet);

  const { data: paymentMethods = [] } = useQuery({
    queryKey: ['settings', 'payment-methods'],
    queryFn: () => settingsApi.getPaymentMethods(),
    enabled: isOpen,
    staleTime: 60_000,
  });

  const candidates = useMemo(
    () =>
      suggestions.filter((entry: any) => {
        const role = entry.serviceRole ?? entry.pricingSnapshot?.serviceRole ?? 'MAIN';
        const group = entry.suggestionGroup ?? 'PRIMARY';
        const ruleId = entry.pricingRuleId ?? entry.pricingSnapshot?.pricingRuleId;
        return (
          entry.type === 'grooming' &&
          role !== 'EXTRA' &&
          group !== 'OTHER' &&
          Boolean(ruleId) &&
          ruleId !== pricingRuleId
        );
      }),
    [pricingRuleId, suggestions],
  );

  const selectedCandidate = useMemo(
    () =>
      candidates.find(
        (entry: any) =>
          (entry.pricingRuleId ?? entry.pricingSnapshot?.pricingRuleId) === selectedPricingRuleId,
      ) ?? null,
    [candidates, selectedPricingRuleId],
  );

  const currentLineTotal = Math.max(0, currentUnitPrice * quantity - discountItem);
  const selectedGross = Math.max(0, Number(selectedCandidate?.price ?? 0) * quantity);
  const selectedDiscount = Math.min(discountItem, selectedGross);
  const selectedLineTotal = Math.max(0, selectedGross - selectedDiscount);
  const projectedTotal = Math.max(0, orderTotal - currentLineTotal + selectedLineTotal);
  const overpaidAmount = Math.max(0, amountPaid - projectedTotal);

  const visiblePaymentMethods = useMemo(
    () =>
      filterVisiblePaymentMethods(paymentMethods, {
        branchId,
        amount: overpaidAmount,
        selectedId: refundPaymentMethodId || null,
      }),
    [branchId, overpaidAmount, paymentMethods, refundPaymentMethodId],
  );

  useEffect(() => {
    if (!isOpen) return;
    setSelectedPricingRuleId('');
    setRefundPaymentMethodId('');
    setNote('');
  }, [isOpen, itemId]);

  useEffect(() => {
    if (overpaidAmount <= 0) {
      setRefundPaymentMethodId('');
      return;
    }
    if (!refundPaymentMethodId && visiblePaymentMethods.length > 0) {
      setRefundPaymentMethodId(visiblePaymentMethods[0].id);
    }
  }, [overpaidAmount, refundPaymentMethodId, visiblePaymentMethods]);

  const swapMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCandidate) {
        throw new Error('Vui lòng chọn gói dịch vụ muốn đổi');
      }

      const selectedRefundMethod = visiblePaymentMethods.find(
        (method) => method.id === refundPaymentMethodId,
      );

      if (overpaidAmount > 0 && !selectedRefundMethod) {
        throw new Error('Vui lòng chọn phương thức hoàn tiền');
      }

      return orderApi.swapGroomingService(orderId, itemId, {
        targetPricingRuleId:
          selectedCandidate.pricingRuleId ??
          (selectedCandidate as any).pricingSnapshot?.pricingRuleId,
        refundMethod: selectedRefundMethod?.type,
        refundPaymentAccountId: selectedRefundMethod?.id,
        refundPaymentAccountLabel: selectedRefundMethod?.name,
        note: note.trim() || undefined,
      });
    },
    onSuccess: (updatedOrder) => {
      toast.success('Đã đổi gói SPA');
      queryClient.setQueriesData(
        { predicate: (query) => query.queryKey[0] === 'order' },
        (previous) => {
          if (!previous || typeof previous !== 'object') return previous;
          const cachedOrder = previous as Record<string, any>;
          const cachedId = String(cachedOrder.id ?? '');
          const cachedNumber = String(cachedOrder.orderNumber ?? '');
          const nextId = String((updatedOrder as any)?.id ?? '');
          const nextNumber = String((updatedOrder as any)?.orderNumber ?? '');

          if (!nextId && !nextNumber) return previous;
          if (
            cachedId === nextId ||
            cachedId === nextNumber ||
            cachedNumber === nextId ||
            cachedNumber === nextNumber
          ) {
            return updatedOrder;
          }
          return previous;
        },
      );
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'order' });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'order-timeline',
      });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'order-payment-intents',
      });
      void queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] === 'grooming-session',
      });
      if (sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['grooming-session', sessionId] });
      }
      onClose();
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message ?? error?.message ?? 'Không thể đổi gói SPA';
      toast.error(message);
    },
  });

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !swapMutation.isPending) onClose();
      }}
      title="Đổi gói dịch vụ SPA"
      description={`${petName || pet?.name || 'Thú cưng'} · ${itemDescription}`}
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <ArrowLeftRight size={17} />
        </div>
      }
      maxWidth="3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={swapMutation.isPending}
            className={uiButtonSecondaryClass}
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => swapMutation.mutate()}
            disabled={
              !selectedCandidate ||
              swapMutation.isPending ||
              (overpaidAmount > 0 && !refundPaymentMethodId)
            }
            className={uiButtonPrimaryClass}
          >
            {swapMutation.isPending ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <ArrowLeftRight size={15} />
            )}
            Xác nhận đổi
          </button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <div className="text-foreground-muted mb-2 text-[11px] font-semibold uppercase tracking-wider">
              Gói hiện tại
            </div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-foreground-base text-[14.5px] font-semibold">
                  {itemDescription}
                </div>
                <div className="text-foreground-muted mt-0.5 text-[12px]">
                  {packageCode ? `Mã gói: ${packageCode}` : 'Không có mã gói'}
                </div>
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <div className="text-foreground-muted text-[12px]">
                  {money(currentUnitPrice)} × {quantity}
                </div>
                <div className="text-foreground-base text-[15px] font-bold">
                  {money(currentLineTotal)}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
              Chọn gói mới
            </div>
            {petLoading || suggestionsLoading ? (
              <div className="border-border bg-background-base text-foreground-muted flex items-center justify-center rounded-xl border px-4 py-8 text-[13px]">
                <Loader2 size={16} className="mr-2 animate-spin" />
                Đang tải bảng giá SPA...
              </div>
            ) : !petId ? (
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-700 dark:text-amber-300">
                Không xác định được thú cưng của dòng SPA này.
              </div>
            ) : candidates.length === 0 ? (
              <div className="border-border bg-background-base text-foreground-muted rounded-xl border px-4 py-6 text-[13px]">
                Không tìm thấy gói SPA chính phù hợp để đổi.
              </div>
            ) : (
              <div className="space-y-2">
                {candidates.map((entry: any) => {
                  const entryRuleId = entry.pricingRuleId ?? entry.pricingSnapshot?.pricingRuleId;
                  const entryGross = Math.max(0, Number(entry.price ?? 0) * quantity);
                  const entryDiscount = Math.min(discountItem, entryGross);
                  const entryTotal = Math.max(0, entryGross - entryDiscount);
                  const isActive = entryRuleId === selectedPricingRuleId;

                  return (
                    <button
                      key={entryRuleId}
                      type="button"
                      onClick={() => setSelectedPricingRuleId(entryRuleId)}
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'border-primary-500 bg-primary-500/10'
                          : 'border-border bg-background-base hover:border-primary-500/40 hover:bg-primary-500/[0.04]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Scissors
                              size={14}
                              className="text-primary-600 dark:text-primary-400 shrink-0"
                            />
                            <span className="text-foreground-base truncate text-[13.5px] font-semibold">
                              {entry.name}
                            </span>
                          </div>
                          <div className="text-foreground-muted mt-0.5 text-[12px]">
                            {entry.weightBandLabel ||
                              entry.pricingSnapshot?.weightBandLabel ||
                              'Không giới hạn hạng cân'}
                          </div>
                          {entry.reason ? (
                            <div className="text-foreground-muted mt-0.5 text-[11.5px]">
                              {entry.reason}
                            </div>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-foreground-base text-[13.5px] font-semibold">
                            {money(Number(entry.price ?? 0))}
                          </div>
                          <div className="text-foreground-muted text-[11.5px]">
                            Thành tiền: {money(entryTotal)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3.5">
          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <div className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
              Dự kiến sau khi đổi
            </div>
            <div className="mt-3 space-y-1.5 text-[13px] tabular-nums">
              <div className="text-foreground-muted flex items-center justify-between">
                <span>Dịch vụ hiện tại</span>
                <span>{money(currentLineTotal)}</span>
              </div>
              <div className="text-foreground-muted flex items-center justify-between">
                <span>Dịch vụ mới</span>
                <span>{selectedCandidate ? money(selectedLineTotal) : '—'}</span>
              </div>
              <div className="text-foreground-muted flex items-center justify-between">
                <span>Đã thu</span>
                <span>{money(amountPaid)}</span>
              </div>
              <div className="border-border text-foreground-base flex items-center justify-between border-t pt-2">
                <span>Tổng đơn mới</span>
                <span className="font-semibold">{money(projectedTotal)}</span>
              </div>
              <div className="text-foreground-base flex items-center justify-between">
                <span>Chênh lệch dòng SPA</span>
                <span
                  className={
                    selectedLineTotal < currentLineTotal
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'text-primary-600 dark:text-primary-400 font-semibold'
                  }
                >
                  {selectedCandidate
                    ? `${selectedLineTotal >= currentLineTotal ? '+' : ''}${moneyRaw(selectedLineTotal - currentLineTotal)}`
                    : '—'}
                </span>
              </div>
            </div>
            <div className="bg-background-secondary text-foreground-muted mt-3 rounded-lg px-3 py-2 text-[11.5px]">
              Giá và chiết khấu sẽ khóa ở phiếu SPA. Nếu cần sửa số tiền, thao tác tại đơn POS.
            </div>
          </div>

          {overpaidAmount > 0 ? (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5">
              <div className="text-[13px] font-semibold text-amber-700 dark:text-amber-300">
                Cần hoàn tiền chênh lệch
              </div>
              <div className="mt-0.5 text-[12px] text-amber-700/80 dark:text-amber-300/80">
                Đơn sẽ dư {money(overpaidAmount)} sau khi đổi gói. Chọn phương thức hoàn tiền để
                tiếp tục.
              </div>
              <div className="mt-2.5 space-y-1.5">
                {visiblePaymentMethods.map((method) => (
                  <label
                    key={method.id}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-[13px] transition-colors ${
                      refundPaymentMethodId === method.id
                        ? 'bg-background-secondary text-foreground-base border-amber-500'
                        : 'bg-background-base text-foreground-secondary border-amber-500/25 hover:border-amber-500/50'
                    }`}
                  >
                    <span>{method.name}</span>
                    <input
                      type="radio"
                      name="refund-method"
                      checked={refundPaymentMethodId === method.id}
                      onChange={() => setRefundPaymentMethodId(method.id)}
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <label className="text-foreground-muted mb-1.5 block text-[11px] font-semibold uppercase tracking-wider">
              Ghi chú
            </label>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              placeholder="Ghi chú lý do đổi gói nếu cần..."
              className={uiTextareaClass}
            />
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
