'use client';

import React, { useEffect, useState } from 'react';
import { Check, Edit2, Loader2, MapPin, Phone, Plus, RefreshCcw, Trash2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { normalizeBranchCode, suggestBranchCodeFromName } from '@petshop/shared';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useAuthorization } from '@/hooks/useAuthorization';
import { api } from '@/lib/api';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import {
  FormField,
  FormGrid,
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

type Branch = {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  isActive: boolean;
  sapoLocationId?: string | null;
};

type BranchFormData = {
  code: string;
  name: string;
  phone: string;
  address: string;
  isActive: boolean;
  sapoLocationId: string;
};

const EMPTY_FORM: BranchFormData = {
  code: '',
  name: '',
  phone: '',
  address: '',
  isActive: true,
  sapoLocationId: '',
};

export function TabBranches() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthorization();
  const canCreateBranch = hasPermission('branch.create');
  const canUpdateBranch = hasPermission('branch.update');
  const canDeleteBranch = hasPermission('branch.delete');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [codeTouched, setCodeTouched] = useState(false);
  const [formData, setFormData] = useState<BranchFormData>(EMPTY_FORM);

  const { data: branches = [], isLoading } = useQuery({
    queryKey: ['settings', 'branches'],
    queryFn: async () => {
      const response = await api.get('/settings/branches');
      return response.data.data as Branch[];
    },
  });

  useEffect(() => {
    if (!isFormOpen || codeTouched) return;

    setFormData((current) => ({
      ...current,
      code: current.name ? suggestBranchCodeFromName(current.name) : '',
    }));
  }, [codeTouched, isFormOpen, formData.name]);

  const mutationCreate = useMutation({
    mutationFn: async (payload: BranchFormData) => {
      const response = await api.post('/settings/branches', payload);
      return response.data.data;
    },
    onSuccess: () => {
      toast.success('Đã thêm chi nhánh mới');
      queryClient.invalidateQueries({ queryKey: ['settings', 'branches'] });
      closeForm();
    },
  });

  const mutationUpdate = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: BranchFormData }) => {
      const response = await api.put(`/settings/branches/${id}`, payload);
      return response.data.data;
    },
    onSuccess: () => {
      toast.success('Đã cập nhật chi nhánh');
      queryClient.invalidateQueries({ queryKey: ['settings', 'branches'] });
      closeForm();
    },
  });

  const mutationDelete = useMutation({
    mutationFn: async (id: string) => {
      const response = await api.delete(`/settings/branches/${id}`);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Đã xóa chi nhánh');
      queryClient.invalidateQueries({ queryKey: ['settings', 'branches'] });
    },
  });

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setCodeTouched(false);
    setFormData(EMPTY_FORM);
  };

  const handleCreate = () => {
    if (!canCreateBranch) return;
    closeForm();
    setIsFormOpen(true);
  };

  const handleSave = () => {
    const canSubmit = editingId ? canUpdateBranch : canCreateBranch;
    if (!canSubmit) {
      toast.error('Bạn không có quyền lưu chi nhánh');
      return;
    }

    if (!formData.name.trim()) {
      toast.error('Vui lòng nhập tên chi nhánh');
      return;
    }

    const normalizedCode = normalizeBranchCode(
      formData.code || suggestBranchCodeFromName(formData.name),
    );
    if (normalizedCode.length < 2) {
      toast.error('ID chi nhánh phải có ít nhất 2 ký tự A-Z hoặc số');
      return;
    }

    const payload = {
      ...formData,
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      address: formData.address.trim(),
      code: normalizedCode,
      sapoLocationId: formData.sapoLocationId.trim(),
    };

    if (editingId) {
      mutationUpdate.mutate({ id: editingId, payload });
      return;
    }

    mutationCreate.mutate(payload);
  };

  const handleEdit = (branch: Branch) => {
    if (!canUpdateBranch) {
      toast.error('Bạn không có quyền sửa chi nhánh');
      return;
    }

    setFormData({
      code: branch.code,
      name: branch.name,
      phone: branch.phone || '',
      address: branch.address || '',
      isActive: branch.isActive,
      sapoLocationId: branch.sapoLocationId || '',
    });
    setCodeTouched(true);
    setEditingId(branch.id);
    setIsFormOpen(true);
  };

  const handleCodeSuggest = () => {
    if (!(editingId ? canUpdateBranch : canCreateBranch)) return;
    setFormData((current) => ({
      ...current,
      code: suggestBranchCodeFromName(current.name),
    }));
    setCodeTouched(false);
  };

  const isReadOnly = !canCreateBranch && !canUpdateBranch && !canDeleteBranch;
  const canSubmitForm = editingId ? canUpdateBranch : canCreateBranch;

  return (
    <div className="flex flex-col gap-3.5">
      <FormSection
        title="Danh sách chi nhánh"
        description={`Quản lý ${branches.length} chi nhánh hoạt động và mã định danh liên kết kho/Sapo.`}
        icon={<MapPin size={15} />}
        actions={
          <>
            {isReadOnly ? <span className="badge-gray">Chế độ chỉ xem</span> : null}
            {!isFormOpen && canCreateBranch ? (
              <button
                type="button"
                onClick={handleCreate}
                className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
              >
                <Plus size={14} />
                Thêm chi nhánh
              </button>
            ) : null}
          </>
        }
        bodyClassName="space-y-4"
      >
        {isFormOpen ? (
          <div className="border-primary-500/35 bg-background-base rounded-xl border p-4">
            <div className="border-border mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
              <h3 className="text-primary-700 dark:text-primary-400 flex items-center gap-2 text-[13.5px] font-semibold">
                {editingId ? <Edit2 size={14} /> : <Plus size={14} />}
                {editingId ? 'Chỉnh sửa chi nhánh' : 'Thêm chi nhánh mới'}
              </h3>

              {editingId ? (
                <label className="text-foreground-base flex cursor-pointer items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={formData.isActive}
                    disabled={!canUpdateBranch}
                    onChange={(event) =>
                      setFormData((current) => ({ ...current, isActive: event.target.checked }))
                    }
                    className="border-input-border bg-input text-primary-600 focus:ring-primary-500 h-4 w-4 rounded"
                  />
                  Đang hoạt động
                </label>
              ) : null}
            </div>

            <FormGrid cols={3}>
              <FormField label="Tên chi nhánh" required>
                <input
                  value={formData.name}
                  disabled={!canSubmitForm}
                  onChange={(event) =>
                    setFormData((current) => ({ ...current, name: event.target.value }))
                  }
                  className={uiInputClass}
                  placeholder="VD: Showroom Trung Tâm"
                />
              </FormField>

              <FormField label="ID chi nhánh" required>
                <div className="flex gap-1.5">
                  <input
                    value={formData.code}
                    disabled={!canSubmitForm}
                    onChange={(event) => {
                      setCodeTouched(true);
                      setFormData((current) => ({
                        ...current,
                        code: normalizeBranchCode(event.target.value),
                      }));
                    }}
                    className={cn(uiInputClass, 'uppercase')}
                    placeholder="VD: MAIN"
                    maxLength={4}
                  />
                  <button
                    type="button"
                    disabled={!canSubmitForm}
                    onClick={handleCodeSuggest}
                    className={cn(uiButtonSecondaryClass, 'shrink-0 px-2.5 text-xs')}
                  >
                    <RefreshCcw size={13} />
                    Gợi ý
                  </button>
                </div>
              </FormField>

              <FormField label="Điện thoại">
                <input
                  value={formData.phone}
                  disabled={!canSubmitForm}
                  onChange={(event) =>
                    setFormData((current) => ({ ...current, phone: event.target.value }))
                  }
                  className={uiInputClass}
                  placeholder="09..."
                />
              </FormField>

              <FormField label="Địa chỉ" className="md:col-span-2">
                <input
                  value={formData.address}
                  disabled={!canSubmitForm}
                  onChange={(event) =>
                    setFormData((current) => ({ ...current, address: event.target.value }))
                  }
                  className={uiInputClass}
                  placeholder="Số nhà, đường, quận/huyện..."
                />
              </FormField>

              <FormField label="Sapo Location ID">
                <input
                  value={formData.sapoLocationId}
                  disabled={!canSubmitForm}
                  onChange={(event) =>
                    setFormData((current) => ({
                      ...current,
                      sapoLocationId: event.target.value,
                    }))
                  }
                  className={uiInputClass}
                  placeholder="Tùy chọn"
                />
              </FormField>
            </FormGrid>

            <div className="border-border mt-4 flex justify-end gap-2 border-t pt-3">
              <button type="button" onClick={closeForm} className={uiButtonSecondaryClass}>
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!canSubmitForm || mutationCreate.isPending || mutationUpdate.isPending}
                className={uiButtonPrimaryClass}
              >
                {mutationCreate.isPending || mutationUpdate.isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Check size={14} />
                )}
                {editingId ? 'Lưu cập nhật' : 'Tạo chi nhánh'}
              </button>
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <div className="text-foreground-muted flex h-36 items-center justify-center">
            <Loader2 className="text-primary-500 animate-spin" size={22} />
          </div>
        ) : branches.length === 0 ? (
          <div className="border-border text-foreground-muted flex h-36 items-center justify-center rounded-xl border border-dashed text-sm">
            Chưa có chi nhánh nào.
          </div>
        ) : (
          <FormGrid cols={3}>
            {branches.map((branch) => (
              <div
                key={branch.id}
                className="border-border bg-background-base hover:border-primary-500/40 flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-foreground-base truncate text-[13.5px] font-semibold">
                        {branch.name}
                      </h4>
                      <span className="bg-primary-500/12 text-primary-700 dark:text-primary-400 rounded px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider">
                        {branch.code}
                      </span>
                    </div>
                    <p className="text-foreground-muted mt-1 flex items-center gap-1.5 text-xs">
                      <Phone size={12} className="shrink-0" />
                      <span>{branch.phone || 'Chưa cập nhật SĐT'}</span>
                    </p>
                  </div>

                  {branch.isActive ? (
                    <span className="badge-success shrink-0">Hoạt động</span>
                  ) : (
                    <span className="badge-gray shrink-0">Tạm ngưng</span>
                  )}
                </div>

                <div className="border-border text-foreground-muted space-y-1 border-t pt-2.5 text-xs">
                  <div className="flex items-start gap-1.5">
                    <MapPin size={13} className="mt-0.5 shrink-0" />
                    <span className="line-clamp-2">
                      {branch.address || 'Chưa cập nhật địa chỉ'}
                    </span>
                  </div>
                  {branch.sapoLocationId ? (
                    <p className="text-primary-600 dark:text-primary-400 font-medium">
                      Sapo Location ID: {branch.sapoLocationId}
                    </p>
                  ) : null}
                </div>

                {canUpdateBranch || canDeleteBranch ? (
                  <div className="border-border flex items-center justify-end gap-1.5 border-t pt-2">
                    {canUpdateBranch ? (
                      <button
                        type="button"
                        onClick={() => handleEdit(branch)}
                        className="border-border bg-background-secondary text-foreground-secondary hover:border-primary-500/40 hover:text-primary-600 inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors"
                      >
                        <Edit2 size={12} />
                        Sửa
                      </button>
                    ) : null}
                    {canDeleteBranch ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmDialog('Bạn có chắc muốn xóa chi nhánh này?')) {
                            mutationDelete.mutate(branch.id);
                          }
                        }}
                        className="border-border bg-background-secondary inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium text-red-600 transition-colors hover:border-red-500/40 hover:bg-red-500/10 dark:text-red-400"
                      >
                        <Trash2 size={12} />
                        Xóa
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </FormGrid>
        )}
      </FormSection>
    </div>
  );
}
