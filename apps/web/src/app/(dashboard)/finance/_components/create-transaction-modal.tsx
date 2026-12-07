'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, ReceiptText, Trash2, X, Paperclip } from 'lucide-react';
import type { Customer } from '@petshop/shared';
import { customerApi } from '@/lib/api/customer.api';
import {
  financeApi,
  type CreateFinanceTransactionInput,
  type FinanceTransaction,
} from '@/lib/api/finance.api';
import { settingsApi, type CashbookCategory, type PaymentMethod } from '@/lib/api/settings.api';
import { buildFinanceVoucherHref } from '@/lib/finance-routes';
import { filterVisiblePaymentMethods } from '@/lib/payment-methods';
import { useAuthStore } from '@/stores/auth.store';
import { escapeHtml } from '@/lib/sanitize-print-html';
import { toast } from 'sonner';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

type TransactionWindowMode = 'create' | 'view' | 'edit';
type ManualReferenceKind = 'NONE' | 'ORDER' | 'STOCK_RECEIPT';

interface BranchOption {
  id: string;
  name: string;
}

interface CreateTransactionModalProps {
  branches: BranchOption[];
  mode: TransactionWindowMode;
  transaction?: FinanceTransaction | null;
  initialType?: 'INCOME' | 'EXPENSE';
  onClose: () => void;
  onEditRequest?: () => void;
  onDeleteRequest?: () => void;
  onOpenCompare?: () => void;
  onSaved?: (transaction: FinanceTransaction) => void;
}

type TransactionFormState = CreateFinanceTransactionInput & {
  manualReferenceKind: ManualReferenceKind;
};

const MANUAL_LINK_TAGS = {
  ORDER: 'MANUAL_LINK_ORDER',
  STOCK_RECEIPT: 'MANUAL_LINK_STOCK_RECEIPT',
} as const;

const INCOME_THEME = {
  icon: 'bg-sky-500/12 text-sky-700 dark:text-sky-400',
  badge: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  accentText: 'text-sky-600 dark:text-sky-400',
  accentStrong: 'text-sky-700 dark:text-sky-400',
  accentBorder: 'border-sky-500/30',
  accentCard: 'border-sky-500/25 bg-sky-500/8',
  focus: 'focus:border-sky-500',
  primaryButton: 'bg-sky-600 hover:bg-sky-700',
} as const;

const EXPENSE_THEME = {
  icon: 'bg-rose-500/12 text-rose-700 dark:text-rose-400',
  badge: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400',
  accentText: 'text-rose-600 dark:text-rose-400',
  accentStrong: 'text-rose-700 dark:text-rose-400',
  accentBorder: 'border-rose-500/30',
  accentCard: 'border-rose-500/25 bg-rose-500/8',
  focus: 'focus:border-rose-500',
  primaryButton: 'bg-rose-600 hover:bg-rose-700',
} as const;

function parseManualReferenceKind(
  tags?: string | null,
  refType?: string | null,
): ManualReferenceKind {
  if (refType === 'ORDER') return 'ORDER';
  if (refType === 'STOCK_RECEIPT') return 'STOCK_RECEIPT';

  const tagSet = new Set(
    (tags ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

  if (tagSet.has(MANUAL_LINK_TAGS.ORDER)) return 'ORDER';
  if (tagSet.has(MANUAL_LINK_TAGS.STOCK_RECEIPT)) return 'STOCK_RECEIPT';
  return 'NONE';
}

function mergeManualReferenceTags(existingTags: string | undefined, kind: ManualReferenceKind) {
  const nextTags = (existingTags ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(
      (item) =>
        item &&
        !Object.values(MANUAL_LINK_TAGS).includes(
          item as (typeof MANUAL_LINK_TAGS)[keyof typeof MANUAL_LINK_TAGS],
        ),
    );

  if (kind === 'ORDER') nextTags.push(MANUAL_LINK_TAGS.ORDER);
  if (kind === 'STOCK_RECEIPT') nextTags.push(MANUAL_LINK_TAGS.STOCK_RECEIPT);

  return nextTags.length > 0 ? nextTags.join(',') : undefined;
}

function buildInitialForm(
  transaction?: FinanceTransaction | null,
  initialType: 'INCOME' | 'EXPENSE' = 'INCOME',
  defaultBranchId?: string,
): TransactionFormState {
  return {
    type: transaction?.type ?? initialType,
    amount: transaction?.amount ?? 0,
    description: transaction?.description ?? '',
    paymentMethod: transaction?.paymentMethod ?? 'CASH',
    paymentAccountId: transaction?.paymentAccountId ?? undefined,
    paymentAccountLabel: transaction?.paymentAccountLabel ?? undefined,
    branchId: transaction?.branchId ?? defaultBranchId ?? '',
    payerName: transaction?.payerName ?? '',
    payerId: transaction?.payerId ?? undefined,
    notes: transaction?.notes ?? '',
    category: transaction?.category ?? undefined,
    refType:
      transaction?.refType === 'ORDER' || transaction?.refType === 'STOCK_RECEIPT'
        ? transaction.refType
        : 'MANUAL',
    refId: transaction?.refId ?? undefined,
    refNumber: transaction?.refNumber ?? undefined,
    tags: transaction?.tags ?? undefined,
    attachmentUrl: transaction?.attachmentUrl ?? undefined,
    date: transaction?.date ? transaction.date.slice(0, 10) : undefined,
    manualReferenceKind: parseManualReferenceKind(transaction?.tags, transaction?.refType),
  };
}

function resolveLinkedEntity(transaction?: FinanceTransaction | null) {
  if (!transaction) return null;

  const manualReferenceKind = parseManualReferenceKind(transaction.tags, transaction.refType);
  const isManualSource = transaction.isManual || transaction.source === 'MANUAL';

  if (transaction.refType === 'ORDER' && (transaction.refNumber || transaction.refId)) {
    return {
      href: transaction.refId ? `/orders/${transaction.refId}` : null,
      label: transaction.refId ? 'Mở đơn hàng' : 'Đã gắn mã đơn',
      value: transaction.refNumber || transaction.refId,
      description: isManualSource ? 'Liên kết thủ công với đơn hàng' : 'Đồng bộ từ đơn hàng',
      canCompare: false,
    };
  }

  if (transaction.refType === 'STOCK_RECEIPT' && (transaction.refNumber || transaction.refId)) {
    return {
      href: transaction.refId ? `/inventory/receipts/${transaction.refId}` : null,
      label: 'Mở phiếu nhập',
      value: transaction.refNumber || transaction.refId || '-',
      description: isManualSource ? 'Liên kết thủ công với phiếu nhập' : 'Đồng bộ từ phiếu nhập',
      canCompare: Boolean(transaction.refId),
    };
  }

  if (manualReferenceKind === 'ORDER') {
    return {
      href: transaction.refId ? `/orders/${transaction.refId}` : null,
      label: transaction.refId ? 'Mở đơn hàng' : 'Đã gắn mã đơn',
      value: transaction.refNumber || transaction.refId || '-',
      description: 'Liên kết thủ công với đơn hàng',
      canCompare: false,
    };
  }

  if (manualReferenceKind === 'STOCK_RECEIPT') {
    return {
      href: transaction.refId ? `/inventory/receipts/${transaction.refId}` : null,
      label: transaction.refId ? 'Mở phiếu nhập' : 'Đã gắn mã phiếu nhập',
      value: transaction.refNumber || transaction.refId || '-',
      description: 'Liên kết thủ công với phiếu nhập',
      canCompare: false,
    };
  }

  return null;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('vi-VN').format(value);
}

function parseCurrencyInput(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function formatDateTime(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('vi-VN');
}

function formatDateDdMmYyyy(value?: string | null) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function formatNowDdMmYyyyHm() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function getTypeLabel(type: 'INCOME' | 'EXPENSE') {
  return type === 'INCOME' ? 'Phiếu thu' : 'Phiếu chi';
}

function getManualReferenceLabel(kind: ManualReferenceKind) {
  if (kind === 'ORDER') return 'Đơn hàng';
  if (kind === 'STOCK_RECEIPT') return 'Phiếu nhập';
  return 'Không gán';
}

export function CreateTransactionModal({
  branches,
  mode,
  transaction,
  initialType = 'INCOME',
  onClose,
  onEditRequest,
  onDeleteRequest,
  onSaved,
}: CreateTransactionModalProps) {
  const queryClient = useQueryClient();
  const activeBranchId = useAuthStore((state) => state.activeBranchId);
  const allowedBranches = useAuthStore((state) => state.allowedBranches);
  const defaultBranchId = activeBranchId ?? allowedBranches[0]?.id ?? branches[0]?.id ?? '';
  const [form, setForm] = useState<TransactionFormState>(() =>
    buildInitialForm(transaction, initialType, defaultBranchId),
  );
  const [customerSearch, setCustomerSearch] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const deferredCustomerSearch = useDeferredValue(customerSearch);
  const customerPanelRef = useRef<HTMLDivElement | null>(null);
  const categoryPanelRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isCategoryFocused, setIsCategoryFocused] = useState(false);

  const { data: rawCategories = [] } = useQuery({
    queryKey: ['cashbook-categories', form.type],
    queryFn: () => settingsApi.getCashbookCategories(form.type),
  });
  const { data: rawPaymentMethods = [] } = useQuery({
    queryKey: ['settings', 'payment-methods'],
    queryFn: () => settingsApi.getPaymentMethods(),
    staleTime: 30_000,
  });

  // Chỉ hiển thị các danh mục đang active hoặc danh mục đang được chọn
  const categories = rawCategories.filter((c) => c?.isActive || c?.name === form.category);
  const filteredCategories = categories.filter((c) =>
    (c?.name || '').toLowerCase().includes((form.category ?? '').toLowerCase()),
  );
  const showQuickAdd =
    form.category &&
    form.category.trim() !== '' &&
    !categories.some((c) => (c?.name || '').toLowerCase() === form.category?.toLowerCase());
  const paymentMethods = filterVisiblePaymentMethods(rawPaymentMethods, {
    branchId: form.branchId || defaultBranchId,
    amount: form.amount,
    selectedId: form.paymentAccountId,
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name: string) => settingsApi.createCashbookCategory({ type: form.type, name }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['cashbook-categories'] });
      setForm((prev) => ({ ...prev, category: data.name }));
      setIsCategoryFocused(false);
      toast.success('Đã thêm danh mục mới');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message ?? 'Lỗi thêm danh mục mới');
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      const urls: string[] = [];
      for (const file of files) {
        urls.push(await financeApi.uploadAttachment(file));
      }
      return urls;
    },
    onMutate: () => setIsUploading(true),
    onSuccess: (newUrls) => {
      setForm((current) => {
        const existing = current.attachmentUrl
          ? current.attachmentUrl.split(',').filter(Boolean)
          : [];
        return { ...current, attachmentUrl: [...existing, ...newUrls].join(',') };
      });
      toast.success('Đã tải lên ảnh mới');
      setIsUploading(false);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Lỗi tải ảnh lên');
      setIsUploading(false);
    },
  });
  const { mutate: uploadFiles } = uploadMutation;
  const currentBranch =
    branches.find(
      (branch) => branch.id === (transaction?.branchId ?? form.branchId ?? defaultBranchId),
    ) ??
    allowedBranches.find(
      (branch) => branch.id === (transaction?.branchId ?? form.branchId ?? defaultBranchId),
    ) ??
    null;

  useEffect(() => {
    setForm(buildInitialForm(transaction, initialType, defaultBranchId));
    setCustomerSearch('');
  }, [defaultBranchId, initialType, transaction, mode]);

  useEffect(() => {
    if (transaction || form.branchId || !defaultBranchId) return;
    setForm((current) => ({ ...current, branchId: defaultBranchId }));
  }, [defaultBranchId, form.branchId, transaction]);

  useEffect(() => {
    if (paymentMethods.length === 0) return;
    if (
      form.paymentAccountId &&
      paymentMethods.some((method) => method.id === form.paymentAccountId)
    )
      return;

    const preferred =
      paymentMethods.find((method) => method.id === transaction?.paymentAccountId) ??
      paymentMethods.find((method) => method.type === form.paymentMethod && method.isDefault) ??
      paymentMethods.find((method) => method.type === form.paymentMethod) ??
      paymentMethods.find((method) => method.isDefault) ??
      paymentMethods[0];

    if (!preferred) return;

    setForm((current) => ({
      ...current,
      paymentMethod: preferred.type,
      paymentAccountId: preferred.id,
      paymentAccountLabel: preferred.name,
    }));
  }, [form.paymentAccountId, form.paymentMethod, paymentMethods, transaction?.paymentAccountId]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (customerPanelRef.current && !customerPanelRef.current.contains(event.target as Node)) {
        setCustomerSearch('');
      }
      if (categoryPanelRef.current && !categoryPanelRef.current.contains(event.target as Node)) {
        setIsCategoryFocused(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isCreate = mode === 'create';
  const isEdit = mode === 'edit';
  const isView = mode === 'view';
  const editScope = transaction?.editScope ?? 'FULL';
  const canEditCore = isCreate || (isEdit && editScope === 'FULL');
  const canEditReference = canEditCore && (isCreate || Boolean(transaction?.isManual));
  const linkedEntity = resolveLinkedEntity(transaction);
  const theme = form.type === 'INCOME' ? INCOME_THEME : EXPENSE_THEME;
  const amountDisplay = form.amount > 0 ? formatCurrency(form.amount) : '';
  const headerCode = transaction?.voucherNumber ?? null;
  const inputClass = cn(uiInputClass, theme.focus);
  const selectClass = cn(uiSelectClass, theme.focus);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (canEditCore && e.clipboardData?.files?.length) {
        const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (files.length > 0) uploadFiles(files as any);
      }
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      if (canEditCore && e.dataTransfer?.files?.length) {
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
        if (files.length > 0) uploadFiles(files as any);
      }
    };
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };

    window.addEventListener('paste', handlePaste as any);
    window.addEventListener('drop', handleDrop);
    window.addEventListener('dragover', handleDragOver);
    return () => {
      window.removeEventListener('paste', handlePaste as any);
      window.removeEventListener('drop', handleDrop);
      window.removeEventListener('dragover', handleDragOver);
    };
  }, [canEditCore, uploadFiles]);

  const { data: customers = [] } = useQuery({
    queryKey: ['finance', 'customer-search', deferredCustomerSearch],
    queryFn: async () => {
      const response = await customerApi.getCustomers({ search: deferredCustomerSearch, limit: 8 });
      return response.data ?? [];
    },
    enabled: canEditCore && deferredCustomerSearch.trim().length >= 2,
    staleTime: 10_000,
  });

  const saveTransaction = useMutation({
    mutationFn: async () => {
      const normalizedTags = mergeManualReferenceTags(form.tags, form.manualReferenceKind);
      const manualReferenceType: CreateFinanceTransactionInput['refType'] =
        form.manualReferenceKind === 'NONE' ? 'MANUAL' : form.manualReferenceKind;
      const normalizedRefNumber =
        form.manualReferenceKind === 'NONE'
          ? undefined
          : form.refNumber?.trim()
            ? form.refNumber.trim()
            : undefined;

      if (transaction) {
        const payload =
          editScope === 'FULL'
            ? {
                amount: Number(form.amount),
                description: form.description,
                category: form.category,
                paymentMethod: form.paymentMethod,
                paymentAccountId: form.paymentAccountId,
                paymentAccountLabel: form.paymentAccountLabel,
                branchId: form.branchId || undefined,
                payerName: form.payerName,
                payerId: form.payerId,
                refType: manualReferenceType,
                refNumber: normalizedRefNumber,
                notes: form.notes,
                tags: normalizedTags ?? '',
                date: form.date,
                attachmentUrl: form.attachmentUrl,
              }
            : {};

        return financeApi.update(transaction.id, payload);
      }

      return financeApi.create({
        ...form,
        amount: Number(form.amount),
        branchId: form.branchId || undefined,
        refType: manualReferenceType,
        refNumber: normalizedRefNumber,
        paymentAccountId: form.paymentAccountId,
        paymentAccountLabel: form.paymentAccountLabel,
        notes: form.notes || undefined,
        tags: normalizedTags ?? '',
      });
    },
    onSuccess: (savedTransaction) => {
      toast.success(
        transaction
          ? editScope === 'FULL'
            ? 'Đã cập nhật phiếu thu chi'
            : 'Không có thay đổi nào được phép'
          : 'Đã tạo phiếu thu chi',
      );
      queryClient.invalidateQueries({ queryKey: ['finance', 'transactions'] });
      onSaved?.(savedTransaction);
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message ?? 'Không thể lưu phiếu thu chi');
    },
  });

  const hasPaymentAccount = Boolean(form.paymentAccountId?.trim());
  const canSubmit = transaction
    ? editScope === 'FULL'
      ? Number(form.amount) > 0 &&
        form.description.trim().length > 0 &&
        hasPaymentAccount &&
        (form.manualReferenceKind === 'NONE' || Boolean(form.refNumber?.trim()))
      : false
    : Number(form.amount) > 0 &&
      form.description.trim().length > 0 &&
      hasPaymentAccount &&
      (form.manualReferenceKind === 'NONE' || Boolean(form.refNumber?.trim()));

  const title = isCreate
    ? getTypeLabel(form.type)
    : isEdit
      ? `Sửa ${getTypeLabel(form.type).toLowerCase()}`
      : getTypeLabel(form.type);
  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      const receiptCode = transaction?.voucherNumber || '—';
      const printedDate = formatDateDdMmYyyy(form.date);
      const targetName = form.payerName || '—';
      const invoiceTypeLabel = getTypeLabel(form.type);
      const isIncome = form.type === 'INCOME';

      const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtml(invoiceTypeLabel)} ${escapeHtml(receiptCode)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 10px; color: #111; width: 80mm; margin: 0 auto; padding: 8px; }
    h1 { font-size: 14px; font-weight: 700; margin-bottom: 6px; text-transform: uppercase; text-align: center; }
    .meta { font-size: 10px; color: #444; margin-bottom: 2px; text-align: center; }
    .divider { border-bottom: 1px dashed #ccc; margin: 8px 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 11px; }
    .row-bold { font-weight: 700; font-size: 12px; margin-top: 8px; border-top: 1px dashed #ccc; padding-top: 6px; }
    .notes { margin-top: 6px; font-size: 10px; padding: 6px; background: #f9f9f9; border: 1px solid #eee; border-radius: 4px; }
    .footer { margin-top: 24px; font-size: 9px; color: #999; text-align: center; border-top: 1px dashed #eee; padding-top: 8px; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr; text-align: center; margin-top: 16px; margin-bottom: 40px; }
    .amount-text { font-size: 16px; font-weight: 800; text-align:right; margin-top:2px; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(invoiceTypeLabel)}</h1>
  <div class="meta">Mã phiếu: <strong>${escapeHtml(receiptCode)}</strong></div>
  <div class="meta">Ngày: ${escapeHtml(printedDate)}</div>
  
  <div class="divider"></div>
  
  <div class="row">
    <span>Chi nhánh:</span>
    <strong>${escapeHtml(currentBranch?.name || 'Hệ thống')}</strong>
  </div>
  <div class="row">
    <span>Đối tượng:</span>
    <strong>${escapeHtml(targetName)}</strong>
  </div>
  <div class="row">
    <span>Danh mục:</span>
    <span>${escapeHtml(form.category || '—')}</span>
  </div>
  <div class="row">
    <span>Thanh toán bằng:</span>
    <span>${escapeHtml(form.paymentAccountLabel || form.paymentMethod || '—')}</span>
  </div>
  
  <div class="notes">
    <strong>Nội dung:</strong><br/>
    ${escapeHtml(form.description || '—')}
  </div>
  
  <div class="row row-bold">
    <span>Số tiền (${isIncome ? 'Thu' : 'Chi'}):</span>
    <span>${escapeHtml(amountDisplay)} đ</span>
  </div>
  <div class="amount-text">${escapeHtml(amountDisplay)} đ</div>
  
  <div class="signatures">
    <div>
      <div style="font-weight: bold; margin-bottom: 2px;">Người nộp/nhận</div>
      <div style="font-size: 9px; color: #666;">(Ký, ghi rõ họ tên)</div>
    </div>
    <div>
      <div style="font-weight: bold; margin-bottom: 2px;">Thủ quỹ</div>
      <div style="font-size: 9px; color: #666;">(Ký, ghi rõ họ tên)</div>
    </div>
  </div>
  
  <div class="footer">In lúc ${escapeHtml(formatNowDdMmYyyyHm())}</div>
</body>
</html>`;

      const win = window.open('', '_blank', 'width=400,height=600');
      if (!win) {
        toast.error('Trình duyệt chặn popup. Vui lòng cho phép popup để in.');
        return;
      }

      win.document.write(html);
      win.document.close();
      win.onload = () => {
        win.focus();
        win.print();
      };
    }
  };

  const branchLabel = currentBranch?.name ?? transaction?.branchName ?? 'Toàn hệ thống';

  return (
    <AppDialog
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidth="3xl"
      contentClassName="max-w-4xl"
      icon={
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${theme.icon}`}>
          <ReceiptText size={17} />
        </div>
      }
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span>{title}</span>
          {headerCode ? (
            <a
              href={buildFinanceVoucherHref(headerCode)}
              onClick={(e) => e.preventDefault()}
              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${theme.badge}`}
            >
              {headerCode}
            </a>
          ) : null}
          <span className="border-border bg-background-base text-foreground-secondary rounded-md border px-2 py-0.5 text-[11px] font-medium">
            {branchLabel}
          </span>
        </div>
      }
      footer={
        <>
          {transaction?.canDelete && onDeleteRequest ? (
            <button
              type="button"
              onClick={onDeleteRequest}
              className={cn(uiButtonDangerClass, 'mr-auto')}
            >
              <Trash2 size={14} />
              Xóa
            </button>
          ) : null}

          <button type="button" onClick={handlePrint} className={uiButtonSecondaryClass}>
            <Printer size={14} />
            In phiếu
          </button>

          {isView && transaction && transaction.editScope === 'FULL' && onEditRequest ? (
            <button type="button" onClick={onEditRequest} className={uiButtonSecondaryClass}>
              Chỉnh sửa
            </button>
          ) : null}

          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Đóng
          </button>

          {!isView ? (
            <button
              type="button"
              disabled={!canSubmit || saveTransaction.isPending}
              onClick={() => saveTransaction.mutate()}
              className={cn(uiButtonPrimaryClass, theme.primaryButton)}
            >
              {saveTransaction.isPending ? 'Đang lưu...' : isCreate ? 'Lưu phiếu' : 'Cập nhật'}
            </button>
          ) : null}
        </>
      }
    >
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_290px]">
        <div className="min-w-0 space-y-3.5">
          <div ref={customerPanelRef} className="space-y-1.5">
            <FormField label="Người nộp/nhận">
              <input
                value={form.payerName ?? ''}
                disabled={!canEditCore}
                onChange={(event) => {
                  const value = event.target.value;
                  setForm((current) => ({ ...current, payerName: value, payerId: undefined }));
                  setCustomerSearch(value);
                }}
                className={inputClass}
                placeholder="Tên khách hàng hoặc đối tác"
              />
            </FormField>
            {canEditCore && deferredCustomerSearch.trim().length >= 2 && customers.length > 0 ? (
              <div className="border-border bg-background-base rounded-xl border p-1.5 shadow-sm">
                {customers.map((customer: Customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => {
                      setForm((current) => ({
                        ...current,
                        payerName: customer.fullName,
                        payerId: customer.id,
                      }));
                      setCustomerSearch('');
                    }}
                    className="text-foreground-base hover:bg-background-tertiary flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors"
                  >
                    <span className="font-medium">{customer.fullName}</span>
                    <span className="text-foreground-muted text-xs">{customer.phone}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <FormGrid cols={2}>
            <FormField label="Số tiền" required>
              <input
                type="text"
                inputMode="numeric"
                value={amountDisplay}
                disabled={!canEditCore}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    amount: parseCurrencyInput(event.target.value),
                  }))
                }
                className={cn(
                  inputClass,
                  'h-10 text-right text-lg font-bold tabular-nums',
                  theme.accentText,
                )}
                placeholder="0"
              />
            </FormField>

            <FormField label="Hình thức thanh toán" required>
              <select
                value={form.paymentAccountId ?? ''}
                disabled={!canEditCore}
                onChange={(event) => {
                  const selectedMethod = paymentMethods.find(
                    (method) => method.id === event.target.value,
                  );
                  setForm((current) => ({
                    ...current,
                    paymentMethod: selectedMethod?.type ?? current.paymentMethod,
                    paymentAccountId: event.target.value || undefined,
                    paymentAccountLabel: selectedMethod?.name ?? undefined,
                  }));
                }}
                className={cn(selectClass, 'h-10')}
              >
                <option value="">Chọn phương thức thanh toán</option>
                {paymentMethods.map((method: PaymentMethod) => (
                  <option key={method.id} value={method.id}>
                    {method.name}
                  </option>
                ))}
              </select>
              {paymentMethods.length === 0 ? (
                <p className="text-[11.5px] text-amber-600 dark:text-amber-400">
                  Không có phương thức thanh toán nào đang hiện cho chi nhánh hoặc số tiền hiện tại.
                </p>
              ) : null}
            </FormField>
          </FormGrid>

          <FormGrid cols={2}>
            <FormField label="Ngày giao dịch">
              <input
                type="date"
                value={form.date ?? ''}
                disabled={!canEditCore}
                onChange={(event) =>
                  setForm((current) => ({ ...current, date: event.target.value || undefined }))
                }
                className={inputClass}
              />
            </FormField>

            <div className="relative" ref={categoryPanelRef}>
              <FormField label="Danh mục">
                <input
                  value={form.category ?? ''}
                  disabled={!canEditCore}
                  onChange={(event) => {
                    setForm((current) => ({
                      ...current,
                      category: event.target.value || undefined,
                    }));
                    setIsCategoryFocused(true);
                  }}
                  onFocus={() => setIsCategoryFocused(true)}
                  className={inputClass}
                  placeholder="Bán hàng, nhập hàng, vận hành..."
                />
              </FormField>
              {isCategoryFocused && canEditCore && (
                <div className="border-border bg-background-secondary absolute top-full z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border p-1.5 shadow-lg">
                  {filteredCategories.length > 0
                    ? filteredCategories.map((cat: CashbookCategory) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setForm((current) => ({ ...current, category: cat.name }));
                            setIsCategoryFocused(false);
                          }}
                          className="text-foreground-base hover:bg-background-tertiary flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors"
                        >
                          <span>{cat.name}</span>
                        </button>
                      ))
                    : !showQuickAdd && (
                        <p className="text-foreground-muted px-3 py-2 text-[13px]">
                          Không tìm thấy danh mục
                        </p>
                      )}

                  {showQuickAdd && (
                    <button
                      type="button"
                      onClick={() => {
                        if (form.category) {
                          createCategoryMutation.mutate(form.category);
                        }
                      }}
                      disabled={createCategoryMutation.isPending}
                      className="border-border hover:bg-background-tertiary mt-1 flex w-full items-center gap-2 rounded-lg border-t px-3 py-2 text-left text-[13px] font-medium text-sky-600 transition-colors disabled:opacity-50 dark:text-sky-400"
                    >
                      <span className="bg-sky-500/12 flex h-5 w-5 items-center justify-center rounded-md font-bold">
                        +
                      </span>
                      {createCategoryMutation.isPending
                        ? 'Đang thêm...'
                        : `Thêm mới "${form.category}"`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </FormGrid>

          <FormField label="Mô tả" required>
            <input
              value={form.description}
              disabled={!canEditCore}
              onChange={(event) =>
                setForm((current) => ({ ...current, description: event.target.value }))
              }
              className={inputClass}
              placeholder="Nội dung thu chi"
            />
          </FormField>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-foreground-secondary text-[12.5px] font-semibold">
                Ảnh hóa đơn
              </span>
              <button
                type="button"
                disabled={isUploading || !canEditCore}
                onClick={() => fileInputRef.current?.click()}
                className={cn(uiButtonSecondaryClass, 'h-7 px-2.5 text-xs')}
              >
                <Paperclip size={12} />
                {isUploading ? 'Đang tải...' : 'Chọn file'}
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) {
                  uploadMutation.mutate(files);
                }
              }}
            />
            {form.attachmentUrl ? (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {form.attachmentUrl
                  .split(',')
                  .filter(Boolean)
                  .map((url, index) => (
                    <div
                      key={index}
                      className="border-border bg-background-base relative rounded-lg border p-1"
                    >
                      <Image
                        src={
                          url.startsWith('http')
                            ? url
                            : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}${url}`
                        }
                        alt="Hóa đơn"
                        className="h-16 w-16 rounded-md object-cover"
                        width={400}
                        height={400}
                        unoptimized
                      />
                      {canEditCore ? (
                        <button
                          type="button"
                          onClick={() => {
                            setForm((current) => {
                              const newUrls = current.attachmentUrl!.split(',').filter(Boolean);
                              newUrls.splice(index, 1);
                              return {
                                ...current,
                                attachmentUrl: newUrls.length > 0 ? newUrls.join(',') : null,
                              };
                            });
                          }}
                          className="border-border bg-background-secondary text-foreground-muted shadow-xs absolute -right-1.5 -top-1.5 rounded-full border p-0.5 hover:text-rose-600"
                        >
                          <X size={11} />
                        </button>
                      ) : null}
                    </div>
                  ))}
              </div>
            ) : (
              <div className="border-border bg-background-base text-foreground-muted rounded-lg border border-dashed px-3 py-2.5 text-center text-[12.5px]">
                Kéo thả ảnh hoặc dán (Ctrl+V) vào đây
              </div>
            )}
          </div>
        </div>

        <aside className="border-border min-w-0 space-y-3 border-t pt-3.5 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <div className={`rounded-xl border p-3.5 ${theme.accentCard}`}>
            <p className="text-foreground-base text-[13px] font-semibold">Liên kết</p>
            <div className="mt-2.5 space-y-2.5 text-[13px]">
              {canEditReference ? (
                <>
                  <FormField label="Loại liên kết">
                    <select
                      value={form.manualReferenceKind}
                      disabled={!canEditReference}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          manualReferenceKind: event.target.value as ManualReferenceKind,
                          refId: undefined,
                          refNumber: event.target.value === 'NONE' ? undefined : current.refNumber,
                        }))
                      }
                      className={selectClass}
                    >
                      <option value="NONE">Không gán</option>
                      <option value="ORDER">Gắn mã đơn hàng</option>
                      <option value="STOCK_RECEIPT">Gắn mã phiếu nhập</option>
                    </select>
                  </FormField>
                  <FormField label="Mã đơn / phiếu">
                    <input
                      value={form.refNumber ?? ''}
                      disabled={!canEditReference || form.manualReferenceKind === 'NONE'}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          refId: undefined,
                          refNumber: event.target.value || undefined,
                        }))
                      }
                      className={inputClass}
                      placeholder={
                        form.manualReferenceKind === 'ORDER'
                          ? 'VD: DH260408001'
                          : form.manualReferenceKind === 'STOCK_RECEIPT'
                            ? 'VD: PN2604003'
                            : 'Chọn loại liên kết'
                      }
                    />
                  </FormField>
                  {form.paymentMethod === 'BANK' && (
                    <FormField label="Mã tham chiếu CK">
                      <input
                        value={form.notes ?? ''}
                        disabled={!canEditCore}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            notes: event.target.value || undefined,
                          }))
                        }
                        className={inputClass}
                        placeholder="VD: FT26040xxxxxx..."
                      />
                    </FormField>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted shrink-0">Loại</span>
                    <span className={`truncate text-right font-medium ${theme.accentText}`}>
                      {linkedEntity?.description ??
                        getManualReferenceLabel(
                          parseManualReferenceKind(transaction?.tags, transaction?.refType),
                        )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted shrink-0">Mã đơn</span>
                    {linkedEntity?.href && (transaction?.refNumber || transaction?.refId) ? (
                      <Link
                        href={linkedEntity.href}
                        className={`truncate text-right font-medium hover:underline ${theme.accentStrong}`}
                      >
                        {transaction?.refNumber || transaction?.refId}
                      </Link>
                    ) : (
                      <span className="text-foreground-base truncate text-right font-medium">
                        {transaction?.refNumber || transaction?.refId || '-'}
                      </span>
                    )}
                  </div>
                  {transaction?.notes && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-foreground-muted shrink-0">Tham chiếu CK</span>
                      <span className="text-foreground-base truncate text-right font-medium">
                        {transaction.notes}
                      </span>
                    </div>
                  )}
                  {transaction?.paymentAccountLabel && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-foreground-muted shrink-0">Tài khoản nhận</span>
                      <span className="text-foreground-base truncate text-right font-medium">
                        {transaction.paymentAccountLabel}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="border-border bg-background-base rounded-xl border p-3.5">
            <p className="text-foreground-base text-[13px] font-semibold">Thông tin hệ thống</p>
            <div className="mt-2.5 space-y-2 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground-muted shrink-0">Nguồn</span>
                <span className="text-foreground-base truncate text-right font-medium">
                  {transaction?.source || 'MANUAL'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground-muted shrink-0">Người tạo</span>
                <span className="text-foreground-base truncate text-right">
                  {transaction?.createdBy?.name || 'Hệ thống'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground-muted shrink-0">Ngày tạo</span>
                <span className="text-foreground-base truncate text-right tabular-nums">
                  {formatDateTime(transaction?.createdAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground-muted shrink-0">Cập nhật</span>
                <span className="text-foreground-base truncate text-right tabular-nums">
                  {formatDateTime(transaction?.updatedAt)}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </AppDialog>
  );
}
