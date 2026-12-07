'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Mail,
  MapPin,
  Phone,
  Receipt,
  ToggleLeft,
  ToggleRight,
  User,
  UserPlus,
} from 'lucide-react';
import { api } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: any;
  onSaved: (customer: any) => void;
}

export function AddCustomerModal({ isOpen, onClose, initialData, onSaved }: AddCustomerModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customerIsRepresentative, setCustomerIsRepresentative] = useState(true);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    address: '',
    taxCode: '',
    companyName: '',
    companyAddress: '',
    representativeName: '',
    representativePhone: '',
  });

  useEffect(() => {
    if (!isOpen) return;

    if (initialData) {
      setForm({
        fullName: initialData.fullName || '',
        phone: initialData.phone || '',
        email: initialData.email || '',
        address: initialData.address || '',
        taxCode: initialData.taxCode || '',
        companyName: initialData.companyName || '',
        companyAddress: initialData.companyAddress || '',
        representativeName: initialData.representativeName || '',
        representativePhone: initialData.representativePhone || '',
      });
      setCustomerIsRepresentative(
        !initialData.representativeName ||
          (initialData.representativeName === (initialData.fullName || '') &&
            (initialData.representativePhone || '') === (initialData.phone || '')),
      );
    } else {
      setForm({
        fullName: '',
        phone: '',
        email: '',
        address: '',
        taxCode: '',
        companyName: '',
        companyAddress: '',
        representativeName: '',
        representativePhone: '',
      });
      setCustomerIsRepresentative(true);
    }

    setError('');
    setShowAdvanced(false);
  }, [isOpen, initialData]);

  const handleSave = async () => {
    if (!form.fullName || !form.phone) {
      const message = 'Vui lòng nhập tên và số điện thoại';
      setError(message);
      toast.error(message);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const payload = customerIsRepresentative
        ? {
            ...form,
            representativeName: form.fullName,
            representativePhone: form.phone,
          }
        : form;

      if (initialData?.id) {
        const res = await api.put(`/customers/${initialData.id}`, payload);
        toast.success('Cập nhật khách hàng thành công');
        onSaved(res.data.data ?? res.data);
      } else {
        const res = await api.post('/customers', { ...payload, isActive: true });
        toast.success('Thêm khách hàng thành công');
        onSaved(res.data.data ?? res.data);
      }
    } catch (e: any) {
      const message = e.response?.data?.message || 'Có lỗi xảy ra khi lưu khách hàng';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={initialData?.id ? 'Cập nhật khách hàng' : 'Thêm khách hàng nhanh'}
      description={
        initialData?.id
          ? 'Chỉnh sửa nhanh thông tin khách hàng ngay trên đơn hàng'
          : 'Tạo khách hàng mới và gán trực tiếp vào đơn hàng'
      }
      icon={
        <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
          <UserPlus size={18} />
        </div>
      }
      maxWidth="2xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className={uiButtonPrimaryClass}
          >
            <UserPlus size={15} />
            {loading ? 'Đang lưu...' : 'Lưu & chọn'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] font-medium text-rose-600 dark:text-rose-400">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <FormGrid cols={2}>
          <FormField label="Họ và tên" required className="md:col-span-2">
            <div className="relative">
              <User
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                size={15}
              />
              <input
                className={cn(uiInputClass, 'pl-9')}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Ví dụ: Nguyễn Văn A"
                autoFocus
              />
            </div>
          </FormField>

          <FormField label="Số điện thoại" required>
            <div className="relative">
              <Phone
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                size={15}
              />
              <input
                className={cn(uiInputClass, 'pl-9 tabular-nums')}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="09xxxxxxxx"
              />
            </div>
          </FormField>

          <FormField label="Email">
            <div className="relative">
              <Mail
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                size={15}
              />
              <input
                type="email"
                className={cn(uiInputClass, 'pl-9')}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="example@mail.com"
              />
            </div>
          </FormField>

          <FormField label="Địa chỉ" className="md:col-span-2">
            <div className="relative">
              <MapPin
                className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                size={15}
              />
              <input
                className={cn(uiInputClass, 'pl-9')}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số nhà, đường, phường..."
              />
            </div>
          </FormField>
        </FormGrid>

        <div className="border-border bg-background-base rounded-xl border">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="hover:bg-background-tertiary/50 flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors"
          >
            <div>
              <div className="text-foreground-base text-[13px] font-semibold">
                Thông tin nâng cao
              </div>
              <div className="text-foreground-muted text-[11.5px]">
                Công ty, MST và thông tin xuất hóa đơn
              </div>
            </div>
            <span className="border-border bg-background-secondary text-foreground-muted inline-flex h-7 w-7 items-center justify-center rounded-lg border">
              {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {showAdvanced ? (
            <div className="border-border border-t p-3.5">
              <FormGrid cols={2}>
                <FormField label="Mã số thuế">
                  <div className="relative">
                    <Receipt
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                      size={15}
                    />
                    <input
                      className={cn(uiInputClass, 'pl-9 tabular-nums')}
                      value={form.taxCode}
                      onChange={(e) => setForm({ ...form, taxCode: e.target.value })}
                      placeholder="MST"
                    />
                  </div>
                </FormField>

                <FormField label="Tên công ty">
                  <div className="relative">
                    <Building2
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                      size={15}
                    />
                    <input
                      className={cn(uiInputClass, 'pl-9')}
                      value={form.companyName}
                      onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                      placeholder="Tên công ty"
                    />
                  </div>
                </FormField>

                <FormField label="Địa chỉ công ty" className="md:col-span-2">
                  <div className="relative">
                    <MapPin
                      className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                      size={15}
                    />
                    <input
                      className={cn(uiInputClass, 'pl-9')}
                      value={form.companyAddress}
                      onChange={(e) => setForm({ ...form, companyAddress: e.target.value })}
                      placeholder="Địa chỉ công ty"
                    />
                  </div>
                </FormField>

                <div className="border-border bg-background-secondary flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 md:col-span-2">
                  <div>
                    <div className="text-foreground-base text-[13px] font-medium">
                      Khách là người đại diện
                    </div>
                    <div className="text-foreground-muted text-[11.5px]">
                      Dùng tên và SĐT khách hàng cho thông tin xuất hóa đơn.
                    </div>
                  </div>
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
                          className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                          size={15}
                        />
                        <input
                          className={cn(uiInputClass, 'pl-9')}
                          value={form.representativeName}
                          onChange={(e) => setForm({ ...form, representativeName: e.target.value })}
                          placeholder="Tên người đại diện"
                        />
                      </div>
                    </FormField>

                    <FormField label="SĐT người đại diện">
                      <div className="relative">
                        <Phone
                          className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                          size={15}
                        />
                        <input
                          className={cn(uiInputClass, 'pl-9 tabular-nums')}
                          value={form.representativePhone}
                          onChange={(e) =>
                            setForm({ ...form, representativePhone: e.target.value })
                          }
                          placeholder="SĐT người đại diện"
                        />
                      </div>
                    </FormField>
                  </>
                ) : null}
              </FormGrid>
            </div>
          ) : null}
        </div>
      </div>
    </AppDialog>
  );
}
