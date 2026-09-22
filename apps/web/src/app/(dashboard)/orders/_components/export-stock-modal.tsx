'use client'

import { CheckCircle2, Loader2, Package, X } from 'lucide-react'
import type { ExportStockPayload } from '@/lib/api/order.api'

type OrderItemForExport = {
  id?: string
  type?: string
  description?: string
  productId?: string | null
  comboId?: string | null
  isTemp?: boolean
  stockExportedAt?: string | Date | null
  groomingSession?: {
    id?: string
    sessionCode?: string | null
    status?: string | null
  } | null
  hotelStay?: {
    id?: string
    stayCode?: string | null
    status?: string | null
  } | null
  groomingDetails?: {
    packageCode?: string | null
  } | null
  hotelDetails?: {
    bookingGroupKey?: string | null
  } | null
}

interface ExportStockModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (data: ExportStockPayload) => void
  orderNumber: string
  isPending: boolean
  items?: OrderItemForExport[]
}

const RETURNED_GROOMING_STATUSES = new Set(['RETURNED', 'CANCELLED'])
const CHECKED_OUT_HOTEL_STATUSES = new Set(['CHECKED_OUT', 'CANCELLED'])

function getStatusLabel(status?: string | null) {
  if (!status) return 'Chua co trang thai'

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
  }

  return labels[status] ?? status
}

function buildServiceConfirmations(items: OrderItemForExport[]) {
  return items.flatMap((item) => {
    const confirmations: Array<{ id: string; type: 'Grooming' | 'Hotel'; code: string; status?: string | null }> = []

    if (item.groomingSession && !RETURNED_GROOMING_STATUSES.has(item.groomingSession.status ?? '')) {
      confirmations.push({
        id: `grooming-${item.groomingSession.id ?? item.id ?? item.description ?? confirmations.length}`,
        type: 'Grooming',
        code: item.groomingSession.sessionCode ?? item.groomingDetails?.packageCode ?? item.description ?? 'Grooming',
        status: item.groomingSession.status,
      })
    }

    if (item.hotelStay && !CHECKED_OUT_HOTEL_STATUSES.has(item.hotelStay.status ?? '')) {
      confirmations.push({
        id: `hotel-${item.hotelStay.id ?? item.id ?? item.description ?? confirmations.length}`,
        type: 'Hotel',
        code: item.hotelStay.stayCode ?? item.hotelDetails?.bookingGroupKey ?? item.description ?? 'Hotel',
        status: item.hotelStay.status,
      })
    }

    return confirmations
  })
}

export function ExportStockModal({
  isOpen,
  onClose,
  onConfirm,
  orderNumber,
  isPending,
  items = [],
}: ExportStockModalProps) {
  if (!isOpen) return null

  const serviceItems = items.filter((item) =>
    item.type === 'service' ||
    item.type === 'grooming' ||
    item.type === 'hotel' ||
    Boolean(item.groomingSession) ||
    Boolean(item.hotelStay),
  )
  const exportableProductItems = items.filter((item) =>
    ((item.type === 'product' && item.productId) || item.comboId) && !item.isTemp && !item.stockExportedAt,
  )
  const serviceConfirmations = buildServiceConfirmations(serviceItems)
  const hasServiceItems = serviceItems.length > 0
  const hasProductItems = exportableProductItems.length > 0
  const submitLabel = hasServiceItems ? 'Xác nhận' : 'Xuất kho'

  const handleSubmit = () => {
    onConfirm(hasServiceItems ? { confirmServiceReturn: true } : {})
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center app-modal-overlay animate-fade-in">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Package size={20} className="text-primary-500" />
            Xuất kho đơn hàng
          </h2>
          <button onClick={onClose} className="rounded-lg p-1 transition-colors hover:bg-background-secondary">
            <X size={18} className="text-foreground-muted" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-border bg-background-secondary p-3">
          <p className="text-sm text-foreground-muted">Đơn hàng</p>
          <p className="font-mono font-bold text-primary-500">{orderNumber}</p>
        </div>

        {hasServiceItems ? (
          <div className="mb-5 rounded-xl border border-primary-500/20 bg-primary-500/5 p-4">
            <div className="mb-3 flex items-start gap-2">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-primary-500" />
              <div>
                <p className="text-sm font-semibold text-foreground">Xác nhận dịch vụ đã trả</p>
                <p className="mt-1 text-sm text-foreground-muted">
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
                    className="flex items-center justify-between rounded-lg border border-border/70 bg-background px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">{service.code}</p>
                      <p className="text-xs text-foreground-muted">{service.type}</p>
                    </div>
                    <span className="rounded-full bg-background-secondary px-2 py-1 text-xs font-semibold text-foreground-muted">
                      {getStatusLabel(service.status)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="rounded-lg border border-border/70 bg-background px-3 py-2 text-sm text-foreground-muted">
                  Không còn phiếu dịch vụ cần cập nhật.
                </p>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border border-border bg-background-secondary py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-background-tertiary"
          >
            Hủy
          </button>
          <button
            onClick={handleSubmit}
            disabled={isPending}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary-500 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-600 disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <Package size={16} />}
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
