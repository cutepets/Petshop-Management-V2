'use client';

import { useState } from 'react';
import { Package2 } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass, uiInputClass } from '@/components/ui/form-layout';

interface TempProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (item: { description: string; quantity: number; unitPrice: number }) => void;
}

/**
 * TempProductModal — Shared modal thêm sản phẩm tạm cho POS và Orders.
 * Dùng AppDialog (Radix) + CSS design tokens — tương thích Light/Dark & POS Theme.
 */
export function TempProductModal({ isOpen, onClose, onConfirm }: TempProductModalProps) {
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');

  const parsedQty = Math.max(1, parseFloat(quantity) || 1);
  const parsedPrice = parseFloat(unitPrice) || 0;
  const total = parsedQty * parsedPrice;

  const handleSubmit = () => {
    if (!description.trim() || parsedPrice <= 0) return;
    onConfirm({ description: description.trim(), quantity: parsedQty, unitPrice: parsedPrice });
    setDescription('');
    setQuantity('1');
    setUnitPrice('');
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSubmit();
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Sản phẩm tạm"
      description="Bán nhanh, chưa có trong kho"
      icon={
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Package2 size={17} />
        </div>
      }
      maxWidth="md"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!description.trim() || parsedPrice <= 0}
            className="shadow-xs inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Thêm vào đơn
          </button>
        </>
      }
    >
      <div className="space-y-4" onKeyDown={handleKeyDown}>
        <label className="block space-y-1.5">
          <span className="text-foreground-secondary text-[12px] font-semibold">
            Tên sản phẩm <span className="text-error">*</span>
          </span>
          <input
            autoFocus
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Nhập tên sản phẩm..."
            className={uiInputClass}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="text-foreground-secondary text-[12px] font-semibold">Số lượng</span>
            <input
              type="number"
              min={0.01}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className={`${uiInputClass} text-center font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-foreground-secondary text-[12px] font-semibold">
              Đơn giá <span className="text-error">*</span>
            </span>
            <div className="relative">
              <input
                type="number"
                min={0}
                step={1000}
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="0"
                className={`${uiInputClass} pr-7 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
              />
              <span className="text-foreground-muted pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold">
                đ
              </span>
            </div>
          </label>
        </div>

        {parsedPrice > 0 ? (
          <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5">
            <span className="text-[13px] font-medium text-amber-700 dark:text-amber-300">
              Thành tiền
            </span>
            <span className="text-[16px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
              {formatCurrency(total)}
            </span>
          </div>
        ) : null}
      </div>
    </AppDialog>
  );
}
