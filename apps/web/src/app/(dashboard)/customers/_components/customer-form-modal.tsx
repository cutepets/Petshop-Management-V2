'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  AlignLeft,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Mail,
  MapPin,
  Phone,
  Plus,
  Receipt,
  ToggleLeft,
  ToggleRight,
  User,
  Users,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi } from '@/lib/api/customer.api';
import { api } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import type { Customer } from '@petshop/shared';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

const customerSchema = z.object({
  fullName: z.string().min(1, 'Vui lòng nhập tên khách hàng'),
  phone: z.string().min(1, 'Vui lòng nhập số điện thoại'),
  email: z.string().email('Email không hợp lệ').optional().or(z.literal('')),
  dateOfBirth: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
  tier: z.string().optional(),
  groupId: z.string().optional(),
  taxCode: z.string().optional(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
  companyName: z.string().optional(),
  companyAddress: z.string().optional(),
  representativeName: z.string().optional(),
  representativePhone: z.string().optional(),
  bankAccount: z.string().optional(),
  bankName: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Customer | null;
}

interface CustomerGroupOption {
  id: string;
  name: string;
  isDefault?: boolean;
}

export function CustomerFormModal({ isOpen, onClose, initialData }: Props) {
  const queryClient = useQueryClient();
  const isEditing = !!initialData;
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customerIsRepresentative, setCustomerIsRepresentative] = useState(true);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      email: '',
      dateOfBirth: '',
      address: '',
      notes: '',
      tier: 'BRONZE',
      taxCode: '',
      description: '',
      isActive: true,
      companyName: '',
      bankAccount: '',
      bankName: '',
      groupId: '',
      companyAddress: '',
      representativeName: '',
      representativePhone: '',
    },
  });

  const { data: customerGroups = [] } = useQuery({
    queryKey: ['settings', 'customer-groups'],
    queryFn: async () => {
      const res = await api.get('/customer-groups');
      return (res.data.data ?? []) as CustomerGroupOption[];
    },
    enabled: isOpen,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        fullName: initialData?.fullName || '',
        phone: initialData?.phone || '',
        email: initialData?.email || '',
        dateOfBirth: initialData?.dateOfBirth
          ? new Date(initialData.dateOfBirth as any).toISOString().slice(0, 10)
          : '',
        address: initialData?.address || '',
        notes: initialData?.notes || '',
        tier: initialData?.tier || 'BRONZE',
        groupId: initialData?.groupId || '',
        taxCode: (initialData as any)?.taxCode || '',
        description: (initialData as any)?.description || '',
        isActive: (initialData as any)?.isActive ?? true,
        companyName: (initialData as any)?.companyName || '',
        companyAddress: (initialData as any)?.companyAddress || '',
        representativeName: (initialData as any)?.representativeName || '',
        representativePhone: (initialData as any)?.representativePhone || '',
        bankAccount: (initialData as any)?.bankAccount || '',
        bankName: (initialData as any)?.bankName || '',
      });
      const representativeName = (initialData as any)?.representativeName || '';
      const representativePhone = (initialData as any)?.representativePhone || '';
      setCustomerIsRepresentative(
        !representativeName ||
          (representativeName === (initialData?.fullName || '') &&
            representativePhone === (initialData?.phone || '')),
      );
      setShowAdvanced(false);
    }
  }, [isOpen, initialData, reset]);

  const currentGroupId = watch('groupId');
  useEffect(() => {
    if (isOpen && !isEditing && customerGroups.length > 0) {
      if (!currentGroupId) {
        const defaultGroup =
          customerGroups.find((g) => g.isDefault || g.name === 'Khách lẻ') || customerGroups[0];
        if (defaultGroup) {
          setValue('groupId', defaultGroup.id);
        }
      }
    }
  }, [isOpen, isEditing, customerGroups, setValue, currentGroupId]);

  const createMutation = useMutation({
    mutationFn: customerApi.createCustomer,
    onSuccess: () => {
      toast.success('Thêm khách hàng thành công');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      onClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Có lỗi xảy ra khi tạo khách hàng');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: CustomerFormValues) => customerApi.updateCustomer(initialData!.id, data),
    onSuccess: () => {
      toast.success('Cập nhật khách hàng thành công');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      if (initialData?.id) {
        queryClient.invalidateQueries({ queryKey: ['customer', initialData.id] });
      }
      onClose();
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Có lỗi xảy ra khi cập nhật');
    },
  });

  const onSubmit = (data: CustomerFormValues) => {
    const payload = customerIsRepresentative
      ? {
          ...data,
          representativeName: data.fullName,
          representativePhone: data.phone,
        }
      : data;

    if (isEditing) {
      updateMutation.mutate(payload);
    } else {
      createMutation.mutate(payload);
    }
  };

  const isBusy = isSubmitting || createMutation.isPending || updateMutation.isPending;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isEditing ? 'Cập nhật khách hàng' : 'Thêm khách hàng mới'}
      description="Điền thông tin liên hệ và phân nhóm khách hàng."
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <User size={18} />
        </div>
      }
      maxWidth="2xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Huỷ bỏ
          </button>
          <button
            type="submit"
            form="customer-form"
            disabled={isBusy}
            className={uiButtonPrimaryClass}
          >
            {isBusy ? (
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
      <form id="customer-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormGrid cols={2}>
          <FormField
            label="Họ và tên"
            required
            error={errors.fullName?.message}
            className="md:col-span-2"
          >
            <div className="relative">
              <User
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                {...register('fullName')}
                placeholder="Vd: Nguyễn Văn A"
                className={cn(
                  uiInputClass,
                  'pl-9',
                  errors.fullName && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
                )}
              />
            </div>
          </FormField>

          <FormField label="Số điện thoại" required error={errors.phone?.message}>
            <div className="relative">
              <Phone
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                {...register('phone')}
                placeholder="0987654321"
                className={cn(
                  uiInputClass,
                  'pl-9 tabular-nums',
                  errors.phone && 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20',
                )}
              />
            </div>
          </FormField>

          <FormField label="Email" error={errors.email?.message}>
            <div className="relative">
              <Mail
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                {...register('email')}
                placeholder="example@mail.com"
                className={cn(uiInputClass, 'pl-9')}
              />
            </div>
          </FormField>

          <FormField label="Ngày sinh">
            <div className="relative">
              <Calendar
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                type="date"
                {...register('dateOfBirth')}
                className={cn(uiInputClass, 'pl-9')}
              />
            </div>
          </FormField>

          <FormField label="Nhóm khách hàng">
            <div className="relative">
              <Users
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <select {...register('groupId')} className={cn(uiSelectClass, 'pl-9')}>
                <option value="">-- Chọn nhóm --</option>
                {customerGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.isDefault ? ' (mặc định)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </FormField>

          <FormField label="Địa chỉ" className="md:col-span-2">
            <div className="relative">
              <MapPin
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                {...register('address')}
                placeholder="Số nhà, đường, phường..."
                className={cn(uiInputClass, 'pl-9')}
              />
            </div>
          </FormField>

          <FormField label="Ghi chú" className="md:col-span-2">
            <div className="relative">
              <AlignLeft
                size={15}
                className="text-foreground-muted pointer-events-none absolute left-3 top-2.5"
              />
              <textarea
                {...register('notes')}
                placeholder="Ghi chú sở thích, đặc điểm..."
                rows={2}
                className={cn(uiTextareaClass, 'resize-none pl-9')}
              />
            </div>
          </FormField>
        </FormGrid>

        {/* Advanced section */}
        <div className="border-border bg-background-base rounded-xl border">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-foreground-base hover:bg-background-tertiary/50 flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[13px] font-semibold transition-colors"
          >
            <span className="text-primary-600 dark:text-primary-400 flex items-center gap-2">
              <FileText size={15} />
              Thông tin nâng cao (MST, công ty, ngân hàng)
            </span>
            {showAdvanced ? (
              <ChevronUp size={15} className="text-foreground-muted" />
            ) : (
              <ChevronDown size={15} className="text-foreground-muted" />
            )}
          </button>

          {showAdvanced ? (
            <div className="border-border border-t p-3.5">
              <FormGrid cols={2}>
                <FormField label="Mô tả nội bộ" className="md:col-span-2">
                  <textarea
                    {...register('description')}
                    placeholder="Ghi chú nội bộ về khách hàng..."
                    rows={2}
                    className={cn(uiTextareaClass, 'resize-none')}
                  />
                </FormField>

                <FormField label="Mã số thuế">
                  <div className="relative">
                    <Receipt
                      size={15}
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      {...register('taxCode')}
                      placeholder="0123456789"
                      className={cn(uiInputClass, 'pl-9 tabular-nums')}
                    />
                  </div>
                </FormField>

                <FormField label="Tên công ty">
                  <div className="relative">
                    <Building2
                      size={15}
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      {...register('companyName')}
                      placeholder="Công ty ..."
                      className={cn(uiInputClass, 'pl-9')}
                    />
                  </div>
                </FormField>

                <FormField label="Địa chỉ công ty" className="md:col-span-2">
                  <div className="relative">
                    <MapPin
                      size={15}
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      {...register('companyAddress')}
                      placeholder="Số nhà, đường, phường..."
                      className={cn(uiInputClass, 'pl-9')}
                    />
                  </div>
                </FormField>

                <div className="border-border bg-background-secondary flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 md:col-span-2">
                  <span className="text-foreground-base text-[13px] font-medium">
                    Khách là người đại diện
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomerIsRepresentative((value) => !value)}
                    className="text-primary-600 hover:text-primary-700 dark:text-primary-400 inline-flex items-center transition-colors"
                    aria-pressed={customerIsRepresentative}
                    aria-label="Khách là người đại diện"
                  >
                    {customerIsRepresentative ? (
                      <ToggleRight size={28} />
                    ) : (
                      <ToggleLeft size={28} className="text-foreground-muted" />
                    )}
                  </button>
                </div>

                {!customerIsRepresentative ? (
                  <>
                    <FormField label="Người đại diện">
                      <div className="relative">
                        <User
                          size={15}
                          className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                        />
                        <input
                          {...register('representativeName')}
                          placeholder="Họ và tên..."
                          className={cn(uiInputClass, 'pl-9')}
                        />
                      </div>
                    </FormField>

                    <FormField label="SĐT người đại diện">
                      <div className="relative">
                        <Phone
                          size={15}
                          className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                        />
                        <input
                          {...register('representativePhone')}
                          placeholder="Số điện thoại..."
                          className={cn(uiInputClass, 'pl-9 tabular-nums')}
                        />
                      </div>
                    </FormField>
                  </>
                ) : null}

                <FormField label="Số tài khoản">
                  <div className="relative">
                    <CreditCard
                      size={15}
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      {...register('bankAccount')}
                      placeholder="1234 5678 9012"
                      className={cn(uiInputClass, 'pl-9 tabular-nums')}
                    />
                  </div>
                </FormField>

                <FormField label="Ngân hàng">
                  <div className="relative">
                    <Building2
                      size={15}
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      {...register('bankName')}
                      placeholder="Ngân hàng"
                      className={cn(uiInputClass, 'pl-9')}
                    />
                  </div>
                </FormField>
              </FormGrid>
            </div>
          ) : null}
        </div>
      </form>
    </AppDialog>
  );
}
