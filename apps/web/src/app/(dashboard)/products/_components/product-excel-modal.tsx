'use client';

import { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, FileSpreadsheet, Loader2, UploadCloud } from 'lucide-react';
import {
  inventoryApi,
  type ProductImportMode,
  type ProductImportPreviewResult,
  type ProductImportRequest,
} from '@/lib/api/inventory.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import { parseProductExcel, type ParsedProductExcelFile } from './product-excel';
import { toast } from 'sonner';

interface ProductExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const MODE_OPTIONS: Array<{ value: ProductImportMode; label: string; description: string }> = [
  {
    value: 'update',
    label: 'Cập nhật theo SKU',
    description: 'So khớp theo SKU để cập nhật dữ liệu hiện có. Ô trống sẽ được bỏ qua.',
  },
  {
    value: 'create',
    label: 'Thêm mới',
    description: 'Tạo mới theo Mã chính và SKU dòng. SKU đã tồn tại sẽ bị báo lỗi và bỏ qua.',
  },
];

export function ProductExcelModal({ isOpen, onClose, onSuccess }: ProductExcelModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<ProductImportMode>('update');
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsedFile, setParsedFile] = useState<ParsedProductExcelFile | null>(null);
  const [preview, setPreview] = useState<ProductImportPreviewResult | null>(null);

  const previewMutation = useMutation({
    mutationFn: async (payload: ProductImportRequest) => inventoryApi.previewProductImport(payload),
    onSuccess: (result) => {
      setPreview(result?.data ?? null);
    },
    onError: (error: any) => {
      setPreview(null);
      toast.error(error?.response?.data?.message || 'Không thể preview file Excel.');
    },
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!parsedFile) throw new Error('Chua co dữ liệu de nhap.');
      return inventoryApi.commitProductImport({
        mode,
        rows: parsedFile.rows,
        includedColumns: parsedFile.includedColumns,
        priceBookHeaders: parsedFile.priceBookHeaders,
      });
    },
    onSuccess: (result) => {
      toast.success(result?.message || 'Đã nhập Excel sản phẩm thành công.');
      resetState();
      onSuccess();
      onClose();
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message || error?.message || 'Không thể nhập Excel sản phẩm.',
      );
    },
  });

  const previewItems = useMemo(() => preview?.items.slice(0, 12) ?? [], [preview]);

  const resetState = () => {
    setFileName(null);
    setParsedFile(null);
    setPreview(null);
    setIsDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const requestPreview = async (nextMode: ProductImportMode, nextFile: ParsedProductExcelFile) => {
    await previewMutation.mutateAsync({
      mode: nextMode,
      rows: nextFile.rows,
      includedColumns: nextFile.includedColumns,
      priceBookHeaders: nextFile.priceBookHeaders,
    });
  };

  const processFile = async (file: File) => {
    setFileName(file.name);
    const nextFile = await parseProductExcel(file);
    if (nextFile.rows.length === 0) {
      setParsedFile(null);
      setPreview(null);
      throw new Error('File Excel không có dữ liệu hợp lệ.');
    }

    setParsedFile(nextFile);
    await requestPreview(mode, nextFile);
  };

  const handleFileSelect = async (file?: File | null) => {
    if (!file) return;
    try {
      await processFile(file);
    } catch (error: any) {
      toast.error(error?.message || 'Không thể đọc file Excel.');
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      title="Nhập sản phẩm từ Excel"
      description="Import nhận diện theo tên cột. Có thể giữ lại cột bắt buộc và cột cần cập nhật để file gọn hơn."
      icon={
        <div className="border-primary-500/20 bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl border">
          <FileSpreadsheet size={18} />
        </div>
      }
      contentClassName="max-w-5xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={resetState} className={uiButtonSecondaryClass}>
            Xóa file hiện tại
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleClose} className={uiButtonSecondaryClass}>
              Hủy
            </button>
            <button
              type="button"
              onClick={() => commitMutation.mutate()}
              disabled={
                !preview?.canCommit || commitMutation.isPending || previewMutation.isPending
              }
              className={uiButtonPrimaryClass}
            >
              {commitMutation.isPending ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                'Xác nhận nhập'
              )}
            </button>
          </div>
        </div>
      }
    >
      <div className="grid min-w-0 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <div className="border-border bg-background-tertiary rounded-xl border p-4">
            <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
              Bước 1
            </div>
            <div className="mt-3 space-y-2.5">
              {MODE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={async () => {
                    setMode(option.value);
                    if (parsedFile) {
                      await requestPreview(option.value, parsedFile);
                    }
                  }}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    mode === option.value
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'border-border bg-background-secondary hover:border-primary-500/40'
                  }`}
                >
                  <div className="text-foreground-base text-[13px] font-semibold">
                    {option.label}
                  </div>
                  <div className="text-foreground-muted mt-0.5 text-xs leading-5">
                    {option.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="border-border bg-background-tertiary rounded-xl border p-4">
            <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
              Bước 2
            </div>
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                setIsDragOver(false);
              }}
              onDrop={async (event) => {
                event.preventDefault();
                setIsDragOver(false);
                await handleFileSelect(event.dataTransfer.files?.[0]);
              }}
              className={`mt-3 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                isDragOver
                  ? 'border-primary-500 bg-primary-500/5'
                  : 'border-border bg-background-secondary hover:border-primary-500/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={async (event) => {
                  await handleFileSelect(event.target.files?.[0]);
                }}
              />
              <div className="border-border bg-background-tertiary text-foreground-muted mx-auto flex h-12 w-12 items-center justify-center rounded-full border">
                <UploadCloud size={22} />
              </div>
              <div className="text-foreground-base mt-3 text-[13px] font-semibold">
                Bấm chọn file hoặc kéo thả vào đây
              </div>
              <div className="text-foreground-muted mt-1 text-xs">Chỉ hỗ trợ định dạng `.xlsx`</div>
              {fileName ? (
                <div className="border-border bg-background-tertiary text-foreground-base mt-3 rounded-lg border px-3 py-1.5 text-xs">
                  File hiện tại: <span className="font-semibold">{fileName}</span>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`${uiButtonPrimaryClass} mt-3`}
              >
                Chọn file Excel
              </button>
            </div>
          </div>

          <div className="border-primary-500/20 bg-primary-500/5 text-foreground-base rounded-xl border p-3.5 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertCircle size={16} className="text-primary-500 mt-0.5 shrink-0" />
              <div className="text-foreground-muted space-y-1 text-xs leading-5">
                <p>
                  Mỗi dòng là 1 SKU vận hành. Hệ thống tự nhận diện dòng quy đổi từ SKU nguồn quy
                  đổi và Tỷ lệ quy đổi.
                </p>
                <p>
                  Hai cột quy đổi phải đi cùng nhau; để trống cả hai là dòng sản phẩm/biến thể bình
                  thường.
                </p>
                <p>Cột giá dòng được nhận diện theo tên bảng giá hiện có trong cài đặt.</p>
                <p>
                  Trong mode update, có thể xóa bớt cột không cần cập nhật nhưng phải giữ Mã chính
                  và SKU.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="border-border bg-background-secondary flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border">
          <div className="border-border bg-background-tertiary border-b px-4 py-3">
            <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
              Bước 3
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
              <div className="border-border bg-background-secondary text-foreground-base rounded-lg border px-2.5 py-1">
                Tổng dòng:{' '}
                <span className="font-semibold tabular-nums">
                  {preview?.summary.totalRows ?? parsedFile?.rows.length ?? 0}
                </span>
              </div>
              <div className="border-border bg-background-secondary text-foreground-base rounded-lg border px-2.5 py-1">
                Hợp lệ:{' '}
                <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {preview?.summary.validRows ?? 0}
                </span>
              </div>
              <div className="border-border bg-background-secondary text-foreground-base rounded-lg border px-2.5 py-1">
                Bỏ qua:{' '}
                <span className="font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                  {preview?.summary.skippedRows ?? 0}
                </span>
              </div>
              <div className="border-border bg-background-secondary text-foreground-base rounded-lg border px-2.5 py-1">
                Lỗi:{' '}
                <span className="font-semibold tabular-nums text-red-600 dark:text-red-400">
                  {preview?.summary.errorCount ?? 0}
                </span>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-4">
            {previewMutation.isPending ? (
              <div className="text-foreground-muted flex h-full min-h-[260px] items-center justify-center text-sm">
                <Loader2 size={18} className="mr-2 animate-spin" />
                Đang phân tích file Excel...
              </div>
            ) : preview ? (
              <div className="space-y-3">
                {preview.groups.some((group) => !group.valid) ? (
                  <div className="rounded-xl border border-red-500/20 bg-red-500/5 px-3.5 py-2.5 text-[13px] text-red-600 dark:text-red-400">
                    Có nhóm dữ liệu không hợp lệ. Các nhóm này sẽ bị bỏ qua khi xác nhận.
                  </div>
                ) : null}

                <div className="border-border overflow-x-auto rounded-xl border">
                  <table className="min-w-full border-collapse text-[13px]">
                    <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-left text-[11px] font-bold uppercase tracking-wider">
                      <tr className="h-9">
                        <th className="px-3 py-1.5 text-right">Dòng</th>
                        <th className="px-3 py-1.5">Mã chính</th>
                        <th className="px-3 py-1.5">SKU</th>
                        <th className="px-3 py-1.5">Kết quả</th>
                        <th className="px-3 py-1.5">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-border bg-background-secondary divide-y">
                      {previewItems.map((item) => (
                        <tr
                          key={`${item.rowNumber}-${item.sku}`}
                          className="hover:bg-background-tertiary/50 min-h-[34px] align-top"
                        >
                          <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                            {item.rowNumber}
                          </td>
                          <td className="text-foreground-base px-3 py-1.5 font-medium">
                            {item.groupCode}
                          </td>
                          <td className="text-foreground-base px-3 py-1.5 font-mono text-xs">
                            {item.sku}
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                                item.action === 'create' || item.action === 'update'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {item.action === 'create'
                                ? 'Tạo mới'
                                : item.action === 'update'
                                  ? 'Cập nhật'
                                  : 'Bỏ qua'}
                            </span>
                          </td>
                          <td className="text-foreground-muted px-3 py-1.5 text-xs leading-5">
                            {item.messages.length > 0 ? item.messages.join(' ') : 'Hợp lệ.'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.items.length > previewItems.length ? (
                  <div className="text-foreground-muted text-xs">
                    Đang hiển thị {previewItems.length}/{preview.items.length} dòng preview đầu
                    tiên.
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="text-foreground-muted flex h-full min-h-[260px] items-center justify-center text-center text-sm">
                Chưa có preview. Hãy chọn file Excel để hệ thống phân tích trước khi nhập.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppDialog>
  );
}
