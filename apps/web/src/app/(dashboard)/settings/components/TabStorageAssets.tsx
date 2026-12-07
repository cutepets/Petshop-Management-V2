'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Copy,
  Database,
  ExternalLink,
  FileText,
  ImageIcon,
  Link2,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DataListBulkBar, TableCheckbox, useDataListSelection } from '@petshop/ui/data-list';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormSection,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';

type StoredAssetStatus = 'ACTIVE' | 'ORPHANED' | 'DELETED';
type FileManagerStatus = StoredAssetStatus | 'LEGACY' | 'all';

type StoredAssetReference = {
  id: string;
  entityType: string;
  entityId: string;
  fieldName: string;
};

type StoredAsset = {
  id: string;
  provider: 'LOCAL' | 'GOOGLE_DRIVE';
  category: 'image' | 'document' | 'backup' | string;
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
  status: StoredAssetStatus;
  referenceCount: number;
  createdAt: string;
  orphanedAt?: string | null;
  scope?: string | null;
  ownerType?: string | null;
  ownerId?: string | null;
  uploadedBy?: { fullName?: string | null; username?: string | null } | null;
  references?: StoredAssetReference[];
};

type LegacyAsset = {
  url: string;
  entityType: string;
  entityId: string;
  fieldName: string;
  category: 'image' | 'document' | 'backup' | string;
  label?: string;
  reason: string;
};

type StorageAssetsResponse = {
  data: StoredAsset[];
  legacyAssets?: LegacyAsset[];
  meta: { total: number; page: number; limit: number; totalPages: number };
  stats: {
    totalFiles: number;
    totalSize: number;
    activeFiles: number;
    orphanedFiles: number;
    deletedFiles: number;
    legacyFiles: number;
    duplicateFiles: number;
  };
};

type FileRow =
  | ({ kind: 'stored' } & StoredAsset)
  | ({
      kind: 'legacy';
      id: string;
      provider: 'LEGACY';
      originalName: string;
      mimeType: string;
      size: number;
      status: 'LEGACY';
      referenceCount: number;
      createdAt: string;
      references: StoredAssetReference[];
    } & LegacyAsset);

const statusLabels: Record<FileManagerStatus, string> = {
  all: 'Tất cả',
  ACTIVE: 'Đang dùng',
  ORPHANED: 'Không còn kết nối',
  DELETED: 'Đã xóa',
  LEGACY: 'Legacy',
};

const providerLabels: Record<string, string> = {
  all: 'Tất cả provider',
  LOCAL: 'Local',
  GOOGLE_DRIVE: 'Drive',
  LEGACY: 'Legacy',
};

const categoryLabels: Record<string, string> = {
  all: 'Tất cả loại',
  image: 'Ảnh',
  document: 'Tài liệu',
  backup: 'Backup',
};

const legacyReasonLabels: Record<string, string> = {
  'legacy-url': 'URL cũ',
  'data-url': 'Base64',
  'remote-url': 'URL ngoài',
  'private-storage': 'Private local',
  'missing-stored-asset': 'Thiếu metadata',
};

const formatBytes = (value: number) => {
  if (!value) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const getErrorMessage = (error: unknown) => {
  if (typeof error === 'object' && error && 'response' in error) {
    const response = (error as { response?: { data?: { message?: string } } }).response;
    return response?.data?.message || 'Không tải được danh sách file.';
  }
  if (error instanceof Error) return error.message;
  return 'Không tải được danh sách file.';
};

const isOpenableLegacy = (url: string) =>
  !url.startsWith('data:') && !url.startsWith('storage/private/');

const toOriginalName = (url: string, fallback: string) => {
  if (url.startsWith('data:')) return fallback;
  const cleanUrl = url.split('?')[0];
  return decodeURIComponent(cleanUrl.split('/').filter(Boolean).pop() || fallback);
};

const formatDateTime = (value?: string) => {
  if (!value) return '';
  return new Date(value).toLocaleString('vi-VN');
};

export function TabStorageAssets() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<FileManagerStatus>('all');
  const [category, setCategory] = useState('all');
  const [provider, setProvider] = useState('all');
  const [q, setQ] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<StoredAsset | null>(null);
  const [restoreForm, setRestoreForm] = useState({ entityType: '', entityId: '', fieldName: '' });
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(new Set());

  const queryParams = useMemo(
    () => ({
      status,
      category,
      provider,
      q: q.trim() || undefined,
      page: 1,
      limit: 50,
    }),
    [category, provider, q, status],
  );

  const assetsQuery = useQuery({
    queryKey: ['settings-storage-assets', queryParams],
    queryFn: () =>
      api
        .get<StorageAssetsResponse>('/settings/storage/assets', { params: queryParams })
        .then((res) => res.data),
  });

  const refreshAssets = () =>
    queryClient.invalidateQueries({ queryKey: ['settings-storage-assets'] });

  const scanMutation = useMutation({
    mutationFn: () => api.post('/settings/storage/assets/scan', { dryRun: false }),
    onSuccess: () => {
      toast.success('Đã quét lại file và cập nhật kết nối');
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const cleanupMutation = useMutation({
    mutationFn: () => api.post('/settings/storage/assets/cleanup', { retentionDays: 30 }),
    onSuccess: () => {
      toast.success('Đã dọn file không còn kết nối quá hạn');
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const markOrphanMutation = useMutation({
    mutationFn: (id: string) => api.post(`/settings/storage/assets/${id}/orphan`),
    onSuccess: () => {
      toast.success('Đã đánh dấu file không còn kết nối');
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const restoreMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: typeof restoreForm }) =>
      api.post(`/settings/storage/assets/${id}/restore`, payload),
    onSuccess: () => {
      toast.success('Đã gắn lại file');
      setRestoreTarget(null);
      setRestoreForm({ entityType: '', entityId: '', fieldName: '' });
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/settings/storage/assets/${id}`),
    onSuccess: () => {
      toast.success('Đã xóa vĩnh viễn file');
      clearSelection();
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => api.post('/settings/storage/assets/bulk-delete', { ids }),
    onSuccess: (response) => {
      const data = response.data as {
        deleted?: number;
        failed?: Array<{ id: string; message: string }>;
      };
      const failedCount = data.failed?.length ?? 0;
      if (failedCount > 0) {
        toast.warning(`Đã xóa ${data.deleted ?? 0} file, ${failedCount} file lỗi`);
      } else {
        toast.success(`Đã xóa vĩnh viễn ${data.deleted ?? 0} file`);
      }
      clearSelection();
      refreshAssets();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const stats = assetsQuery.data?.stats;
  const items = useMemo<FileRow[]>(() => {
    const storedRows: FileRow[] = (assetsQuery.data?.data ?? []).map((asset) => ({
      ...asset,
      kind: 'stored',
    }));
    const legacyRows: FileRow[] = (assetsQuery.data?.legacyAssets ?? []).map((asset, index) => ({
      ...asset,
      kind: 'legacy',
      id: `legacy:${index}:${asset.entityType}:${asset.entityId}:${asset.fieldName}`,
      provider: 'LEGACY',
      originalName: asset.label || toOriginalName(asset.url, 'legacy-file'),
      mimeType: asset.url.startsWith('data:') ? asset.url.slice(5, asset.url.indexOf(';')) : '',
      size: 0,
      status: 'LEGACY',
      referenceCount: 1,
      createdAt: '',
      references: [
        {
          id: `legacy-ref:${index}`,
          entityType: asset.entityType,
          entityId: asset.entityId,
          fieldName: asset.fieldName,
        },
      ],
    }));

    return [...storedRows, ...legacyRows];
  }, [assetsQuery.data]);

  const visibleStoredRowIds = useMemo(
    () => items.filter((asset) => asset.kind === 'stored').map((asset) => asset.id),
    [items],
  );
  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleStoredRowIds);
  const selectedStoredIds = useMemo(() => {
    const visibleSet = new Set(visibleStoredRowIds);
    return Array.from(selectedRowIds).filter((id) => visibleSet.has(id));
  }, [selectedRowIds, visibleStoredRowIds]);

  const copyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success('Đã copy đường dẫn file');
  };

  const openRestoreModal = (asset: StoredAsset) => {
    const firstRef = asset.references?.[0];
    setRestoreTarget(asset);
    setRestoreForm({
      entityType: firstRef?.entityType || asset.ownerType || '',
      entityId: firstRef?.entityId || asset.ownerId || '',
      fieldName: firstRef?.fieldName || asset.scope || '',
    });
  };

  const submitRestore = () => {
    if (!restoreTarget) return;
    if (
      !restoreForm.entityType.trim() ||
      !restoreForm.entityId.trim() ||
      !restoreForm.fieldName.trim()
    ) {
      toast.error('Nhập đầy đủ entityType, entityId và fieldName');
      return;
    }
    restoreMutation.mutate({
      id: restoreTarget.id,
      payload: {
        entityType: restoreForm.entityType.trim(),
        entityId: restoreForm.entityId.trim(),
        fieldName: restoreForm.fieldName.trim(),
      },
    });
  };

  const confirmDelete = async (asset: StoredAsset) => {
    if (
      !(await confirmDialog(
        `Xóa vĩnh viễn file "${asset.originalName}"? File trên Drive/local và metadata DB sẽ bị xóa thật.`,
      ))
    ) {
      return;
    }
    deleteMutation.mutate(asset.id);
  };

  const confirmBulkDelete = async () => {
    if (selectedStoredIds.length === 0) return;
    if (
      !(await confirmDialog(
        `Xóa vĩnh viễn ${selectedStoredIds.length} file đã chọn? File trên Drive/local và metadata DB sẽ bị xóa thật.`,
      ))
    ) {
      return;
    }
    bulkDeleteMutation.mutate(selectedStoredIds);
  };

  const markImageFailed = (id: string) => {
    setFailedImageIds((current) => {
      const next = new Set(current);
      next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <FormSection
        title="Quản lý file & Lưu trữ"
        description="Kiểm tra file đang dùng, file không còn kết nối (orphan) và dọn dẹp dung lượng."
        icon={<FileText size={15} />}
        actions={
          <>
            <ActionButton
              label="Quét lại"
              icon={<Database size={14} />}
              loading={scanMutation.isPending}
              onClick={() => scanMutation.mutate()}
            />
            <ActionButton
              label="Dọn orphan"
              icon={<Trash2 size={14} />}
              loading={cleanupMutation.isPending}
              onClick={() => cleanupMutation.mutate()}
            />
            <ActionButton
              label="Tải lại"
              icon={
                <RefreshCw size={14} className={assetsQuery.isFetching ? 'animate-spin' : ''} />
              }
              onClick={() => assetsQuery.refetch()}
            />
          </>
        }
        bodyClassName="space-y-4"
      >
        {stats ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            <StatCard label="Tổng file" value={String(stats.totalFiles)} />
            <StatCard label="Dung lượng" value={formatBytes(stats.totalSize)} />
            <StatCard label="Đang dùng" value={String(stats.activeFiles)} />
            <StatCard label="Không kết nối" value={String(stats.orphanedFiles)} />
            <StatCard label="Đã xóa" value={String(stats.deletedFiles)} />
            <StatCard label="Legacy" value={String(stats.legacyFiles)} />
            <StatCard label="Trùng hash" value={String(stats.duplicateFiles)} />
          </div>
        ) : null}

        <div className="grid gap-2.5 lg:grid-cols-[1fr_165px_150px_165px]">
          <label className="relative block">
            <Search
              size={14}
              className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            />
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              className={`${uiInputClass} pl-9`}
              placeholder="Tìm tên file, URL, owner..."
            />
          </label>
          <SelectFilter
            value={status}
            onChange={(value) => setStatus(value as FileManagerStatus)}
            options={['all', 'ACTIVE', 'ORPHANED', 'DELETED', 'LEGACY']}
            labels={statusLabels}
          />
          <SelectFilter
            value={category}
            onChange={setCategory}
            options={['all', 'image', 'document', 'backup']}
            labels={categoryLabels}
          />
          <SelectFilter
            value={provider}
            onChange={setProvider}
            options={['all', 'LOCAL', 'GOOGLE_DRIVE', 'LEGACY']}
            labels={providerLabels}
          />
        </div>

        <div className="border-border bg-background-base overflow-hidden rounded-xl border">
          {selectedStoredIds.length > 0 ? (
            <DataListBulkBar selectedCount={selectedStoredIds.length} onClear={clearSelection}>
              <button
                type="button"
                onClick={confirmBulkDelete}
                disabled={bulkDeleteMutation.isPending}
                className="bg-red-500/12 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-red-600 transition-opacity hover:opacity-90 disabled:opacity-50 dark:text-red-400"
              >
                <Trash2 size={14} />
                Xóa vĩnh viễn
              </button>
            </DataListBulkBar>
          ) : null}

          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="border-border bg-background-tertiary/70 text-foreground-muted grid grid-cols-[36px_64px_1.5fr_95px_115px_1fr_175px] gap-3 border-b px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide">
                <span>
                  <TableCheckbox
                    checked={allVisibleSelected}
                    onCheckedChange={toggleSelectAllVisible}
                  />
                </span>
                <span>Loại</span>
                <span>File</span>
                <span>Size</span>
                <span>Provider</span>
                <span>Kết nối</span>
                <span className="text-right">Thao tác</span>
              </div>
              {assetsQuery.isLoading ? (
                <div className="text-foreground-muted p-8 text-center text-sm">
                  Đang tải danh sách file...
                </div>
              ) : assetsQuery.isError ? (
                <div className="space-y-2 p-8 text-center text-sm text-red-500">
                  <div className="flex items-center justify-center gap-2 font-semibold">
                    <AlertCircle size={16} />
                    {getErrorMessage(assetsQuery.error)}
                  </div>
                  <p className="text-foreground-muted text-xs">
                    Nếu vừa cập nhật schema, hãy chạy migration/generate và restart API rồi bấm Tải
                    lại.
                  </p>
                </div>
              ) : items.length === 0 ? (
                <div className="text-foreground-muted space-y-1.5 p-8 text-center text-sm">
                  <p>Không có file phù hợp bộ lọc.</p>
                  <p className="text-xs">
                    Bấm Quét lại để backfill kết nối từ DB nếu hệ thống vừa được nâng cấp.
                  </p>
                </div>
              ) : (
                <div className="divide-border bg-background-secondary divide-y">
                  {items.map((asset) => {
                    const isImage =
                      asset.category === 'image' || asset.mimeType?.startsWith('image/');
                    const firstRef = asset.references?.[0];
                    const canSelect = asset.kind === 'stored';
                    return (
                      <div
                        key={asset.id}
                        className="hover:bg-background-base/70 grid grid-cols-[36px_64px_1.5fr_95px_115px_1fr_175px] items-center gap-3 px-3.5 py-2.5 text-[13px]"
                      >
                        <div>
                          {canSelect ? (
                            <TableCheckbox
                              checked={selectedRowIds.has(asset.id)}
                              onCheckedChange={(_, shiftKey) =>
                                toggleRowSelection(asset.id, shiftKey)
                              }
                            />
                          ) : null}
                        </div>
                        <AssetThumbnail
                          asset={asset}
                          isImage={isImage}
                          failed={failedImageIds.has(asset.id)}
                          onError={() => markImageFailed(asset.id)}
                        />
                        <div className="min-w-0">
                          <p className="text-foreground-base truncate font-semibold">
                            {asset.originalName}
                          </p>
                          <p className="text-foreground-muted mt-0.5 truncate text-xs">
                            {statusLabels[asset.status]}
                            {asset.kind === 'legacy'
                              ? ` · ${legacyReasonLabels[asset.reason] ?? asset.reason}`
                              : ` · ${formatDateTime(asset.createdAt)}`}
                          </p>
                        </div>
                        <span className="text-foreground-secondary tabular-nums">
                          {asset.kind === 'legacy' ? '-' : formatBytes(asset.size)}
                        </span>
                        <span className="text-foreground-base text-xs font-semibold">
                          {providerLabels[asset.provider] ?? asset.provider}
                        </span>
                        <span className="text-foreground-muted truncate text-xs">
                          {firstRef
                            ? `${firstRef.entityType}:${firstRef.entityId} / ${firstRef.fieldName}`
                            : 'Chưa có kết nối'}
                        </span>
                        <div className="flex justify-end gap-1">
                          {asset.kind === 'stored' || isOpenableLegacy(asset.url) ? (
                            <IconButton
                              label="Mở file"
                              onClick={() => window.open(asset.url, '_blank')}
                              icon={<ExternalLink size={14} />}
                            />
                          ) : null}
                          <IconButton
                            label="Copy URL"
                            onClick={() => copyUrl(asset.url)}
                            icon={<Copy size={14} />}
                          />
                          {asset.kind === 'stored' ? (
                            <>
                              <IconButton
                                label="Gắn lại"
                                onClick={() => openRestoreModal(asset)}
                                icon={<Link2 size={14} />}
                              />
                              <IconButton
                                label="Đánh dấu không kết nối"
                                onClick={() => markOrphanMutation.mutate(asset.id)}
                                icon={<Unlink size={14} />}
                              />
                              <IconButton
                                label="Xóa vĩnh viễn"
                                onClick={() => confirmDelete(asset)}
                                icon={<Trash2 size={14} />}
                                danger
                              />
                            </>
                          ) : (
                            <span className="inline-flex h-7 items-center rounded-md border border-amber-500/30 px-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                              Legacy
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </FormSection>

      <AppDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => {
          if (!open) setRestoreTarget(null);
        }}
        title="Khôi phục / gắn lại file"
        description={restoreTarget?.originalName}
        maxWidth="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRestoreTarget(null)}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={submitRestore}
              disabled={restoreMutation.isPending}
              className={uiButtonPrimaryClass}
            >
              Gắn lại
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <TextInput
            label="Entity type"
            value={restoreForm.entityType}
            onChange={(value) => setRestoreForm((current) => ({ ...current, entityType: value }))}
          />
          <TextInput
            label="Entity ID"
            value={restoreForm.entityId}
            onChange={(value) => setRestoreForm((current) => ({ ...current, entityId: value }))}
          />
          <TextInput
            label="Field name"
            value={restoreForm.fieldName}
            onChange={(value) => setRestoreForm((current) => ({ ...current, fieldName: value }))}
          />
        </div>
      </AppDialog>
    </div>
  );
}

function AssetThumbnail({
  asset,
  isImage,
  failed,
  onError,
}: {
  asset: FileRow;
  isImage: boolean;
  failed: boolean;
  onError: () => void;
}) {
  return (
    <div className="border-border bg-background-secondary flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border">
      {asset.kind === 'stored' && isImage && !failed ? (
        <Image
          src={asset.url}
          alt={asset.originalName}
          width={48}
          height={48}
          unoptimized
          className="h-full w-full object-cover"
          onError={onError}
        />
      ) : isImage ? (
        <ImageIcon size={18} className="text-primary-500" />
      ) : (
        <FileText size={18} className="text-foreground-muted" />
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-background-base rounded-lg border px-3 py-2.5">
      <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wide">
        {label}
      </p>
      <p className="text-foreground-base mt-1 text-base font-bold tabular-nums">{value}</p>
    </div>
  );
}

function SelectFilter({
  value,
  onChange,
  options,
  labels,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  labels?: Record<string, string>;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={uiSelectClass}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {labels?.[option] ?? option}
        </option>
      ))}
    </select>
  );
}

function ActionButton({
  label,
  icon,
  loading,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`${uiButtonSecondaryClass} h-8 px-3 text-xs`}
    >
      {icon}
      {label}
    </button>
  );
}

function TextInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-foreground-secondary block text-[12px] font-semibold">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={uiInputClass}
      />
    </label>
  );
}

function IconButton({
  label,
  icon,
  onClick,
  danger,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
        danger
          ? 'border-red-500/30 text-red-400 hover:bg-red-500/10'
          : 'border-border text-foreground-muted hover:bg-background-secondary hover:text-foreground-base'
      }`}
    >
      {icon}
    </button>
  );
}
