'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Eye, EyeOff, ListChecks, Package2, Tag } from 'lucide-react';
import {
  PosProductSearch,
  type PosProductSearchProps,
} from '@/app/(dashboard)/pos/components/PosProductSearch';

const TempProductModal = dynamic(
  () =>
    import('@/app/(dashboard)/_shared/cart/TempProductModal').then((mod) => mod.TempProductModal),
  { ssr: false },
);

type OrderProductSearchProps = Omit<
  PosProductSearchProps,
  'inputClassName' | 'containerClassName' | 'panelClassName' | 'resultsVariant'
> & {
  onAddTempProduct?: (item: { description: string; quantity: number; unitPrice: number }) => void;
  isEditing?: boolean;
};

export function OrderProductSearch(props: OrderProductSearchProps) {
  const { onAddTempProduct, isEditing, ...searchProps } = props;
  const [outOfStockHidden, setOutOfStockHidden] = useState(false);
  const [showTempModal, setShowTempModal] = useState(false);

  return (
    <>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <PosProductSearch
          {...searchProps}
          outOfStockHidden={outOfStockHidden}
          resultsVariant="pos"
          inputClassName="bg-input border border-input-border focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20"
        />

        <button
          type="button"
          title={outOfStockHidden ? 'Đang ẩn hàng hết — bấm để hiện lại' : 'Ẩn hàng hết hàng'}
          onClick={() => setOutOfStockHidden((v) => !v)}
          className={[
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
            outOfStockHidden
              ? 'border-primary-500/50 bg-primary-500/10 text-primary-700 dark:text-primary-400'
              : 'border-input-border bg-background-secondary text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base',
          ].join(' ')}
        >
          {outOfStockHidden ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>

        <button
          type="button"
          title={
            searchProps.isMultiSelectValue
              ? 'Đang chọn nhiều — bấm để tắt'
              : 'Bật chọn nhiều sản phẩm'
          }
          onClick={() => searchProps.onSetMultiSelect?.(!searchProps.isMultiSelectValue)}
          className={[
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors',
            searchProps.isMultiSelectValue
              ? 'border-primary-500/50 bg-primary-500/10 text-primary-700 dark:text-primary-400'
              : 'border-input-border bg-background-secondary text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base',
          ].join(' ')}
        >
          <ListChecks size={14} />
        </button>

        <div className="bg-border hidden h-5 w-px shrink-0 sm:block" />

        <button
          type="button"
          title="Thêm sản phẩm tạm (chưa có trong kho)"
          onClick={() => setShowTempModal(true)}
          disabled={!isEditing}
          className="border-input-border bg-background-secondary text-foreground-secondary flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors hover:border-amber-500/45 hover:bg-amber-500/10 hover:text-amber-700 disabled:cursor-default disabled:opacity-45 dark:hover:text-amber-400"
        >
          <Package2 size={13} />
          <span className="hidden xl:inline">SP Tạm</span>
        </button>

        <button
          type="button"
          title="Khuyến mãi — đang phát triển"
          disabled
          className="border-border bg-background-secondary text-foreground-muted/50 hidden h-8 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium opacity-55 sm:flex"
        >
          <Tag size={13} />
          <span className="hidden xl:inline">Khuyến mãi</span>
        </button>
      </div>

      {showTempModal ? (
        <TempProductModal
          isOpen={showTempModal}
          onClose={() => setShowTempModal(false)}
          onConfirm={(item) => {
            onAddTempProduct?.(item);
            setShowTempModal(false);
          }}
        />
      ) : null}
    </>
  );
}
