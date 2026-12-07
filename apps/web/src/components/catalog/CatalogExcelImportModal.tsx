'use client';

import { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, FileSpreadsheet, Loader2, UploadCloud, X } from 'lucide-react';
import { toast } from 'sonner';

export type CatalogExcelImportMode = 'update' | 'create';

export type CatalogExcelPreview = {
  mode: CatalogExcelImportMode;
  canCommit: boolean;
  summary: {
    totalRows: number;
    validRows: number;
    skippedRows: number;
    errorCount: number;
    warningCount: number;
    groupCount: number;
    createCount: number;
    updateCount: number;
    skipCount: number;
    componentCount?: number;
  };
  items: Array<{
    rowNumber: number;
    groupCode: string;
    code?: string;
    rowType?: string;
    version?: number;
    action: 'create' | 'update' | 'skip';
    messages: string[];
  }>;
  groups: Array<{ groupCode: string; valid: boolean; messages: string[] }>;
};

type CatalogExcelImportModalProps<TPayload> = {
  isOpen: boolean;
  title: string;
  description: string;
  helperText: string[];
  onClose: () => void;
  parseFile: (file: File) => Promise<TPayload>;
  requestPreview: (mode: CatalogExcelImportMode, payload: TPayload) => Promise<CatalogExcelPreview>;
  commit: (mode: CatalogExcelImportMode, payload: TPayload) => Promise<{ message?: string }>;
  onSuccess: () => void;
};

const MODE_OPTIONS: Array<{ value: CatalogExcelImportMode; label: string; description: string }> = [
  {
    value: 'update',
    label: 'Cập nhật dữ liệu',
    description: 'Đối chiếu theo Mã chính và mã dòng.',
  },
  { value: 'create', label: 'Thêm mới', description: 'Chỉ thêm các mã chưa tồn tại.' },
];

export function CatalogExcelImportModal<TPayload>({
  isOpen,
  title,
  description,
  helperText,
  onClose,
  parseFile,
  requestPreview,
  commit,
  onSuccess,
}: CatalogExcelImportModalProps<TPayload>) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<CatalogExcelImportMode>('update');
  const [fileName, setFileName] = useState<string | null>(null);
  const [payload, setPayload] = useState<TPayload | null>(null);
  const [preview, setPreview] = useState<CatalogExcelPreview | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const previewMutation = useMutation({
    mutationFn: ({
      nextMode,
      nextPayload,
    }: {
      nextMode: CatalogExcelImportMode;
      nextPayload: TPayload;
    }) => requestPreview(nextMode, nextPayload),
    onSuccess: setPreview,
    onError: (error: any) => {
      setPreview(null);
      toast.error(
        error?.response?.data?.message || error?.message || 'Không thể phân tích file Excel.',
      );
    },
  });
  const commitMutation = useMutation({
    mutationFn: () => {
      if (!payload) throw new Error('Chưa có dữ liệu để nhập.');
      return commit(mode, payload);
    },
    onSuccess: (result) => {
      toast.success(result?.message || 'Đã nhập dữ liệu thành công.');
      onSuccess();
      resetState();
      onClose();
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message || error?.message || 'Không thể nhập file Excel.'),
  });

  const previewItems = useMemo(() => preview?.items.slice(0, 15) ?? [], [preview]);

  if (!isOpen) return null;

  const resetState = () => {
    setFileName(null);
    setPayload(null);
    setPreview(null);
    setIsDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Chỉ hỗ trợ file .xlsx.');
    const nextPayload = await parseFile(file);
    setFileName(file.name);
    setPayload(nextPayload);
    await previewMutation.mutateAsync({ nextMode: mode, nextPayload });
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      await processFile(file);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Không thể đọc file Excel.');
    }
  };

  return (
    <div className="app-modal-overlay fixed inset-0 z-[120] flex items-center justify-center px-4 py-6">
      <div className="border-border bg-background flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
        <div className="border-border flex items-start justify-between gap-4 border-b px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-lg font-bold">
              <FileSpreadsheet size={18} className="text-primary-500" />
              {title}
            </div>
            <p className="text-foreground-muted mt-1 text-sm">{description}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetState();
              onClose();
            }}
            className="text-foreground-muted hover:bg-background-secondary inline-flex h-10 w-10 items-center justify-center rounded-xl"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-5 overflow-hidden px-6 py-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="border-border bg-background-secondary/20 rounded-xl border p-4">
              <div className="text-foreground-muted text-xs font-bold uppercase tracking-[0.16em]">
                Cách nhập
              </div>
              <div className="mt-3 space-y-2">
                {MODE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={async () => {
                      setMode(option.value);
                      if (payload)
                        await previewMutation.mutateAsync({
                          nextMode: option.value,
                          nextPayload: payload,
                        });
                    }}
                    className={`w-full rounded-xl border px-3 py-3 text-left ${mode === option.value ? 'border-primary-500 bg-primary-500/10' : 'border-border bg-background hover:border-primary-500/40'}`}
                  >
                    <div className="font-semibold">{option.label}</div>
                    <div className="text-foreground-muted mt-1 text-xs">{option.description}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="border-border bg-background-secondary/20 rounded-xl border p-4">
              <div className="text-foreground-muted text-xs font-bold uppercase tracking-[0.16em]">
                Chọn file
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
                  await handleFile(event.dataTransfer.files?.[0]);
                }}
                className={`mt-3 rounded-xl border-2 border-dashed p-5 text-center ${isDragOver ? 'border-primary-500 bg-primary-500/5' : 'border-border bg-background'}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={async (event) => {
                    await handleFile(event.target.files?.[0]);
                  }}
                />
                <UploadCloud size={22} className="text-foreground-muted mx-auto" />
                <div className="mt-3 text-sm font-semibold">Chọn hoặc kéo thả file .xlsx</div>
                {fileName && (
                  <div className="border-border bg-background-secondary mt-3 truncate rounded-lg border px-3 py-2 text-xs">
                    {fileName}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-primary-500 mt-3 inline-flex h-9 items-center justify-center rounded-lg px-4 text-xs font-semibold text-white"
                >
                  Chọn file Excel
                </button>
              </div>
            </div>
            <div className="border-primary-500/20 bg-primary-500/5 text-foreground-muted rounded-xl border p-4 text-xs leading-5">
              <div className="text-foreground mb-2 flex items-center gap-2 font-semibold">
                <AlertCircle size={16} className="text-primary-500" /> Lưu ý
              </div>
              {helperText.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </div>
          </div>

          <div className="border-border bg-background-secondary/10 min-h-0 overflow-hidden rounded-xl border">
            <div className="border-border border-b px-5 py-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="bg-background rounded-lg px-3 py-2">
                  Tổng dòng: <b>{preview?.summary.totalRows ?? 0}</b>
                </span>
                <span className="bg-background rounded-lg px-3 py-2 text-emerald-600">
                  Hợp lệ: <b>{preview?.summary.validRows ?? 0}</b>
                </span>
                <span className="bg-background rounded-lg px-3 py-2 text-amber-600">
                  Bỏ qua: <b>{preview?.summary.skippedRows ?? 0}</b>
                </span>
                <span className="bg-background rounded-lg px-3 py-2 text-red-600">
                  Lỗi: <b>{preview?.summary.errorCount ?? 0}</b>
                </span>
              </div>
            </div>
            <div className="min-h-0 overflow-auto px-5 py-4">
              {previewMutation.isPending ? (
                <div className="text-foreground-muted flex min-h-[260px] items-center justify-center">
                  <Loader2 size={20} className="mr-2 animate-spin" /> Đang phân tích...
                </div>
              ) : preview ? (
                <div className="border-border overflow-hidden rounded-xl border">
                  <table className="min-w-full text-sm">
                    <thead className="bg-background text-foreground-muted text-left text-xs uppercase">
                      <tr>
                        <th className="px-3 py-3">Dòng</th>
                        <th className="px-3 py-3">Mã chính</th>
                        <th className="px-3 py-3">Mã dòng</th>
                        <th className="px-3 py-3">Kết quả</th>
                        <th className="px-3 py-3">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-border divide-y">
                      {previewItems.map((item) => (
                        <tr key={`${item.rowNumber}-${item.groupCode}`} className="align-top">
                          <td className="text-foreground-muted px-3 py-3">{item.rowNumber}</td>
                          <td className="px-3 py-3 font-medium">{item.groupCode}</td>
                          <td className="px-3 py-3 font-mono text-xs">
                            {item.code ?? (item.version ? `v${item.version}` : '—')}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${item.action === 'skip' ? 'bg-red-500/10 text-red-600' : 'bg-emerald-500/10 text-emerald-600'}`}
                            >
                              {item.action === 'create'
                                ? 'Tạo mới'
                                : item.action === 'update'
                                  ? 'Cập nhật'
                                  : 'Bỏ qua'}
                            </span>
                          </td>
                          <td className="text-foreground-muted px-3 py-3 text-xs">
                            {item.messages.length > 0 ? item.messages.join(' ') : 'Hợp lệ.'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-foreground-muted flex min-h-[260px] items-center justify-center text-center text-sm">
                  Chọn file để xem trước dữ liệu.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-border bg-background flex items-center justify-between gap-3 border-t px-6 py-4">
          <button
            type="button"
            onClick={resetState}
            className="border-border inline-flex h-10 items-center justify-center rounded-lg border px-4 text-sm"
          >
            Xóa file
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                resetState();
                onClose();
              }}
              className="border-border inline-flex h-10 items-center justify-center rounded-lg border px-4 text-sm"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => commitMutation.mutate()}
              disabled={
                !preview?.canCommit || commitMutation.isPending || previewMutation.isPending
              }
              className="bg-primary-500 inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {commitMutation.isPending && <Loader2 size={16} className="animate-spin" />} Xác nhận
              nhập
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
