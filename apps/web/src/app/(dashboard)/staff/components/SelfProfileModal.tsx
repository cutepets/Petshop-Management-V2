'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import React, { useRef, useState } from 'react';
import { Camera, Edit2, Plus, Upload } from 'lucide-react';
import { uploadApi } from '@/lib/api';
import { Staff, UpdateSelfStaffDto } from '@/lib/api/staff.api';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';

const AvatarCropperModal = dynamic(
  () => import('./AvatarCropperModal').then((mod) => ({ default: mod.AvatarCropperModal })),
  { ssr: false },
);

const dataUrlToFile = async (dataUrl: string, fileName: string) => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, { type: blob.type || 'image/png' });
};

interface SelfProfileModalProps {
  staff: Staff;
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: UpdateSelfStaffDto) => Promise<void>;
}

export function SelfProfileModal({ staff, isOpen, onClose, onSave }: SelfProfileModalProps) {
  const [avatarBase64, setAvatarBase64] = useState<string | null>(staff.avatar || null);
  const [cropImageObj, setCropImageObj] = useState<string | null>(null);
  const [salaryBankName, setSalaryBankName] = useState(staff.salaryBankName || '');
  const [salaryBankAccount, setSalaryBankAccount] = useState(staff.salaryBankAccount || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.addEventListener('load', () => setCropImageObj(reader.result?.toString() || null));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let avatarUrl = avatarBase64 || undefined;
      if (avatarBase64?.startsWith('data:')) {
        const avatarFile = await dataUrlToFile(avatarBase64, `${staff.username}-avatar.png`);
        avatarUrl = await uploadApi.uploadImage(avatarFile, {
          scope: 'staff',
          ownerType: 'STAFF',
          ownerId: staff.id,
          fieldName: 'avatar',
          displayName: staff.fullName,
        });
      }

      await onSave({
        avatar: avatarUrl,
        salaryBankName: salaryBankName || undefined,
        salaryBankAccount: salaryBankAccount || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || err?.message || 'Không thể cập nhật thông tin cá nhân',
      );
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
        title="Cập nhật cá nhân"
        description="Bạn có thể tự cập nhật ảnh đại diện và tài khoản nhận lương."
        maxWidth="lg"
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
              form="self-profile-form"
              disabled={loading}
              className={uiButtonPrimaryClass}
            >
              {loading ? 'Đang lưu...' : 'Lưu cập nhật'}
            </button>
          </>
        }
      >
        <form id="self-profile-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-[13px] font-medium text-rose-700 dark:text-rose-400">
              {error}
            </div>
          ) : null}

          <div className="flex justify-center">
            <div className="border-border bg-background-tertiary relative h-[144px] w-[108px] overflow-hidden rounded-xl border">
              {avatarBase64 ? (
                <Image
                  src={avatarBase64}
                  alt={staff.fullName}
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
              <div className="absolute inset-0 hidden flex-col items-center justify-center gap-2 bg-slate-900/60 opacity-0 transition-opacity hover:opacity-100 sm:flex">
                <label className="hover:text-primary-300 flex cursor-pointer items-center gap-1.5 text-xs font-medium text-white">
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
                    onClick={() => setCropImageObj(avatarBase64)}
                    className="hover:text-primary-300 flex items-center gap-1.5 text-xs font-medium text-white"
                  >
                    <Edit2 size={12} /> Sửa
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bg-primary-600 hover:bg-primary-700 absolute bottom-2 right-2 rounded-full p-1.5 text-white shadow-sm"
                title="Chọn ảnh đại diện"
              >
                <Plus size={13} strokeWidth={3} />
              </button>
            </div>
          </div>

          <FormGrid cols={2}>
            <FormField label="Ngân hàng">
              <input
                type="text"
                value={salaryBankName}
                onChange={(event) => setSalaryBankName(event.target.value)}
                className={uiInputClass}
                placeholder="VD: Vietcombank"
              />
            </FormField>
            <FormField label="STK nhận lương">
              <input
                type="text"
                inputMode="numeric"
                value={salaryBankAccount}
                onChange={(event) => setSalaryBankAccount(event.target.value.replace(/\D/g, ''))}
                className={uiInputClass}
                placeholder="0123456789"
              />
            </FormField>
          </FormGrid>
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
