'use client';

import { useMemo, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { OrderTab, PaymentEntry } from '@petshop/shared';
import { POINTS_REDEMPTION_RATE } from '@petshop/shared';
import { Check, ChevronDown } from 'lucide-react';
import {
  DiscountEditorPopover,
  calculateDiscountPercent,
  discountAmountFromPercent,
} from '@/app/(dashboard)/_shared/cart';
import { money, moneyRaw } from '@/app/(dashboard)/_shared/payment/payment.utils';
import type { PaymentMethod } from '@/lib/api/settings.api';
import { getPaymentMethodColorClasses } from '@/lib/payment-methods';

type PosCheckoutPanelProps = {
  activeTab: OrderTab;
  cartCount: number;
  cartTotal: number;
  manualDiscountTotal: number;
  paymentMethods: PaymentMethod[];
  visiblePaymentMethods: PaymentMethod[];
  allowMultiPayment: boolean;
  loyaltyPointValue?: number;
  tabPayments: PaymentEntry[];
  isMultiPaymentSummary: boolean;
  currentSinglePaymentMethod: PaymentMethod | null;
  currentSinglePaymentType: string;
  customerMoneyInput: string;
  setCustomerMoneyInput: Dispatch<SetStateAction<string>>;
  isPaymentMenuOpen: boolean;
  setIsPaymentMenuOpen: Dispatch<SetStateAction<boolean>>;
  paymentMenuRef: RefObject<HTMLDivElement | null>;
  guestMoney: number;
  returnMoney: number;
  multiPaymentTotal: number;
  quickCashSuggestions: number[];
  isQrIntentPending: boolean;
  isDiscountEditorOpen: boolean;
  onOpenDiscountEditor: () => void;
  onCloseDiscountEditor: () => void;
  onDiscountChange: (discount: number) => void;
  onSelectSinglePaymentMethod: (method: PaymentMethod) => void;
  onOpenMultiPayment: () => void;
  onOpenBooking: () => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
};

export function PosCheckoutPanel({
  activeTab,
  cartCount,
  cartTotal,
  manualDiscountTotal,
  paymentMethods,
  visiblePaymentMethods,
  allowMultiPayment,
  loyaltyPointValue = POINTS_REDEMPTION_RATE,
  tabPayments,
  isMultiPaymentSummary,
  currentSinglePaymentMethod,
  currentSinglePaymentType,
  customerMoneyInput,
  setCustomerMoneyInput,
  isPaymentMenuOpen,
  setIsPaymentMenuOpen,
  paymentMenuRef,
  guestMoney,
  returnMoney,
  multiPaymentTotal,
  quickCashSuggestions,
  isQrIntentPending,
  isDiscountEditorOpen,
  onOpenDiscountEditor,
  onCloseDiscountEditor,
  onDiscountChange,
  onSelectSinglePaymentMethod,
  onOpenMultiPayment,
  onOpenBooking,
  onPrimaryAction,
  primaryActionLabel,
}: PosCheckoutPanelProps) {
  const rawSubtotal = useMemo(
    () =>
      activeTab.cart.reduce((sum, item) => sum + (item.unitPrice || 0) * (item.quantity || 1), 0),
    [activeTab.cart],
  );
  const totalItemDiscount = useMemo(
    () =>
      activeTab.cart.reduce(
        (sum, item) => sum + (item.discountItem || 0) * (item.quantity || 1),
        0,
      ),
    [activeTab.cart],
  );
  const orderDiscountPercent = useMemo(
    () => calculateDiscountPercent(manualDiscountTotal, rawSubtotal - totalItemDiscount),
    [manualDiscountTotal, rawSubtotal, totalItemDiscount],
  );
  const promotionPreview = activeTab.promotionPreview;
  const promotionDiscountTotal =
    Number(activeTab.promotionDiscountTotal ?? promotionPreview?.promotionDiscount ?? 0) || 0;

  return (
    <>
      <div className="order-4 z-20 flex flex-1 flex-col overflow-y-auto bg-surface p-4 lg:col-start-2 lg:row-start-2 lg:border-l border-border">
        <div className="mt-auto flex flex-col gap-1">
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[15px] font-medium text-foreground-muted">
              Tổng tiền ({cartCount} SP)
            </span>
            <span className="text-[15px] font-bold text-foreground">{moneyRaw(rawSubtotal)}</span>
          </div>

          {totalItemDiscount > 0 ? (
            <div className="flex items-center justify-between py-0.5 text-[15px] text-amber-600">
              <span>Chiết khấu SP</span>
              <span className="font-semibold">-{moneyRaw(totalItemDiscount)}</span>
            </div>
          ) : null}

          {promotionPreview?.enabled ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">Khuyến mãi</span>
                <span className="font-bold">-{moneyRaw(promotionDiscountTotal)}</span>
              </div>
              {promotionPreview.appliedPromotions?.length ? (
                <div className="mt-1 space-y-0.5">
                  {promotionPreview.appliedPromotions.map((promo: any) => (
                    <div key={promo.promotionId} className="flex justify-between gap-2 text-[12px]">
                      <span className="truncate">{promo.name}</span>
                      <span className="shrink-0">
                        -{moneyRaw(Number(promo.discountAmount) || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
              {promotionPreview.giftLines?.length ? (
                <div className="mt-1 text-[12px]">
                  Tặng:{' '}
                  {promotionPreview.giftLines
                    .map((gift: any) => `${gift.description} x${gift.quantity}`)
                    .join(', ')}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="relative flex items-center justify-between border-b border-dashed border-border pb-2 py-0.5">
            <button
              type="button"
              onClick={onOpenDiscountEditor}
              className="inline-flex items-center gap-2 text-[15px] text-primary-600 decoration-dashed decoration-primary-400 underline-offset-4 hover:underline"
            >
              <span>Chiết khấu đơn</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-bold text-amber-700 ring-1 ring-amber-200">
                {orderDiscountPercent}%
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenDiscountEditor}
              className="text-[15px] font-bold text-rose-600"
            >
              {moneyRaw(manualDiscountTotal)}
            </button>
            <DiscountEditorPopover
              discountAmount={manualDiscountTotal}
              discountPercent={orderDiscountPercent}
              isOpen={isDiscountEditorOpen}
              onClose={onCloseDiscountEditor}
              onAmountChange={onDiscountChange}
              onPercentChange={(percent) =>
                onDiscountChange(
                  discountAmountFromPercent(percent, rawSubtotal - totalItemDiscount),
                )
              }
            />
          </div>

          <div className="flex items-center justify-between py-0.5">
            <span className="text-[15px] font-medium text-foreground-muted">VAT (0%)</span>
            <span className="text-[15px] font-semibold text-foreground">0</span>
          </div>

          <div className="flex items-center justify-between py-0.5">
            <span className="text-[14px] sm:text-[15px] font-bold text-foreground">
              KHÁCH PHẢI TRẢ
            </span>
            <span className="text-[18px] sm:text-[20px] font-bold text-red-600">
              {moneyRaw(cartTotal)}
            </span>
          </div>

          <div className="mt-1 rounded-2xl border border-border bg-surface-secondary p-3 sm:mt-2 sm:p-4">
            {isMultiPaymentSummary ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] sm:text-[15px] font-medium text-foreground-muted">
                    Khách đưa
                  </span>
                  {allowMultiPayment ? (
                    <button
                      type="button"
                      onClick={onOpenMultiPayment}
                      className="text-xs font-semibold text-primary-600 hover:underline"
                    >
                      Nhiều hình thức
                    </button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {tabPayments.map((payment, index) => {
                    const method =
                      (payment.paymentAccountId
                        ? (visiblePaymentMethods.find(
                            (item) => item.id === payment.paymentAccountId,
                          ) ?? paymentMethods.find((item) => item.id === payment.paymentAccountId))
                        : null) ?? null;
                    const colorClasses = getPaymentMethodColorClasses(
                      method?.type ?? 'CASH',
                      method?.colorKey,
                    );

                    return (
                      <div
                        key={`${payment.paymentAccountId ?? payment.method}-${index}`}
                        className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${colorClasses.chip}`}
                          >
                            {method?.name ?? payment.paymentAccountLabel ?? payment.method}
                          </span>
                          <span className="truncate text-xs text-foreground-muted">
                            {payment.method}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-foreground">
                          {moneyRaw(Number(payment.amount) || 0)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1 border-t border-dashed border-border pt-2 sm:pt-3">
                  <div className="flex items-center justify-between text-[13px] sm:text-sm">
                    <span className="font-medium text-foreground-muted">Tổng khách đưa</span>
                    <span
                      className={`font-bold ${multiPaymentTotal >= cartTotal ? 'text-emerald-600' : 'text-amber-600'}`}
                    >
                      {moneyRaw(multiPaymentTotal)}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] sm:text-xs font-semibold ${multiPaymentTotal >= cartTotal ? 'text-emerald-600' : 'text-rose-500'}`}
                  >
                    {multiPaymentTotal >= cartTotal
                      ? 'Đã đủ thanh toán'
                      : `Còn thiếu ${moneyRaw(cartTotal - multiPaymentTotal)}`}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1.5 sm:gap-3">
                  <div className="flex min-w-0 items-center justify-start gap-1.5 sm:gap-2">
                    <span
                      className="shrink-0 cursor-pointer text-[14px] sm:text-[15px] font-medium text-foreground-muted"
                      onClick={() => document.getElementById('customer_money_input')?.focus()}
                    >
                      Khách đưa<span className="hidden sm:inline"> (F8)</span>
                    </span>

                    <div ref={paymentMenuRef} className="relative min-w-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsPaymentMenuOpen((current) => !current)}
                        className={`inline-flex items-center gap-1 sm:gap-2 max-w-[130px] sm:max-w-[160px] lg:max-w-[140px] overflow-hidden rounded-full border px-2 py-1.5 sm:px-3 text-xs sm:text-sm font-semibold shadow-sm ${getPaymentMethodColorClasses(currentSinglePaymentMethod?.type ?? 'CASH', currentSinglePaymentMethod?.colorKey).chip}`}
                      >
                        <span className="truncate">
                          {currentSinglePaymentMethod?.name ?? 'Chọn...'}
                        </span>
                        <ChevronDown size={14} className="shrink-0" />
                      </button>

                      {isPaymentMenuOpen ? (
                        <div className="absolute left-1/2 bottom-full z-40 mb-2 w-[260px] sm:w-72 -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
                          <div className="max-h-72 space-y-0.5 overflow-y-auto p-1.5">
                            {visiblePaymentMethods.map((method) => {
                              const colorClasses = getPaymentMethodColorClasses(
                                method.type,
                                method.colorKey,
                              );
                              const isPointsMethod = method.type === 'POINTS';
                              const maxPointsAmount =
                                (activeTab.customerPoints ?? 0) * loyaltyPointValue;
                              const hasInsufficientPoints =
                                isPointsMethod && maxPointsAmount < cartTotal;

                              return (
                                <button
                                  key={method.id}
                                  type="button"
                                  disabled={hasInsufficientPoints}
                                  onClick={() => onSelectSinglePaymentMethod(method)}
                                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors ${
                                    hasInsufficientPoints
                                      ? 'cursor-not-allowed opacity-50'
                                      : 'hover:bg-surface-hover'
                                  }`}
                                >
                                  <div className="flex min-w-0 flex-col">
                                    <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                                      <span
                                        className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${colorClasses.accent}`}
                                      />
                                      <span className="truncate text-[13.5px] font-semibold text-foreground">
                                        {method.name}
                                      </span>
                                      <span className="ml-1 shrink-0 rounded bg-surface-secondary px-1.5 py-0.5 text-[10px] font-medium text-foreground-muted">
                                        {method.type}
                                      </span>
                                    </div>
                                    {isPointsMethod ? (
                                      <span className="mt-0.5 pl-[18px] text-[10.5px] text-foreground-muted">
                                        {(activeTab.customerPoints ?? 0).toLocaleString('vi-VN')}{' '}
                                        điểm
                                        {' · '}
                                        Tối đa{' '}
                                        {new Intl.NumberFormat('vi-VN').format(maxPointsAmount)}đ
                                        {hasInsufficientPoints ? ' · Không đủ' : ''}
                                      </span>
                                    ) : null}
                                  </div>
                                  {currentSinglePaymentMethod?.id === method.id ? (
                                    <span className="ml-2 block shrink-0 text-primary-600">
                                      <Check size={16} />
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}

                            {allowMultiPayment ? (
                              <button
                                type="button"
                                onClick={onOpenMultiPayment}
                                className="mt-1 flex w-full items-center justify-between rounded-xl border border-dashed border-primary-300 bg-primary-50 px-3 py-2.5 text-left text-[13.5px] font-semibold text-primary-700 transition-colors hover:bg-primary-100"
                              >
                                <span>Nhiều hình thức</span>
                                <ChevronDown size={14} className="-rotate-90" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="pointer-events-auto flex shrink-0 pl-1 text-right">
                    {currentSinglePaymentType === 'CASH' ? (
                      <input
                        id="customer_money_input"
                        className="w-20 sm:w-32 border-b border-border bg-transparent pb-0.5 text-right text-[15px] sm:text-base font-semibold text-foreground outline-none focus:border-primary-500"
                        value={customerMoneyInput}
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, '');
                          setCustomerMoneyInput(value ? money(parseInt(value, 10)) : '');
                        }}
                        placeholder={money(cartTotal)}
                      />
                    ) : (
                      <span className="text-base font-semibold text-foreground">
                        {moneyRaw(cartTotal)}
                      </span>
                    )}
                  </div>
                </div>

                {currentSinglePaymentType === 'CASH' ? (
                  <div className="grid grid-cols-3 gap-2">
                    {quickCashSuggestions.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => setCustomerMoneyInput(money(amount))}
                        className="rounded-full bg-surface px-3 py-2 text-sm font-medium text-foreground-muted shadow-sm ring-1 ring-border transition-colors hover:bg-surface-hover hover:text-foreground"
                      >
                        {money(amount)}
                      </button>
                    ))}
                  </div>
                ) : currentSinglePaymentMethod?.type === 'BANK' &&
                  currentSinglePaymentMethod.accountNumber ? (
                  <div className="truncate rounded-xl bg-surface-secondary px-3 py-2 text-[13.5px] font-medium tracking-tight text-foreground-muted">
                    {currentSinglePaymentMethod.bankName} •{' '}
                    {currentSinglePaymentMethod.accountNumber}
                    {currentSinglePaymentMethod.accountHolder
                      ? ` • ${currentSinglePaymentMethod.accountHolder}`
                      : ''}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between py-1">
            <span className="text-[15px] text-foreground-muted">
              {isMultiPaymentSummary ? 'Trạng thái thanh toán' : 'Tiền thừa'}
            </span>
            <span
              className={`text-[15px] font-bold ${
                isMultiPaymentSummary
                  ? multiPaymentTotal >= cartTotal
                    ? 'text-emerald-600'
                    : 'text-rose-500'
                  : returnMoney > 0
                    ? 'text-foreground'
                    : 'text-foreground-muted'
              }`}
            >
              {isMultiPaymentSummary
                ? multiPaymentTotal >= cartTotal
                  ? 'Đã đủ'
                  : `Còn thiếu ${moneyRaw(cartTotal - multiPaymentTotal)}`
                : guestMoney === 0
                  ? '0'
                  : moneyRaw(returnMoney)}
            </span>
          </div>
        </div>
      </div>

      <div className="order-5 z-20 flex flex-col gap-3 border-t border-b border-border bg-surface-secondary p-4 shadow-[0_-4px_15px_rgba(0,0,0,0.03)] lg:col-start-2 lg:row-start-3 lg:border-b-0 lg:border-l">
        <div className="grid grid-cols-1 gap-3">
          <button
            className="flex items-center justify-center rounded-lg border border-border bg-surface py-2.5 text-[13px] font-bold uppercase text-foreground shadow-sm transition-colors hover:border-primary-500"
            onClick={onOpenBooking}
            disabled={cartCount === 0}
          >
            ĐẶT HÀNG
          </button>
        </div>

        <button
          className={`w-full rounded-lg py-4 text-lg font-bold uppercase text-white shadow-lg transition-transform active:scale-[0.98] ${
            cartCount > 0
              ? 'bg-primary-600 shadow-primary-500/30 hover:bg-primary-700'
              : 'cursor-not-allowed bg-border shadow-none'
          }`}
          onClick={onPrimaryAction}
          disabled={cartCount === 0 || isQrIntentPending}
        >
          {primaryActionLabel}
        </button>
      </div>
    </>
  );
}
