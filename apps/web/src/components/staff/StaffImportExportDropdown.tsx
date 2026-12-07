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
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { staffApi, type StaffExcelPreviewResult } from '@/lib/api/staff.api';
import { AppDialog } from '@/components/ui/app-dialog';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

export function StaffImportExportDropdown({
  canImport,
  onImported,
}: {
  canImport: boolean;
  onImported: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isTemplateLoading, setIsTemplateLoading] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StaffExcelPreviewResult | null>(null);

  const handleExport = async () => {
    setIsOpen(false);
    setIsExporting(true);
    try {
      await staffApi.exportExcel();
      toast.success('Đã tải file Excel nhân viên');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không xuất được file Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const handleTemplate = async () => {
    setIsOpen(false);
    setIsTemplateLoading(true);
    try {
      await staffApi.downloadTemplate();
      toast.success('Đã tải mẫu nhập nhân viên');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không tải được mẫu nhập');
    } finally {
      setIsTemplateLoading(false);
    }
  };

  const handlePreviewFile = async (file: File) => {
    setSelectedFile(file);
    setPreview(null);
    setIsPreviewing(true);
    try {
      const result = await staffApi.previewImport(file);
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
      const result = await staffApi.applyImport(selectedFile);
      setPreview(result);
      if (result.summary.errorCount > 0) {
        toast.error(`File Excel có ${result.summary.errorCount} lỗi, chưa thể áp dụng`);
        return;
      }
      toast.success('Đã áp dụng dữ liệu nhân viên từ Excel');
      setPreview(null);
      setSelectedFile(null);
      onImported();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không áp dụng được file Excel');
    } finally {
      setIsApplying(false);
    }
  };

  const isBusy = isExporting || isTemplateLoading || isPreviewing;
  const issueLines = [...(preview?.errors ?? []), ...(preview?.warnings ?? [])];
  const isModalOpen = Boolean(selectedFile || preview || isPreviewing);

  const handleCloseModal = () => {
    if (isApplying) return;
    setPreview(null);
    setSelectedFile(null);
  };

  return (
    <>
      <div className="relative">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setIsOpen((value) => !value)}
          className={cn(uiButtonSecondaryClass, 'h-9 px-3 text-xs')}
        >
          {isBusy ? (
            <RefreshCw size={13} className="animate-spin" />
          ) : (
            <FileSpreadsheet size={13} />
          )}
          Xuất/Nhập
          <ChevronDown size={13} />
        </button>

        {isOpen ? (
          <div className="border-border bg-background-secondary absolute right-0 top-10 z-30 w-52 overflow-hidden rounded-xl border p-1 shadow-lg">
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
              onClick={handleTemplate}
              className="text-foreground-base hover:bg-background-tertiary flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors"
            >
              <FileSpreadsheet size={14} />
              Tải mẫu nhập
            </button>
            <button
              type="button"
              disabled={!canImport}
              onClick={() => {
                setIsOpen(false);
                fileInputRef.current?.click();
              }}
              className="text-foreground-base hover:bg-background-tertiary flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-50"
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
          if (!open) handleCloseModal();
        }}
        title="Preview nhập Excel"
        description={selectedFile?.name ?? 'Đang đọc file...'}
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={handleCloseModal}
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
          <div className="border-border bg-background-base text-foreground-muted flex items-center gap-2 rounded-xl border px-3.5 py-3 text-[13px] font-medium">
            <RefreshCw size={15} className="animate-spin" />
            Đang phân tích file Excel...
          </div>
        ) : preview ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {[
                ['Tạo mới', preview.summary.createCount],
                ['Cập nhật', preview.summary.updateCount],
                ['Bỏ qua', preview.summary.skippedCount],
                ['Lỗi', preview.summary.errorCount],
                ['Cảnh báo', preview.summary.warningCount],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="border-border bg-background-base rounded-lg border px-3 py-2"
                >
                  <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
                    {label}
                  </p>
                  <p className="text-foreground-base mt-0.5 text-lg font-bold tabular-nums">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <div
              className={cn(
                'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-medium',
                preview.summary.errorCount > 0
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
              )}
            >
              {preview.summary.errorCount > 0 ? (
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              ) : (
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
              )}
              {preview.summary.errorCount > 0
                ? 'File còn lỗi. Sửa Excel rồi nhập lại trước khi áp dụng.'
                : 'File hợp lệ. Áp dụng sẽ thêm mới/cập nhật hồ sơ nhân viên.'}
            </div>

            {issueLines.length > 0 ? (
              <div className="border-border bg-background-base max-h-60 overflow-y-auto rounded-lg border">
                {issueLines.map((issue, index) => (
                  <div
                    key={`${issue.sheet}:${issue.row ?? index}:${issue.column ?? ''}`}
                    className="border-border border-b px-3 py-2 text-[13px] last:border-b-0"
                  >
                    <span className="text-foreground-base font-semibold">{issue.sheet}</span>
                    {issue.row ? (
                      <span className="text-foreground-muted"> dòng {issue.row}</span>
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
