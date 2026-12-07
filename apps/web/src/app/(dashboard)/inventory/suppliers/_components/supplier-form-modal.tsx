'use client';
import Image from 'next/image';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  AlignLeft,
  Bell,
  Building2,
  CalendarRange,
  FileText,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { normalizeBranchCode, suggestBranchCodeFromName } from '@petshop/shared';
import { stockApi } from '@/lib/api/stock.api';
import { uploadApi } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

const supplierSchema = z.object({
  name: z.string().min(1, 'Vui lòng nhập tên nhà cung cấp'),
  code: z.string().min(2, 'ID NCC cần tối thiểu 2 ký tự').max(4, 'ID NCC tối đa 4 ký tự'),
  phone: z.string().optional(),
  email: z.string().email('Email không hợp lệ').optional().or(z.literal('')),
  address: z.string().optional(),
  notes: z.string().optional(),
  isActive: z.boolean(),
  monthTarget: z.string().optional(),
  yearTarget: z.string().optional(),
});

type SupplierFormValues = z.infer<typeof supplierSchema>;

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

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialData?: any | null;
}

const DOCUMENT_TYPES = ['Hợp đồng', 'Phiếu nhập', 'Báo giá', 'Biên bản', 'Hồ sơ pháp lý', 'Khác'];

const DEFAULT_DOCUMENT_DRAFT: DocumentDraft = {
  type: 'Hợp đồng',
  expiresAt: '',
  notes: '',
  remindBeforeDays: '30',
};

function parseOptionalNumber(value?: string) {
  const normalized = String(value ?? '').replace(/[^\d]/g, '');
  if (!normalized) return null;
  return Number(normalized);
}

function formatMoneyInput(value?: string | number | null) {
  const normalized = String(value ?? '').replace(/[^\d]/g, '');
  if (!normalized) return '';
  return Number(normalized).toLocaleString('vi-VN');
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

function formatDate(value?: string | null) {
  if (!value) return 'Chưa có';
  return new Date(value).toLocaleDateString('vi-VN');
}

export function SupplierFormModal({ isOpen, onClose, initialData }: Props) {
  const queryClient = useQueryClient();
  const isEditing = Boolean(initialData);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [documents, setDocuments] = useState<SupplierDocument[]>([]);
  const [documentDraft, setDocumentDraft] = useState<DocumentDraft>(DEFAULT_DOCUMENT_DRAFT);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [codeTouched, setCodeTouched] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: '',
      code: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      isActive: true,
      monthTarget: '',
      yearTarget: '',
    },
  });

  const monthTargetField = register('monthTarget');
  const yearTargetField = register('yearTarget');
  const codeField = register('code');
  const monthTargetValue = watch('monthTarget') ?? '';
  const yearTargetValue = watch('yearTarget') ?? '';
  const supplierNameValue = watch('name') ?? '';

  useEffect(() => {
    if (!isOpen) return;

    reset({
      name: initialData?.name || '',
      code: initialData?.code || '',
      phone: initialData?.phone || '',
      email: initialData?.email || '',
      address: initialData?.address || '',
      notes: initialData?.notes || '',
      isActive: initialData?.isActive ?? true,
      monthTarget: formatMoneyInput(initialData?.monthTarget),
      yearTarget: formatMoneyInput(initialData?.yearTarget),
    });

    setAvatarUrl(initialData?.avatar || null);
    setDocuments(
      Array.isArray(initialData?.documents)
        ? initialData.documents
            .map((document: any) => normalizeSupplierDocument(document))
            .filter(Boolean)
        : [],
    );
    setDocumentDraft(DEFAULT_DOCUMENT_DRAFT);
    setCodeTouched(Boolean(initialData?.code));
  }, [initialData, isOpen, reset]);

  useEffect(() => {
    if (!isOpen || codeTouched) return;

    setValue('code', supplierNameValue ? suggestBranchCodeFromName(supplierNameValue) : '', {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [codeTouched, isOpen, setValue, supplierNameValue]);

  const invalidateSupplierQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    queryClient.invalidateQueries({ queryKey: ['supplier-detail'] });
  };

  const createMutation = useMutation({
    mutationFn: stockApi.createSupplier,
    onSuccess: () => {
      toast.success('Thêm nhà cung cấp thành công');
      invalidateSupplierQueries();
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Có lỗi xảy ra khi tạo nhà cung cấp');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => stockApi.updateSupplier(initialData!.id, data),
    onSuccess: () => {
      toast.success('Cập nhật nhà cung cấp thành công');
      invalidateSupplierQueries();
      onClose();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Có lỗi xảy ra khi cập nhật');
    },
  });

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const uploadedUrl = await uploadApi.uploadImage(file, {
        scope: 'suppliers',
        ownerType: 'SUPPLIER',
        ownerId: initialData?.id || 'draft',
        fieldName: 'avatar',
        displayName: supplierNameValue || initialData?.name || 'supplier',
      });
      setAvatarUrl(uploadedUrl);
      toast.success('Đã tải avatar NCC');
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải avatar');
    } finally {
      setUploadingAvatar(false);
      event.target.value = '';
    }
  };

  const handleDocumentUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadingDocument(true);
    try {
      const uploaded = await uploadApi.uploadFile(file, {
        scope: 'supplier-documents',
        ownerType: 'SUPPLIER_DOCUMENT',
        ownerId: initialData?.id || 'draft',
        fieldName: 'documents',
        displayName:
          supplierNameValue || initialData?.name || documentDraft.type || 'supplier-document',
      });
      setDocuments((current) => [
        ...current,
        {
          name: uploaded.name || file.name,
          type: documentDraft.type,
          url: uploaded.url,
          uploadedAt: new Date().toISOString(),
          expiresAt: documentDraft.expiresAt || null,
          notes: documentDraft.notes.trim() || null,
          remindBeforeDays: parseOptionalNumber(documentDraft.remindBeforeDays),
        },
      ]);
      setDocumentDraft(DEFAULT_DOCUMENT_DRAFT);
      toast.success('Đã lưu tài liệu NCC');
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải tài liệu');
    } finally {
      setUploadingDocument(false);
      event.target.value = '';
    }
  };

  const handleRemoveDocument = (index: number) => {
    setDocuments((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const onSubmit = (data: SupplierFormValues) => {
    const payload = {
      ...data,
      code: normalizeBranchCode(data.code || suggestBranchCodeFromName(data.name)),
      avatar: avatarUrl || undefined,
      monthTarget: parseOptionalNumber(data.monthTarget),
      yearTarget: parseOptionalNumber(data.yearTarget),
      documents,
    };

    if (isEditing) {
      updateMutation.mutate(payload);
      return;
    }

    createMutation.mutate(payload);
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isEditing ? 'Cập nhật hồ sơ nhà cung cấp' : 'Thêm nhà cung cấp mới'}
      maxWidth="3xl"
      contentClassName="max-w-[1320px]"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy bỏ
          </button>
          <button
            type="submit"
            form="supplier-form"
            disabled={isSaving}
            className={uiButtonPrimaryClass}
          >
            {isSaving ? (
              'Đang lưu...'
            ) : (
              <>
                {!isEditing ? <Plus size={15} /> : null}
                {isEditing ? 'Lưu thay đổi' : 'Thêm mới'}
              </>
            )}
          </button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={handleSubmit(onSubmit)}>
        <div className="grid min-w-0 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <FormSection title="Avatar NCC">
              <div className="flex flex-col items-center gap-3.5">
                <div className="border-border bg-background-tertiary flex h-36 w-36 items-center justify-center overflow-hidden rounded-2xl border">
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt="Avatar NCC"
                      className="h-full w-full object-cover"
                      width={400}
                      height={400}
                      unoptimized
                    />
                  ) : (
                    <UserCircle2 size={64} className="text-foreground-muted" />
                  )}
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className={uiButtonSecondaryClass}
                  >
                    <Upload size={14} />
                    {uploadingAvatar ? 'Đang tải...' : 'Tải avatar'}
                  </button>
                  {avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className={uiButtonDangerClass}
                    >
                      <Trash2 size={14} />
                      Xóa ảnh
                    </button>
                  ) : null}
                </div>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                />
              </div>
            </FormSection>

            <FormSection title="Tài liệu NCC" icon={<FileText size={14} />}>
              <div className="space-y-3">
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

                <FormGrid cols={2}>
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
                </FormGrid>

                <FormField label="Ghi chú tài liệu">
                  <textarea
                    value={documentDraft.notes}
                    onChange={(event) =>
                      setDocumentDraft((current) => ({ ...current, notes: event.target.value }))
                    }
                    rows={2}
                    className={`${uiTextareaClass} resize-none`}
                  />
                </FormField>

                <div className="border-border bg-background-tertiary/40 flex justify-end rounded-xl border border-dashed px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => documentInputRef.current?.click()}
                    disabled={uploadingDocument}
                    className={uiButtonSecondaryClass}
                  >
                    <Upload size={14} />
                    {uploadingDocument ? 'Đang tải...' : 'Thêm file'}
                  </button>
                </div>

                <input
                  ref={documentInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={handleDocumentUpload}
                />
              </div>

              <div className="mt-3 space-y-2">
                {documents.length === 0 ? (
                  <p className="text-foreground-muted text-xs">Chưa có tài liệu NCC.</p>
                ) : (
                  documents.map((document, index) => (
                    <div
                      key={`${document.url}-${index}`}
                      className="border-border bg-background-tertiary/50 rounded-xl border px-3 py-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-foreground-base truncate text-[13px] font-medium">
                            {document.name}
                          </p>
                          <p className="text-foreground-muted mt-0.5 text-xs">
                            {document.type}
                            {document.expiresAt
                              ? ` • Hết hạn ${formatDate(document.expiresAt)}`
                              : ''}
                          </p>
                          {document.remindBeforeDays != null ? (
                            <p className="text-foreground-muted mt-0.5 text-xs">
                              Nhắc trước {document.remindBeforeDays} ngày
                            </p>
                          ) : null}
                          {document.notes ? (
                            <p className="text-foreground-muted mt-0.5 text-xs">{document.notes}</p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDocument(index)}
                          className="text-foreground-muted transition-colors hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </FormSection>
          </div>

          <FormSection title="Thông tin cơ bản" className="min-w-0">
            <FormGrid cols={2}>
              <FormField
                label="Tên nhà cung cấp"
                required
                error={errors.name?.message}
                className="md:col-span-2"
              >
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <Building2 size={16} />
                  </div>
                  <input
                    {...register('name')}
                    className={`${uiInputClass} pl-9 ${errors.name ? 'border-error focus:ring-error/20' : ''}`}
                  />
                </div>
              </FormField>

              <FormField
                label="ID NCC"
                required
                hint="Gợi ý từ tên NCC, có thể sửa trước khi lưu."
                error={errors.code?.message}
              >
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <Building2 size={16} />
                  </div>
                  <input
                    name={codeField.name}
                    ref={codeField.ref}
                    value={watch('code') ?? ''}
                    onBlur={codeField.onBlur}
                    onChange={(event) => {
                      setCodeTouched(true);
                      setValue('code', normalizeBranchCode(event.target.value), {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    maxLength={4}
                    className={`${uiInputClass} pl-9 uppercase ${errors.code ? 'border-error focus:ring-error/20' : ''}`}
                  />
                </div>
              </FormField>

              <FormField label="Số điện thoại">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <Phone size={16} />
                  </div>
                  <input {...register('phone')} className={`${uiInputClass} pl-9`} />
                </div>
              </FormField>

              <FormField label="Email" error={errors.email?.message}>
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <Mail size={16} />
                  </div>
                  <input {...register('email')} className={`${uiInputClass} pl-9`} />
                </div>
              </FormField>

              <FormField label="Trạng thái">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <ShieldCheck size={16} />
                  </div>
                  <select
                    {...register('isActive', {
                      setValueAs: (value) => value === 'true' || value === true,
                    })}
                    className={`${uiSelectClass} pl-9`}
                  >
                    <option value="true">Đang hoạt động</option>
                    <option value="false">Tạm ngưng</option>
                  </select>
                </div>
              </FormField>

              <FormField label="Địa chỉ" className="md:col-span-2">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <MapPin size={16} />
                  </div>
                  <input {...register('address')} className={`${uiInputClass} pl-9`} />
                </div>
              </FormField>

              <FormField label="Target tháng">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <CalendarRange size={16} />
                  </div>
                  <input
                    name={monthTargetField.name}
                    ref={monthTargetField.ref}
                    value={monthTargetValue}
                    onBlur={monthTargetField.onBlur}
                    onChange={(event) =>
                      setValue('monthTarget', formatMoneyInput(event.target.value), {
                        shouldDirty: true,
                      })
                    }
                    inputMode="numeric"
                    className={`${uiInputClass} pl-9 tabular-nums`}
                  />
                </div>
              </FormField>

              <FormField label="Target năm">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <CalendarRange size={16} />
                  </div>
                  <input
                    name={yearTargetField.name}
                    ref={yearTargetField.ref}
                    value={yearTargetValue}
                    onBlur={yearTargetField.onBlur}
                    onChange={(event) =>
                      setValue('yearTarget', formatMoneyInput(event.target.value), {
                        shouldDirty: true,
                      })
                    }
                    inputMode="numeric"
                    className={`${uiInputClass} pl-9 tabular-nums`}
                  />
                </div>
              </FormField>

              <FormField label="Ghi chú" className="md:col-span-2">
                <div className="relative">
                  <div className="text-foreground-muted pointer-events-none absolute left-3 top-2.5">
                    <AlignLeft size={16} />
                  </div>
                  <textarea
                    {...register('notes')}
                    rows={4}
                    className={`${uiTextareaClass} resize-none pl-9`}
                  />
                </div>
              </FormField>
            </FormGrid>
          </FormSection>
        </div>
      </form>
    </AppDialog>
  );
}
