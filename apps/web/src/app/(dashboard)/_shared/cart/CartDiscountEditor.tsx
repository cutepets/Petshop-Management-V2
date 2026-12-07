'use client';

import { money, moneyRaw } from '@/app/(dashboard)/_shared/payment/payment.utils';
import type { CartDiscountEditorProps } from './cart.types';
import { DiscountEditorPopover } from './DiscountEditorPopover';
import {
  calculateDiscountPercent,
  clampDiscountAmount,
  discountAmountFromPercent,
} from './discount.utils';

/**
 * CartDiscountEditor â€” Shared discount popover cho POS và Orders.
 * Không phụ thuộc POS store, dùng callback `onUpdateDiscountItem`.
 */
export function CartDiscountEditor({
  item,
  discountedUnitPrice,
  itemDiscountAmount,
  itemDiscountPercent,
  isOpen,
  onClose,
  onOpen,
  onUpdateDiscountItem,
  mobile = false,
}: CartDiscountEditorProps) {
  const itemBaseAmount = Math.max(0, Number(item.unitPrice || 0));
  const resolvedDiscountPercent = calculateDiscountPercent(itemDiscountAmount, itemBaseAmount);

  const updateDiscount = (value: number) =>
    onUpdateDiscountItem(item.id, clampDiscountAmount(value, itemBaseAmount));

  return (
    <>
      <DiscountEditorPopover
        title="Cài đặt giá & Chiết khấu"
        amountLabel="CK (VNĐ)"
        percentLabel="CK (%)"
        summaryLabel="Giảm giá:"
        discountAmount={itemDiscountAmount}
        discountPercent={resolvedDiscountPercent}
        isOpen={isOpen}
        onClose={onClose}
        onAmountChange={updateDiscount}
        onPercentChange={(percent) =>
          updateDiscount(discountAmountFromPercent(percent, itemBaseAmount))
        }
      />

      {mobile ? (
        <>
          <div
            className="w-fit cursor-pointer border-b border-dashed border-gray-300 pb-0.5 text-[15px] font-medium text-gray-800 transition-colors hover:border-primary-500 group-hover:border-primary-500"
            onClick={onOpen}
          >
            {moneyRaw(discountedUnitPrice)}
          </div>
          {itemDiscountAmount > 0 ? (
            <div className="mt-0.5 flex w-fit items-center gap-1 rounded bg-amber-50 px-1 py-0.5 text-[11px] font-semibold text-amber-500">
              <span>-{itemDiscountPercent}%</span>
              <span className="opacity-70">(-{money(itemDiscountAmount)})</span>
            </div>
          ) : null}
        </>
      ) : (
        <div
          className="group/price relative flex cursor-pointer flex-col items-end"
          onClick={onOpen}
        >
          <div className="border-b border-dashed border-gray-300 pb-0.5 text-[15px] font-medium text-gray-800 transition-colors hover:border-primary-500 group-hover/price:border-primary-500">
            {money(discountedUnitPrice)}
          </div>
          {itemDiscountAmount > 0 ? (
            <div className="mt-0.5 flex max-w-full items-center gap-1 rounded bg-amber-50 px-1 py-0.5 text-[11px] font-semibold text-amber-500">
              <span>-{itemDiscountPercent}%</span>
              <span className="opacity-70">(-{money(itemDiscountAmount)})</span>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
