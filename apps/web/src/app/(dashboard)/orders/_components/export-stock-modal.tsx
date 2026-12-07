'use client';

import { CheckCircle2, Loader2, Package } from 'lucide-react';
import type { ExportStockPayload } from '@/lib/api/order.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';

type OrderItemForExport = {
  id?: string;
  type?: string;
  description?: string;
  productId?: string | null;
  comboId?: string | null;
  isTemp?: boolean;
  stockExportedAt?: string | Date | null;
  groomingSession?: {
    id?: string;
    sessionCode?: string | null;
    status?: string | null;
  } | null;
  hotelStay?: {
    id?: string;
    stayCode?: string | null;
    status?: string | null;
  } | null;
  groomingDetails?: {
    packageCode?: string | null;
  } | null;
  hotelDetails?: {
    bookingGroupKey?: string | null;
  } | null;
};

interface ExportStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: ExportStockPayload) => void;
  orderNumber: string;
  isPending: boolean;
  items?: OrderItemForExport[];
}

const RETURNED_GROOMING_STATUSES = new Set(['RETURNED', 'CANCELLED']);
const CHECKED_OUT_HOTEL_STATUSES = new Set(['CHECKED_OUT', 'CANCELLED']);

function getStatusLabel(status?: string | null) {
  if (!status) return 'Chưa có trạng thái';

  const labels: Record<string, string> = {
    PENDING: 'Chờ làm',
    IN_PROGRESS: 'Đang làm',
    COMPLETED: 'Đã xong',
    RETURNED: 'Đã trả',
    CANCELLED: 'Đã hủy',
    BOOKED: 'Đặt lịch',
    CHECKED_IN: 'Đã nhận',
    IN_HOUSE: 'Đang trông',
    CHECKED_OUT: 'Đã trả',
  };

  return labels[status] ?? status;
}

function buildServiceConfirmations(items: OrderItemForExport[]) {
  return items.flatMap((item) => {
    const confirmations: Array<{
      id: string;
      type: 'Grooming' | 'Hotel';
      code: string;
      status?: string | null;
    }> = [];

    if (
      item.groomingSession &&
      !RETURNED_GROOMING_STATUSES.has(item.groomingSession.status ?? '')
    ) {
      confirmations.push({
        id: `grooming-${item.groomingSession.id ?? item.id ?? item.description ?? confirmations.length}`,
        type: 'Grooming',
        code:
          item.groomingSession.sessionCode ??
          item.groomingDetails?.packageCode ??
          item.description ??
          'Grooming',
        status: item.groomingSession.status,
      });
    }

    if (item.hotelStay && !CHECKED_OUT_HOTEL_STATUSES.has(item.hotelStay.status ?? '')) {
      confirmations.push({
        id: `hotel-${item.hotelStay.id ?? item.id ?? item.description ?? confirmations.length}`,
        type: 'Hotel',
        code:
          item.hotelStay.stayCode ??
          item.hotelDetails?.bookingGroupKey ??
          item.description ??
          'Hotel',
        status: item.hotelStay.status,
      });
    }

    return confirmations;
  });
}

export function ExportStockModal({
  isOpen,
  onClose,
  onConfirm,
  orderNumber,
  isPending,
  items = [],
}: ExportStockModalProps) {
  const serviceItems = items.filter(
    (item) =>
      item.type === 'service' ||
      item.type === 'grooming' ||
      item.type === 'hotel' ||
      Boolean(item.groomingSession) ||
      Boolean(item.hotelStay),
  );
  const exportableProductItems = items.filter(
    (item) =>
      ((item.type === 'product' && item.productId) || item.comboId) &&
      !item.isTemp &&
      !item.stockExportedAt,
  );
  const serviceConfirmations = buildServiceConfirmations(serviceItems);
  const hasServiceItems = serviceItems.length > 0;
  const hasProductItems = exportableProductItems.length > 0;
  const submitLabel = hasServiceItems ? 'Xác nhận' : 'Xuất kho';

  const handleSubmit = () => {
    onConfirm(hasServiceItems ? { confirmServiceReturn: true } : {});
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      title="Xuất kho đơn hàng"
      icon={
        <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <Package size={18} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className={uiButtonSecondaryClass}
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isPending}
            className={uiButtonPrimaryClass}
          >
            {isPending ? <Loader2 size={15} className="animate-spin" /> : <Package size={15} />}
            {submitLabel}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
          <p className="text-foreground-muted text-[11.5px] font-medium">Đơn hàng</p>
          <p className="text-primary-600 dark:text-primary-400 mt-0.5 font-mono text-[14px] font-bold">
            {orderNumber}
          </p>
        </div>

        {hasServiceItems ? (
          <div className="border-primary-500/25 bg-primary-500/[0.05] rounded-xl border p-3.5">
            <div className="mb-3 flex items-start gap-2">
              <CheckCircle2
                size={17}
                className="text-primary-600 dark:text-primary-400 mt-0.5 shrink-0"
              />
              <div>
                <p className="text-foreground-base text-[13.5px] font-semibold">
                  Xác nhận dịch vụ đã trả
                </p>
                <p className="text-foreground-muted mt-0.5 text-[12.5px]">
                  {hasProductItems
                    ? 'Thao tác này sẽ xuất kho sản phẩm và xác nhận đã trả cho dịch vụ.'
                    : 'Thao tác này sẽ xác nhận đã trả cho các dịch vụ trong đơn.'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {serviceConfirmations.length > 0 ? (
                serviceConfirmations.map((service) => (
                  <div
                    key={service.id}
                    className="border-border bg-background-secondary flex items-center justify-between rounded-lg border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-foreground-base truncate text-[13px] font-semibold">
                        {service.code}
                      </p>
                      <p className="text-foreground-muted text-[11.5px]">{service.type}</p>
                    </div>
                    <span className="bg-background-tertiary text-foreground-secondary shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                      {getStatusLabel(service.status)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="border-border bg-background-secondary text-foreground-muted rounded-lg border px-3 py-2 text-[12.5px]">
                  Không còn phiếu dịch vụ cần cập nhật.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </AppDialog>
  );
}
