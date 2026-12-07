'use client';
import Image from 'next/image';

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BadgeCheck,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  Download,
  Eye,
  FileText,
  FileUp,
  Package,
  Phone,
  ReceiptText,
  Target,
  Trash2,
  Upload,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { stockApi } from '@/lib/api/stock.api';
import { uploadApi } from '@/lib/api';
import {
  DataListBulkBar,
  DataListShell,
  DataListTable,
  DataListToolbar,
  TableCheckbox,
  useDataListSelection,
} from '@petshop/ui/data-list';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { useAuthStore } from '@/stores/auth.store';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  FormField,
  FormGrid,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import {
  getWorkspaceReceiptDraftKey,
  SUPPLIER_RECEIPT_DRAFT_KEY,
} from '../../receipts/_components/receipt/receipt.constants';

interface SupplierDetailDrawerProps {
  isOpen: boolean;
  supplierId: string | null;
  supplierPreview?: any | null;
  canUpdateSupplier: boolean;
  onClose: () => void;
  onEdit: (supplier: any) => void;
}

type SupplierTab = 'overview' | 'history' | 'products';

type SupplierDocument = {
  name: string;
  type: string;
  url: string;
  uploadedAt?: string;
  expiresAt?: string | null;
  notes?: string | null;
  remindBeforeDays?: number | null;
};

type DocumentDraft = {
  type: string;
  expiresAt: string;
  notes: string;
  remindBeforeDays: string;
};

const DOCUMENT_TYPES = ['Hợp đồng', 'Phiếu nhập', 'Báo giá', 'Biên bản', 'Hồ sơ pháp lý', 'Khác'];

const DEFAULT_DOCUMENT_DRAFT: DocumentDraft = {
  type: 'Hợp đồng',
  expiresAt: '',
  notes: '',
  remindBeforeDays: '30',
};

type QuickReceiptDraftItem = {
  productId: string;
  productVariantId?: string | null;
  name: string;
  sku?: string | null;
  unit?: string | null;
  quantity: number;
  unitCost: number;
};

const SUPPLIER_TABS: PageTabItem[] = [
  { id: 'overview', label: 'Tổng quan', icon: BarChart3 },
  { id: 'history', label: 'Lịch sử nhập', icon: CalendarClock },
  { id: 'products', label: 'Mặt hàng nhập', icon: Package },
];

function formatCurrency(value: number | null | undefined) {
  const amount = Number(value ?? 0);
  return Math.round(amount).toLocaleString('vi-VN');
}

function formatDate(value: string | Date | null | undefined) {
  if (!value) return 'Chưa có';
  return new Date(value).toLocaleDateString('vi-VN');
}

function parseOptionalNumber(value?: string) {
  const normalized = String(value ?? '').replace(/[^\d]/g, '');
  if (!normalized) return null;
  return Number(normalized);
}

function normalizeText(value?: string | null) {
  return `${value ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (char) => (char === 'đ' ? 'd' : 'D'))
    .toLowerCase()
    .trim();
}

function getScoreTone(score: number) {
  if (score >= 85)
    return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (score >= 70) return 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400';
  if (score >= 55) return 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400';
  return 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400';
}

function formatReceiptStatus(status?: string | null) {
  switch (status) {
    case 'RECEIVED':
      return {
        label: 'Đã nhập',
        tone: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
      };
    case 'CANCELLED':
      return {
        label: 'Đã hủy',
        tone: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400',
      };
    default:
      return {
        label: 'Nháp',
        tone: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
      };
  }
}

function normalizeSupplierDocument(document: any): SupplierDocument | null {
  const name = String(document?.name ?? '').trim();
  const url = String(document?.url ?? '').trim();
  if (!name || !url) return null;

  const remindBeforeDaysValue = Number(document?.remindBeforeDays);

  return {
    name,
    type: String(document?.type ?? '').trim() || 'Tài liệu',
    url,
    uploadedAt: String(document?.uploadedAt ?? '').trim() || new Date().toISOString(),
    expiresAt: String(document?.expiresAt ?? '').trim() || null,
    notes: String(document?.notes ?? '').trim() || null,
    remindBeforeDays:
      Number.isFinite(remindBeforeDaysValue) && remindBeforeDaysValue >= 0
        ? Math.round(remindBeforeDaysValue)
        : null,
  };
}

function getRenewalStatus(document: SupplierDocument) {
  if (!document.expiresAt) {
    return {
      label: 'Không có hạn',
      hint: 'Chưa đặt ngày hết hạn.',
      tone: 'border-border bg-background-tertiary text-foreground-muted',
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const expiresAt = new Date(document.expiresAt);
  expiresAt.setHours(0, 0, 0, 0);

  const diffDays = Math.ceil((expiresAt.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  const remindBeforeDays = Number(document.remindBeforeDays ?? 0);

  if (diffDays < 0) {
    return {
      label: 'Đã hết hạn',
      hint: `Quá hạn ${Math.abs(diffDays)} ngày.`,
      tone: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400',
    };
  }

  if (diffDays === 0) {
    return {
      label: 'Hết hạn hôm nay',
      hint: 'Cần rà soát gia hạn ngay.',
      tone: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400',
    };
  }

  if (remindBeforeDays > 0 && diffDays <= remindBeforeDays) {
    return {
      label: 'Đến hạn nhắc',
      hint: `Còn ${diffDays} ngày tới hạn. Nhắc trước ${remindBeforeDays} ngày.`,
      tone: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    };
  }

  return {
    label: 'Còn hiệu lực',
    hint: `Còn ${diffDays} ngày tới hạn.`,
    tone: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  };
}

function MetricCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Wallet;
}) {
  return (
    <div className="border-border bg-background-tertiary/50 min-w-0 rounded-xl border p-3">
      <div className="text-foreground-muted mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
        <Icon size={13} />
        <span className="truncate">{label}</span>
      </div>
      <p className="text-foreground-base text-base font-bold tabular-nums">{value}</p>
    </div>
  );
}

export function SupplierDetailDrawer({
  isOpen,
  supplierId,
  supplierPreview,
  canUpdateSupplier,
  onClose,
  onEdit,
}: SupplierDetailDrawerProps) {
  const workspaceId = useAuthStore((state) => state.user?.workspaceId);
  const router = useRouter();
  const queryClient = useQueryClient();
  const addDocumentInputRef = useRef<HTMLInputElement | null>(null);
  const replaceDocumentInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SupplierTab>('overview');
  const [documents, setDocuments] = useState<SupplierDocument[]>([]);
  const [documentDraft, setDocumentDraft] = useState<DocumentDraft>(DEFAULT_DOCUMENT_DRAFT);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [savingDocuments, setSavingDocuments] = useState(false);
  const [replacementIndex, setReplacementIndex] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const [quickQuantities, setQuickQuantities] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) setActiveTab('overview');
  }, [isOpen, supplierId]);

  const { data, isLoading } = useQuery({
    queryKey: ['supplier-detail', supplierId],
    queryFn: () => stockApi.getSupplier(supplierId as string),
    enabled: isOpen && Boolean(supplierId),
  });

  const supplier = useMemo(
    () => (data as any)?.data?.data ?? supplierPreview ?? null,
    [data, supplierPreview],
  );

  useEffect(() => {
    if (!isOpen) return;

    const nextDocuments = Array.isArray(supplier?.documents)
      ? supplier.documents
          .map((document: any) => normalizeSupplierDocument(document))
          .filter(Boolean)
      : [];

    setDocuments(nextDocuments);
    setDocumentDraft(DEFAULT_DOCUMENT_DRAFT);
    setReplacementIndex(null);
    setProductSearch('');
    setQuickQuantities({});
  }, [isOpen, supplierId, supplier?.documents]);

  const score = Number(supplier?.evaluation?.score ?? supplierPreview?.evaluation?.score ?? 0);
  const stats = supplier?.stats ?? {};
  const supplierDebt = Math.max(
    0,
    Number(
      stats.totalDebt ??
        supplier?.debt ??
        supplierPreview?.stats?.totalDebt ??
        supplierPreview?.debt ??
        0,
    ),
  );
  const evaluation = supplier?.evaluation ?? {};
  const receipts = Array.isArray(supplier?.recentReceipts) ? supplier.recentReceipts : [];
  const products = useMemo(
    () => (Array.isArray(supplier?.products) ? supplier.products : []),
    [supplier?.products],
  );
  const filteredProducts = useMemo(() => {
    const query = normalizeText(productSearch);
    if (!query) return products;
    return products.filter((product: any) =>
      [product?.name, product?.sku, product?.lastReceiptNumber]
        .filter(Boolean)
        .some((value) => normalizeText(String(value)).includes(query)),
    );
  }, [productSearch, products]);
  const visibleProductRowIds = useMemo(
    () => filteredProducts.map((product: any) => `supplier-product:${product.key}`),
    [filteredProducts],
  );
  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleProductRowIds);

  const refreshSupplierQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
      queryClient.invalidateQueries({ queryKey: ['supplier-detail', supplierId] }),
    ]);
  };

  const selectedDraftItems = useMemo(() => {
    return filteredProducts
      .filter((product: any) => selectedRowIds.has(`supplier-product:${product.key}`))
      .map((product: any) => {
        const quantity = Math.max(1, parseOptionalNumber(quickQuantities[product.key]) ?? 1);
        return {
          productId: String(product.productId),
          productVariantId: product.productVariantId ? String(product.productVariantId) : null,
          name: String(product.name ?? 'Sản phẩm'),
          sku: product.sku ? String(product.sku) : null,
          unit: product.unit ? String(product.unit) : null,
          quantity,
          unitCost: Number(product.lastUnitPrice ?? 0),
        } satisfies QuickReceiptDraftItem;
      });
  }, [filteredProducts, quickQuantities, selectedRowIds]);

  const handleQuickQuantityChange = (productKey: string, rawValue: string) => {
    const normalized = rawValue.replace(/[^\d]/g, '');
    setQuickQuantities((current) => ({
      ...current,
      [productKey]: normalized,
    }));
  };

  const handleCreateDraftReceipt = () => {
    if (!supplier?.id) {
      toast.error('Không tìm thấy nhà cung cấp để tạo phiếu nhập.');
      return;
    }

    if (selectedDraftItems.length === 0) {
      toast.error('Hãy chọn ít nhất một mặt hàng để tạo phiếu nhập nháp.');
      return;
    }

    const draftPayload = {
      source: 'supplier-detail',
      createdAt: new Date().toISOString(),
      supplierId: String(supplier.id),
      notes: `Tạo nhanh từ hồ sơ NCC ${supplier.name ?? ''}`.trim(),
      items: selectedDraftItems,
    };

    window.localStorage.setItem(
      getWorkspaceReceiptDraftKey(SUPPLIER_RECEIPT_DRAFT_KEY, workspaceId),
      JSON.stringify({ ...draftPayload, workspaceId: workspaceId ?? null }),
    );
    onClose();
    router.push('/inventory/receipts/new');
  };

  const safeDeleteUploadedFile = async (url: string | null | undefined) => {
    if (!url) return;

    try {
      await uploadApi.deleteFile(url);
    } catch (error) {
      console.error('Failed to remove uploaded file:', error);
    }
  };

  const persistDocuments = async (
    nextDocuments: SupplierDocument[],
    successMessage: string,
    options?: {
      cleanupUrlsOnSuccess?: string[];
      cleanupUrlsOnError?: string[];
    },
  ) => {
    if (!supplierId) return;
    setSavingDocuments(true);
    try {
      await stockApi.updateSupplier(supplierId, { documents: nextDocuments });
      setDocuments(nextDocuments);
      await refreshSupplierQueries();

      for (const url of options?.cleanupUrlsOnSuccess ?? []) {
        await safeDeleteUploadedFile(url);
      }

      toast.success(successMessage);
    } catch (error: any) {
      for (const url of options?.cleanupUrlsOnError ?? []) {
        await safeDeleteUploadedFile(url);
      }

      toast.error(error?.response?.data?.message || 'Không thể cập nhật tài liệu NCC');
    } finally {
      setSavingDocuments(false);
    }
  };

  const updateDocumentField = <K extends keyof SupplierDocument>(
    index: number,
    key: K,
    value: SupplierDocument[K],
  ) => {
    setDocuments((current) =>
      current.map((document, currentIndex) => {
        if (currentIndex !== index) return document;
        return { ...document, [key]: value };
      }),
    );
  };

  const handleAddDocument = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !supplier) return;

    setUploadingDocument(true);
    try {
      const uploaded = await uploadApi.uploadFile(file, {
        scope: 'supplier-documents',
        ownerType: 'SUPPLIER_DOCUMENT',
        ownerId: String(supplier.id),
        fieldName: 'documents',
        displayName: supplier.name || documentDraft.type || 'supplier-document',
      });
      const nextDocument: SupplierDocument = {
        name: uploaded.name || file.name,
        type: documentDraft.type,
        url: uploaded.url,
        uploadedAt: new Date().toISOString(),
        expiresAt: documentDraft.expiresAt || null,
        notes: documentDraft.notes.trim() || null,
        remindBeforeDays: parseOptionalNumber(documentDraft.remindBeforeDays),
      };

      await persistDocuments([...documents, nextDocument], 'Đã thêm tài liệu NCC', {
        cleanupUrlsOnError: [uploaded.url],
      });
      setDocumentDraft(DEFAULT_DOCUMENT_DRAFT);
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải tài liệu');
    } finally {
      setUploadingDocument(false);
      event.target.value = '';
    }
  };

  const handleDeleteDocument = async (index: number) => {
    const target = documents[index];
    if (!target) return;
    if (!(await confirmDialog(`Xóa tài liệu "${target.name}" khỏi hồ sơ NCC?`))) return;

    await persistDocuments(
      documents.filter((_, currentIndex) => currentIndex !== index),
      'Đã xóa tài liệu NCC',
      { cleanupUrlsOnSuccess: [target.url] },
    );
  };

  const handleReplaceDocumentClick = (index: number) => {
    setReplacementIndex(index);
    replaceDocumentInputRef.current?.click();
  };

  const handleReplaceDocument = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const currentIndex = replacementIndex;
    event.target.value = '';
    setReplacementIndex(null);

    if (!file || currentIndex == null || !supplier) return;

    const target = documents[currentIndex];
    if (!target) return;

    setUploadingDocument(true);
    try {
      const uploaded = await uploadApi.uploadFile(file, {
        scope: 'supplier-documents',
        ownerType: 'SUPPLIER_DOCUMENT',
        ownerId: String(supplier.id),
        fieldName: 'documents',
        displayName: supplier.name || target.name || 'supplier-document',
      });
      const nextDocuments = documents.map((document, index) =>
        index === currentIndex
          ? {
              ...document,
              name: uploaded.name || file.name,
              url: uploaded.url,
              uploadedAt: new Date().toISOString(),
            }
          : document,
      );

      await persistDocuments(nextDocuments, 'Đã thay thế tài liệu', {
        cleanupUrlsOnSuccess: [target.url],
        cleanupUrlsOnError: [uploaded.url],
      });
    } catch (error: any) {
      toast.error(error?.message || 'Không thể thay thế tài liệu');
    } finally {
      setUploadingDocument(false);
    }
  };

  const handleSaveDocumentMeta = async (index: number) => {
    const target = documents[index];
    if (!target) return;

    const nextDocuments = documents.map((document, currentIndex) =>
      currentIndex === index
        ? {
            ...document,
            type: document.type.trim() || 'Tài liệu',
            expiresAt: document.expiresAt || null,
            notes: document.notes?.trim() || null,
            remindBeforeDays:
              document.remindBeforeDays != null && Number(document.remindBeforeDays) >= 0
                ? Math.round(Number(document.remindBeforeDays))
                : null,
          }
        : document,
    );

    await persistDocuments(nextDocuments, `Đã cập nhật metadata cho ${target.name}`);
  };

  const handlePreviewDocument = (document: SupplierDocument) => {
    window.open(document.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <AppDialog
      open={isOpen && Boolean(supplierId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidth="3xl"
      contentClassName="max-w-[1360px]"
      icon={
        <div className="border-border bg-background-tertiary flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border">
          {supplier?.avatar ? (
            <Image
              src={supplier.avatar}
              alt={supplier?.name ?? 'NCC'}
              className="h-full w-full object-cover"
              width={400}
              height={400}
              unoptimized
            />
          ) : (
            <UserCircle2 size={28} className="text-foreground-muted" />
          )}
        </div>
      }
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate">{supplier?.name ?? 'Nhà cung cấp'}</span>
          {supplier?.code ? (
            <span className="bg-background-tertiary text-foreground-muted rounded-md px-2 py-0.5 font-mono text-xs font-semibold">
              {supplier.code}
            </span>
          ) : null}
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getScoreTone(score)}`}
          >
            Điểm NCC {score}
          </span>
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              supplier?.isActive !== false
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'border-border bg-background-tertiary text-foreground-muted'
            }`}
          >
            {supplier?.isActive !== false ? 'Đang hoạt động' : 'Tạm ngưng'}
          </span>
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
              supplierDebt > 0
                ? 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400'
                : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {supplierDebt > 0 ? `Công nợ ${formatCurrency(supplierDebt)}` : 'Không còn nợ'}
          </span>
        </div>
      }
      description={
        supplier?.phone || supplier?.email ? (
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            {supplier?.phone ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Phone size={12} />
                {supplier.phone}
              </span>
            ) : null}
            {supplier?.email ? <span>{supplier.email}</span> : null}
          </span>
        ) : undefined
      }
      footer={
        <>
          {canUpdateSupplier && supplier ? (
            <button
              type="button"
              onClick={() => onEdit(supplier)}
              className={uiButtonSecondaryClass}
            >
              Chỉnh sửa hồ sơ
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={uiButtonPrimaryClass}>
            Đóng
          </button>
        </>
      }
    >
      <div className="-mx-5 -mt-4 mb-4">
        <PageTabs
          tabs={SUPPLIER_TABS}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id as SupplierTab)}
          sticky={false}
        />
      </div>

      {isLoading && !supplier ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="border-border bg-background-tertiary/50 h-20 animate-pulse rounded-xl border"
            />
          ))}
        </div>
      ) : activeTab === 'overview' ? (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MetricCard
              label="Tổng phiếu"
              value={String(stats.totalOrders ?? 0)}
              icon={ReceiptText}
            />
            <MetricCard label="Tổng nhập" value={formatCurrency(stats.totalSpent)} icon={Wallet} />
            <MetricCard label="Công nợ" value={formatCurrency(supplierDebt)} icon={BadgeCheck} />
            <MetricCard label="Danh mục" value={String(stats.uniqueProducts ?? 0)} icon={Package} />
          </section>

          <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <div className="border-border bg-background-tertiary/40 min-w-0 rounded-xl border p-4">
              <div className="text-foreground-muted mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                <BarChart3 size={14} />
                Đánh giá vận hành
              </div>
              <p className="text-foreground-secondary text-[13px]">
                {evaluation.summary ?? 'Chưa có nhận xét.'}
              </p>
              <div className="mt-3.5 space-y-2.5">
                {(
                  [
                    ['Tần suất nhập', Number(evaluation?.factors?.frequencyScore ?? 0)],
                    ['Độ mới giao dịch', Number(evaluation?.factors?.recencyScore ?? 0)],
                    ['Kiểm soát công nợ', Number(evaluation?.factors?.debtScore ?? 0)],
                    ['Độ đa dạng mặt hàng', Number(evaluation?.factors?.assortmentScore ?? 0)],
                  ] as Array<[string, number]>
                ).map(([label, rawValue]) => {
                  const value = Number(rawValue);
                  return (
                    <div key={label}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="text-foreground-muted">{label}</span>
                        <span className="text-foreground-base font-semibold tabular-nums">
                          {value}/100
                        </span>
                      </div>
                      <div className="bg-background-secondary h-2 overflow-hidden rounded-full">
                        <div
                          className={`h-full rounded-full ${
                            value >= 85
                              ? 'bg-emerald-500'
                              : value >= 70
                                ? 'bg-sky-500'
                                : value >= 55
                                  ? 'bg-amber-500'
                                  : 'bg-red-500'
                          }`}
                          style={{ width: `${Math.max(6, Math.min(100, value))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-border bg-background-tertiary/40 min-w-0 rounded-xl border p-4">
              <div className="text-foreground-muted mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                <Target size={14} />
                Target nhập hàng
              </div>

              <div className="space-y-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-foreground-muted">Target tháng</span>
                    <span className="text-foreground-base font-semibold tabular-nums">
                      {stats.monthTarget ? `${stats.monthTargetProgress ?? 0}%` : 'Chưa đặt'}
                    </span>
                  </div>
                  <div className="bg-background-secondary h-2 overflow-hidden rounded-full">
                    <div
                      className="bg-primary-500 h-full rounded-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, Number(stats.monthTargetProgress ?? 0)))}%`,
                      }}
                    />
                  </div>
                  <p className="text-foreground-muted mt-1.5 text-xs tabular-nums">
                    {formatCurrency(stats.currentMonthSpent)} /{' '}
                    {stats.monthTarget ? formatCurrency(stats.monthTarget) : 'Chưa đặt'}
                  </p>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-foreground-muted">Target năm</span>
                    <span className="text-foreground-base font-semibold tabular-nums">
                      {stats.yearTarget ? `${stats.yearTargetProgress ?? 0}%` : 'Chưa đặt'}
                    </span>
                  </div>
                  <div className="bg-background-secondary h-2 overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full bg-sky-500"
                      style={{
                        width: `${Math.max(0, Math.min(100, Number(stats.yearTargetProgress ?? 0)))}%`,
                      }}
                    />
                  </div>
                  <p className="text-foreground-muted mt-1.5 text-xs tabular-nums">
                    {formatCurrency(stats.currentYearSpent)} /{' '}
                    {stats.yearTarget ? formatCurrency(stats.yearTarget) : 'Chưa đặt'}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="border-border bg-background-tertiary/40 min-w-0 rounded-xl border p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="text-foreground-muted flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                  <FileText size={14} />
                  Tài liệu NCC
                </div>
                {canUpdateSupplier ? (
                  <button
                    type="button"
                    onClick={() => addDocumentInputRef.current?.click()}
                    disabled={uploadingDocument || savingDocuments}
                    className={uiButtonSecondaryClass}
                  >
                    <Upload size={14} />
                    {uploadingDocument ? 'Đang tải...' : 'Thêm tài liệu'}
                  </button>
                ) : null}
              </div>

              {canUpdateSupplier ? (
                <div className="border-border bg-background-secondary mb-4 rounded-xl border border-dashed p-3.5">
                  <FormGrid cols={2}>
                    <FormField label="Loại tài liệu">
                      <select
                        value={documentDraft.type}
                        onChange={(event) =>
                          setDocumentDraft((current) => ({ ...current, type: event.target.value }))
                        }
                        className={uiSelectClass}
                      >
                        {DOCUMENT_TYPES.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField label="Ngày hết hạn">
                      <input
                        type="date"
                        value={documentDraft.expiresAt}
                        onChange={(event) =>
                          setDocumentDraft((current) => ({
                            ...current,
                            expiresAt: event.target.value,
                          }))
                        }
                        className={uiInputClass}
                      />
                    </FormField>

                    <FormField label="Nhắc gia hạn trước">
                      <div className="relative">
                        <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                          <Bell size={15} />
                        </div>
                        <input
                          inputMode="numeric"
                          value={documentDraft.remindBeforeDays}
                          onChange={(event) =>
                            setDocumentDraft((current) => ({
                              ...current,
                              remindBeforeDays: event.target.value,
                            }))
                          }
                          className={`${uiInputClass} pl-9`}
                        />
                      </div>
                    </FormField>

                    <FormField label="Ghi chú tài liệu" className="md:col-span-2">
                      <textarea
                        value={documentDraft.notes}
                        onChange={(event) =>
                          setDocumentDraft((current) => ({ ...current, notes: event.target.value }))
                        }
                        rows={2}
                        className={`${uiTextareaClass} resize-none`}
                      />
                    </FormField>
                  </FormGrid>
                </div>
              ) : null}

              <input
                ref={addDocumentInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={handleAddDocument}
              />
              <input
                ref={replaceDocumentInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={handleReplaceDocument}
              />

              {documents.length === 0 ? (
                <p className="text-foreground-muted text-sm">Chưa lưu tài liệu nào cho NCC này.</p>
              ) : (
                <div className="space-y-3">
                  {documents.map((document, index) => {
                    const renewalStatus = getRenewalStatus(document);

                    return (
                      <div
                        key={`${document.url}-${index}`}
                        className="border-border bg-background-secondary rounded-xl border p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-foreground-base truncate font-medium">
                              {document.name}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="border-border bg-background-tertiary text-foreground-muted rounded-full border px-2 py-0.5 text-xs font-medium">
                                {document.type}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-xs font-medium ${renewalStatus.tone}`}
                              >
                                {renewalStatus.label}
                              </span>
                            </div>
                            <p className="text-foreground-muted mt-1.5 text-xs">
                              Upload {formatDate(document.uploadedAt)}
                              {document.expiresAt
                                ? ` • Hết hạn ${formatDate(document.expiresAt)}`
                                : ''}
                            </p>
                            <p className="text-foreground-muted mt-0.5 text-xs">
                              {renewalStatus.hint}
                            </p>
                            {document.notes ? (
                              <p className="text-foreground-secondary mt-1.5 text-[13px]">
                                {document.notes}
                              </p>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePreviewDocument(document)}
                              className={uiButtonSecondaryClass}
                            >
                              <Eye size={14} />
                              Preview
                            </button>
                            <a
                              href={document.url}
                              download={document.name}
                              target="_blank"
                              rel="noreferrer"
                              className={uiButtonSecondaryClass}
                            >
                              <Download size={14} />
                              Tải xuống
                            </a>
                            {canUpdateSupplier ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleReplaceDocumentClick(index)}
                                  disabled={uploadingDocument || savingDocuments}
                                  className={uiButtonSecondaryClass}
                                >
                                  <FileUp size={14} />
                                  Thay file
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDocument(index)}
                                  disabled={savingDocuments}
                                  className={uiButtonDangerClass}
                                >
                                  <Trash2 size={14} />
                                  Xóa
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>

                        {canUpdateSupplier ? (
                          <div className="border-border mt-3 border-t pt-3">
                            <FormGrid cols={2}>
                              <FormField label="Loại tài liệu">
                                <select
                                  value={document.type}
                                  onChange={(event) =>
                                    updateDocumentField(index, 'type', event.target.value)
                                  }
                                  className={uiSelectClass}
                                >
                                  {DOCUMENT_TYPES.map((option) => (
                                    <option key={option} value={option}>
                                      {option}
                                    </option>
                                  ))}
                                </select>
                              </FormField>

                              <FormField label="Ngày hết hạn">
                                <input
                                  type="date"
                                  value={document.expiresAt ? document.expiresAt.slice(0, 10) : ''}
                                  onChange={(event) =>
                                    updateDocumentField(
                                      index,
                                      'expiresAt',
                                      event.target.value || null,
                                    )
                                  }
                                  className={uiInputClass}
                                />
                              </FormField>

                              <FormField label="Nhắc gia hạn trước">
                                <div className="relative">
                                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                                    <Bell size={15} />
                                  </div>
                                  <input
                                    inputMode="numeric"
                                    value={document.remindBeforeDays ?? ''}
                                    onChange={(event) =>
                                      updateDocumentField(
                                        index,
                                        'remindBeforeDays',
                                        parseOptionalNumber(event.target.value),
                                      )
                                    }
                                    className={`${uiInputClass} pl-9`}
                                  />
                                </div>
                              </FormField>

                              <FormField label="Ghi chú" className="md:col-span-2">
                                <textarea
                                  value={document.notes ?? ''}
                                  onChange={(event) =>
                                    updateDocumentField(index, 'notes', event.target.value)
                                  }
                                  rows={2}
                                  className={`${uiTextareaClass} resize-none`}
                                />
                              </FormField>

                              <div className="flex justify-end md:col-span-2">
                                <button
                                  type="button"
                                  onClick={() => handleSaveDocumentMeta(index)}
                                  disabled={savingDocuments}
                                  className={uiButtonSecondaryClass}
                                >
                                  <FileText size={14} />
                                  {savingDocuments ? 'Đang lưu...' : 'Lưu metadata'}
                                </button>
                              </div>
                            </FormGrid>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-4">
              <div className="border-border bg-background-tertiary/40 rounded-xl border p-4">
                <div className="text-foreground-muted mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                  <Building2 size={14} />
                  Ghi chú nội bộ
                </div>
                <p className="text-foreground-secondary text-[13px]">
                  {supplier?.notes || 'Chưa có ghi chú.'}
                </p>
              </div>
            </div>
          </section>
        </div>
      ) : activeTab === 'history' ? (
        <section className="min-w-0 space-y-3">
          <div className="text-foreground-muted flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <CalendarClock size={14} />
            Lịch sử nhập hàng
          </div>
          {receipts.length === 0 ? (
            <p className="text-foreground-muted text-sm">Chưa có lịch sử nhập hàng với NCC này.</p>
          ) : (
            <div className="border-border bg-background-secondary overflow-hidden rounded-xl border">
              <div className="custom-scrollbar min-w-0 overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-[13px]">
                  <thead className="bg-background-tertiary sticky top-0 z-10 shadow-[0_1px_0_var(--color-border)]">
                    <tr className="border-border text-foreground-secondary h-9 border-b text-[11.5px] font-bold uppercase tracking-wider">
                      <th className="px-3 py-2 text-left">Phiếu nhập</th>
                      <th className="px-3 py-2 text-left">Trạng thái</th>
                      <th className="px-3 py-2 text-right">SL</th>
                      <th className="px-3 py-2 text-right">Tổng tiền</th>
                      <th className="px-3 py-2 text-right">Đã trả</th>
                      <th className="px-3 py-2 text-right">Còn nợ</th>
                      <th className="px-3 py-2 text-left">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border/60 bg-background-secondary divide-y">
                    {receipts.map((receipt: any) => {
                      const status = formatReceiptStatus(receipt.status);

                      return (
                        <tr
                          key={`history-table-${receipt.id}`}
                          onClick={() =>
                            router.push(
                              `/inventory/receipts/${receipt.receiptNumber || receipt.id}`,
                            )
                          }
                          className="hover:bg-background-tertiary/60 h-9 cursor-pointer transition-colors"
                        >
                          <td className="px-3 py-1.5">
                            <p className="text-primary-600 dark:text-primary-400 font-mono font-semibold">
                              {receipt.receiptNumber}
                            </p>
                            <p className="text-foreground-muted text-[11.5px] tabular-nums">
                              {formatDate(receipt.createdAt)}
                              {receipt.branch?.name ? ` • ${receipt.branch.name}` : ''}
                            </p>
                          </td>
                          <td className="px-3 py-1.5">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}
                            >
                              {status.label}
                            </span>
                          </td>
                          <td className="text-foreground-base px-3 py-1.5 text-right font-medium tabular-nums">
                            {(receipt.itemCount ?? 0).toLocaleString('vi-VN')}
                          </td>
                          <td className="text-foreground-base px-3 py-1.5 text-right font-semibold tabular-nums">
                            {formatCurrency(receipt.totalAmount)}
                          </td>
                          <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                            {formatCurrency(receipt.paidAmount)}
                          </td>
                          <td className="text-foreground-base px-3 py-1.5 text-right font-medium tabular-nums">
                            {formatCurrency(receipt.debtAmount)}
                          </td>
                          <td className="text-foreground-muted px-3 py-1.5">
                            <span className="line-clamp-1">{receipt.notes || '—'}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="min-w-0 space-y-3">
          <div className="text-foreground-muted flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <Activity size={14} />
            Mặt hàng nhập từ NCC
          </div>
          <DataListShell variant="embedded" className="min-h-0">
            <DataListToolbar
              searchValue={productSearch}
              onSearchChange={setProductSearch}
              searchPlaceholder="Tìm mặt hàng theo tên, SKU hoặc phiếu gần nhất..."
              showFilterToggle={false}
              showColumnToggle={false}
              totalSlot={
                <div className="text-foreground-muted pt-1 text-xs">
                  {filteredProducts.length} mặt hàng, đã chọn {selectedDraftItems.length} dòng tạo
                  nháp
                </div>
              }
            />

            <DataListTable
              columns={[
                { id: 'product', label: 'Mặt hàng', minWidth: 'min-w-[240px]' },
                { id: 'sku', label: 'SKU', width: 'w-28' },
                { id: 'receipt', label: 'Phiếu gần nhất', width: 'w-32' },
                { id: 'updated', label: 'Cập nhật', width: 'w-28' },
                { id: 'qty', label: 'Tổng nhập', width: 'w-28', align: 'right' },
                { id: 'price', label: 'Giá gần nhất', width: 'w-32', align: 'right' },
                { id: 'quickQty', label: 'SL nhập nhanh', width: 'w-28' },
                { id: 'draftTotal', label: 'Thành tiền nháp', width: 'w-36', align: 'right' },
              ]}
              className="max-h-[480px]"
              isEmpty={filteredProducts.length === 0}
              emptyText="Chưa có dữ liệu mặt hàng để tạo phiếu nhập nhanh."
              allSelected={allVisibleSelected}
              onSelectAll={toggleSelectAllVisible}
              bulkBar={
                selectedDraftItems.length > 0 ? (
                  <DataListBulkBar
                    selectedCount={selectedDraftItems.length}
                    onClear={clearSelection}
                  >
                    <button
                      type="button"
                      onClick={handleCreateDraftReceipt}
                      className={uiButtonPrimaryClass}
                    >
                      <ReceiptText size={14} />
                      Tạo đơn nhập
                    </button>
                  </DataListBulkBar>
                ) : undefined
              }
            >
              {filteredProducts.map((product: any) => {
                const rowId = `supplier-product:${product.key}`;
                const isSelected = selectedRowIds.has(rowId);
                const quickQty = Math.max(
                  1,
                  parseOptionalNumber(quickQuantities[product.key]) ?? 1,
                );

                return (
                  <tr
                    key={product.key}
                    className={`border-border/60 hover:bg-background-tertiary/60 h-9 border-b text-[13px] transition-colors last:border-b-0 ${isSelected ? 'bg-primary-500/5' : ''}`}
                    onClick={() => toggleRowSelection(rowId)}
                  >
                    <td className="w-10 px-3 py-1.5" onClick={(event) => event.stopPropagation()}>
                      <TableCheckbox
                        checked={isSelected}
                        onCheckedChange={(_checked, shiftKey) =>
                          toggleRowSelection(rowId, shiftKey)
                        }
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="min-w-0">
                        <p className="text-foreground-base truncate font-medium">{product.name}</p>
                        <p className="text-foreground-muted text-[11.5px]">
                          {product.unit ? `Đơn vị ${product.unit}` : 'Chưa có đơn vị'}
                        </p>
                      </div>
                    </td>
                    <td className="text-foreground-muted px-3 py-1.5 font-mono text-xs">
                      {product.sku || '—'}
                    </td>
                    <td className="text-foreground-base px-3 py-1.5 font-mono text-xs font-medium">
                      {product.lastReceiptNumber || '—'}
                    </td>
                    <td className="text-foreground-muted px-3 py-1.5 tabular-nums">
                      {formatDate(product.lastOrderAt)}
                    </td>
                    <td className="text-foreground-base px-3 py-1.5 text-right font-medium tabular-nums">
                      {Number(product.totalQty ?? 0).toLocaleString('vi-VN')} {product.unit}
                    </td>
                    <td className="text-foreground-base px-3 py-1.5 text-right font-medium tabular-nums">
                      {formatCurrency(product.lastUnitPrice)}
                    </td>
                    <td className="px-3 py-1.5" onClick={(event) => event.stopPropagation()}>
                      <input
                        inputMode="numeric"
                        value={quickQuantities[product.key] ?? '1'}
                        onChange={(event) =>
                          handleQuickQuantityChange(product.key, event.target.value)
                        }
                        className={`${uiInputClass} h-7 w-20 text-right tabular-nums`}
                      />
                    </td>
                    <td className="text-foreground-base px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatCurrency(Number(product.lastUnitPrice ?? 0) * quickQty)}
                    </td>
                  </tr>
                );
              })}
            </DataListTable>
          </DataListShell>
        </section>
      )}
    </AppDialog>
  );
}
