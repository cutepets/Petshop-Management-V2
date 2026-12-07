'use client';

import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import {
  pricingApi,
  type PricingExcelPreviewResult,
  type PricingServiceType,
} from '@/lib/api/pricing.api';
import { cn } from '@/lib/utils';

export function PricingImportExportDropdown({
  mode,
  year,
  canManagePricing,
  onImported,
}: {
  mode: PricingServiceType;
  year: number;
  canManagePricing: boolean;
  onImported: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PricingExcelPreviewResult | null>(null);

  const handleExport = async () => {
    setIsOpen(false);
    setIsExporting(true);
    try {
      await pricingApi.exportPricingExcel({ mode, year });
      toast.success('Đã tải file Excel bảng giá');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không xuất được file Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePreviewFile = async (file: File) => {
    setSelectedFile(file);
    setPreview(null);
    setIsPreviewing(true);
    try {
      const result = await pricingApi.previewPricingExcelImport({ mode, year, file });
      setPreview(result);
      if (result.summary.errorCount > 0) {
        toast.error(`File Excel có ${result.summary.errorCount} lỗi, chưa thể áp dụng`);
      } else {
        toast.success('Preview Excel hợp lệ, có thể áp dụng import');
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không đọc được file Excel');
      setSelectedFile(null);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleApply = async () => {
    if (!selectedFile || !preview || preview.summary.errorCount > 0) return;
    setIsApplying(true);
    try {
      await pricingApi.applyPricingExcelImport({ mode, year, file: selectedFile });
      toast.success('Đã áp dụng bảng giá từ Excel');
      setPreview(null);
      setSelectedFile(null);
      onImported();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không áp dụng được file Excel');
    } finally {
      setIsApplying(false);
    }
  };

  const closeModal = () => {
    if (isApplying) return;
    setPreview(null);
    setSelectedFile(null);
  };

  const issueLines = [...(preview?.errors ?? []), ...(preview?.warnings ?? [])];
  const isModalOpen = Boolean(selectedFile || preview || isPreviewing);

  return (
    <>
      <div className="relative">
        <button
          type="button"
          disabled={!canManagePricing || isExporting || isPreviewing}
          onClick={() => setIsOpen((value) => !value)}
          className={uiButtonSecondaryClass}
        >
          {isExporting || isPreviewing ? (
            <RefreshCw size={14} className="animate-spin" />
          ) : (
            <FileSpreadsheet size={14} />
          )}
          <span>Xuất/Nhập</span>
          <ChevronDown size={14} />
        </button>

        {isOpen ? (
          <div className="border-border bg-background-secondary absolute right-0 top-10 z-30 w-48 overflow-hidden rounded-xl border p-1 shadow-xl">
            <button
              type="button"
              onClick={handleExport}
              className="text-foreground-base hover:bg-background-tertiary flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors"
            >
              <Download size={14} />
              Xuất Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                fileInputRef.current?.click();
              }}
              className="text-foreground-base hover:bg-background-tertiary flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors"
            >
              <Upload size={14} />
              Nhập Excel
            </button>
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void handlePreviewFile(file);
          }}
        />
      </div>

      <AppDialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
        title="Preview nhập Excel"
        description={selectedFile?.name ?? 'Đang đọc file...'}
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={closeModal}
              disabled={isApplying}
              className={uiButtonSecondaryClass}
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!preview || preview.summary.errorCount > 0 || isApplying}
              className={uiButtonPrimaryClass}
            >
              {isApplying ? <RefreshCw size={14} className="animate-spin" /> : <Upload size={14} />}
              Áp dụng import
            </button>
          </>
        }
      >
        {isPreviewing ? (
          <div className="border-border bg-background-base text-foreground-muted flex items-center gap-2 rounded-lg border px-3 py-3 text-[13px] font-medium">
            <RefreshCw size={15} className="animate-spin" />
            Đang phân tích file Excel
          </div>
        ) : preview ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Hạng cân', preview.summary.bandCount],
                ['Dòng giá', preview.summary.ruleCount],
                ['Ảnh', preview.summary.imageCount],
                ['Lỗi', preview.summary.errorCount],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="border-border bg-background-base rounded-xl border px-3 py-2.5"
                >
                  <p className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                    {label}
                  </p>
                  <p className="text-foreground-base mt-1 text-lg font-bold tabular-nums">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div
              className={cn(
                'flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-medium',
                preview.summary.errorCount > 0
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
              )}
            >
              {preview.summary.errorCount > 0 ? (
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              ) : (
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              )}
              <span>
                {preview.summary.errorCount > 0
                  ? 'File còn lỗi. Sửa Excel rồi nhập lại trước khi áp dụng.'
                  : 'File hợp lệ. Áp dụng sẽ thay toàn bộ bảng giá trong phạm vi module này.'}
              </span>
            </div>

            {issueLines.length > 0 ? (
              <div className="border-border bg-background-base overflow-hidden rounded-xl border">
                {issueLines.map((issue, index) => (
                  <div
                    key={`${issue.sheet}:${issue.row ?? index}:${issue.column ?? ''}`}
                    className="border-border border-b px-3 py-2 text-[13px] last:border-b-0"
                  >
                    <span className="text-foreground-base font-semibold">{issue.sheet}</span>
                    {issue.row ? (
                      <span className="text-foreground-muted tabular-nums"> dòng {issue.row}</span>
                    ) : null}
                    {issue.column ? (
                      <span className="text-foreground-muted"> cột {issue.column}</span>
                    ) : null}
                    <span className="text-foreground-muted"> - {issue.message}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </AppDialog>
    </>
  );
}
