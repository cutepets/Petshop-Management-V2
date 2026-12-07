'use client';

import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BadgeDollarSign,
  Check,
  ChevronRight,
  Loader2,
  Package,
  Pencil,
  Plus,
  Scale,
  Search,
  Settings,
  Settings as SettingsIcon,
  Star,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { api } from '@/lib/api';
import {
  PRICE_BOOK_QUERY_KEY,
  invalidatePriceBookQueries,
  extractPriceBooks,
} from '@/lib/price-books';
import { useAuthorization } from '@/hooks/useAuthorization';
import { confirmDialog } from '@/components/ui/confirmation-provider';

type DictionaryItem = {
  id: string;
  name: string;
  parentId?: string | null;
  description?: string | null;
  channel?: string | null;
  targetSpecies?: string | null;
  isDefault?: boolean | null;
  isActive?: boolean | null;
  sortOrder?: number | null;
};

type CardHeaderProps = {
  title: string;
  subtitle: string;
  count: number;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

function CardHeader({ title, subtitle, count, icon: Icon }: CardHeaderProps) {
  return (
    <div className="border-border/50 flex items-start justify-between gap-4 border-b px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        <div className="bg-primary-500/10 text-primary-500 mt-0.5 flex h-10 w-10 items-center justify-center rounded-2xl">
          <Icon size={18} />
        </div>
        <div className="min-w-0">
          <h2 className="text-foreground-base text-lg font-bold">{title}</h2>
          <p className="text-foreground-muted mt-1 text-sm">{subtitle}</p>
        </div>
      </div>
      <div className="bg-primary-500/10 text-primary-500 inline-flex min-w-8 items-center justify-center rounded-full px-2.5 py-1 text-xs font-bold">
        {count}
      </div>
    </div>
  );
}

function normalizeText(value: string) {
  return value.trim().toLowerCase();
}

const PAGE_SIZE = 5;

function PaginationControls({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div className="border-border/50 flex items-center justify-between gap-3 border-t pt-3">
      <span className="text-foreground-muted text-xs">
        Trang {page}/{totalPages}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          className="border-border text-foreground hover:border-primary-500 hover:text-primary-500 inline-flex h-8 items-center rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-40"
        >
          Trước
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page === totalPages}
          className="border-border text-foreground hover:border-primary-500 hover:text-primary-500 inline-flex h-8 items-center rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-40"
        >
          Sau
        </button>
      </div>
    </div>
  );
}

function TagDictionaryCard({
  endpoint,
  queryKey,
  syncQueryKeys = [],
  title,
  subtitle,
  addLabel,
  icon: Icon,
  canCreate,
  canUpdate,
  canDelete,
}: {
  endpoint: string;
  queryKey: string[];
  syncQueryKeys?: string[][];
  title: string;
  subtitle: string;
  addLabel: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const { data: items = [], isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.get(endpoint);
      return (res.data.data ?? []) as DictionaryItem[];
    },
  });

  const filteredItems = useMemo(() => {
    const keyword = normalizeText(search);
    if (!keyword) return items;
    return items.filter((item) => normalizeText(item.name).includes(keyword));
  }, [items, search]);

  const hasExactMatch = items.some((item) => normalizeText(item.name) === normalizeText(search));

  const invalidateDictionaryQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      ...syncQueryKeys.map((key) => queryClient.invalidateQueries({ queryKey: key })),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await api.post(endpoint, { name });
      return res.data;
    },
    onSuccess: async () => {
      toast.success(`Đã thêm ${title.toLowerCase()}`);
      await invalidateDictionaryQueries();
      setSearch('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || `Không thể thêm ${title.toLowerCase()}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await api.put(`${endpoint}/${id}`, { name });
      return res.data;
    },
    onSuccess: async () => {
      toast.success('Đã cập nhật');
      await invalidateDictionaryQueries();
      setEditingItemId(null);
      setEditingName('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`${endpoint}/${id}`);
      return res.data;
    },
    onSuccess: async () => {
      toast.success(`Đã xóa ${title.toLowerCase()}`);
      await invalidateDictionaryQueries();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || `Không thể xóa ${title.toLowerCase()}`);
    },
  });

  const submitCreate = () => {
    const value = search.trim();
    if (!value) return;
    createMutation.mutate(value);
  };

  return (
    <div
      data-hotkey-scope
      className="border-border/70 bg-background-secondary overflow-hidden rounded-3xl border shadow-sm"
    >
      <CardHeader title={title} subtitle={subtitle} count={items.length} icon={Icon} />

      <div className="space-y-3 p-5">
        <div className="relative">
          <Search
            size={16}
            className="text-foreground-muted pointer-events-none absolute left-4 top-1/2 -translate-y-1/2"
          />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Tìm ${title.toLowerCase()}...`}
            className="border-border bg-background focus:border-primary-500 h-12 w-full rounded-2xl border pl-11 pr-4 text-sm outline-none transition-colors"
          />
        </div>

        {canCreate && search.trim() && !hasExactMatch && (
          <button
            type="button"
            onClick={submitCreate}
            disabled={createMutation.isPending}
            data-hotkey-enter
            className="border-primary-500/30 bg-primary-500/10 text-primary-400 hover:bg-primary-500/15 inline-flex items-center gap-2 rounded-2xl border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {createMutation.isPending ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Plus size={15} />
            )}
            {addLabel} &quot;{search.trim()}&quot;
          </button>
        )}

        {isLoading ? (
          <div className="text-foreground-muted flex h-20 items-center justify-center">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="border-border/60 text-foreground-muted rounded-2xl border border-dashed px-4 py-5 text-sm">
            {search.trim() ? 'Không tìm thấy mục phù hợp.' : `Chưa có ${title.toLowerCase()} nào.`}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="border-border/60 bg-background inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-2 text-sm"
              >
                {editingItemId === item.id ? (
                  <>
                    <input
                      value={editingName}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && editingName.trim()) {
                          updateMutation.mutate({ id: item.id, name: editingName.trim() });
                        }
                        if (event.key === 'Escape') {
                          setEditingItemId(null);
                          setEditingName('');
                        }
                      }}
                      className="bg-background-secondary focus:ring-primary-500 h-7 w-28 rounded-lg px-2 text-sm outline-none focus:ring-1"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (editingName.trim())
                          updateMutation.mutate({ id: item.id, name: editingName.trim() });
                      }}
                      className="text-primary-500 hover:bg-primary-500/10 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors"
                    >
                      <Check size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setEditingItemId(null);
                        setEditingName('');
                      }}
                      className="text-foreground-muted hover:bg-background-secondary hover:text-foreground inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors"
                    >
                      <X size={12} />
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-foreground truncate font-medium">{item.name}</span>
                    {canUpdate ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setEditingItemId(item.id);
                          setEditingName(item.name);
                        }}
                        className="text-foreground-muted hover:bg-background-secondary hover:text-primary-500 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors"
                      >
                        <Pencil size={11} />
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await confirmDialog(`Xóa "${item.name}"?`))
                            deleteMutation.mutate(item.id);
                        }}
                        className="text-foreground-muted inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-red-500/10 hover:text-red-400"
                      >
                        <X size={12} />
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CategoryCard({
  canCreate,
  canUpdate,
  canDelete,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const queryClient = useQueryClient();
  const [draftName, setDraftName] = useState('');
  const [draftSpecies, setDraftSpecies] = useState<'DOG' | 'CAT' | 'BOTH' | 'OTHER'>('DOG');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const endpoint = '/inventory/categories';
  const queryKey = ['settings', 'inventory', 'categories'];

  const { data: items = [], isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.get(endpoint);
      return (res.data.data ?? []) as DictionaryItem[];
    },
  });

  // We group them by target species.
  const SPECIES_LIST = [
    { value: 'DOG', label: 'Chó' },
    { value: 'CAT', label: 'Mèo' },
    { value: 'BOTH', label: 'Chó & Mèo' },
    { value: 'OTHER', label: 'Khác' },
  ];

  const createMutation = useMutation({
    mutationFn: async ({ name, targetSpecies }: { name: string; targetSpecies: string }) => {
      const res = await api.post(endpoint, { name, targetSpecies, parentId: null });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã thêm danh mục');
      queryClient.invalidateQueries({ queryKey });
      setDraftName('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể thêm danh mục');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await api.put(`${endpoint}/${id}`, { name });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã cập nhật danh mục');
      queryClient.invalidateQueries({ queryKey });
      setEditingItemId(null);
      setEditingName('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật danh mục');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.delete(`${endpoint}/${id}`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã xóa danh mục');
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa danh mục');
    },
  });

  return (
    <div
      data-hotkey-scope
      className="border-border/70 bg-background-secondary mb-6 flex flex-col overflow-hidden rounded-3xl border shadow-sm"
    >
      <CardHeader
        title="Danh mục sản phẩm"
        subtitle="Phân loại theo loài"
        count={items.length}
        icon={Tags}
      />

      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        {canCreate && (
          <div className="border-primary-500/30 bg-primary-500/5 rounded-2xl border p-2">
            <div className="flex items-center gap-2">
              <select
                value={draftSpecies}
                onChange={(e) => setDraftSpecies(e.target.value as any)}
                className="border-border bg-background focus:border-primary-500 h-11 w-28 shrink-0 rounded-xl border px-3 text-sm outline-none transition-colors"
              >
                {SPECIES_LIST.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && draftName.trim()) {
                    createMutation.mutate({ name: draftName.trim(), targetSpecies: draftSpecies });
                  }
                }}
                placeholder="Thêm danh mục mới..."
                className="border-border bg-background focus:border-primary-500 h-11 min-w-0 flex-1 rounded-xl border px-4 text-sm outline-none transition-colors"
              />
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={async () => {
                  if (draftName.trim()) {
                    createMutation.mutate({ name: draftName.trim(), targetSpecies: draftSpecies });
                  }
                }}
                className="bg-primary-500 hover:bg-primary-600 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-colors"
              >
                {createMutation.isPending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Plus size={16} />
                )}
              </button>
            </div>
          </div>
        )}

        <div className="space-y-5 pt-2">
          {isLoading ? (
            <div className="text-foreground-muted flex h-20 items-center justify-center">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : items.length === 0 ? (
            <div className="border-border/80 text-foreground-muted rounded-xl border border-dashed px-4 py-8 text-center text-sm">
              Chưa có danh mục nào.
            </div>
          ) : (
            SPECIES_LIST.map((sp) => {
              const list = items.filter(
                (b) => b.targetSpecies === sp.value || (!b.targetSpecies && sp.value === 'OTHER'),
              );
              if (list.length === 0) return null;
              return (
                <div key={sp.value} className="space-y-2">
                  <h4 className="text-foreground-muted text-[11px] font-bold uppercase tracking-[0.16em]">
                    {sp.label}
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {list.map((b) => (
                      <div
                        key={b.id}
                        className="border-border/60 bg-background hover:border-primary-500/30 group inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors"
                      >
                        {editingItemId === b.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (editingName.trim())
                                    updateMutation.mutate({ id: b.id, name: editingName.trim() });
                                }
                                if (e.key === 'Escape') setEditingItemId(null);
                              }}
                              className="bg-background-secondary focus:ring-primary-500 h-7 w-32 rounded px-2 text-sm outline-none focus:ring-1"
                              autoFocus
                            />
                            <button
                              onClick={async () => {
                                if (editingName.trim())
                                  updateMutation.mutate({ id: b.id, name: editingName.trim() });
                              }}
                              className="text-primary-500 hover:text-primary-400"
                            >
                              <Check size={14} />
                            </button>
                            <button
                              onClick={() => setEditingItemId(null)}
                              className="text-foreground-muted hover:text-foreground"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-foreground truncate font-medium">{b.name}</span>
                            <div className="-mr-1.5 ml-1 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                              {canUpdate && (
                                <button
                                  onClick={async () => {
                                    setEditingItemId(b.id);
                                    setEditingName(b.name);
                                  }}
                                  className="text-foreground-muted hover:bg-background-secondary hover:text-primary-500 flex h-5 w-5 items-center justify-center rounded-full"
                                >
                                  <Pencil size={11} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  onClick={async () => {
                                    if (await confirmDialog(`Xóa danh mục "${b.name}"?`))
                                      deleteMutation.mutate(b.id);
                                  }}
                                  className="text-foreground-muted flex h-5 w-5 items-center justify-center rounded-full hover:bg-red-500/10 hover:text-red-500"
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function PriceBookCard({ canRead, canManage }: { canRead: boolean; canManage: boolean }) {
  const queryClient = useQueryClient();
  const endpoint = '/inventory/price-books';
  const queryKey = PRICE_BOOK_QUERY_KEY;
  const [draftName, setDraftName] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const { data: rawItems, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.get(endpoint);
      return extractPriceBooks(res);
    },
  });
  const orderedItems = useMemo(() => {
    const items: DictionaryItem[] = Array.isArray(rawItems) ? rawItems : [];
    return [...items].sort((left, right) => {
      const leftOrder = left.sortOrder ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.sortOrder ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.name.localeCompare(right.name, 'vi');
    });
  }, [rawItems]);

  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await api.post(endpoint, {
        name,
        channel: 'GENERAL',
        sortOrder: orderedItems.length,
        isDefault: orderedItems.length === 0,
        isActive: true,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã thêm bảng giá');
      invalidatePriceBookQueries(queryClient);
      setDraftName('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể thêm bảng giá');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const res = await api.put(`${endpoint}/${id}`, {
        name,
        isActive: true,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Đã cập nhật bảng giá');
      invalidatePriceBookQueries(queryClient);
      setEditingItemId(null);
      setEditingName('');
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật bảng giá');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({
      id,
      remainingItems,
    }: {
      id: string;
      remainingItems: DictionaryItem[];
    }) => {
      await api.delete(`${endpoint}/${id}`);

      if (remainingItems.length > 0) {
        await Promise.all(
          remainingItems.map((item, index) =>
            api.put(`${endpoint}/${item.id}`, {
              name: item.name,
              channel: item.channel ?? 'GENERAL',
              sortOrder: index,
              isDefault: index === 0,
              isActive: item.isActive ?? true,
            }),
          ),
        );
      }
    },
    onSuccess: () => {
      toast.success('Đã xóa bảng giá');
      invalidatePriceBookQueries(queryClient);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể xóa bảng giá');
    },
  });

  const reorderMutation = useMutation({
    mutationFn: async (nextItems: DictionaryItem[]) => {
      await Promise.all(
        nextItems.map((item, index) =>
          api.put(`${endpoint}/${item.id}`, {
            name: item.name,
            channel: item.channel ?? 'GENERAL',
            sortOrder: index,
            isDefault: index === 0,
            isActive: item.isActive ?? true,
          }),
        ),
      );
    },
    onSuccess: () => {
      toast.success('Đã cập nhật thứ tự bảng giá');
      invalidatePriceBookQueries(queryClient);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể cập nhật thứ tự bảng giá');
    },
  });

  const moveItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedItems.length) return;
    const next = [...orderedItems];
    const [current] = next.splice(index, 1);
    next.splice(targetIndex, 0, current);
    reorderMutation.mutate(next);
  };

  const totalPages = Math.max(1, Math.ceil(orderedItems.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const pagedItems = orderedItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div
      data-hotkey-scope
      className="border-border/70 bg-background-secondary overflow-hidden rounded-3xl border shadow-sm"
    >
      <CardHeader
        title="Bảng giá bán"
        subtitle="Giá lẻ, giá sỉ, giá đại lý..."
        count={orderedItems.length}
        icon={BadgeDollarSign}
      />

      <div className="space-y-3 p-5">
        {canManage ? (
          <div className="border-primary-500/30 bg-primary-500/5 rounded-2xl border p-2">
            <div className="flex items-center gap-2">
              <input
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder="Thêm bảng giá..."
                className="border-border bg-background focus:border-primary-500 h-11 flex-1 rounded-xl border px-4 text-sm outline-none transition-colors"
              />
              <button
                type="button"
                onClick={async () => {
                  const value = draftName.trim();
                  if (!value) return toast.error('Vui lòng nhập tên bảng giá');
                  createMutation.mutate(value);
                }}
                data-hotkey-enter
                className="bg-primary-500 inline-flex h-11 w-11 items-center justify-center rounded-xl text-white"
              >
                {createMutation.isPending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}
              </button>
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <div className="text-foreground-muted flex h-20 items-center justify-center">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : !canRead ? (
          <div className="border-border/60 text-foreground-muted rounded-2xl border border-dashed px-4 py-5 text-sm">
            Bạn không có quyền xem bảng giá.
          </div>
        ) : orderedItems.length === 0 ? (
          <div className="border-border/60 text-foreground-muted rounded-2xl border border-dashed px-4 py-5 text-sm">
            Chưa có bảng giá nào.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="border-border/50 overflow-hidden rounded-2xl border">
              {pagedItems.map((item) => {
                const absoluteIndex = orderedItems.findIndex(
                  (candidate) => candidate.id === item.id,
                );

                return (
                  <div key={item.id} className="border-border/40 border-b last:border-b-0">
                    {editingItemId === item.id && canManage ? (
                      <div className="bg-background-secondary/50 flex items-center gap-2 px-4 py-3">
                        <input
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="border-border bg-background focus:border-primary-500 h-10 flex-1 rounded-xl border px-3 text-sm outline-none transition-colors"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              updateMutation.mutate({ id: item.id, name: editingName.trim() });
                            } else if (e.key === 'Escape') {
                              setEditingItemId(null);
                              setEditingName('');
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateMutation.mutate({ id: item.id, name: editingName.trim() })
                          }
                          className="bg-primary-500 inline-flex h-10 w-10 items-center justify-center rounded-xl text-white"
                        >
                          <Check size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setEditingItemId(null);
                            setEditingName('');
                          }}
                          className="border-border text-foreground-muted hover:bg-background inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="bg-background flex items-center gap-3 px-4 py-3 last:border-b-0">
                        {canManage ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveItem(absoluteIndex, -1)}
                              disabled={absoluteIndex === 0 || reorderMutation.isPending}
                              className="border-border text-foreground-muted hover:text-foreground inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:opacity-40"
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveItem(absoluteIndex, 1)}
                              disabled={
                                absoluteIndex === orderedItems.length - 1 ||
                                reorderMutation.isPending
                              }
                              className="border-border text-foreground-muted hover:text-foreground inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:opacity-40"
                            >
                              <ArrowDown size={13} />
                            </button>
                          </div>
                        ) : null}

                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <div className="text-foreground truncate text-sm font-semibold">
                            {item.name}
                          </div>
                          {absoluteIndex === 0 && (
                            <Star
                              size={16}
                              fill="currentColor"
                              className="shrink-0 text-amber-400"
                            />
                          )}
                        </div>

                        {canManage ? (
                          <div className="flex shrink-0 justify-end gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                setEditingItemId(item.id);
                                setEditingName(item.name);
                              }}
                              className="text-foreground-muted hover:bg-background-secondary hover:text-foreground inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (await confirmDialog(`Xóa "${item.name}"?`)) {
                                  deleteMutation.mutate({
                                    id: item.id,
                                    remainingItems: orderedItems.filter(
                                      (candidate) => candidate.id !== item.id,
                                    ),
                                  });
                                }
                              }}
                              className="text-foreground-muted inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <PaginationControls page={page} totalPages={totalPages} onPageChange={setCurrentPage} />
          </div>
        )}
      </div>
    </div>
  );
}

interface InventorySettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function InventorySettingsDrawer({ isOpen, onClose }: InventorySettingsDrawerProps) {
  const [mounted, setMounted] = useState(false);
  const { hasPermission } = useAuthorization();
  const canReadProducts = hasPermission('product.read');
  const canCreateProducts = hasPermission('product.create');
  const canUpdateProducts = hasPermission('product.update');
  const canDeleteProducts = hasPermission('product.delete');
  const canManagePricing = hasPermission('settings.pricing_policy.manage');
  const canOpenDrawer = canReadProducts || canManagePricing;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen && !canOpenDrawer) {
      onClose();
    }
  }, [canOpenDrawer, isOpen, onClose]);

  if (!mounted || !canOpenDrawer) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="app-modal-overlay fixed inset-0 z-50"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="max-w-screen glass-panel fixed right-0 top-0 z-50 flex h-full w-[900px] flex-col overflow-y-auto border-l border-white/10"
            style={{ boxShadow: '-8px 0 32px rgba(0, 0, 0, 0.4)' }}
          >
            <div className="bg-background/70 sticky top-0 z-10 flex items-center justify-between border-b border-white/5 p-6 backdrop-blur-xl">
              <div className="text-primary-400 flex items-center gap-3">
                <div className="border-primary-500/20 bg-primary-500/10 text-primary-500 flex h-10 w-10 items-center justify-center rounded-xl border">
                  <SettingsIcon size={20} />
                </div>
                <div>
                  <h2 className="text-foreground-base text-lg font-semibold">Cấu hình kho hàng</h2>
                  <p className="text-foreground-muted text-sm">
                    Quản lý danh mục, quy đổi và bảng giá
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="text-foreground-muted rounded-full p-2 transition-colors hover:bg-white/10"
                title="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-8 p-6 pb-12">
              <div className="grid gap-5 xl:grid-cols-2">
                {canReadProducts ? (
                  <TagDictionaryCard
                    endpoint="/inventory/units"
                    queryKey={['settings', 'inventory', 'units']}
                    syncQueryKeys={[['units']]}
                    title="Đơn vị đo lường"
                    subtitle="g, kg, ml, L, cái, hộp, túi..."
                    addLabel="Thêm đơn vị"
                    icon={Scale}
                    canCreate={canCreateProducts}
                    canUpdate={canUpdateProducts}
                    canDelete={canDeleteProducts}
                  />
                ) : null}
                {canReadProducts ? (
                  <TagDictionaryCard
                    endpoint="/inventory/brands"
                    queryKey={['settings', 'inventory', 'brands']}
                    syncQueryKeys={[['brands']]}
                    title="Nhãn hiệu"
                    subtitle="Royal Canin, Pedigree, Whiskas..."
                    addLabel="Thêm mới"
                    icon={Package}
                    canCreate={canCreateProducts}
                    canUpdate={canUpdateProducts}
                    canDelete={canDeleteProducts}
                  />
                ) : null}
                {canReadProducts ? (
                  <CategoryCard
                    canCreate={canCreateProducts}
                    canUpdate={canUpdateProducts}
                    canDelete={canDeleteProducts}
                  />
                ) : null}
                <PriceBookCard
                  canRead={canReadProducts || canManagePricing}
                  canManage={canManagePricing}
                />
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
