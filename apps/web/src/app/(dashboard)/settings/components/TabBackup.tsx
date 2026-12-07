'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { useAuthorization } from '@/hooks/useAuthorization';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonDangerClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';
import {
  settingsApi,
  type BackupCatalogEntry,
  type BackupDataBlockCatalogEntry,
  type BackupInspectModuleResult,
  type BackupInspectResult,
} from '@/lib/api/settings.api';

function expandModules(
  selected: string[],
  modules: Array<Pick<BackupCatalogEntry, 'moduleId' | 'dependencies'>>,
) {
  const map = new Map(modules.map((entry) => [entry.moduleId, entry]));
  const visited = new Set<string>();
  const ordered: string[] = [];

  const visit = (moduleId: string) => {
    if (visited.has(moduleId)) return;
    visited.add(moduleId);

    const current = map.get(moduleId);
    if (!current) return;

    current.dependencies.forEach(visit);
    ordered.push(moduleId);
  };

  selected.forEach(visit);
  return ordered;
}

function collectRestoreBlockers(selected: string[], modules: BackupInspectModuleResult[]) {
  const selectedSet = new Set(selected);
  return selected
    .map((moduleId) => {
      const current = modules.find((entry) => entry.moduleId === moduleId);
      const blockers = (current?.requiredBy ?? []).filter((entry) => !selectedSet.has(entry));
      return {
        moduleId,
        blockers,
      };
    })
    .filter((entry) => entry.blockers.length > 0);
}

function sumRecordCounts(recordCounts: Record<string, number>) {
  return Object.values(recordCounts).reduce((total, value) => total + value, 0);
}

function modulesFromBlocks(
  blockIds: string[],
  dataBlocks: BackupDataBlockCatalogEntry[],
  availableModuleIds?: Set<string>,
) {
  const blockMap = new Map(dataBlocks.map((entry) => [entry.blockId, entry]));
  const selected = new Set<string>();

  for (const blockId of blockIds) {
    const block = blockMap.get(blockId as BackupDataBlockCatalogEntry['blockId']);
    if (!block) continue;

    for (const moduleId of block.moduleIds) {
      if (!availableModuleIds || availableModuleIds.has(moduleId)) {
        selected.add(moduleId);
      }
    }
  }

  return [...selected];
}

function isBlockAvailableForRestore(
  block: BackupDataBlockCatalogEntry,
  availableModuleIds: Set<string>,
) {
  return block.moduleIds.some((moduleId) => availableModuleIds.has(moduleId));
}

const inputClassName = uiInputClass;

const EMPTY_CATALOG_MODULES: BackupCatalogEntry[] = [];
const EMPTY_DATA_BLOCKS: BackupDataBlockCatalogEntry[] = [];

export function TabBackup() {
  const { isSuperAdmin } = useAuthorization();
  const canManageBackup = isSuperAdmin();
  const [exportBlocks, setExportBlocks] = useState<string[]>([]);
  const [destination, setDestination] = useState<'download' | 'google_drive'>('download');
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [inspectedBackup, setInspectedBackup] = useState<BackupInspectResult | null>(null);
  const [restoreBlocks, setRestoreBlocks] = useState<string[]>([]);
  const [isApplyingInspectResult, startInspectTransition] = useTransition();

  const catalogQuery = useQuery({
    queryKey: ['settings', 'backup-catalog'],
    queryFn: async () => settingsApi.getBackupCatalog(),
    staleTime: 5 * 60 * 1000,
  });

  const configQuery = useQuery({
    queryKey: ['settings', 'backup-configs'],
    queryFn: async () => settingsApi.getConfigs(),
    staleTime: 5 * 60 * 1000,
  });

  const catalogModules = catalogQuery.data?.modules ?? EMPTY_CATALOG_MODULES;
  const catalogDataBlocks = catalogQuery.data?.dataBlocks ?? EMPTY_DATA_BLOCKS;

  const exportModules = useMemo(
    () => modulesFromBlocks(exportBlocks, catalogDataBlocks),
    [catalogDataBlocks, exportBlocks],
  );

  const exportModulePreview = useMemo(
    () => expandModules(exportModules, catalogModules),
    [catalogModules, exportModules],
  );

  const inspectedModuleIds = useMemo(
    () => new Set((inspectedBackup?.modules ?? []).map((entry) => entry.moduleId)),
    [inspectedBackup?.modules],
  );

  const restoreModules = useMemo(
    () => modulesFromBlocks(restoreBlocks, catalogDataBlocks, inspectedModuleIds),
    [catalogDataBlocks, inspectedModuleIds, restoreBlocks],
  );

  const restoreModulePreview = useMemo(
    () => expandModules(restoreModules, inspectedBackup?.modules ?? []),
    [inspectedBackup?.modules, restoreModules],
  );

  const restoreBlockers = useMemo(
    () =>
      inspectedBackup ? collectRestoreBlockers(restoreModulePreview, inspectedBackup.modules) : [],
    [inspectedBackup, restoreModulePreview],
  );

  const incompatibleRestoreModules = useMemo(
    () =>
      (inspectedBackup?.modules ?? [])
        .filter((entry) => restoreModulePreview.includes(entry.moduleId) && !entry.compatible)
        .map((entry) => entry.moduleId),
    [inspectedBackup?.modules, restoreModulePreview],
  );

  const exportMutation = useMutation({
    mutationFn: async () =>
      settingsApi.exportBackup({
        modules: exportModules,
        destination,
        password: exportPassword,
      }),
    onSuccess: (result) => {
      if (result.kind === 'download') {
        const href = URL.createObjectURL(result.blob);
        const anchor = document.createElement('a');
        anchor.href = href;
        anchor.download = result.fileName;
        anchor.click();
        URL.revokeObjectURL(href);
        toast.success('Đã tạo file backup .appbak để tải xuống');
        return;
      }

      toast.success(`Đã lưu backup lên Google Drive: ${result.data.fileName}`);
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Không tạo được file backup');
    },
  });

  const inspectMutation = useMutation({
    mutationFn: async () => {
      if (!backupFile) {
        throw new Error('Cần chọn file backup để kiểm tra');
      }
      return settingsApi.inspectBackup(backupFile, restorePassword);
    },
    onSuccess: (result) => {
      startInspectTransition(() => {
        setInspectedBackup(result);
        const compatibleModuleIds = new Set(
          result.modules.filter((entry) => entry.compatible).map((entry) => entry.moduleId),
        );
        setRestoreBlocks(
          catalogDataBlocks
            .filter((block) =>
              block.moduleIds.some((moduleId) => compatibleModuleIds.has(moduleId)),
            )
            .map((block) => block.blockId),
        );
      });
      toast.success('Đã giải mã file backup và đọc được manifest');
    },
    onError: (error: any) => {
      setInspectedBackup(null);
      setRestoreBlocks([]);
      toast.error(error?.message || 'Không đọc được file backup');
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async () => {
      if (!backupFile) {
        throw new Error('Cần chọn file backup để khôi phục');
      }

      return settingsApi.restoreBackup({
        file: backupFile,
        password: restorePassword,
        modules: restoreModules,
        strategy: 'replace_selected',
      });
    },
    onSuccess: (result) => {
      toast.success(`Đã khôi phục ${result.restoredModules.length} module`);
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Khôi phục thất bại');
    },
  });

  const toggleExportBlock = (blockId: string) => {
    if (!canManageBackup) return;
    setExportBlocks((current) =>
      current.includes(blockId)
        ? current.filter((entry) => entry !== blockId)
        : [...current, blockId],
    );
  };

  const toggleRestoreBlock = (blockId: string) => {
    if (!canManageBackup) return;
    setRestoreBlocks((current) =>
      current.includes(blockId)
        ? current.filter((entry) => entry !== blockId)
        : [...current, blockId],
    );
  };

  const handleExport = () => {
    if (!canManageBackup) return;
    if (exportModules.length === 0) {
      toast.error('Cần chọn ít nhất 1 khối dữ liệu để backup');
      return;
    }
    if (exportPassword.length < 8) {
      toast.error('Mật khẩu backup phải có ít nhất 8 ký tự');
      return;
    }
    if (exportPassword !== exportPasswordConfirm) {
      toast.error('Mật khẩu xác nhận chưa khớp');
      return;
    }
    if (destination === 'google_drive' && !configQuery.data?.googleDriveEnabled) {
      toast.error('Google Drive chưa được bật trong cấu hình hệ thống');
      return;
    }

    exportMutation.mutate();
  };

  const handleInspect = () => {
    if (!canManageBackup) return;
    if (!backupFile) {
      toast.error('Cần chọn file .appbak');
      return;
    }
    if (restorePassword.length < 8) {
      toast.error('Mật khẩu backup phải có ít nhất 8 ký tự');
      return;
    }

    inspectMutation.mutate();
  };

  const handleRestore = () => {
    if (!canManageBackup) return;
    if (!inspectedBackup) {
      toast.error('Cần inspect file backup trước khi khôi phục');
      return;
    }
    if (restoreModules.length === 0) {
      toast.error('Cần chọn ít nhất 1 khối dữ liệu để khôi phục');
      return;
    }
    if (restoreBlockers.length > 0) {
      toast.error('Tập module khôi phục hiện tại chưa hợp lệ vì thiếu module phụ thuộc ngược');
      return;
    }
    if (incompatibleRestoreModules.length > 0) {
      toast.error('Có module không tương thích với app hiện tại');
      return;
    }

    restoreMutation.mutate();
  };

  if (!canManageBackup) {
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center gap-3">
        <AlertCircle size={18} />
        Tính năng backup chỉ dành cho SUP.
      </div>
    );
  }

  return (
    <div className="border-border bg-background-secondary w-full overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="border-border border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
              <Database size={15} />
            </div>
            <div>
              <h2 className="text-foreground-base text-[14px] font-semibold">
                Backup và khôi phục
              </h2>
              <p className="text-foreground-muted text-[12px]">
                Xuất file backup mã hóa (.appbak), kiểm tra và khôi phục theo khối dữ liệu.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-background-base/50 space-y-4 p-4">
        <section className="border-border bg-background-secondary space-y-4 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-foreground-base text-sm font-bold">Tạo backup</h3>
            </div>

            <button
              type="button"
              onClick={() => catalogQuery.refetch()}
              className="border-border/60 text-foreground-base hover:bg-background-secondary inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors"
            >
              <RefreshCw size={16} className={catalogQuery.isFetching ? 'animate-spin' : ''} />
              Làm mới
            </button>
          </div>

          {catalogQuery.isLoading ? (
            <div className="text-foreground-muted flex items-center gap-3 text-sm">
              <RefreshCw size={16} className="animate-spin" />
              Đang tải danh mục module backup...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {catalogDataBlocks.map((entry) => {
                const checked = exportBlocks.includes(entry.blockId);
                return (
                  <label
                    key={entry.blockId}
                    className={`flex items-start gap-3 rounded-2xl border px-4 py-4 ${
                      checked
                        ? 'border-primary-500 bg-primary-500/10'
                        : 'border-border/40 bg-background-base'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleExportBlock(entry.blockId)}
                      className="border-border/50 mt-1 h-4 w-4 rounded"
                    />
                    <div className="min-w-0">
                      <div className="text-foreground-base text-sm font-semibold">
                        {entry.label}
                      </div>
                      <div className="text-foreground-muted mt-2 text-xs">{entry.description}</div>
                      <div className="text-foreground-muted mt-2 text-xs">
                        Module: {entry.moduleIds.join(', ')}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Field label="Đích đến backup">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDestination('download')}
                  className={`rounded-2xl border px-4 py-4 text-left ${
                    destination === 'download'
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'border-border/40 bg-background-base'
                  }`}
                >
                  <div className="text-foreground-base flex items-center gap-2 text-sm font-semibold">
                    <Download size={16} />
                    Tải xuống máy
                  </div>
                  <div className="text-foreground-muted mt-2 text-xs">
                    Nhận 1 file `.appbak` để lưu trữ ngoài hệ thống.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setDestination('google_drive')}
                  disabled={!configQuery.data?.googleDriveEnabled}
                  className={`rounded-2xl border px-4 py-4 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
                    destination === 'google_drive'
                      ? 'border-primary-500 bg-primary-500/10'
                      : 'border-border/40 bg-background-base'
                  }`}
                >
                  <div className="text-foreground-base flex items-center gap-2 text-sm font-semibold">
                    <Cloud size={16} />
                    Lưu Google Drive
                  </div>
                  <div className="text-foreground-muted mt-2 text-xs">
                    Dùng folder backup đã cấu hình trong hệ thống.
                  </div>
                </button>
              </div>
            </Field>

            <Field label="Module sẽ được đóng gói">
              <div className="border-border/40 bg-background-base text-foreground-base rounded-2xl border px-4 py-4 text-sm">
                {exportModulePreview.length > 0 ? (
                  <div className="space-y-2">
                    <div>{exportModulePreview.join(', ')}</div>
                    <div className="text-foreground-muted text-xs">
                      Hệ thống tự động mở rộng dependency để file backup có thể dùng lại an toàn
                      hơn.
                    </div>
                  </div>
                ) : (
                  <div className="text-foreground-muted">Chưa chọn module nào.</div>
                )}
              </div>
            </Field>

            <Field label="Mật khẩu backup">
              <input
                type="password"
                value={exportPassword}
                onChange={(event) => setExportPassword(event.target.value)}
                className={inputClassName}
                placeholder="Nhập mật khẩu để mã hóa file .appbak"
              />
            </Field>

            <Field label="Xác nhận mật khẩu">
              <input
                type="password"
                value={exportPasswordConfirm}
                onChange={(event) => setExportPasswordConfirm(event.target.value)}
                className={inputClassName}
                placeholder="Nhập lại mật khẩu"
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleExport}
              disabled={exportMutation.isPending || catalogQuery.isLoading}
              className="bg-primary-500 hover:bg-primary-600 inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            >
              {exportMutation.isPending ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              Tạo backup
            </button>
          </div>
        </section>

        <section className="border-border/50 bg-background-elevated/60 space-y-6 rounded-2xl border p-6">
          <div>
            <h3 className="text-foreground-base text-sm font-bold">Khôi phục từ file `.appbak`</h3>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Field label="Chọn file backup">
              <label className="border-border/40 bg-background-base flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-4">
                <Upload size={18} className="text-foreground-muted" />
                <div className="min-w-0 flex-1">
                  <div className="text-foreground-base truncate text-sm font-semibold">
                    {backupFile?.name || 'Bấm để chọn file .appbak'}
                  </div>
                </div>
                <input
                  type="file"
                  accept=".appbak"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setBackupFile(file);
                    setInspectedBackup(null);
                    setRestoreBlocks([]);
                  }}
                />
              </label>
            </Field>

            <Field label="Mật khẩu backup">
              <input
                type="password"
                value={restorePassword}
                onChange={(event) => setRestorePassword(event.target.value)}
                className={inputClassName}
                placeholder="Nhập mật khẩu để inspect và restore"
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleInspect}
              disabled={inspectMutation.isPending}
              className="border-border/60 text-foreground-base hover:bg-background-secondary inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            >
              {inspectMutation.isPending || isApplyingInspectResult ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : (
                <RotateCcw size={16} />
              )}
              Inspect backup
            </button>
          </div>

          {inspectedBackup ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <InfoTile
                  label="Ung dung"
                  value={`${inspectedBackup.manifest.appId} • v${inspectedBackup.manifest.appVersion}`}
                />
                <InfoTile
                  label="Format"
                  value={`${inspectedBackup.manifest.formatName} • v${inspectedBackup.manifest.formatVersion}`}
                />
                <InfoTile
                  label="Tạo lúc"
                  value={new Date(inspectedBackup.manifest.createdAt).toLocaleString()}
                />
              </div>

              <div className="border-border/40 bg-background-base space-y-3 rounded-2xl border p-4">
                <div className="text-foreground-base text-sm font-semibold">
                  Cảnh báo từ file backup
                </div>
                {inspectedBackup.warnings.length > 0 ? (
                  inspectedBackup.warnings.map((warning) => (
                    <div key={warning} className="flex items-start gap-2 text-sm text-amber-100">
                      <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-300" />
                      <span>{warning}</span>
                    </div>
                  ))
                ) : (
                  <div className="text-foreground-muted text-sm">Không có cảnh báo bổ sung.</div>
                )}
              </div>

              <div className="space-y-3">
                <div className="text-foreground-base text-sm font-semibold">
                  Chọn khối dữ liệu cần khôi phục
                </div>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {catalogDataBlocks.map((entry) => {
                    const available = isBlockAvailableForRestore(entry, inspectedModuleIds);
                    const checked = restoreBlocks.includes(entry.blockId);
                    const blockModules = inspectedBackup.modules.filter((moduleEntry) =>
                      entry.moduleIds.includes(moduleEntry.moduleId),
                    );
                    const compatible = blockModules.some((moduleEntry) => moduleEntry.compatible);
                    const totalRecords = blockModules.reduce(
                      (total, moduleEntry) => total + sumRecordCounts(moduleEntry.recordCounts),
                      0,
                    );

                    return (
                      <label
                        key={entry.blockId}
                        className={`flex items-start gap-3 rounded-2xl border px-4 py-4 ${
                          checked
                            ? 'border-primary-500 bg-primary-500/10'
                            : 'border-border/40 bg-background-base'
                        } ${!available ? 'opacity-60' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!available || !compatible}
                          onChange={() => toggleRestoreBlock(entry.blockId)}
                          className="border-border/50 mt-1 h-4 w-4 rounded"
                        />
                        <div className="min-w-0">
                          <div className="text-foreground-base flex flex-wrap items-center gap-2 text-sm font-semibold">
                            <span>{entry.label}</span>
                            {available && compatible ? (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                                Có thể khôi phục
                              </span>
                            ) : available ? (
                              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-xs text-rose-300">
                                Không tương thích
                              </span>
                            ) : (
                              <span className="text-foreground-muted rounded-full bg-slate-500/15 px-2 py-0.5 text-xs">
                                Không có trong file
                              </span>
                            )}
                          </div>
                          <div className="text-foreground-muted mt-2 text-xs">
                            {entry.description}
                          </div>
                          <div className="text-foreground-muted mt-2 text-xs">
                            {totalRecords} bản ghi • Module trong file:{' '}
                            {blockModules.map((moduleEntry) => moduleEntry.moduleId).join(', ') ||
                              'Không có'}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="border-border/40 bg-background-base rounded-2xl border p-4">
                  <div className="text-foreground-base text-sm font-semibold">
                    Tập module sẽ được restore
                  </div>
                  <div className="text-foreground-base mt-2 text-sm">
                    {restoreModulePreview.length > 0
                      ? restoreModulePreview.join(', ')
                      : 'Chưa chọn module nào.'}
                  </div>
                  <div className="text-foreground-muted mt-2 text-xs">
                    Backend sẽ tự động mở rộng dependency trước khi xóa/nạp lại dữ liệu.
                  </div>
                </div>

                <div className="border-border/40 bg-background-base rounded-2xl border p-4">
                  <div className="text-foreground-base text-sm font-semibold">
                    Điều kiện trước khi restore
                  </div>
                  {restoreBlockers.length > 0 ? (
                    <div className="mt-2 space-y-2 text-sm text-rose-300">
                      {restoreBlockers.map((entry) => (
                        <div key={entry.moduleId}>
                          {entry.moduleId} cần chọn kèm: {entry.blockers.join(', ')}
                        </div>
                      ))}
                    </div>
                  ) : incompatibleRestoreModules.length > 0 ? (
                    <div className="mt-2 space-y-2 text-sm text-rose-300">
                      {incompatibleRestoreModules.map((moduleId) => (
                        <div key={moduleId}>
                          {moduleId} chưa có adapter import từ version trong file.
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center gap-2 text-sm text-emerald-300">
                      <CheckCircle2 size={16} />
                      Tập module restore hợp lệ theo ranh giới version và dependency hiện tại.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={restoreMutation.isPending}
                  className="bg-primary-500 hover:bg-primary-600 inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {restoreMutation.isPending ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <RotateCcw size={16} />
                  )}
                  Khôi phục dữ liệu
                </button>
              </div>
            </div>
          ) : null}
        </section>

        {/* ─── Full Data Delete Section ─── */}
        <PurgeSection />
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-foreground-base text-sm font-bold">{label}</label>
      {children}
    </div>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border/40 bg-background-base rounded-2xl border p-4">
      <div className="text-foreground-muted text-xs font-semibold uppercase tracking-wide">
        {label}
      </div>
      <div className="text-foreground-base mt-2 text-sm font-semibold">{value}</div>
    </div>
  );
}

function PurgeSection() {
  const [superAdminPassword, setSuperAdminPassword] = useState('');
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  const purgeMutation = useMutation({
    mutationFn: () => settingsApi.purgeData(superAdminPassword),
    onSuccess: (result) => {
      toast.success(`Đã xóa toàn bộ dữ liệu (${result.purgedModules.length} module)`);
      setSuperAdminPassword('');
      setShowConfirmDialog(false);
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Xóa dữ liệu thất bại');
    },
  });

  const handlePurge = () => {
    if (!superAdminPassword.trim()) {
      toast.error('Cần nhập mật khẩu để xóa toàn bộ dữ liệu');
      return;
    }
    purgeMutation.mutate();
  };

  return (
    <section>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowConfirmDialog(true)}
          disabled={purgeMutation.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Trash2 size={16} />
          Xóa toàn bộ dữ liệu
        </button>
      </div>

      <AppDialog
        open={showConfirmDialog}
        onOpenChange={(open) => {
          setShowConfirmDialog(open);
          if (!open) setSuperAdminPassword('');
        }}
        title="Xác nhận xóa toàn bộ dữ liệu"
        description="Hành động này không thể hoàn tác."
        icon={
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-500">
            <AlertTriangle size={20} />
          </div>
        }
        maxWidth="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setShowConfirmDialog(false);
                setSuperAdminPassword('');
              }}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handlePurge}
              disabled={!superAdminPassword.trim() || purgeMutation.isPending}
              className={uiButtonDangerClass}
            >
              {purgeMutation.isPending ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : (
                <Trash2 size={15} />
              )}
              Xóa toàn bộ dữ liệu
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            Dữ liệu vận hành trong hệ thống sẽ bị xóa sau khi mật khẩu được xác thực.
          </div>

          <Field label="Mật khẩu xác nhận">
            <input
              type="password"
              value={superAdminPassword}
              onChange={(event) => setSuperAdminPassword(event.target.value)}
              className={inputClassName}
              placeholder="Nhập mật khẩu"
              autoComplete="current-password"
              autoFocus
            />
          </Field>
        </div>
      </AppDialog>
    </section>
  );
}
