'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ClipboardList,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { aiApi, type AiDefinition, type AiTool } from '@/lib/api/ai.api';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';

type Props = {
  canRead: boolean;
  canWrite: boolean;
  definitions: AiDefinition[];
  onDefinitionsChange: (definitions: AiDefinition[]) => void;
};

type DefinitionForm = {
  name: string;
  description: string;
  systemPrompt: string;
  maxInputChars: number;
  maxOutputTokens: number;
  timeoutMs: number;
  requestsPerMinute: number;
  dailyTokenLimit: number;
  maxToolCalls: number;
  maxConversationMessages: number;
  allowedToolNames: string[];
  enabled: boolean;
};

const emptyForm: DefinitionForm = {
  name: '',
  description: '',
  systemPrompt: '',
  maxInputChars: 12000,
  maxOutputTokens: 4096,
  timeoutMs: 30000,
  requestsPerMinute: 30,
  dailyTokenLimit: 100000,
  maxToolCalls: 10,
  maxConversationMessages: 50,
  allowedToolNames: [],
  enabled: true,
};

const toForm = (definition: AiDefinition): DefinitionForm => ({
  name: definition.name,
  description: definition.description ?? '',
  systemPrompt: definition.systemPrompt,
  maxInputChars: definition.maxInputChars,
  maxOutputTokens: definition.maxOutputTokens,
  timeoutMs: definition.timeoutMs,
  requestsPerMinute: definition.requestsPerMinute,
  dailyTokenLimit: definition.dailyTokenLimit,
  maxToolCalls: definition.maxToolCalls,
  maxConversationMessages: definition.maxConversationMessages,
  allowedToolNames: definition.allowedToolNames,
  enabled: definition.enabled,
});

const toPayload = (form: DefinitionForm) => ({
  name: form.name.trim(),
  description: form.description.trim() || undefined,
  systemPrompt: form.systemPrompt.trim(),
  enabled: form.enabled,
  allowedToolNames: form.allowedToolNames,
  maxInputChars: Number(form.maxInputChars),
  maxOutputTokens: Number(form.maxOutputTokens),
  timeoutMs: Number(form.timeoutMs),
  requestsPerMinute: Number(form.requestsPerMinute),
  dailyTokenLimit: Number(form.dailyTokenLimit),
  maxToolCalls: Number(form.maxToolCalls),
  maxConversationMessages: Number(form.maxConversationMessages),
});

const permissionGroup = (permission: string) =>
  permission.includes('.read')
    ? 'Quyen doc'
    : permission.includes('.update')
      ? 'Quyen ghi'
      : 'Quyen he thong';

export function AiManagementPanel({ canRead, canWrite, definitions, onDefinitionsChange }: Props) {
  const [tools, setTools] = useState<AiTool[]>([]);
  const [form, setForm] = useState<DefinitionForm>({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const groupedTools = useMemo(
    () => ({
      read: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen doc'),
      write: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen ghi'),
      system: tools.filter((tool) => permissionGroup(tool.permission) === 'Quyen he thong'),
    }),
    [tools],
  );

  useEffect(() => {
    if (!canRead) return;
    void aiApi
      .listTools()
      .then(setTools)
      .catch(() => setNotice('Khong tai duoc danh sach quyen AI.'));
  }, [canRead]);

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
    setIsModalOpen(true);
    setNotice(null);
  };
  const openDetail = (definition: AiDefinition) => {
    setEditingId(definition.id);
    setForm(toForm(definition));
    setIsModalOpen(true);
    setNotice(null);
  };
  const closeModal = () => {
    if (!busy) {
      setEditingId(null);
      setIsModalOpen(false);
      setForm({ ...emptyForm });
    }
  };
  const replaceDefinition = (updated: AiDefinition) =>
    onDefinitionsChange(definitions.map((item) => (item.id === updated.id ? updated : item)));

  const saveDefinition = async (event: FormEvent) => {
    event.preventDefault();
    if (!canWrite || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const payload = toPayload(form);
      const result = editingId
        ? await aiApi.updateDefinition(editingId, payload)
        : await aiApi.createDefinition(payload);
      onDefinitionsChange(
        editingId
          ? definitions.map((item) => (item.id === result.id ? result : item))
          : [...definitions, result],
      );
      setBusy(false);
      closeModal();
      setNotice('Da luu dinh nghia AI.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Khong luu duoc dinh nghia AI.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (definition: AiDefinition) => {
    if (!canWrite || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await aiApi.updateDefinition(definition.id, { enabled: !definition.enabled });
      replaceDefinition(updated);
      if (editingId === definition.id)
        setForm((current) => ({ ...current, enabled: updated.enabled }));
    } catch {
      setNotice('Khong cap nhat duoc trang thai dinh nghia.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (definition: AiDefinition) => {
    if (
      !canWrite ||
      busy ||
      !(await confirmDialog({
        title: 'Khôi phục định nghĩa về mặc định?',
        description: `Định nghĩa "${definition.name}" sẽ trở về cấu hình gốc.`,
        confirmText: 'Khôi phục',
        variant: 'warning',
      }))
    )
      return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await aiApi.restoreDefinition(definition.id);
      replaceDefinition(result);
      setForm(toForm(result));
      setNotice('Đã khôi phục định nghĩa mặc định.');
    } catch {
      setNotice('Không khôi phục được định nghĩa.');
    } finally {
      setBusy(false);
    }
  };

  const restoreAll = async () => {
    if (
      !canWrite ||
      busy ||
      !(await confirmDialog({
        title: 'Khôi phục tất cả định nghĩa hệ thống về mặc định?',
        description: 'Mọi chỉnh sửa trên định nghĩa hệ thống sẽ bị ghi đè.',
        confirmText: 'Khôi phục tất cả',
        variant: 'warning',
      }))
    )
      return;
    setBusy(true);
    setNotice(null);
    try {
      onDefinitionsChange(await aiApi.restoreDefinitions());
      setNotice('Đã khôi phục các định nghĩa mặc định.');
    } catch {
      setNotice('Không khôi phục được các định nghĩa.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (definition: AiDefinition) => {
    if (
      !canWrite ||
      definition.source === 'SYSTEM' ||
      !(await confirmDialog({
        title: 'Xóa định nghĩa tùy chỉnh này?',
        description: `Định nghĩa "${definition.name}" sẽ bị xóa vĩnh viễn.`,
        confirmText: 'Xóa',
        variant: 'danger',
      }))
    )
      return;
    setBusy(true);
    setNotice(null);
    try {
      await aiApi.deleteDefinition(definition.id);
      onDefinitionsChange(definitions.filter((item) => item.id !== definition.id));
      setBusy(false);
      closeModal();
      setNotice('Đã xóa định nghĩa.');
    } catch {
      setNotice('Không xóa được định nghĩa.');
    } finally {
      setBusy(false);
    }
  };

  const toggleTool = (name: string) =>
    setForm((current) => ({
      ...current,
      allowedToolNames: current.allowedToolNames.includes(name)
        ? current.allowedToolNames.filter((item) => item !== name)
        : [...current.allowedToolNames, name],
    }));

  if (!canRead) return null;

  return (
    <section className="border-border bg-background-secondary space-y-4 rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-primary-600 dark:text-primary-400 flex items-center gap-2">
            <ClipboardList size={15} />
            <span className="text-[11px] font-bold uppercase tracking-wider">AI definitions</span>
          </div>
          <h2 className="text-foreground-base mt-0.5 text-[15px] font-bold">Định nghĩa AI</h2>
          <p className="text-foreground-muted mt-0.5 text-xs">
            Prompt, quyền truy cập và giới hạn runtime của từng vai trò AI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canWrite ? (
            <button
              type="button"
              onClick={() => void restoreAll()}
              className={`${uiButtonSecondaryClass} h-8 px-3 text-xs`}
            >
              <RotateCcw size={13} />
              Khôi phục mặc định
            </button>
          ) : null}
          {canWrite ? (
            <button
              type="button"
              onClick={openAdd}
              aria-label="Thêm định nghĩa"
              title="Thêm định nghĩa"
              className={`${uiButtonPrimaryClass} h-8 px-3 text-xs`}
            >
              <Plus size={14} />
              Thêm
            </button>
          ) : null}
        </div>
      </div>

      {notice ? (
        <div className="border-primary-500/20 bg-primary-500/5 text-foreground-secondary flex items-center gap-2 rounded-lg border p-3 text-xs">
          <Check size={14} className="text-primary-600" />
          {notice}
        </div>
      ) : null}

      {definitions.length === 0 ? (
        <div className="border-border text-foreground-muted rounded-xl border border-dashed p-8 text-center text-sm">
          Chưa có định nghĩa AI.
        </div>
      ) : (
        <div className="divide-border border-border divide-y overflow-hidden rounded-xl border">
          {definitions.map((definition) => (
            <button
              key={definition.id}
              type="button"
              onClick={() => openDetail(definition)}
              className="bg-background-secondary hover:bg-background-base flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition"
            >
              <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                <Pencil size={14} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-foreground-base flex flex-wrap items-center gap-2 text-[13.5px] font-semibold">
                  <span className="truncate">{definition.name}</span>
                  <span className="text-foreground-muted text-[10px] uppercase">
                    {definition.source}
                  </span>
                  <span
                    className={`text-[10px] uppercase ${definition.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}
                  >
                    {definition.enabled ? 'enabled' : 'disabled'}
                  </span>
                </span>
                <span className="text-foreground-muted mt-0.5 block truncate text-xs">
                  {definition.key} · {definition.allowedToolNames.length} tool ·{' '}
                  {definition.maxOutputTokens.toLocaleString()} output tokens
                </span>
              </span>
              <span className="text-foreground-muted hidden text-right text-xs sm:block">
                Revision {definition.currentRevision}
              </span>
              <span className="text-foreground-muted">›</span>
            </button>
          ))}
        </div>
      )}

      <AppDialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
        eyebrow="AI definition"
        title={editingId ? 'Chi tiết và sửa định nghĩa' : 'Thêm định nghĩa mới'}
        description="Model và provider được chọn ở cấu hình AI."
        maxWidth="3xl"
      >
        {canWrite ? (
          <form onSubmit={saveDefinition} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-foreground-secondary space-y-1.5 text-xs font-semibold">
                <span>Tên</span>
                <input
                  required
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  className={uiInputClass}
                />
              </label>
              <label className="text-foreground-secondary space-y-1.5 text-xs font-semibold">
                <span>Trạng thái</span>
                <select
                  value={form.enabled ? 'enabled' : 'disabled'}
                  onChange={(event) =>
                    setForm({ ...form, enabled: event.target.value === 'enabled' })
                  }
                  className={uiSelectClass}
                >
                  <option value="enabled">Đang bật</option>
                  <option value="disabled">Đang tắt</option>
                </select>
              </label>
            </div>
            <label className="text-foreground-secondary block space-y-1.5 text-xs font-semibold">
              <span>Mô tả</span>
              <input
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className={uiInputClass}
              />
            </label>
            <label className="text-foreground-secondary block space-y-1.5 text-xs font-semibold">
              <span>System prompt</span>
              <textarea
                required
                value={form.systemPrompt}
                onChange={(event) => setForm({ ...form, systemPrompt: event.target.value })}
                rows={5}
                className={`${uiTextareaClass} resize-y`}
              />
            </label>
            <div>
              <p className="text-foreground-secondary mb-2 text-xs font-semibold">
                Quyền và tool được phép
              </p>
              {tools.length === 0 ? (
                <p className="border-border text-foreground-muted rounded-lg border p-3 text-xs">
                  Không tải được danh sách tool.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['read', 'write', 'system'] as const).map((group) => (
                    <div
                      key={group}
                      className="border-border bg-background-base space-y-2 rounded-lg border p-3"
                    >
                      <p className="text-foreground-base text-xs font-semibold">
                        {group === 'read'
                          ? 'Quyền đọc'
                          : group === 'write'
                            ? 'Quyền ghi'
                            : 'Quyền hệ thống'}
                      </p>
                      {groupedTools[group].map((tool) => (
                        <label
                          key={tool.name}
                          className="text-foreground-muted flex items-start gap-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={form.allowedToolNames.includes(tool.name)}
                            onChange={() => toggleTool(tool.name)}
                            className="border-input-border bg-input text-primary-600 mt-0.5 rounded"
                          />
                          <span>
                            <span className="text-foreground-base block font-medium">
                              {tool.name}
                            </span>
                            <span>{tool.permission}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['maxInputChars', 'Ký tự input'],
                  ['maxOutputTokens', 'Token output'],
                  ['timeoutMs', 'Timeout ms'],
                  ['maxToolCalls', 'Số lần gọi tool'],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="text-foreground-secondary space-y-1.5 text-xs font-semibold"
                >
                  <span>{label}</span>
                  <input
                    type="number"
                    value={form[field]}
                    onChange={(event) => setForm({ ...form, [field]: Number(event.target.value) })}
                    className={uiInputClass}
                  />
                </label>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(
                [
                  ['requestsPerMinute', 'Requests/phút'],
                  ['dailyTokenLimit', 'Token/ngày'],
                  ['maxConversationMessages', 'Số tin nhắn'],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="text-foreground-secondary space-y-1.5 text-xs font-semibold"
                >
                  <span>{label}</span>
                  <input
                    type="number"
                    value={form[field]}
                    onChange={(event) => setForm({ ...form, [field]: Number(event.target.value) })}
                    className={uiInputClass}
                  />
                </label>
              ))}
            </div>
            <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <div className="flex gap-2">
                {editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const definition = definitions.find((item) => item.id === editingId);
                      if (definition) void toggle(definition);
                    }}
                    disabled={busy}
                    className={`${uiButtonSecondaryClass} h-8 px-3 text-xs`}
                  >
                    <Power size={13} />
                    {form.enabled ? 'Tắt định nghĩa' : 'Bật định nghĩa'}
                  </button>
                ) : null}
                {editingId &&
                definitions.find((item) => item.id === editingId)?.source === 'SYSTEM' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const definition = definitions.find((item) => item.id === editingId);
                      if (definition) void restore(definition);
                    }}
                    disabled={busy}
                    aria-label="Khôi phục mặc định"
                    title="Khôi phục mặc định"
                    className={`${uiButtonSecondaryClass} h-8 px-2.5`}
                  >
                    <RotateCcw size={14} />
                  </button>
                ) : null}
                {editingId &&
                definitions.find((item) => item.id === editingId)?.source !== 'SYSTEM' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const definition = definitions.find((item) => item.id === editingId);
                      if (definition) void remove(definition);
                    }}
                    disabled={busy}
                    aria-label="Xóa định nghĩa"
                    title="Xóa định nghĩa"
                    className="inline-flex h-8 items-center justify-center rounded-lg border border-red-500/25 px-2.5 text-red-600 hover:bg-red-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={closeModal} className={uiButtonSecondaryClass}>
                  <X size={15} />
                  Hủy
                </button>
                <button type="submit" disabled={busy} className={uiButtonPrimaryClass}>
                  <Save size={15} />
                  {busy ? 'Đang lưu...' : 'Lưu định nghĩa'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <p className="text-foreground-muted text-sm">Bạn chỉ có quyền xem định nghĩa AI.</p>
        )}
      </AppDialog>
    </section>
  );
}
