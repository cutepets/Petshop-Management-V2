'use client';

import React, { useState, useRef } from 'react';
import { FileUp, Download, AlertCircle } from 'lucide-react';
import { downloadReceiptTemplate, parseReceiptExcel } from './receipt-excel';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { inventoryApi } from '@/lib/api/inventory.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonSecondaryClass } from '@/components/ui/form-layout';
import type { SelectedItem } from './receipt.types';
import { applyVariantSelection, normalizeProduct } from './receipt.utils';

interface ReceiptExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (items: SelectedItem[]) => void;
}

export function ReceiptExcelModal({ isOpen, onClose, onImported }: ReceiptExcelModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadTemplate = async () => {
    try {
      await downloadReceiptTemplate();
    } catch (error) {
      console.error('Lỗi tải template:', error);
      toast.error('Có lỗi xảy ra khi tạo template.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
      const parsedRows = await parseReceiptExcel(file);
      if (parsedRows.length === 0) {
        toast.error('File Excel không có dữ liệu.');
        setIsProcessing(false);
        return;
      }

      const skus = Array.from(new Set(parsedRows.map((r) => r.sku)));

      // Batch fetch products by SKUs
      const chunkSize = 20;
      const matchedProducts: any[] = [];

      for (let i = 0; i < skus.length; i += chunkSize) {
        const chunk = skus.slice(i, i + chunkSize);
        const res = await inventoryApi.getProducts(
          { search: chunk.join(' '), limit: 50 },
          { timeout: 30000 },
        );
        if (res.success && res.data) {
          matchedProducts.push(...res.data);
        }
      }

      const newItems: SelectedItem[] = [];
      const unknownSkus: string[] = [];

      for (const row of parsedRows) {
        let matchedProduct = null;
        let matchedVariant = null;

        matchedProduct = matchedProducts.find((p) => p.sku === row.sku || p.barcode === row.sku);

        if (!matchedProduct) {
          for (const p of matchedProducts) {
            const v = p.variants?.find((v: any) => v.sku === row.sku || v.barcode === row.sku);
            if (v) {
              matchedProduct = p;
              matchedVariant = v;
              break;
            }
          }
        }

        if (!matchedProduct) {
          unknownSkus.push(row.sku);
          continue;
        }

        let nextItem = normalizeProduct(matchedProduct);

        if (matchedVariant?.id) {
          nextItem = applyVariantSelection(nextItem, matchedVariant.id);
        }

        newItems.push({
          ...nextItem,
          lineId: Math.random().toString(36).substring(7),
          quantity: row.quantity,
          unitCost: row.unitCost || nextItem.unitCost || 0,
          discount: row.discount || 0,
          note: '',
        });
      }

      if (unknownSkus.length > 0) {
        if (newItems.length > 0) {
          toast.warning(
            `Đã bỏ qua ${unknownSkus.length} mã SP không tồn tại: ${unknownSkus.slice(0, 5).join(', ')}${unknownSkus.length > 5 ? '...' : ''}`,
          );
        } else {
          toast.error('Không tìm thấy bất kỳ mã SP nào trong hệ thống!');
          setIsProcessing(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }
      }

      onImported(newItems);
      onClose();

      toast.success(`Đã nhập thành công ${newItems.length} dòng sản phẩm.`);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || 'Lỗi đọc file Excel.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Nhập sản phẩm từ Excel"
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-8 w-8 items-center justify-center rounded-lg">
          <FileUp size={16} />
        </div>
      }
      maxWidth="md"
      footer={
        <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
          Huỷ bỏ
        </button>
      }
    >
      <div className="space-y-4">
        <div className="border-primary-500/20 bg-primary-500/5 flex gap-3 rounded-xl border p-3.5">
          <AlertCircle
            size={18}
            className="text-primary-600 dark:text-primary-400 mt-0.5 shrink-0"
          />
          <div className="text-foreground-base text-[13px]">
            <span className="text-primary-600 dark:text-primary-400 font-semibold">
              Tải file mẫu về
            </span>{' '}
            để nhập liệu. Đảm bảo các Mã SP (SKU) chính xác với hệ thống để tự động tìm kiếm và cộng
            số lượng.
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="text-primary-600 hover:text-primary-700 dark:text-primary-400 mt-2 flex items-center gap-1.5 text-xs font-semibold transition-colors"
            >
              <Download size={14} /> Tải file excel mẫu (Template)
            </button>
          </div>
        </div>

        <div
          className="border-border bg-background-tertiary/40 hover:border-primary-500 hover:bg-primary-500/5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-7 text-center transition-colors"
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleFileChange}
            className="hidden"
          />
          {isProcessing ? (
            <div className="text-primary-600 dark:text-primary-400 animate-pulse text-sm font-medium">
              Đang xử lý dữ liệu...
            </div>
          ) : (
            <>
              <div className="border-border bg-background-secondary text-foreground-muted mb-2.5 flex h-11 w-11 items-center justify-center rounded-full border">
                <FileUp size={22} />
              </div>
              <div className="text-foreground-base text-sm font-medium">
                Bấm chọn để tải lên file Excel
              </div>
              <div className="text-foreground-muted mt-1 text-xs">Chỉ nhận định dạng .xlsx</div>
            </>
          )}
        </div>
      </div>
    </AppDialog>
  );
}
