'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import React, { useState, useEffect, useRef } from 'react';
import { Staff } from '@/lib/api/staff.api';
import {
  Camera,
  User,
  Phone,
  Shield,
  Briefcase,
  Plus,
  Upload,
  Edit2,
  Check,
  MapPin,
  ChevronDown,
} from 'lucide-react';
import { uploadApi } from '@/lib/api';
import { normalizeShiftTime } from './shift-time';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

const AvatarCropperModal = dynamic(
  () => import('./AvatarCropperModal').then((mod) => ({ default: mod.AvatarCropperModal })),
  { ssr: false },
);

const dataUrlToFile = async (dataUrl: string, fileName: string) => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || 'image/png' });
};

interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => Promise<void>;
  initialData?: Staff | null;
  roles: any[];
  branches: BranchOption[];
}

interface BranchOption {
  id: string;
  name: string;
  address?: string | null;
}

export function StaffFormModal({
  isOpen,
  onClose,
  onSave,
  initialData,
  roles,
  branches,
}: StaffFormModalProps) {
  const isEditing = !!initialData;

  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    phone: '',
    email: '',
    role: '',
    status: 'WORKING',

    gender: 'MALE',
    employmentType: 'FULL_TIME',
    identityCode: '',
    dob: '',
    emergencyContactTitle: '',
    emergencyContactPhone: '',

    branchId: '',
    authorizedBranchIds: [] as string[],
    joinDate: '',
    baseSalary: '',
    salaryBankName: '',
    salaryBankAccount: '',
    shiftStart: '08:00',
    shiftEnd: '17:00',
    spaCommissionRate: '',
  });

  const [avatarBase64, setAvatarBase64] = useState<string | null>(null);
  const [cropImageObj, setCropImageObj] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [roleDropdownOpen, setRoleDropdownOpen] = useState(false);
  const roleDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (roleDropdownRef.current && !roleDropdownRef.current.contains(e.target as Node)) {
        setRoleDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isEditing || !isOpen || branches.length === 0) return;

    const firstBranchId = branches[0].id;
    setFormData((prev) => {
      if (prev.branchId) return prev;
      return {
        ...prev,
        branchId: firstBranchId,
        authorizedBranchIds: prev.authorizedBranchIds.includes(firstBranchId)
          ? prev.authorizedBranchIds
          : [...prev.authorizedBranchIds, firstBranchId],
      };
    });
  }, [branches, isEditing, isOpen]);

  const handleFullNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    // Auto capitalize words
    const capitalized = rawVal.replace(/(?:^|\s)\S/g, function (a) {
      return a.toUpperCase();
    });

    setFormData((prev) => {
      const next = { ...prev, fullName: capitalized };
      if (!isEditing) {
        if (!capitalized) {
          next.username = '';
        } else {
          const normalized = capitalized
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/đ/g, 'd')
            .replace(/Đ/g, 'D')
            .toLowerCase()
            .trim();

          const words = normalized.split(/\s+/).filter(Boolean);
          if (words.length === 1) {
            next.username = words[0];
          } else if (words.length > 1) {
            const lastWord = words.pop();
            const initials = words.map((w) => w.charAt(0)).join('');
            next.username = initials + lastWord;
          }
        }
      }
      return next;
    });
  };

  useEffect(() => {
    if (initialData && isOpen) {
      setFormData({
        username: initialData.username,
        fullName: initialData.fullName,
        phone: initialData.phone || '',
        email: initialData.email || '',
        role: initialData.role?.id || (roles.length > 0 ? roles[0].id : ''),
        status: initialData.status || 'WORKING',

        gender: initialData.gender || 'MALE',
        employmentType: initialData.employmentType || 'FULL_TIME',
        identityCode: initialData.identityCode || '',
        dob: initialData.dob ? initialData.dob.substring(0, 10) : '',
        emergencyContactTitle: initialData.emergencyContactTitle || '',
        emergencyContactPhone: initialData.emergencyContactPhone || '',

        branchId: (initialData as any).branchId || initialData.branch?.id || '',
        authorizedBranchIds: initialData.authorizedBranches?.map((b) => b.id) || [],
        joinDate: initialData.joinDate ? initialData.joinDate.substring(0, 10) : '',
        baseSalary: initialData.baseSalary ? String(initialData.baseSalary) : '',
        salaryBankName: initialData.salaryBankName || '',
        salaryBankAccount: initialData.salaryBankAccount || '',
        shiftStart: normalizeShiftTime(initialData.shiftStart, '08:00'),
        shiftEnd: normalizeShiftTime(initialData.shiftEnd, '17:00'),
        spaCommissionRate: initialData.spaCommissionRate
          ? String(initialData.spaCommissionRate)
          : '',
      });
      setAvatarBase64(initialData.avatar || null);
      setError(null);
    } else if (isOpen) {
      setFormData({
        username: '',
        fullName: '',
        phone: '',
        email: '',
        role: roles.length > 0 ? roles[0].id : '',
        status: 'WORKING',

        gender: 'MALE',
        employmentType: 'FULL_TIME',
        identityCode: '',
        dob: '',
        emergencyContactTitle: '',
        emergencyContactPhone: '',

        branchId: '',
        authorizedBranchIds: [],
        joinDate: new Date().toISOString().substring(0, 10),
        baseSalary: '',
        salaryBankName: '',
        salaryBankAccount: '',
        shiftStart: '08:00',
        shiftEnd: '17:00',
        spaCommissionRate: '',
      });
      setAvatarBase64(null);
      setError(null);
    }
  }, [initialData, isOpen, roles]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const reader = new FileReader();
      reader.addEventListener('load', () => setCropImageObj(reader.result?.toString() || null));
      reader.readAsDataURL(e.target.files[0]);
    }
  };

  const toggleBranch = (branchId: string) => {
    setFormData((prev) => {
      const current = prev.authorizedBranchIds;
      const next = current.includes(branchId)
        ? current.filter((id) => id !== branchId)
        : [...current, branchId];
      return { ...prev, authorizedBranchIds: next };
    });
  };

  const selectPrimaryBranch = (branchId: string) => {
    setFormData((prev) => ({
      ...prev,
      branchId,
      authorizedBranchIds:
        branchId && !prev.authorizedBranchIds.includes(branchId)
          ? [...prev.authorizedBranchIds, branchId]
          : prev.authorizedBranchIds,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let avatarUrl = avatarBase64 || undefined;
      if (avatarBase64?.startsWith('data:')) {
        const avatarFile = await dataUrlToFile(
          avatarBase64,
          `${formData.username || initialData?.username || 'staff'}-avatar.png`,
        );
        avatarUrl = await uploadApi.uploadImage(avatarFile, {
          scope: 'staff',
          ownerType: 'STAFF',
          ownerId: initialData?.id || formData.username || 'draft',
          fieldName: 'avatar',
          displayName: formData.fullName || formData.username || initialData?.fullName || 'staff',
        });
      }

      const payload: any = {
        fullName: formData.fullName,
        role: formData.role,
        phone: formData.phone || undefined,
        email: formData.email || undefined,

        gender: formData.gender,
        employmentType: formData.employmentType,
        identityCode: formData.identityCode || undefined,
        dob: formData.dob || undefined,
        emergencyContactTitle: formData.emergencyContactTitle || undefined,
        emergencyContactPhone: formData.emergencyContactPhone || undefined,

        branchId: formData.branchId || undefined,
        authorizedBranchIds: formData.authorizedBranchIds,
        joinDate: formData.joinDate || undefined,
        baseSalary: formData.baseSalary ? Number(formData.baseSalary) : undefined,
        salaryBankName: formData.salaryBankName || undefined,
        salaryBankAccount: formData.salaryBankAccount || undefined,
        shiftStart: normalizeShiftTime(formData.shiftStart) || undefined,
        shiftEnd: normalizeShiftTime(formData.shiftEnd) || undefined,
        spaCommissionRate: formData.spaCommissionRate
          ? Number(formData.spaCommissionRate)
          : undefined,
        avatar: avatarUrl,
      };

      if (isEditing) {
        payload.status = formData.status;
      } else {
        payload.username = formData.username;
      }

      await onSave(payload);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Có lỗi xảy ra khi lưu nhân viên');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={isEditing ? 'Cập nhật nhân viên' : 'Thêm nhân viên mới'}
        description="Điền đầy đủ thông tin bên dưới để tiếp tục"
        icon={
          <div className="bg-primary-500/12 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
            <User size={18} />
          </div>
        }
        maxWidth="3xl"
        contentClassName="max-w-5xl"
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className={uiButtonSecondaryClass}
            >
              Đóng
            </button>
            <button
              type="submit"
              form="staff-form"
              disabled={loading}
              className={uiButtonPrimaryClass}
            >
              {loading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : null}
              {isEditing ? 'Lưu cập nhật' : 'Tạo mới nhân sự'}
            </button>
          </>
        }
      >
        {error ? (
          <div className="mb-4 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-[13px] font-medium text-rose-700 dark:text-rose-400">
            {error}
          </div>
        ) : null}

        <form
          id="staff-form"
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          <div className="min-w-0 lg:col-span-4">
            <FormSection title="Thông tin nhân viên" icon={<User size={15} />}>
              <div className="relative mx-auto mb-5 flex w-[108px] justify-center">
                <div className="border-border bg-background-tertiary group relative mx-auto h-[144px] w-[108px] cursor-pointer overflow-hidden rounded-xl border">
                  {avatarBase64 ? (
                    <Image
                      src={avatarBase64}
                      alt="Avatar"
                      className="h-full w-full object-cover"
                      width={400}
                      height={400}
                      unoptimized
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Camera size={28} className="text-foreground-muted" />
                    </div>
                  )}

                  <div className="absolute inset-0 z-10 hidden flex-col items-center justify-center gap-2 bg-slate-900/60 opacity-0 transition-opacity group-hover:flex group-hover:opacity-100">
                    <label
                      className="hover:text-primary-300 flex cursor-pointer items-center gap-1.5 text-xs font-medium text-white"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                      />
                      <Upload size={12} /> Đổi
                    </label>
                    {avatarBase64 ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCropImageObj(avatarBase64);
                        }}
                        className="hover:text-primary-300 flex items-center gap-1.5 text-xs font-medium text-white"
                      >
                        <Edit2 size={12} /> Sửa
                      </button>
                    ) : null}
                  </div>
                </div>
                {!avatarBase64 ? (
                  <button
                    type="button"
                    className="border-background-secondary bg-primary-600 hover:bg-primary-700 absolute -bottom-2 -right-2 z-10 rounded-full border-2 p-1.5 text-white shadow-sm"
                    onClick={() => fileInputRef.current?.click()}
                    title="Chọn ảnh đại diện"
                  >
                    <Plus size={14} strokeWidth={3} />
                  </button>
                ) : null}
              </div>

              <div className="space-y-3">
                <FormField label="Họ và tên" required>
                  <input
                    required
                    type="text"
                    value={formData.fullName}
                    onChange={handleFullNameChange}
                    className={uiInputClass}
                    placeholder="Nguyễn Văn A"
                  />
                </FormField>

                <FormField
                  label="Tên đăng nhập"
                  required={!isEditing}
                  hint={!isEditing ? 'Mật khẩu mặc định: Abcd@123' : undefined}
                >
                  <input
                    required={!isEditing}
                    type="text"
                    value={formData.username}
                    disabled={isEditing}
                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                    className={uiInputClass}
                    placeholder="nva2025"
                  />
                </FormField>

                <FormGrid cols={2}>
                  <FormField label="Giới tính">
                    <div className="border-border bg-background-base flex rounded-lg border p-0.5">
                      {['MALE', 'FEMALE'].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setFormData({ ...formData, gender: g })}
                          className={cn(
                            'flex-1 rounded-md py-1.5 text-xs font-semibold transition-colors',
                            formData.gender === g
                              ? 'bg-primary-600 shadow-xs text-white'
                              : 'text-foreground-muted hover:text-foreground-base',
                          )}
                        >
                          {g === 'MALE' ? 'Nam' : 'Nữ'}
                        </button>
                      ))}
                    </div>
                  </FormField>

                  <FormField label="Loại hình">
                    <div className="border-border bg-background-base flex rounded-lg border p-0.5">
                      {['FULL_TIME', 'PART_TIME'].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setFormData({ ...formData, employmentType: g })}
                          className={cn(
                            'flex-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors',
                            formData.employmentType === g
                              ? 'bg-primary-600 shadow-xs text-white'
                              : 'text-foreground-muted hover:text-foreground-base',
                          )}
                        >
                          {g === 'FULL_TIME' ? 'Full-Time' : 'Part-Time'}
                        </button>
                      ))}
                    </div>
                  </FormField>
                </FormGrid>
              </div>
            </FormSection>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-8">
            <FormSection title="Thông tin liên hệ & cá nhân" icon={<Phone size={15} />}>
              <FormGrid cols={2}>
                <FormField label="Số điện thoại">
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className={uiInputClass}
                    placeholder="0901234567"
                  />
                </FormField>
                <FormField label="Email">
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className={uiInputClass}
                    placeholder="email@petshop.vn"
                  />
                </FormField>
                <FormField label="Số CCCD">
                  <input
                    type="text"
                    value={formData.identityCode}
                    onChange={(e) => setFormData({ ...formData, identityCode: e.target.value })}
                    className={uiInputClass}
                    placeholder="001099000000"
                  />
                </FormField>
                <FormField label="Ngày sinh">
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className={uiInputClass}
                  />
                </FormField>
                <FormField label="Liên hệ khẩn cấp" className="md:col-span-2">
                  <div className="flex gap-2">
                    <select
                      value={formData.emergencyContactTitle}
                      onChange={(e) =>
                        setFormData({ ...formData, emergencyContactTitle: e.target.value })
                      }
                      className={cn(uiSelectClass, 'w-28 shrink-0')}
                    >
                      <option value="">Chọn</option>
                      <option value="Ông">Ông</option>
                      <option value="Bà">Bà</option>
                      <option value="Bố">Bố</option>
                      <option value="Mẹ">Mẹ</option>
                      <option value="Anh">Anh</option>
                      <option value="Chị">Chị</option>
                      <option value="Em">Em</option>
                      <option value="Vợ">Vợ</option>
                      <option value="Chồng">Chồng</option>
                      <option value="Con">Con</option>
                      <option value="Khác">Khác</option>
                    </select>
                    <input
                      type="text"
                      value={formData.emergencyContactPhone}
                      onChange={(e) =>
                        setFormData({ ...formData, emergencyContactPhone: e.target.value })
                      }
                      className={uiInputClass}
                      placeholder="Số điện thoại"
                    />
                  </div>
                </FormField>
              </FormGrid>
            </FormSection>

            <FormSection title="Hợp đồng & Ca làm việc" icon={<Briefcase size={15} />}>
              <FormGrid cols={3}>
                <FormField label="Ngày vào làm">
                  <input
                    type="date"
                    value={formData.joinDate}
                    onChange={(e) => setFormData({ ...formData, joinDate: e.target.value })}
                    className={uiInputClass}
                  />
                </FormField>
                <FormField label="Lương cơ bản">
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={
                        formData.baseSalary
                          ? Number(formData.baseSalary).toLocaleString('vi-VN')
                          : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        setFormData({ ...formData, baseSalary: raw });
                      }}
                      className={cn(uiInputClass, 'pr-12 text-right tabular-nums')}
                      placeholder="5.000.000"
                    />
                    <span className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs">
                      VNĐ
                    </span>
                  </div>
                </FormField>
                <FormField label="% Thưởng Spa">
                  <div className="relative">
                    <input
                      type="number"
                      value={formData.spaCommissionRate}
                      onChange={(e) =>
                        setFormData({ ...formData, spaCommissionRate: e.target.value })
                      }
                      className={cn(uiInputClass, 'pr-8 tabular-nums')}
                      placeholder="Vd: 10"
                    />
                    <span className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs">
                      %
                    </span>
                  </div>
                </FormField>
                <FormField label="Ngân hàng">
                  <input
                    type="text"
                    value={formData.salaryBankName}
                    onChange={(e) => setFormData({ ...formData, salaryBankName: e.target.value })}
                    className={uiInputClass}
                    placeholder="VD: Vietcombank"
                  />
                </FormField>
                <FormField label="STK nhận lương">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formData.salaryBankAccount}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        salaryBankAccount: e.target.value.replace(/\D/g, ''),
                      })
                    }
                    className={cn(uiInputClass, 'tabular-nums')}
                    placeholder="0123456789"
                  />
                </FormField>
                <div className="grid grid-cols-2 gap-2">
                  <FormField label="Giờ vào">
                    <input
                      type="time"
                      value={formData.shiftStart}
                      onChange={(e) => setFormData({ ...formData, shiftStart: e.target.value })}
                      className={uiInputClass}
                    />
                  </FormField>
                  <FormField label="Giờ ra">
                    <input
                      type="time"
                      value={formData.shiftEnd}
                      onChange={(e) => setFormData({ ...formData, shiftEnd: e.target.value })}
                      className={uiInputClass}
                    />
                  </FormField>
                </div>
              </FormGrid>
            </FormSection>

            <FormSection title="Phân quyền & Chi nhánh" icon={<Shield size={15} />}>
              <FormGrid cols={2} className="mb-3.5">
                <div ref={roleDropdownRef} className="relative">
                  <FormField label="Vai trò chính">
                    <button
                      type="button"
                      onClick={() => setRoleDropdownOpen((prev) => !prev)}
                      className={cn(
                        uiInputClass,
                        'flex items-center justify-between gap-2 text-left',
                      )}
                    >
                      <span className="truncate">
                        {roles.find((r) => r.id === formData.role)?.name || 'Chọn vai trò'}
                      </span>
                      <ChevronDown
                        size={15}
                        className={cn(
                          'text-foreground-muted shrink-0 transition-transform',
                          roleDropdownOpen && 'rotate-180',
                        )}
                      />
                    </button>
                  </FormField>

                  {roleDropdownOpen ? (
                    <div className="border-border bg-background-secondary absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-48 overflow-y-auto rounded-xl border p-1 shadow-lg">
                      {roles.map((r) => {
                        const isActive = formData.role === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              setFormData({ ...formData, role: r.id });
                              setRoleDropdownOpen(false);
                            }}
                            className={cn(
                              'flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors',
                              isActive
                                ? 'bg-primary-500/12 text-primary-700 dark:text-primary-400 font-semibold'
                                : 'text-foreground-base hover:bg-background-tertiary',
                            )}
                          >
                            <span className="truncate">{r.name}</span>
                            {isActive ? <Check size={14} className="shrink-0" /> : null}
                          </button>
                        );
                      })}
                      {roles.length === 0 ? (
                        <p className="text-foreground-muted px-3 py-2 text-center text-xs">
                          Chưa có vai trò nào
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <FormField label="Chi nhánh chính" hint="Chi nhánh hiển thị trên hồ sơ nhân viên.">
                  <select
                    value={formData.branchId}
                    onChange={(e) => selectPrimaryBranch(e.target.value)}
                    className={uiSelectClass}
                    disabled={branches.length === 0}
                  >
                    <option value="">Chọn chi nhánh chính</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </FormField>
              </FormGrid>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-foreground-secondary inline-flex items-center gap-1.5 text-[12.5px] font-semibold">
                    <MapPin size={13} className="text-primary-600 dark:text-primary-400" />
                    Chi nhánh thao tác
                  </span>
                  {formData.authorizedBranchIds.length > 0 ? (
                    <span className="text-primary-600 dark:text-primary-400 text-xs font-medium">
                      Đã chọn {formData.authorizedBranchIds.length} chi nhánh
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {branches.map((branch) => {
                    const isSelected = formData.authorizedBranchIds.includes(branch.id);
                    return (
                      <button
                        key={branch.id}
                        type="button"
                        onClick={() => toggleBranch(branch.id)}
                        className={cn(
                          'flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                          isSelected
                            ? 'border-primary-500/50 bg-primary-500/10'
                            : 'border-border bg-background-base hover:bg-background-tertiary',
                        )}
                      >
                        <div className="min-w-0">
                          <p
                            className={cn(
                              'truncate text-[13px] font-semibold',
                              isSelected
                                ? 'text-primary-700 dark:text-primary-400'
                                : 'text-foreground-base',
                            )}
                          >
                            {branch.name}
                          </p>
                          {branch.address ? (
                            <p className="text-foreground-muted truncate text-[11.5px]">
                              {branch.address}
                            </p>
                          ) : null}
                        </div>
                        <div
                          className={cn(
                            'h-4.5 w-4.5 flex shrink-0 items-center justify-center rounded',
                            isSelected ? 'bg-primary-600 text-white' : 'border-input-border border',
                          )}
                        >
                          {isSelected ? <Check size={11} strokeWidth={3} /> : null}
                        </div>
                      </button>
                    );
                  })}
                  {branches.length === 0 ? (
                    <p className="text-foreground-muted col-span-2 py-3 text-center text-xs">
                      Chưa có chi nhánh nào. Vui lòng tạo chi nhánh trước.
                    </p>
                  ) : null}
                </div>
              </div>
            </FormSection>
          </div>
        </form>
      </AppDialog>

      {cropImageObj ? (
        <AvatarCropperModal
          isOpen={true}
          onClose={() => setCropImageObj(null)}
          imageSrc={cropImageObj}
          onCropCompleteAction={(base64) => {
            setAvatarBase64(base64);
            setCropImageObj(null);
          }}
        />
      ) : null}
    </>
  );
}
