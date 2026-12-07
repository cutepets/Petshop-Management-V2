'use client';
import Image from 'next/image';

import { use, useEffect, useMemo, useState, useRef, KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { buildProductVariantName, resolveProductVariantLabels } from '@petshop/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Save,
  Send,
  XCircle,
  Package,
  Calculator,
  MapPin,
  Minus,
  Plus,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { stockCountApi } from '@/lib/api/stock-count.api';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
} from '@/components/ui/form-layout';

function formatDate(value: string | Date) {
  return new Date(value).toLocaleDateString('vi-VN');
}

function getVariantLabel(productName?: string | null, variant?: any) {
  if (!variant) return '';
  const labels = resolveProductVariantLabels(productName, variant);
  return buildProductVariantName(null, labels.variantLabel, labels.unitLabel) || variant.name || '';
}

function safeCalc(expr: unknown): number | null {
  if (!expr || typeof expr !== 'string') return null;
  const normalized = expr.replace(/[xX×]/g, '*').replace(/[^0-9+\-*/().]/g, '');
  if (!normalized) return null;
  try {
    const result = Function('"use strict"; return (' + normalized + ')')();
    return typeof result === 'number' && isFinite(result) ? Math.round(result * 1000) / 1000 : null;
  } catch {
    return null;
  }
}

export default function ShiftCountingPage({ params }: { params: Promise<{ shiftId: string }> }) {
  const { shiftId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [variances, setVariances] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savedVariances, setSavedVariances] = useState<Record<string, string>>({});
  const [showQuickCalc, setShowQuickCalc] = useState(false);
  const [quickCalc, setQuickCalc] = useState<Record<string, string>>({});

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const { data: shiftResponse, isLoading } = useQuery({
    queryKey: ['stock-count-shift', shiftId],
    queryFn: () => stockCountApi.getShiftSession(shiftId),
  });

  const shift = (shiftResponse as any)?.data ?? null;
  const items = useMemo(() => shift?.items ?? [], [shift?.items]);
  const branch = shift?.session?.branch ?? null;

  useEffect(() => {
    const saved = localStorage.getItem(`quick-calc-${shiftId}`);
    if (saved) {
      try {
        setQuickCalc(JSON.parse(saved));
      } catch {
        /* ignore */
      }
    }
  }, [shiftId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      localStorage.setItem(`quick-calc-${shiftId}`, JSON.stringify(quickCalc));
    }, 500);
    return () => clearTimeout(timeout);
  }, [quickCalc, shiftId]);

  useEffect(() => {
    if (!items.length) return;
    const nextVariances: Record<string, string> = {};
    const nextSaved: Record<string, string> = {};
    const nextNotes: Record<string, string> = {};
    for (const item of items) {
      const val =
        item.variance === null || item.variance === undefined ? '' : String(item.variance);
      nextVariances[item.id] = val;
      nextSaved[item.id] = val;
      nextNotes[item.id] = item.notes ?? '';
    }
    setVariances(nextVariances);
    setSavedVariances(nextSaved);
    setNotes(nextNotes);
  }, [items]);

  const submitCountMutation = useMutation({
    mutationFn: ({
      itemId,
      data,
    }: {
      itemId: string;
      data: { variance: number; notes?: string };
    }) => stockCountApi.submitCountItem(itemId, data),
    onSuccess: (_, variables) => {
      setSavedVariances((prev) => ({
        ...prev,
        [variables.itemId]: String(variables.data.variance),
      }));
      queryClient.invalidateQueries({ queryKey: ['stock-count-session'] });
      queryClient.invalidateQueries({ queryKey: ['stock-count-progress'] });
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => stockCountApi.completeShiftSession(shiftId),
    onSuccess: () => {
      toast.success('Ca kiểm đã được gửi quản lý duyệt.');
      router.push('/inventory/counting');
    },
  });

  const handleVarianceChange = (itemId: string, value: string) => {
    if (value === '' || /^-?\d+$/.test(value)) {
      setVariances((cur) => ({ ...cur, [itemId]: value }));
    }
  };

  const adjustVariance = (itemId: string, delta: 1 | -1) => {
    const cur = variances[itemId];
    const num = cur === '' || cur === undefined ? 0 : Number(cur);
    handleVarianceChange(itemId, String(num + delta));
  };

  const saveItem = async (itemId: string) => {
    const raw = variances[itemId];
    if (raw === '' || raw === undefined) return;
    if (savedVariances[itemId] === raw) return;
    try {
      await submitCountMutation.mutateAsync({
        itemId,
        data: { variance: Number(raw), notes: notes[itemId] },
      });
    } catch (err) {
      console.error('Failed to save item', itemId, err);
    }
  };

  const handleSaveAll = async () => {
    const dirty = items.filter(
      (item: any) => variances[item.id] !== '' && variances[item.id] !== savedVariances[item.id],
    );
    if (dirty.length === 0) return;
    try {
      await Promise.all(
        dirty.map((item: any) =>
          submitCountMutation.mutateAsync({
            itemId: item.id,
            data: { variance: Number(variances[item.id]), notes: notes[item.id] },
          }),
        ),
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? 'Có lỗi khi lưu các thay đổi.';
      toast.error(Array.isArray(msg) ? msg.join('\n') : msg);
    }
  };

  const handleComplete = async () => {
    if (!items.every((item: any) => variances[item.id] !== '')) {
      toast.error('Vui lòng nhập chênh lệch cho toàn bộ sản phẩm trước khi hoàn thành ca.');
      return;
    }
    if (
      items.some(
        (item: any) => variances[item.id] !== '' && variances[item.id] !== savedVariances[item.id],
      )
    ) {
      toast.error('Bạn đang có dữ liệu chưa lưu! Vui lòng nhấn "Lưu tất cả" trước khi hoàn thành.');
      return;
    }
    if (!(await confirmDialog('Xác nhận hoàn thành ca kiểm này?'))) return;
    try {
      await completeMutation.mutateAsync();
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? 'Không thể hoàn thành ca kiểm này.';
      toast.error(Array.isArray(msg) ? msg.join('\n') : msg);
    }
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>, idx: number, itemId: string) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      inputRefs.current[idx + 1]?.focus();
      inputRefs.current[idx + 1]?.select();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      inputRefs.current[idx - 1]?.focus();
      inputRefs.current[idx - 1]?.select();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      adjustVariance(itemId, 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      adjustVariance(itemId, -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      saveItem(itemId);
      inputRefs.current[idx + 1]?.focus();
      inputRefs.current[idx + 1]?.select();
    }
  };

  if (isLoading)
    return <div className="text-foreground-muted p-8 text-center text-sm">Đang tải ca kiểm...</div>;
  if (!shift)
    return <div className="text-error p-8 text-center text-sm">Không tìm thấy ca kiểm</div>;

  const completedCount = items.filter((item: any) => variances[item.id] !== '').length;
  const dirtyCount = items.filter(
    (item: any) => variances[item.id] !== '' && variances[item.id] !== savedVariances[item.id],
  ).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Header */}
      <div className="border-border bg-background-secondary shadow-xs flex flex-col gap-3 rounded-xl border px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="text-foreground-base truncate text-lg font-bold">
            {shift.shiftLabel ?? shift.shift}
          </h2>
          <div className="text-foreground-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="tabular-nums">
              Ngày kiểm: {shift.countDate ? formatDate(shift.countDate) : '—'}
            </span>
            {shift.counter?.fullName ? (
              <span>
                · Người kiểm:{' '}
                <strong className="text-foreground-base">{shift.counter.fullName}</strong>
              </span>
            ) : null}
            {branch ? (
              <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                <MapPin size={11} />
                {branch.name}
                {branch.code ? ` (${branch.code})` : ''}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowQuickCalc((v) => !v)}
            className={`${uiButtonSecondaryClass} ${
              showQuickCalc
                ? 'border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-400'
                : ''
            }`}
          >
            <Calculator size={15} />
            {showQuickCalc ? 'Ẩn tính nhanh' : 'Tính nhanh'}
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={submitCountMutation.isPending || shift.status !== 'DRAFT' || dirtyCount === 0}
            className={`relative ${uiButtonSecondaryClass} border-blue-500/30 text-blue-600 hover:bg-blue-500/10 dark:text-blue-400`}
          >
            <Save size={15} /> Lưu tất cả
            {dirtyCount > 0 ? (
              <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold tabular-nums text-white">
                {dirtyCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={handleComplete}
            disabled={completeMutation.isPending || shift.status !== 'DRAFT'}
            className={uiButtonPrimaryClass}
          >
            <Send size={15} /> Hoàn thành ca
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border px-3 py-2 text-center">
          <div className="text-foreground-base text-lg font-bold tabular-nums">{items.length}</div>
          <div className="text-foreground-muted text-[11px]">Tổng dòng hàng</div>
        </div>
        <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border px-3 py-2 text-center">
          <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {completedCount}
          </div>
          <div className="text-foreground-muted text-[11px]">Đã nhập chênh lệch</div>
        </div>
        <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border px-3 py-2 text-center">
          <div className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {items.length - completedCount}
          </div>
          <div className="text-foreground-muted text-[11px]">Còn lại</div>
        </div>
      </div>

      {/* Table */}
      <div className="border-border bg-background-secondary shadow-xs flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border">
        <div className="custom-scrollbar min-w-0 flex-1 overflow-auto">
          <table className="w-full min-w-[780px] border-collapse text-[13px]">
            <thead className="bg-background-tertiary sticky top-0 z-10 shadow-[0_1px_0_var(--color-border)]">
              <tr className="border-border text-foreground-secondary h-9 border-b text-[11.5px] font-bold uppercase tracking-wider">
                <th className="w-12 px-2.5 py-2 text-center">Ảnh</th>
                <th className="w-28 px-2.5 py-2 text-left">Mã SP</th>
                <th className="min-w-[180px] px-2.5 py-2 text-left">Tên sản phẩm</th>
                {showQuickCalc ? (
                  <>
                    <th className="border-border bg-primary-500/5 w-px border-l py-2 pl-2 pr-1 text-left">
                      Tính nhanh
                    </th>
                    <th className="border-border bg-primary-500/5 w-14 border-r px-2 py-2 text-right">
                      KQ
                    </th>
                  </>
                ) : null}
                <th className="w-24 px-2.5 py-2 text-right">Hệ thống</th>
                <th className="w-36 px-2.5 py-2 text-center">Chênh lệch</th>
                <th className="w-24 px-2.5 py-2 text-right">Thực tế</th>
                <th className="min-w-[140px] px-2.5 py-2 text-left">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-border/60 bg-background-secondary divide-y">
              {items.map((item: any, idx: number) => {
                const varianceValue = variances[item.id];
                const isDirty = varianceValue !== '' && varianceValue !== savedVariances[item.id];
                const parsedVariance =
                  varianceValue === '' || varianceValue === undefined
                    ? null
                    : Number(varianceValue);
                const actualQuantity =
                  parsedVariance === null
                    ? null
                    : Math.max(0, (item.systemQuantity ?? 0) + parsedVariance);
                const sysQty = item.systemQuantity ?? 0;
                const isLargeVariance =
                  sysQty > 0 && parsedVariance !== null && Math.abs(parsedVariance) / sysQty > 0.1;

                let varianceTone = 'text-foreground-muted';
                if (parsedVariance !== null) {
                  varianceTone =
                    parsedVariance === 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : parsedVariance > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400';
                }

                const productImgUrl = item.variant?.image ?? item.product?.image;
                const expr = quickCalc[item.id] ?? '';
                const calcResult = safeCalc(expr);
                const canEdit = shift.status === 'DRAFT';

                return (
                  <tr
                    key={item.id}
                    className={`hover:bg-background-tertiary/60 h-9 transition-colors ${
                      isDirty ? 'bg-amber-500/8' : ''
                    } ${isLargeVariance && !isDirty ? 'bg-red-500/5' : ''}`}
                  >
                    <td className="px-2.5 py-1.5">
                      <div className="group/imgcell border-border bg-background-tertiary relative mx-auto flex h-7 w-7 shrink-0 items-center justify-center rounded border">
                        {productImgUrl ? (
                          <>
                            <Image
                              src={productImgUrl}
                              alt=""
                              className="h-7 w-7 rounded object-cover"
                              width={400}
                              height={400}
                              unoptimized
                            />
                            <div className="pointer-events-none absolute left-9 top-0 z-50 hidden group-hover/imgcell:block">
                              <Image
                                src={productImgUrl}
                                alt=""
                                className="border-border bg-background-secondary h-44 w-44 max-w-none rounded-xl border-2 object-cover shadow-2xl"
                                width={400}
                                height={400}
                                unoptimized
                              />
                            </div>
                          </>
                        ) : (
                          <Package size={14} className="text-foreground-muted" />
                        )}
                      </div>
                    </td>

                    <td className="px-2.5 py-1.5">
                      <span className="bg-primary-500/10 text-primary-600 dark:text-primary-400 rounded-md px-2 py-0.5 font-mono text-xs font-semibold">
                        {item.variant?.sku ?? item.product?.sku ?? '—'}
                      </span>
                    </td>

                    <td className="min-w-[180px] px-2.5 py-1.5">
                      <div className="text-foreground-base font-medium leading-tight">
                        {item.product?.name ?? 'Sản phẩm'}
                      </div>
                      {item.variant ? (
                        <div className="text-foreground-muted text-[11.5px]">
                          ↳ {getVariantLabel(item.product?.name, item.variant)}
                        </div>
                      ) : null}
                    </td>

                    {showQuickCalc ? (
                      <>
                        <td className="border-border bg-primary-500/5 w-px border-l px-1 py-1.5">
                          <input
                            type="text"
                            value={expr}
                            onChange={(e) =>
                              setQuickCalc((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            size={Math.max(7, (expr || '').length + 1)}
                            className="border-input-border bg-input text-foreground-base focus:border-primary-500 block rounded border px-2 py-1 font-mono text-xs focus:outline-none"
                            disabled={!canEdit}
                          />
                        </td>
                        <td
                          className={`border-border bg-primary-500/5 w-14 border-r px-2 py-1.5 text-right font-mono text-xs font-semibold tabular-nums ${
                            calcResult !== null
                              ? 'text-primary-600 dark:text-primary-400'
                              : 'text-foreground-muted'
                          }`}
                        >
                          {calcResult !== null ? calcResult : '—'}
                        </td>
                      </>
                    ) : null}

                    <td className="text-foreground-base px-2.5 py-1.5 text-right font-semibold tabular-nums">
                      {item.systemQuantity ?? 0}
                    </td>

                    <td className="px-2.5 py-1.5">
                      <div
                        className={`mx-auto flex h-7 w-fit items-center overflow-hidden rounded-lg transition-colors ${
                          isDirty
                            ? 'border border-amber-500 bg-amber-500/10'
                            : 'border-input-border bg-input focus-within:border-primary-500 border'
                        }`}
                      >
                        <button
                          type="button"
                          tabIndex={-1}
                          disabled={!canEdit}
                          onClick={() => adjustVariance(item.id, -1)}
                          className="text-foreground-muted hover:bg-background-tertiary flex h-full items-center justify-center px-2 transition-colors disabled:opacity-40"
                        >
                          <Minus size={12} />
                        </button>
                        <input
                          ref={(el) => {
                            inputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          value={varianceValue ?? ''}
                          onChange={(e) => handleVarianceChange(item.id, e.target.value)}
                          onKeyDown={(e) => handleInputKeyDown(e, idx, item.id)}
                          onBlur={() => saveItem(item.id)}
                          className={`w-12 border-none bg-transparent text-center text-[13px] font-bold tabular-nums outline-none ${
                            isDirty ? 'text-amber-700 dark:text-amber-300' : 'text-foreground-base'
                          }`}
                          placeholder="0"
                          disabled={!canEdit}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          disabled={!canEdit}
                          onClick={() => adjustVariance(item.id, 1)}
                          className="text-foreground-muted hover:bg-background-tertiary flex h-full items-center justify-center px-2 transition-colors disabled:opacity-40"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </td>

                    <td
                      className={`px-2.5 py-1.5 text-right font-bold tabular-nums ${varianceTone}`}
                    >
                      {parsedVariance === null ? (
                        <span className="text-foreground-muted">—</span>
                      ) : (
                        <span className="inline-flex items-center justify-end gap-1">
                          {parsedVariance === 0 ? (
                            <CheckCircle2 size={12} className="shrink-0" />
                          ) : null}
                          {parsedVariance > 0 ? (
                            <AlertTriangle size={12} className="shrink-0" />
                          ) : null}
                          {parsedVariance < 0 ? <XCircle size={12} className="shrink-0" /> : null}
                          {actualQuantity}
                        </span>
                      )}
                    </td>

                    <td className="px-2.5 py-1.5">
                      <input
                        type="text"
                        value={notes[item.id] ?? ''}
                        onChange={(e) => setNotes((cur) => ({ ...cur, [item.id]: e.target.value }))}
                        onBlur={() => saveItem(item.id)}
                        className={`${uiInputClass} h-7 min-w-[110px] px-2 text-xs`}
                        placeholder="Ghi chú..."
                        disabled={!canEdit}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="text-foreground-muted text-right text-xs">
        <strong>↑↓</strong> chuyển dòng · <strong>←→</strong> tăng/giảm chênh lệch ·{' '}
        <strong>Enter</strong> lưu &amp; xuống dòng
      </div>
    </div>
  );
}
