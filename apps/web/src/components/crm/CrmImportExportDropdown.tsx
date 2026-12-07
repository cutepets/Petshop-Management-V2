'use client';

import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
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
import { crmApi, type CrmExcelPreviewResult } from '@/lib/api/crm.api';
import { cn } from '@/lib/utils';
import type { ExportColumnOption, ExportScope } from '@/components/export/ExportDataModal';
import { AppDialog } from '@/components/ui/app-dialog';
import { toolbarIconButtonClass } from '@/components/ui/dense-data-table';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';

const ExportDataModal = dynamic(
  () => import('@/components/export/ExportDataModal').then((mod) => mod.ExportDataModal),
  { ssr: false },
);

const CUSTOMER_EXPORT_COLUMNS: ExportColumnOption[] = [
  { id: 'customerCode', label: 'Mã KH', group: 'Khách hàng', required: true },
  { id: 'fullName', label: 'Tên khách hàng', group: 'Khách hàng', required: true },
  { id: 'phone', label: 'Số điện thoại', group: 'Khách hàng', required: true },
  { id: 'email', label: 'Email', group: 'Liên hệ' },
  { id: 'address', label: 'Địa chỉ', group: 'Liên hệ' },
  { id: 'dateOfBirth', label: 'Ngày sinh', group: 'Khách hàng' },
  { id: 'groupName', label: 'Nhóm KH', group: 'Phân loại' },
  { id: 'branchName', label: 'Chi nhánh', group: 'Phân loại' },
  { id: 'tier', label: 'Hạng', group: 'Phân loại' },
  { id: 'points', label: 'Điểm', group: 'Tài chính' },
  { id: 'debt', label: 'Công nợ', group: 'Tài chính' },
  { id: 'totalSpent', label: 'Tổng chi tiêu', group: 'Tài chính' },
  { id: 'totalOrders', label: 'Tổng đơn hàng', group: 'Tài chính' },
  { id: 'petCount', label: 'Số thú cưng', group: 'Thú cưng' },
  { id: 'taxCode', label: 'Mã số thuế', group: 'Công ty', defaultSelected: false },
  { id: 'companyName', label: 'Tên công ty', group: 'Công ty', defaultSelected: false },
  { id: 'companyAddress', label: 'Địa chỉ công ty', group: 'Công ty', defaultSelected: false },
  { id: 'representativeName', label: 'Người đại diện', group: 'Công ty', defaultSelected: false },
  { id: 'representativePhone', label: 'SĐT đại diện', group: 'Công ty', defaultSelected: false },
  { id: 'bankAccount', label: 'Tài khoản ngân hàng', group: 'Công ty', defaultSelected: false },
  { id: 'bankName', label: 'Ngân hàng', group: 'Công ty', defaultSelected: false },
  { id: 'notes', label: 'Ghi chú', group: 'Ghi chú', defaultSelected: false },
  { id: 'description', label: 'Mô tả', group: 'Ghi chú', defaultSelected: false },
  { id: 'isActive', label: 'Trạng thái', group: 'Trạng thái' },
  { id: 'createdAt', label: 'Ngày tạo', group: 'Trạng thái' },
  { id: 'updatedAt', label: 'Ngày cập nhật', group: 'Trạng thái', defaultSelected: false },
];

export function CrmImportExportDropdown({
  canImport,
  onImported,
  customerFilters,
  selectedCustomerIds = [],
  currentPageCount = 0,
  totalCustomerCount = 0,
}: {
  canImport: boolean;
  onImported: () => void;
  customerFilters?: Record<string, any>;
  selectedCustomerIds?: string[];
  currentPageCount?: number;
  totalCustomerCount?: number;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isTemplateLoading, setIsTemplateLoading] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isCustomerExportOpen, setIsCustomerExportOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CrmExcelPreviewResult | null>(null);

  const handleExport = async () => {
    setIsExporting(true);
    try {
      await crmApi.exportExcel('all');
      toast.success('Đã tải file Excel Khách hàng/Pet');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không xuất được file Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCustomerExport = async (payload: { scope: ExportScope; columns: string[] }) => {
    if (payload.scope === 'selected' && selectedCustomerIds.length === 0) {
      toast.error('Hãy chọn ít nhất một khách hàng để xuất');
      return;
    }
    setIsExporting(true);
    try {
      await crmApi.exportCustomers({
        scope: payload.scope,
        filters: payload.scope === 'all' ? undefined : customerFilters,
        customerIds: payload.scope === 'selected' ? selectedCustomerIds : undefined,
        columns: payload.columns,
      });
      toast.success('Đã tải file Excel khách hàng');
      setIsCustomerExportOpen(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không xuất được file Excel khách hàng');
    } finally {
      setIsExporting(false);
    }
  };

  const handleTemplate = async () => {
    setIsTemplateLoading(true);
    try {
      await crmApi.downloadTemplate();
      toast.success('Đã tải mẫu nhập CRM');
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
      const result = await crmApi.previewImport(file);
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
      const result = await crmApi.applyImport(selectedFile);
      setPreview(result);
      if (result.summary.errorCount > 0) {
        toast.error(`File Excel có ${result.summary.errorCount} lỗi, chưa thể áp dụng`);
        return;
      }
      toast.success('Đã áp dụng dữ liệu Khách hàng/Pet từ Excel');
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
  const isPreviewOpen = Boolean(selectedFile || preview || isPreviewing);

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            disabled={isBusy}
            className={toolbarIconButtonClass}
            title="Xuất / Nhập Excel"
          >
            {isBusy ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <FileSpreadsheet size={14} />
            )}
            <span className="hidden md:inline">Xuất/Nhập</span>
            <ChevronDown size={13} className="opacity-75" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="border-border bg-background-secondary z-50 min-w-[200px] overflow-hidden rounded-xl border p-1.5 shadow-xl"
          >
            <DropdownMenu.Item
              onSelect={() => void handleExport()}
              className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
            >
              <Download size={14} className="text-foreground-muted" />
              Xuất CRM cũ
            </DropdownMenu.Item>

            <DropdownMenu.Item
              onSelect={() => setIsCustomerExportOpen(true)}
              className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
            >
              <Download size={14} className="text-foreground-muted" />
              Xuất khách hàng
            </DropdownMenu.Item>

            <DropdownMenu.Item
              onSelect={() => void handleTemplate()}
              className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
            >
              <FileSpreadsheet size={14} className="text-foreground-muted" />
              Tải mẫu nhập
            </DropdownMenu.Item>

            <DropdownMenu.Separator className="bg-border my-1 h-px" />

            <DropdownMenu.Item
              disabled={!canImport}
              onSelect={() => {
                if (canImport) fileInputRef.current?.click();
              }}
              className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45"
            >
              <Upload size={14} className="text-foreground-muted" />
              Nhập Excel
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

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

      {isCustomerExportOpen ? (
        <ExportDataModal
          isOpen={isCustomerExportOpen}
          title="Xuất file danh sách khách hàng"
          storageKey="customer-export-columns-v1"
          scopeOptions={[
            {
              id: 'all',
              label: 'Tất cả khách hàng',
              description: 'Xuất toàn bộ khách hàng có quyền truy cập',
              count: totalCustomerCount,
            },
            {
              id: 'page',
              label: 'Khách hàng trên trang này',
              description: 'Chỉ xuất các khách hàng đang hiển thị ở trang hiện tại',
              count: currentPageCount,
            },
            {
              id: 'filtered',
              label: `${totalCustomerCount.toLocaleString('vi-VN')} khách hàng phù hợp với bộ lọc hiện tại`,
              description: 'Xuất toàn bộ kết quả tìm kiếm và bộ lọc hiện tại',
              count: totalCustomerCount,
            },
            {
              id: 'selected',
              label: 'Khách hàng đã chọn',
              description: 'Chỉ xuất các khách hàng được tick trong bảng',
              count: selectedCustomerIds.length,
              disabled: selectedCustomerIds.length === 0,
            },
          ]}
          columns={CUSTOMER_EXPORT_COLUMNS}
          isExporting={isExporting}
          onClose={() => setIsCustomerExportOpen(false)}
          onExport={handleCustomerExport}
        />
      ) : null}

      {isPreviewOpen ? (
        <AppDialog
          open={isPreviewOpen}
          onOpenChange={(open) => {
            if (!open && !isApplying) {
              setPreview(null);
              setSelectedFile(null);
            }
          }}
          title="Preview nhập Excel"
          description={selectedFile?.name ?? 'Đang đọc file...'}
          icon={
            <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
              <FileSpreadsheet size={18} />
            </div>
          }
          maxWidth="2xl"
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setSelectedFile(null);
                }}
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
                {isApplying ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                Áp dụng import
              </button>
            </>
          }
        >
          {isPreviewing ? (
            <div className="border-border bg-background-base text-foreground-muted flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] font-medium">
              <RefreshCw size={15} className="animate-spin" />
              Đang phân tích file Excel...
            </div>
          ) : preview ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {[
                  ['KH mới', preview.summary.customerCreateCount],
                  ['KH cập nhật', preview.summary.customerUpdateCount],
                  ['Pet mới', preview.summary.petCreateCount],
                  ['Pet cập nhật', preview.summary.petUpdateCount],
                  ['Bỏ qua', preview.summary.skippedCount],
                  ['Lỗi', preview.summary.errorCount],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="border-border bg-background-base rounded-lg border px-3 py-2"
                  >
                    <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
                      {label}
                    </p>
                    <p className="text-foreground-base mt-0.5 text-[18px] font-bold tabular-nums">
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div
                className={cn(
                  'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-medium',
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
                    : 'File hợp lệ. Áp dụng sẽ thêm mới/cập nhật hồ sơ Khách hàng, Pet và số dư điểm nếu có.'}
                </span>
              </div>

              {issueLines.length > 0 ? (
                <div className="border-border bg-background-base overflow-hidden rounded-lg border">
                  {issueLines.map((issue, index) => (
                    <div
                      key={`${issue.sheet}:${issue.row ?? index}:${issue.column ?? ''}`}
                      className="border-border border-b px-3 py-2 text-[12.5px] last:border-b-0"
                    >
                      <span className="text-foreground-base font-semibold">{issue.sheet}</span>
                      {issue.row ? (
                        <span className="text-foreground-muted"> dòng {issue.row}</span>
                      ) : null}
                      {issue.column ? (
                        <span className="text-foreground-muted"> cột {issue.column}</span>
                      ) : null}
                      <span className="text-foreground-secondary"> — {issue.message}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </AppDialog>
      ) : null}
    </>
  );
}
