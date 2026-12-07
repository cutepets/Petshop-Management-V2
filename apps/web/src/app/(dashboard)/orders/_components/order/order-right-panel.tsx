'use client';

import {
  DiscountEditorPopover,
  calculateDiscountPercent,
  discountAmountFromPercent,
} from '@/app/(dashboard)/_shared/cart';
import { Calendar, MessageSquare } from 'lucide-react';
import { getPaymentMethodColorClasses } from '@/lib/payment-methods';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { PaymentStatusBadge, OrderStatusBadge } from './order-badges';
import { ORDER_ACTION_LABELS } from './order.constants';
import { resolveOrderPaymentDisplay, type ServicePrepaymentLike } from './order-payment-display';
import type { OrderWorkspaceMode } from './order.types';

interface OrderRightPanelProps {
  mode: OrderWorkspaceMode;
  subtotal: number;
  discount: number;
  shippingFee: number;
  vatPercent?: number;
  vatAmount?: number;
  onVatChange?: (pct: number) => void;
  total: number;
  isEditing: boolean;
  isDiscountEditorOpen: boolean;
  onOpenDiscountEditor: () => void;
  onCloseDiscountEditor: () => void;
  onDiscountChange: (discount: number) => void;
  onShippingFeeChange: (v: string) => void;
  paymentStatus?: string;
  amountPaid: number;
  remainingAmount: number;
  notes: string;
  onNotesChange: (v: string) => void;
  timeline: any[];
  itemsCount: number;
  orderStatus?: string;
  payments?: any[];
  paymentIntents?: any[];
  servicePrepayments?: ServicePrepaymentLike[];
  heldOverpayment?: number;
}

function inferPaymentMethodFromLabel(label?: string | null) {
  const normalized = String(label ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  if (
    normalized.includes('tien mat') ||
    normalized.includes('tiền mặt') ||
    normalized.includes('cash')
  )
    return 'CASH';
  if (
    normalized.includes('quet the') ||
    normalized.includes('quẹt thẻ') ||
    normalized.includes('the') ||
    normalized.includes('card')
  )
    return 'CARD';
  if (
    normalized.includes('vi dien tu') ||
    normalized.includes('ví điện tử') ||
    normalized.includes('wallet') ||
    normalized.includes('momo') ||
    normalized.includes('zalo')
  )
    return 'EWALLET';
  if (
    normalized.includes('ket hop') ||
    normalized.includes('kết hợp') ||
    normalized.includes('mixed')
  )
    return 'MIXED';
  if (
    normalized.includes('công nợ') ||
    normalized.includes('công nợ') ||
    normalized.includes('credit')
  )
    return 'ORDER_CREDIT';
  return 'BANK';
}

function getPaymentTextClass(
  method?: string | null,
  colorKey?: string | null,
  label?: string | null,
) {
  const resolvedMethod = (method ?? inferPaymentMethodFromLabel(label) ?? '').trim().toUpperCase();

  switch (resolvedMethod) {
    case 'BANK':
      return getPaymentMethodColorClasses('BANK', colorKey).text;
    case 'CARD':
      return getPaymentMethodColorClasses('CARD', colorKey).text;
    case 'EWALLET':
      return getPaymentMethodColorClasses('EWALLET', colorKey).text;
    case 'CASH':
      return getPaymentMethodColorClasses('CASH', colorKey).text;
    case 'MIXED':
      return 'text-amber-500';
    case 'ORDER_CREDIT':
      return 'text-slate-400';
    default:
      return 'text-foreground-secondary';
  }
}

function getPaymentDisplayLabel(method?: string | null, fallbackLabel?: string | null) {
  const resolvedMethod = String(method ?? '')
    .trim()
    .toUpperCase();
  if (resolvedMethod === 'CASH') return 'Tiền mặt';
  if (resolvedMethod === 'BANK') return fallbackLabel?.trim() || 'Chuyển khoản';
  if (resolvedMethod === 'CARD') return 'Quẹt thẻ';
  if (resolvedMethod === 'EWALLET') return fallbackLabel?.trim() || 'Ví điện tử';
  if (resolvedMethod === 'MIXED') return 'Kết hợp';
  if (resolvedMethod === 'ORDER_CREDIT') return 'Công nợ';
  return fallbackLabel?.trim() || method?.trim() || 'Khác';
}

function isVoucherLikePaymentLabel(label?: string | null) {
  const raw = String(label ?? '').trim();
  if (!raw) return false;

  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return (
    /^hc\d{4,}$/i.test(raw) ||
    /^(pt|pc)[-_ ]?\d{3,}$/i.test(raw) ||
    normalized.includes('phieu coc') ||
    normalized.includes('phiếu thu') ||
    normalized.includes('ma phieu') ||
    normalized.includes('voucher')
  );
}

function getPaymentSummaryLabel(method?: string | null, fallbackLabel?: string | null) {
  const resolvedMethod = String(method ?? '')
    .trim()
    .toUpperCase();
  const normalizedFallback = fallbackLabel?.trim();
  const safeFallback =
    normalizedFallback && !isVoucherLikePaymentLabel(normalizedFallback)
      ? normalizedFallback
      : null;

  if (resolvedMethod === 'PREPAYMENT') return 'Đặt cọc';
  if (resolvedMethod === 'POINTS') return 'Điểm tích lũy';
  if (resolvedMethod === 'BANK') return safeFallback || 'Chuyển khoản';
  if (resolvedMethod === 'EWALLET') return safeFallback || 'Ví điện tử';
  if (resolvedMethod === 'CARD') return safeFallback || 'Quẹt thẻ';
  if (resolvedMethod === 'CASH') return safeFallback || 'Tiền mặt';
  return getPaymentDisplayLabel(method, safeFallback);
}

function getPaidPaymentRows(
  payments: any[] = [],
  paymentIntents: any[] = [],
  servicePrepayments: ServicePrepaymentLike[] = [],
) {
  const normalizedPayments = Array.isArray(payments)
    ? payments
        .filter((payment: any) => Number(payment?.amount) > 0)
        .map((payment: any, index: number) => {
          const display = resolveOrderPaymentDisplay(payment, servicePrepayments);
          return {
            id: payment.id ?? `payment-${index}`,
            label: display.label,
            amount: Number(payment.amount) || 0,
            method: display.method ?? payment.method ?? null,
            colorKey: null,
          };
        })
    : [];

  if (normalizedPayments.length > 0) {
    return normalizedPayments;
  }

  return paymentIntents
    .filter((intent: any) => intent?.status === 'PAID')
    .map((intent: any) => ({
      id: intent.id,
      label: intent.paymentMethod?.name || 'Khác',
      amount: Number(intent.amount) || 0,
      method: intent.paymentMethod?.type ?? null,
      colorKey: intent.paymentMethod?.colorKey ?? null,
    }));
}

function splitHistoryNote(note?: string | null) {
  return String(note ?? '')
    .split(/\s(?:\u2022|\u00B7)\s/g)
    .map((part) => part.trim())
    .filter(Boolean);
}

function isPaymentHistoryAction(action?: string | null) {
  return action === 'PAYMENT_ADDED' || action === 'PAID' || action === 'PAYMENT_CONFIRMED';
}

function getHistoryLink(entry: any) {
  const label = String(entry?.metadata?.historyLink?.label ?? '').trim();
  const href = String(entry?.metadata?.historyLink?.href ?? '').trim();
  if (!label || !href) return null;
  return { label, href };
}

function normalizeSearchText(value?: string | null) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function formatLegacyExchangeText(value?: string | null) {
  return String(value ?? '')
    .replace(/\bDon doi hang tu\b/gi, 'Đơn đổi hàng từ')
    .replace(/\bCredit được ap dung\b/gi, 'Credit được áp dụng')
    .replace(/\bda được ap dung\b/gi, 'đã được áp dụng')
    .replace(/\bXuat kho don doi\b/gi, 'Xuất kho đơn đổi')
    .replace(/(\d[\d.]*)d\b/g, '$1đ');
}

function shouldHideHistoryPart(part: string) {
  return normalizeSearchText(part).startsWith('xuất kho lúc');
}

function getHistoryActionLabel(entry: any) {
  if (entry?.action === 'REFUNDED' && entry?.metadata?.returnRequestId) {
    return 'Đổi/trả hàng';
  }

  if (entry?.action !== 'ITEM_SWAPPED') {
    return ORDER_ACTION_LABELS[entry?.action] ?? entry?.action;
  }

  const normalizedNote = normalizeSearchText(String(entry?.note ?? ''));
  if (normalizedNote.includes('goi spa')) return 'Đổi gói dịch vụ';
  if (normalizedNote.includes('sp tam')) return 'Đổi sản phẩm tạm';
  return 'Đổi sản phẩm / dịch vụ';
}

function renderPartWithLink(text: string, link: { label: string; href: string }, key: string) {
  const idx = text.indexOf(link.label);
  if (idx === -1) return <span key={key}>{text}</span>;

  const before = text.slice(0, idx);
  const after = text.slice(idx + link.label.length);

  return (
    <span key={key}>
      {before}
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary-500 decoration-primary-500/30 hover:text-primary-400 hover:decoration-primary-400/50 font-semibold underline underline-offset-2 transition-colors"
      >
        {link.label}
      </a>
      {after}
    </span>
  );
}

function renderHistoryNote(entry: any, note: string) {
  if (!note) return null;

  const parts = splitHistoryNote(note);
  if (parts.length === 0) return null;

  const historyLink = getHistoryLink(entry);
  const hasLinkInFirstPart = historyLink && parts[0]?.includes(historyLink.label);
  const paymentLabelIndex = isPaymentHistoryAction(entry?.action)
    ? hasLinkInFirstPart
      ? 1
      : 0
    : -1;

  return (
    <div className="text-foreground-muted mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-relaxed">
      {parts.map((part, index) => {
        const content = index > 0 ? `• ${part}` : part;

        if (historyLink && part.includes(historyLink.label)) {
          return renderPartWithLink(content, historyLink, `${part}-${index}`);
        }

        if (index === paymentLabelIndex) {
          return (
            <span
              key={`${part}-${index}`}
              className={`font-medium ${getPaymentTextClass(undefined, null, part)}`}
            >
              {content}
            </span>
          );
        }

        return <span key={`${part}-${index}`}>{content}</span>;
      })}
    </div>
  );
}

function HistorySection({ timeline, orderStatus }: { timeline: any[]; orderStatus?: string }) {
  return (
    <div className="min-h-0 flex-1 px-4 py-4">
      <div className="border-border bg-background-secondary flex h-full min-h-0 flex-col rounded-2xl border p-4">
        <div className="mb-4 flex shrink-0 items-center justify-between gap-3">
          <div className="text-foreground-muted text-xs font-semibold uppercase tracking-[0.18em]">
            Lịch sử
          </div>
          {orderStatus ? <OrderStatusBadge status={orderStatus} /> : null}
        </div>

        {timeline.length > 0 ? (
          <div className="custom-scrollbar relative min-h-0 flex-1 overflow-y-auto pr-1">
            <div className="bg-border/60 absolute bottom-2 left-[7px] top-2 w-px" />
            <div className="space-y-0">
              {timeline.map((entry: any) => {
                const actorName =
                  entry.performedByUser?.fullName ?? entry.performedByUser?.username ?? null;
                const cleanNote = splitHistoryNote(formatLegacyExchangeText(entry.note))
                  .filter((part) => !shouldHideHistoryPart(part))
                  .join(' • ')
                  .trim();

                return (
                  <div
                    key={entry.id}
                    className="relative grid grid-cols-[16px_1fr] gap-x-3 pb-4 last:pb-0"
                  >
                    <div className="flex justify-center pt-[5px]">
                      <span className="bg-primary-500 ring-background-secondary h-[9px] w-[9px] shrink-0 rounded-full ring-2" />
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-foreground text-sm font-semibold leading-snug">
                          {getHistoryActionLabel(entry)}
                          {actorName ? (
                            <span className="text-foreground-muted ml-1.5 text-xs font-normal">
                              {actorName}
                            </span>
                          ) : null}
                        </span>
                        <span className="text-foreground-muted shrink-0 text-[11px] tabular-nums">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>

                      {cleanNote ? renderHistoryNote(entry, cleanNote) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="border-border text-foreground-muted rounded-xl border border-dashed px-4 py-5 text-sm">
            Chưa có lịch sử thao tác cho đơn hàng này.
          </div>
        )}
      </div>
    </div>
  );
}

export function OrderRightPanel({
  mode,
  subtotal,
  discount,
  shippingFee,
  vatPercent = 0,
  vatAmount = 0,
  onVatChange,
  total,
  isEditing,
  isDiscountEditorOpen,
  onOpenDiscountEditor,
  onCloseDiscountEditor,
  onDiscountChange,
  onShippingFeeChange,
  paymentStatus,
  amountPaid,
  remainingAmount,
  notes,
  onNotesChange,
  timeline,
  itemsCount,
  orderStatus,
  payments = [],
  paymentIntents = [],
  servicePrepayments = [],
  heldOverpayment = 0,
}: OrderRightPanelProps) {
  const paidPaymentRows = getPaidPaymentRows(payments, paymentIntents, servicePrepayments);
  const displayRemainingAmount =
    Number(heldOverpayment || 0) > 0 ? Number(heldOverpayment || 0) : remainingAmount;
  const discountPercent = calculateDiscountPercent(discount, subtotal);

  return (
    <div className="flex h-full flex-col">
      <div className="border-border space-y-3 border-b px-4 py-4">
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted flex items-center gap-2 text-sm">
            Tổng tiền hàng
            {itemsCount > 0 ? (
              <span className="badge badge-primary px-1.5 py-0 text-[10px]">{itemsCount}</span>
            ) : null}
          </span>
          <span className="text-foreground text-sm font-semibold tabular-nums">
            {formatCurrency(subtotal)}
          </span>
        </div>

        <div className="relative flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={!isEditing}
            onClick={onOpenDiscountEditor}
            className={`inline-flex shrink-0 items-center gap-2 text-sm ${isEditing ? 'text-primary-600 underline-offset-4 hover:underline' : 'text-foreground-muted'}`}
          >
            <span>Chiết khấu</span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700 ring-1 ring-amber-200">
              {discountPercent}%
            </span>
          </button>
          {isEditing ? (
            <button
              type="button"
              onClick={onOpenDiscountEditor}
              className="text-sm font-bold text-rose-600"
            >
              {formatCurrency(discount)}
            </button>
          ) : (
            <span className="text-foreground text-sm font-semibold">
              {formatCurrency(discount)}
            </span>
          )}
          <DiscountEditorPopover
            discountAmount={discount}
            discountPercent={discountPercent}
            isOpen={isEditing && isDiscountEditorOpen}
            onClose={onCloseDiscountEditor}
            onAmountChange={onDiscountChange}
            onPercentChange={(percent) =>
              onDiscountChange(discountAmountFromPercent(percent, subtotal))
            }
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground-muted shrink-0 text-sm">Phí ship</span>
          {isEditing ? (
            <input
              type="number"
              min={0}
              value={shippingFee}
              onChange={(event) => onShippingFeeChange(event.target.value)}
              className="border-input-border bg-input text-foreground focus:border-primary-500 focus:ring-primary-500/20 h-8 w-28 rounded-lg border px-2 text-right text-sm outline-none transition-colors focus:ring-2"
            />
          ) : (
            <span className="text-foreground text-sm font-semibold">
              {formatCurrency(shippingFee)}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground-muted shrink-0 text-sm">VAT</span>
          {isEditing && onVatChange ? (
            <div className="flex items-center gap-2">
              <select
                value={vatPercent}
                onChange={(e) => onVatChange(Number(e.target.value))}
                className="border-input-border bg-input text-foreground focus:border-primary-500 focus:ring-primary-500/20 h-8 rounded-lg border px-2 text-sm outline-none transition-colors focus:ring-2"
              >
                <option value={0}>0%</option>
                <option value={5}>5%</option>
                <option value={8}>8%</option>
                <option value={10}>10%</option>
              </select>
              {vatAmount > 0 ? (
                <span className="text-foreground-muted text-xs tabular-nums">
                  {formatCurrency(vatAmount)}
                </span>
              ) : null}
            </div>
          ) : vatPercent > 0 ? (
            <span className="text-foreground text-sm font-semibold tabular-nums">
              {vatPercent}% · {formatCurrency(vatAmount)}
            </span>
          ) : (
            <span className="text-foreground-muted/40 text-sm">—</span>
          )}
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-foreground text-sm font-semibold">Cần thanh toán</span>
          <span className="text-primary-500 text-2xl font-bold tabular-nums">
            {formatCurrency(total)}
          </span>
        </div>
      </div>

      {mode === 'detail' ? (
        <div className="border-border space-y-2.5 border-b px-4 py-4">
          <div className="flex items-center justify-between">
            <span className="text-foreground-muted text-sm">Trạng thái thanh toán</span>
            <PaymentStatusBadge status={paymentStatus} />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-foreground-muted shrink-0 text-sm">Đã thu</span>
            </div>
            <span className="text-success text-sm font-semibold tabular-nums">
              {formatCurrency(amountPaid)}
            </span>
          </div>

          {paidPaymentRows.length > 0 ? (
            <div className="flex flex-col gap-1">
              {paidPaymentRows.map((payment, idx) => (
                <div
                  key={payment.id || idx}
                  className="flex items-center justify-between gap-4 text-[13px] leading-relaxed"
                >
                  <span
                    className={`font-medium ${getPaymentTextClass(payment.method, payment.colorKey, payment.label)}`}
                  >
                    {payment.label}
                  </span>
                  <span className="text-foreground-muted shrink-0 tabular-nums">
                    {formatCurrency(payment.amount)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="mt-1 flex items-center justify-between pt-1">
            <span className="text-foreground-muted text-sm">Còn lại</span>
            <span className="text-foreground text-sm font-semibold tabular-nums">
              {formatCurrency(displayRemainingAmount)}
            </span>
          </div>
        </div>
      ) : null}

      <div className="border-border border-b px-4 py-4">
        <div className="text-foreground-muted mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em]">
          <MessageSquare size={13} />
          Ghi chú
        </div>
        <input
          type="text"
          value={!isEditing && mode === 'detail' ? formatLegacyExchangeText(notes) : notes}
          disabled={!isEditing && mode === 'detail'}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder="Ghi chú cho đơn hàng..."
          className="border-input-border bg-input text-foreground focus:border-primary-500 focus:ring-primary-500/20 disabled:bg-input-disabled disabled:text-foreground-muted h-9 w-full rounded-lg border px-3 text-sm outline-none transition-colors focus:ring-2 disabled:cursor-default"
        />
      </div>

      {mode === 'detail' ? <HistorySection timeline={timeline} orderStatus={orderStatus} /> : null}

      {mode !== 'detail' ? (
        <div className="px-4 py-4">
          <div className="border-border bg-background text-foreground-muted flex items-center gap-2 rounded-2xl border border-dashed px-4 py-4 text-sm">
            <Calendar size={16} />
            Lịch sử đơn hàng sẽ hiển thị sau khi đơn được tạo.
          </div>
        </div>
      ) : null}
    </div>
  );
}
