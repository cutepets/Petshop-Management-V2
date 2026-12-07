'use client';

import { X } from 'lucide-react';
import { money } from '@/app/(dashboard)/_shared/payment/payment.utils';

type DiscountEditorPopoverProps = {
  title?: string;
  amountLabel?: string;
  percentLabel?: string;
  summaryLabel?: string;
  discountAmount: number;
  discountPercent: number;
  isOpen: boolean;
  onClose: () => void;
  onAmountChange: (discount: number) => void;
  onPercentChange: (percent: number) => void;
};

export function DiscountEditorPopover({
  title = 'Chiết khấu',
  amountLabel = 'VNĐ',
  percentLabel = '%',
  summaryLabel = 'Giảm',
  discountAmount,
  discountPercent,
  isOpen,
  onClose,
  onAmountChange,
  onPercentChange,
}: DiscountEditorPopoverProps) {
  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-40 cursor-default" onClick={onClose} />
      <div className="absolute right-0 top-full z-50 mt-2 w-80 cursor-default rounded-[20px] border border-gray-200 bg-white p-5 text-left shadow-xl shadow-primary-500/10 animate-in fade-in zoom-in-95 duration-200">
        <div className="mb-4 flex items-center justify-between border-b border-gray-200 pb-3">
          <h4 className="text-[15px] font-bold text-gray-800">{title}</h4>
          <button
            type="button"
            className="text-gray-400 transition-colors hover:text-gray-600"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[13px] font-medium text-gray-500">
                {amountLabel}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 pr-7 text-right text-[14px] font-medium text-amber-700 outline-none transition-colors placeholder:text-amber-300 focus:border-amber-500"
                  placeholder="0"
                  value={discountAmount > 0 ? money(discountAmount) : ''}
                  onChange={(event) => {
                    const value = parseInt(event.target.value.replace(/\D/g, ''), 10);
                    onAmountChange(Number.isNaN(value) ? 0 : value);
                  }}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-medium text-amber-500">
                  đ
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[13px] font-medium text-gray-500">
                {percentLabel}
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 pr-7 text-right text-[14px] font-medium text-amber-700 outline-none transition-colors placeholder:text-amber-300 focus:border-amber-500"
                  placeholder="0"
                  value={discountAmount > 0 ? discountPercent : ''}
                  onChange={(event) => {
                    const value = parseFloat(event.target.value.replace(/[^\d.]/g, ''));
                    onPercentChange(Number.isNaN(value) ? 0 : value);
                  }}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-medium text-amber-500">
                  %
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-gray-200 pt-3 text-[14px]">
            <span className="text-gray-500">{summaryLabel}</span>
            <span className="font-bold text-amber-600">
              -{money(discountAmount)} ({discountPercent}%)
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
