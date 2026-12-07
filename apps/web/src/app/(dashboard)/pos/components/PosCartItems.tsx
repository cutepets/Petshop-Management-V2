'use client';

import { ShoppingCart } from 'lucide-react';
import { useMemo } from 'react';
import type { CartItem } from '@petshop/shared';
import { usePosStore } from '@/stores/pos.store';
import type { CartItemCallbacks } from '@/app/(dashboard)/_shared/cart/cart.types';
import { OrderCartRow } from '@/app/(dashboard)/orders/_components/order/OrderCartItems';
import { TempCartRow } from './cart/PosCartTempRow';

// ── Re-exports để giữ back-compat cho các module khác ──────────────────────────
export type { CartItemCallbacks } from '@/app/(dashboard)/_shared/cart/cart.types';
export { PosCartQuantityControl } from './cart/PosCartQuantityControl';
export { PosCartDiscountEditor } from './cart/PosCartDiscountEditor';
export { PosCartStockPopover } from './cart/PosCartStockPopover';
export { TempProductInlineRow, TempItemNameEditor } from './cart/PosCartTempRow';

// ── Types ─────────────────────────────────────────────────────────────────────

type PosCartItemsProps = {
  cart: CartItem[];
  branchId?: string;
  branches: any[];
  selectedRowIndex: number;
  noteEditingId: string | null;
  setNoteEditingId: (id: string | null) => void;
  discountEditingId: string | null;
  setDiscountEditingId: (id: string | null) => void;
  lastAddedItemId?: string | null;
  /** Optional — khi cung cấp sẽ bypass usePosStore */
  callbacks?: CartItemCallbacks;
};

// ── PosCartItems: thin wrapper → OrderCartItems ───────────────────────────────

export function PosCartItems({
  cart,
  branchId,
  branches,
  selectedRowIndex,
  noteEditingId,
  setNoteEditingId,
  discountEditingId,
  setDiscountEditingId,
  callbacks,
}: PosCartItemsProps) {
  const store = usePosStore();

  // Build callbacks từ POS store nếu không truyền vào ngoài
  const resolvedCallbacks: CartItemCallbacks = useMemo(
    () =>
      callbacks ?? {
        onRemoveItem: (id) => store.removeItem(id),
        onUpdateQuantity: (id, qty) => store.updateQuantity(id, qty),
        onUpdateDiscountItem: (id, discount) => store.updateDiscountItem(id, discount),
        onUpdateItemVariant: (id, variantId) => store.updateItemVariant(id, variantId),
        onUpdateItemNotes: (id, notes) => store.updateItemNotes(id, notes),
      },
    [callbacks, store],
  );
  const activeBranches = useMemo(
    () => branches.filter((branch: any) => branch.isActive),
    [branches],
  );

  if (cart.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 py-16 text-foreground-muted">
        <ShoppingCart size={56} className="opacity-20" />
        <p className="text-base font-medium">Đơn hàng trống</p>
        <p className="text-sm">Tìm kiếm sản phẩm để thêm vào đơn</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="sticky top-0 z-10 hidden lg:grid grid-cols-[40px_32px_minmax(0,1fr)_90px_100px_110px_110px_120px] gap-2 border-b border-border bg-background-secondary/80 px-4 py-2">
        {['#', '', 'Sản phẩm', 'ĐVT', 'Số lượng', 'Đơn giá', 'Chiết khấu', 'Thành tiền'].map(
          (header, index) => (
            <div
              key={header + index}
              className={`text-[11px] font-semibold uppercase tracking-wide text-foreground-muted ${
                index === 0
                  ? 'text-center'
                  : index === 3 || index === 4
                    ? 'text-center'
                    : index >= 5
                      ? 'text-right'
                      : ''
              }`}
            >
              {header}
            </div>
          ),
        )}
      </div>

      {cart.map((item, idx) => {
        if ((item as any).isTemp) {
          return (
            <TempCartRow
              key={item.id}
              item={item}
              idx={idx}
              selectedRowIndex={selectedRowIndex}
              store={store}
              callbacks={resolvedCallbacks}
              removeItem={() => resolvedCallbacks.onRemoveItem(item.id)}
            />
          );
        }

        return (
          <OrderCartRow
            key={item.id}
            item={item}
            idx={idx}
            branchId={branchId}
            activeBranches={activeBranches}
            selectedRowIndex={selectedRowIndex}
            noteEditingId={noteEditingId}
            setNoteEditingId={setNoteEditingId}
            discountEditingId={discountEditingId}
            setDiscountEditingId={setDiscountEditingId}
            callbacks={resolvedCallbacks}
          />
        );
      })}
    </div>
  );
}
