import React from 'react';
import Link from 'next/link';
import dayjs from 'dayjs';
import { Building2, X, History, UserPlus, Phone, Plus, CalendarDays } from 'lucide-react';
import { NumericFormat } from 'react-number-format';

import { getReceiptStatusView, fmt } from './receipt/receipt.utils';
import { useReceiptForm } from './receipt/use-receipt-form';

interface ReceiptSidebarProps {
  form: ReturnType<typeof useReceiptForm>;
}

export function ReceiptSidebar({ form }: ReceiptSidebarProps) {
  const {
    isExistingReceipt,
    isEditMode,
    receipt,
    selectedSupplier,
    setSupplierId,
    supplierQuery,
    setSupplierQuery,
    applyLatestSupplierPricesToItems,
    currentDebt,
    currentSupplierDebt,
    supplierReceipts,
    handleOpenQuickSupplier,
    showSupplierSearch,
    setShowSupplierSearch,
    filteredSuppliers,
    handleSelectSupplier,
    suppliers,
    branchId,
    setBranchId,
    allowedBranches,
    currentBranch,
    items,
    merchandiseTotal,
    receiptDiscount,
    setReceiptDiscount,
    isReadOnly,
    grandTotal,
    taxAmount,
    setReceiptTax,
    orderPaymentAmount,
    debtSettlementAmount,
    enhancedActivityTimelineEntries,
    notes,
    setNotes,
    handleSubmit,
    saveMutation,
  } = form;
  const supplierOtherDebt = Math.max(
    0,
    currentSupplierDebt - (isExistingReceipt ? currentDebt : 0),
  );

  const statusView = getReceiptStatusView(receipt);

  return (
    <div className="custom-scrollbar border-border bg-background-secondary flex min-h-0 w-full shrink-0 flex-col overflow-y-auto border-t lg:w-[420px] lg:border-l lg:border-t-0">
      {/* Supplier card */}
      <div className="border-border border-b p-3">
        {selectedSupplier ? (
          <div className="border-border bg-background-secondary hover:border-primary-500/30 group relative rounded-xl border p-3 transition-colors">
            <button
              type="button"
              onClick={() => {
                setSupplierId('');
                setSupplierQuery('');
              }}
              className="text-foreground-muted hover:bg-error/10 hover:text-error absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full opacity-0 transition-all group-hover:opacity-100"
            >
              <X size={12} />
            </button>
            <div className="pr-6">
              <div className="text-primary-500 text-sm font-bold leading-tight">
                {selectedSupplier.name}
              </div>
              {selectedSupplier.phone && (
                <div className="text-foreground-muted mt-0.5 text-xs">{selectedSupplier.phone}</div>
              )}
            </div>
            <button
              type="button"
              onClick={applyLatestSupplierPricesToItems}
              className="border-primary-500/30 bg-primary-500/10 text-primary-500 hover:border-primary-500/50 hover:bg-primary-500/15 mt-2 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors"
            >
              <History size={11} />
              Áp giá NCC gần nhất
            </button>
            {selectedSupplier && (
              <div className="border-border bg-background mt-2 space-y-1 rounded-lg border px-2.5 py-2">
                {isExistingReceipt ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-foreground-muted">Nợ phiếu này</span>
                    <span
                      className={`font-bold ${currentDebt > 0 ? 'text-error' : 'text-success'}`}
                    >
                      {currentDebt > 0 ? fmt(currentDebt) : 'Đã thanh toán'}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-foreground-muted">
                    {isExistingReceipt ? 'Tổng nợ' : 'Nợ NCC hiện có'}
                  </span>
                  <span
                    className={`font-bold ${currentSupplierDebt > 0 ? 'text-warning' : 'text-success'}`}
                  >
                    {currentSupplierDebt > 0 ? fmt(currentSupplierDebt) : 'Không còn nợ'}
                  </span>
                </div>
                {isExistingReceipt && supplierOtherDebt > 0 ? (
                  <div className="text-foreground-muted text-[11px]">
                    Trong đó nợ phiếu khác:{' '}
                    <span className="text-warning font-semibold">{fmt(supplierOtherDebt)}</span>
                  </div>
                ) : null}
              </div>
            )}

            <div className="border-border bg-background mt-3 overflow-hidden rounded-lg border">
              <div className="border-border flex items-center gap-2 border-b px-2.5 py-2">
                <History size={12} className="text-primary-500" />
                <span className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wide">
                  Lịch sử nhập gần đây
                </span>
              </div>

              {supplierReceipts.length > 0 ? (
                <div className="divide-border divide-y">
                  {supplierReceipts.slice(0, 4).map((receipt: any) => (
                    <Link
                      key={receipt.id}
                      href={`/dashboard/inventory/receipts/${receipt.receiptNumber || receipt.id}`}
                      className="hover:bg-background-secondary flex items-center justify-between gap-3 px-2.5 py-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-foreground truncate text-[11px] font-semibold">
                          {receipt.receiptNumber || receipt.id?.slice(0, 8)?.toUpperCase()}
                        </div>
                        <div className="text-foreground-muted mt-0.5 text-[10px]">
                          {dayjs(receipt.createdAt).format('DD/MM/YYYY HH:mm')}
                        </div>
                      </div>
                      <div className="text-primary-500 text-right text-[11px] font-semibold">
                        {fmt(Number(receipt.totalAmount ?? 0))}
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-foreground-muted px-2.5 py-2.5 text-[11px]">
                  Chưa có lịch sử nhập với nhà cung cấp này.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="relative">
            <Building2
              size={14}
              className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              type="text"
              className="border-border bg-background-secondary text-foreground placeholder:text-foreground-muted focus:border-primary-500 focus:ring-primary-500/20 h-10 w-full rounded-xl border pl-9 pr-10 text-sm outline-none transition-all focus:ring-2"
              placeholder="Tìm nhà cung cấp"
              value={supplierQuery}
              onChange={(e) => {
                setSupplierQuery(e.target.value);
                setShowSupplierSearch(true);
              }}
              onFocus={() => setShowSupplierSearch(true)}
            />
            <button
              type="button"
              onClick={handleOpenQuickSupplier}
              className="text-foreground-muted hover:bg-background hover:text-primary-500 absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md transition-colors"
              title="Thêm nhà cung cấp nhanh"
            >
              <UserPlus size={14} />
            </button>

            {showSupplierSearch ? (
              <div className="border-border bg-background absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border shadow-2xl">
                <div className="custom-scrollbar max-h-72 overflow-y-auto">
                  {filteredSuppliers.map((supplier: any) => (
                    <button
                      key={supplier.id}
                      type="button"
                      className="border-border hover:bg-background-secondary flex w-full items-center gap-3 border-b px-3 py-2.5 text-left transition-colors last:border-0"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSupplier(supplier)}
                    >
                      <div className="bg-primary-500/10 text-primary-500 flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
                        <Building2 size={15} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-foreground truncate text-sm font-medium">
                          {supplier.name}
                        </div>
                        <div className="text-foreground-muted mt-0.5 flex items-center gap-2 text-[11px]">
                          {supplier.phone ? (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={11} />
                              {supplier.phone}
                            </span>
                          ) : (
                            <span>Không có SĐT</span>
                          )}
                        </div>
                      </div>
                      {Number(supplier.debt ?? 0) > 0 ? (
                        <div className="text-error text-right text-[11px] font-semibold">
                          {fmt(Number(supplier.debt ?? 0))}
                        </div>
                      ) : null}
                    </button>
                  ))}

                  {supplierQuery.trim() && filteredSuppliers.length === 0 ? (
                    <div className="space-y-3 px-3 py-4">
                      <div className="text-foreground-muted text-sm">
                        Không tìm thấy nhà cung cấp phù hợp
                      </div>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={handleOpenQuickSupplier}
                        className="btn-primary w-full justify-center rounded-xl py-2 text-sm"
                      >
                        <Plus size={14} />
                        Thêm nhanh &quot;{supplierQuery.trim()}&quot;
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <select
              className="hidden"
              value={form.supplierId || ''}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">— Chọn nhà cung cấp —</option>
              {suppliers.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.phone ? ` · ${s.phone}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Branch */}
        <div className="mt-2">
          <select
            className="form-input h-10 cursor-pointer text-sm"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="">Chọn chi nhánh nhận hàng</option>
            {allowedBranches.map((b: any) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="border-border hidden border-b px-3 py-3">
        <div className="border-border bg-background-secondary rounded-xl border p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-foreground-muted text-xs font-semibold uppercase tracking-[0.16em]">
                Nhà cung cấp
              </div>
              <div className="text-foreground mt-2 truncate text-sm font-semibold">
                {selectedSupplier?.name || 'Chưa chọn nhà cung cấp'}
              </div>
              <div className="text-foreground-muted mt-1 truncate text-xs">
                {selectedSupplier?.phone || currentBranch?.name || 'Chọn NCC ở thanh trên'}
              </div>
            </div>
            {selectedSupplier ? (
              <div className="space-y-1 text-right">
                {isExistingReceipt ? (
                  <div
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${currentDebt > 0 ? 'bg-error/10 text-error' : 'bg-success/10 text-success'}`}
                  >
                    {currentDebt > 0 ? `Nợ phiếu: ${fmt(currentDebt)}` : 'Phiếu đã thanh toán'}
                  </div>
                ) : null}
                <div
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${currentSupplierDebt > 0 ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'}`}
                >
                  {currentSupplierDebt > 0
                    ? `Tổng nợ: ${fmt(currentSupplierDebt)}`
                    : 'NCC không còn nợ'}
                </div>
              </div>
            ) : null}
          </div>

          {supplierReceipts.length > 0 ? (
            <div className="border-border mt-3 space-y-2 border-t pt-3">
              {supplierReceipts.slice(0, 3).map((receipt: any) => (
                <Link
                  key={receipt.id}
                  href={`/dashboard/inventory/receipts/${receipt.receiptNumber || receipt.id}`}
                  className="hover:bg-background flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-foreground truncate text-[11px] font-semibold">
                      {receipt.receiptNumber || receipt.id?.slice(0, 8)?.toUpperCase()}
                    </div>
                    <div className="text-foreground-muted text-[10px]">
                      {dayjs(receipt.createdAt).format('DD/MM/YYYY HH:mm')}
                    </div>
                  </div>
                  <div className="text-primary-500 text-[11px] font-semibold">
                    {fmt(Number(receipt.totalAmount ?? 0))}
                  </div>
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Order meta */}
      <div className="border-border hidden space-y-1.5 border-b px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted text-xs">Mã đặt hàng nhập</span>
          <span className="text-foreground-muted text-xs italic">Tự động</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted text-xs">Trạng thái</span>
          <span className="badge badge-warning text-[11px]">Đặt hàng</span>
        </div>
      </div>

      {/* Totals */}
      <div className="border-border space-y-2.5 border-b px-3 py-3">
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted flex items-center gap-1.5 text-sm">
            Tổng tiền hàng
            {items.length > 0 && (
              <span className="badge badge-primary px-1.5 py-0 text-[10px]">{items.length}</span>
            )}
          </span>
          <span className="text-foreground text-sm font-semibold tabular-nums">
            {fmt(merchandiseTotal)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground-muted shrink-0 text-sm">Giảm giá</span>
          <NumericFormat
            thousandSeparator="."
            decimalSeparator=","
            allowNegative={false}
            className="border-border bg-background-secondary text-foreground focus:border-primary-500 focus:ring-primary-500/20 h-7 w-28 rounded-lg border px-2 text-right text-sm outline-none transition-all focus:ring-2"
            value={receiptDiscount || ''}
            placeholder="0"
            onValueChange={(values) => setReceiptDiscount(Math.max(0, values.floatValue || 0))}
            disabled={isReadOnly}
          />
        </div>

        {/* Extra costs – hidden from UI but still computed for legacy data */}

        {/* Grand total */}
        <div className="bg-background-secondary border-border flex items-center justify-between rounded-xl border px-3 py-2.5">
          <span className="text-foreground text-sm font-semibold">Cần trả NCC</span>
          <span className="text-primary-500 text-base font-black tabular-nums">
            {fmt(grandTotal)}
          </span>
        </div>
      </div>

      {/* Payment info */}
      <div className="border-border space-y-2 border-b px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted text-xs">Thanh toán đơn hàng</span>
          <span className="text-foreground text-xs font-semibold tabular-nums">
            {fmt(orderPaymentAmount)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted text-xs">Thanh toán công nợ</span>
          <span className="text-foreground text-xs font-semibold tabular-nums">
            {fmt(debtSettlementAmount)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground-muted shrink-0 text-xs">Chi phí phát sinh</span>
          <NumericFormat
            thousandSeparator="."
            decimalSeparator=","
            allowNegative={false}
            className="border-border bg-background-secondary text-foreground focus:border-primary-500 h-6 w-24 rounded-lg border px-2 text-right text-xs outline-none"
            value={taxAmount || ''}
            placeholder="0"
            onValueChange={(values) => setReceiptTax(Math.max(0, values.floatValue || 0))}
            disabled={isReadOnly}
          />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-foreground-muted text-xs">Dự kiến ngày nhập hàng</span>
          <button
            type="button"
            className="text-foreground-muted hover:text-primary-500 transition-colors"
          >
            <CalendarDays size={14} />
          </button>
        </div>
      </div>

      {isExistingReceipt && (
        <div className="border-border border-b px-3 py-3">
          <div className="border-border bg-background-secondary rounded-xl border p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-foreground-muted text-xs font-semibold uppercase tracking-[0.16em]">
                Lịch sử
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusView.toneClass}`}
              >
                {statusView.label}
              </span>
            </div>

            <div className="mt-3 space-y-3">
              {enhancedActivityTimelineEntries.map((entry: any, index: number) => (
                <div
                  key={`${entry.title}-${entry.time}-${entry.detail}-${index}`}
                  className="grid grid-cols-[18px_1fr] gap-3"
                >
                  <div className="flex flex-col items-center">
                    <span
                      className={`mt-1 h-2.5 w-2.5 rounded-full ${entry.tone === 'text-primary-500' ? 'bg-primary-500' : entry.tone === 'text-amber-500' ? 'bg-amber-500' : 'bg-border'}`}
                    />
                    {index < enhancedActivityTimelineEntries.length - 1 ? (
                      <span className="bg-border mt-1 h-full w-px" />
                    ) : null}
                  </div>
                  <div className="pb-1">
                    <div className={`text-sm font-semibold ${entry.tone}`}>{entry.title}</div>
                    <div className="text-foreground mt-0.5 text-xs">{entry.detail}</div>
                    {entry.href && entry.linkLabel ? (
                      <Link
                        href={entry.href}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex text-[11px] font-medium text-amber-600 transition-colors hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300"
                      >
                        {entry.linkLabel}
                      </Link>
                    ) : null}
                    <div className="text-foreground-muted mt-0.5 text-[11px]">{entry.time}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Notes */}
      <div className="mb-20 px-3 py-2.5 md:mb-0">
        <textarea
          rows={1}
          className="border-border bg-background-secondary text-foreground placeholder:text-foreground-muted focus:border-primary-500 focus:ring-primary-500/20 w-full resize-none overflow-hidden rounded-xl border p-2.5 text-sm outline-none transition-all focus:ring-2"
          placeholder="Ghi chú cho đơn hàng..."
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
        />
      </div>

      {/* Action buttons */}
      {!isExistingReceipt && (
        <div className="border-border flex shrink-0 gap-2.5 border-t p-3">
          <button
            type="button"
            onClick={() => handleSubmit('draft')}
            disabled={saveMutation.isPending || items.length === 0 || !branchId}
            className="btn-primary flex-1 justify-center rounded-xl py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saveMutation.isPending
              ? 'Đang xử lý...'
              : isEditMode
                ? 'Cập nhật phiếu nháp'
                : 'Tạo đơn nhập'}
          </button>
        </div>
      )}
    </div>
  );
}
