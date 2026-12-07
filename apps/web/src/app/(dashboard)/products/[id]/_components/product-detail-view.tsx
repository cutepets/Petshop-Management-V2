'use client';
import Image from 'next/image';
import dynamic from 'next/dynamic';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Box,
  Copy,
  History,
  Layers,
  Package,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import dayjs from 'dayjs';
import { toast } from 'sonner';
import { inventoryApi } from '@/lib/api/inventory.api';
import { PRICE_BOOK_QUERY_KEY, extractPriceBooks } from '@/lib/price-books';
import {
  findParentTrueVariant,
  getDisplayBranchStocks,
  getResolvedVariantLabels,
  groupVariantsWithConversions,
  formatQuantity,
  parseConversionRate,
} from '@/lib/inventory-conversion-stock';
import { buildInventoryHistoryRows } from '@/lib/inventory-history';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { settingsApi } from '@/lib/api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { confirmDialog } from '@/components/ui/confirmation-provider';

const ProductFormModal = dynamic(
  () => import('../../_components/product-form-modal').then((mod) => mod.ProductFormModal),
  { ssr: false },
);

const DETAIL_TABS: PageTabItem[] = [
  { id: 'inventory', label: 'Tồn kho', icon: Package },
  { id: 'history', label: 'Lịch sử', icon: History },
];

type BranchStockRow = {
  id?: string;
  branchId?: string | null;
  productVariantId?: string | null;
  stock?: number | null;
  reservedStock?: number | null;
  minStock?: number | null;
  incomingStock?: number | null;
  incoming?: number | null;
  onTheWay?: number | null;
  branch?: {
    id?: string;
    name?: string;
  } | null;
};

type BranchOption = {
  id: string;
  name: string;
};

type DetailItemKind = 'product' | 'variant' | 'conversion';

type DetailItem = {
  key: string;
  id: string;
  kind: DetailItemKind;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  unit?: string | null;
  weight?: number | null;
  minStock?: number | null;
  lastCountShift?: string | null;
  image?: string | null;
  price?: number | null;
  priceBookPrices?: Record<string, number> | null;
  displayUnit?: string | null;
  conversionRate?: number | null;
  formula?: string | null;
  sourceVariantId?: string | null;
  branchStocks: BranchStockRow[];
};

function parsePriceBookPrices(raw?: string | null) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const TARGET_SPECIES_MAP: Record<string, string> = {
  DOG: 'Chó',
  CAT: 'Mèo',
  BOTH: 'Chó & Mèo',
  OTHER: 'Khác',
};

const DAY_MAP: Record<string, string> = {
  MON: 'Thứ 2',
  TUE: 'Thứ 3',
  WED: 'Thứ 4',
  THU: 'Thứ 5',
  FRI: 'Thứ 6',
  SAT: 'Thứ 7',
  SUN: 'Chủ nhật',
};

function formatShift(shift?: string | null) {
  if (!shift) return '—';
  const [day, ca] = shift.split('_');
  return `${DAY_MAP[day] || day} - Ca ${ca}`;
}

function getIncomingStock(row: BranchStockRow) {
  const value = Number(row.incomingStock ?? row.incoming ?? row.onTheWay ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function formatInventoryQuantity(value: number) {
  return formatQuantity(value);
}

function normalizeBranchStocks(rows: BranchStockRow[] | undefined) {
  return Array.isArray(rows) ? rows : [];
}

function mergeBranchRowsWithBranches(rows: BranchStockRow[], branches: BranchOption[]) {
  if (branches.length === 0) {
    return rows;
  }

  const rowMap = new Map<string, BranchStockRow>();

  rows.forEach((row) => {
    const key = row.branch?.id ?? row.branchId;
    if (!key) {
      return;
    }

    rowMap.set(key, {
      ...row,
      branchId: row.branchId ?? key,
      branch: row.branch ?? { id: key, name: `Chi nhánh ${key}` },
      stock: row.stock ?? 0,
      reservedStock: row.reservedStock ?? 0,
      minStock: row.minStock ?? 0,
      incomingStock: getIncomingStock(row),
    });
  });

  return branches.map((branch) => {
    const existing = rowMap.get(branch.id);
    if (existing) {
      return {
        ...existing,
        branchId: existing.branchId ?? branch.id,
        branch: {
          id: branch.id,
          name: branch.name,
        },
      };
    }

    return {
      id: `branch-${branch.id}`,
      branchId: branch.id,
      productVariantId: null,
      stock: 0,
      reservedStock: 0,
      minStock: 0,
      incomingStock: 0,
      branch: {
        id: branch.id,
        name: branch.name,
      },
    } satisfies BranchStockRow;
  });
}

function buildDetailTree(product: any) {
  const rawVariants = Array.isArray(product.variants) ? product.variants : [];
  const isSingleProductVariant =
    rawVariants.length === 1 && !parseConversionRate(rawVariants[0]?.conversions);
  const rootBranchStocks = normalizeBranchStocks(
    getDisplayBranchStocks(product) as BranchStockRow[],
  );

  const detailItems: DetailItem[] = rawVariants.map((variant: any) => {
    const conversionRate = parseConversionRate(variant.conversions);
    const parentVariant = conversionRate
      ? findParentTrueVariant(rawVariants, variant, product.name)
      : null;
    const branchStocks = normalizeBranchStocks(
      getDisplayBranchStocks(product, variant.id) as BranchStockRow[],
    );
    const { variantLabel, unitLabel } = getResolvedVariantLabels(product.name, variant);
    const displayUnit = conversionRate ? variant.unit || unitLabel : variant.unit;
    const formula = conversionRate
      ? `${conversionRate} ${parentVariant?.unit || 'đơn vị gốc'} = 1 ${displayUnit || 'đơn vị'}`
      : null;
    const sourceVariantId = conversionRate
      ? (findParentTrueVariant(rawVariants, variant, product.name)?.id ?? null)
      : variant.id;

    return {
      key: `variant:${variant.id}`,
      id: variant.id,
      kind: conversionRate ? 'conversion' : 'variant',
      name: variantLabel || variant.name,
      sku: variant.sku,
      barcode: variant.barcode,
      unit: variant.unit || displayUnit,
      weight: variant.weight,
      minStock: variant.minStock,
      lastCountShift: variant.lastCountShift,
      image: variant.image ?? product.image,
      price: variant.price ?? product.price,
      priceBookPrices: parsePriceBookPrices(variant.priceBookPrices ?? product.priceBookPrices),
      displayUnit,
      conversionRate,
      formula,
      sourceVariantId,
      branchStocks,
    } satisfies DetailItem;
  });

  const rootItem = {
    key: `product:${product.id}`,
    id: product.id,
    kind: 'product',
    name: product.name,
    sku: isSingleProductVariant ? rawVariants[0]?.sku : null,
    barcode: isSingleProductVariant ? rawVariants[0]?.barcode : null,
    image: product.image,
    price: product.price,
    priceBookPrices: parsePriceBookPrices(
      product.priceBookPrices ??
        (rawVariants.length === 1 ? rawVariants[0]?.priceBookPrices : null),
    ),
    displayUnit: isSingleProductVariant ? rawVariants[0]?.unit : null,
    weight: isSingleProductVariant ? rawVariants[0]?.weight : null,
    minStock: isSingleProductVariant ? rawVariants[0]?.minStock : null,
    lastCountShift: isSingleProductVariant ? rawVariants[0]?.lastCountShift : null,
    conversionRate: null,
    formula: null,
    sourceVariantId: null,
    branchStocks: rootBranchStocks,
  } satisfies DetailItem;

  const itemMap = new Map<string, DetailItem>([
    [rootItem.key, rootItem],
    ...detailItems.map((item: DetailItem) => [item.key, item] as const),
  ]);
  const grouped = groupVariantsWithConversions(rawVariants, product.name);
  const groups = grouped.groups.map(({ item, children }) => ({
    item: itemMap.get(`variant:${item.id}`) ?? rootItem,
    children: children
      .map((child) => itemMap.get(`variant:${child.id}`))
      .filter((child): child is DetailItem => Boolean(child)),
  }));
  const looseConversions = grouped.looseConversions
    .map((item) => itemMap.get(`variant:${item.id}`))
    .filter((item): item is DetailItem => Boolean(item));
  const defaultItemKey = isSingleProductVariant
    ? rootItem.key
    : (groups[0]?.item.key ?? looseConversions[0]?.key ?? rootItem.key);
  const showRootRow = rawVariants.length === 0 || isSingleProductVariant;

  return {
    rootItem,
    groups,
    looseConversions,
    itemMap,
    count: showRootRow ? 1 : grouped.totalItems,
    defaultItemKey,
    showRootRow,
    isSingleProductVariant,
  };
}

export function ProductDetailView({ productId }: { productId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission, isLoading: isAuthLoading } = useAuthorization();
  const canReadProducts = hasPermission('product.read');
  const canCreateProduct = hasPermission('product.create');
  const canUpdateProduct = hasPermission('product.update');
  const canDeleteProduct = hasPermission('product.delete');
  const { data, isLoading } = useQuery({
    queryKey: ['product-detail', productId],
    queryFn: () => inventoryApi.getProduct(productId),
  });
  const { data: pbData } = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: inventoryApi.getPriceBooks,
    staleTime: 5 * 60 * 1000,
  });
  const { data: branchesData = [] } = useQuery({
    queryKey: ['settings', 'branches'],
    queryFn: settingsApi.getBranches,
    staleTime: 5 * 60 * 1000,
  });

  const [activeTab, setActiveTab] = useState<'inventory' | 'history'>('inventory');
  const [selectedItemKey, setSelectedItemKey] = useState<string>('');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadProducts) {
      router.replace('/dashboard');
    }
  }, [canReadProducts, isAuthLoading, router]);

  const deleteMutation = useMutation({
    mutationFn: () => inventoryApi.deleteProduct(productId),
    onSuccess: () => {
      toast.success('Đã xóa sản phẩm');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      router.push('/products');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Không thể xóa sản phẩm');
    },
  });

  const product = data?.data;
  const detailTree = useMemo(() => (product ? buildDetailTree(product) : null), [product]);
  const visualCount = detailTree?.count ?? 1;

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center p-6">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadProducts) {
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center p-6">
        Đang chuyển hướng...
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center p-6">
        Đang tải chi tiết...
      </div>
    );
  }

  if (!product || !detailTree) {
    return <div className="text-error p-6 text-center">Không tìm thấy sản phẩm</div>;
  }

  const handleDelete = async () => {
    if (await confirmDialog(`Xóa sản phẩm "${product.name}"?`)) {
      deleteMutation.mutate();
    }
  };

  const activeItem =
    detailTree.itemMap.get(selectedItemKey || detailTree.defaultItemKey) ?? detailTree.rootItem;
  const branches = Array.isArray(branchesData)
    ? branchesData
        .filter((branch: any) => branch?.id && branch?.name)
        .map((branch: any) => ({ id: branch.id, name: branch.name }) satisfies BranchOption)
    : [];
  const priceBooks = extractPriceBooks(pbData);

  const activeStockRows = mergeBranchRowsWithBranches(activeItem.branchStocks, branches);
  const activeUnit = activeItem.displayUnit || '—';
  const activeWeight = activeItem.weight;
  const activeHistorySourceVariantId =
    activeItem.kind === 'product' ? undefined : (activeItem.sourceVariantId ?? activeItem.id);
  const activeHistoryStockRows =
    activeItem.kind === 'conversion' && activeItem.sourceVariantId
      ? mergeBranchRowsWithBranches(
          normalizeBranchStocks(
            getDisplayBranchStocks(product, activeItem.sourceVariantId) as BranchStockRow[],
          ),
          branches,
        )
      : activeStockRows;
  const activeHistoryUnit =
    activeItem.kind === 'conversion'
      ? detailTree.itemMap.get(`variant:${activeItem.sourceVariantId}`)?.displayUnit || ''
      : activeItem.displayUnit || '';
  const activeItemLabel =
    activeItem.kind === 'conversion'
      ? 'Quy đổi'
      : activeItem.kind === 'variant'
        ? 'Phiên bản'
        : 'Sản phẩm';

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1520px] flex-col gap-4 px-3 py-3 pb-16 sm:px-5 sm:py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-foreground-muted flex min-w-0 items-center gap-2 text-sm">
          <Link
            href="/products"
            className="hover:text-primary-500 flex shrink-0 items-center gap-1 transition-colors"
          >
            <ArrowLeft size={16} /> Kho hàng
          </Link>
          <span className="text-border">/</span>
          <span className="text-foreground-base truncate font-semibold">{product.name}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {product.deletedAt ? (
            <>
              {canUpdateProduct ? (
                <button
                  onClick={async () => {
                    if (await confirmDialog('Khôi phục sản phẩm này?')) {
                      inventoryApi
                        .restoreProduct(product.id)
                        .then(() => {
                          toast.success('Đã khôi phục sản phẩm');
                          queryClient.invalidateQueries({ queryKey: ['products'] });
                          queryClient.invalidateQueries({
                            queryKey: ['product-detail', product.id],
                          });
                        })
                        .catch(() => toast.error('Lỗi khi khôi phục'));
                    }
                  }}
                  className={uiButtonPrimaryClass}
                  title="Khôi phục"
                >
                  <RefreshCw size={15} /> <span>Khôi phục</span>
                </button>
              ) : null}
            </>
          ) : (
            <>
              {canCreateProduct ? (
                <button
                  onClick={() => setIsCopyModalOpen(true)}
                  className={`${uiButtonSecondaryClass} w-9 px-0`}
                  title="Tạo bản sao sản phẩm này"
                >
                  <Copy size={15} />
                </button>
              ) : null}
              {canUpdateProduct ? (
                <button onClick={() => setIsEditModalOpen(true)} className={uiButtonPrimaryClass}>
                  <Pencil size={15} /> <span>Sửa thông tin</span>
                </button>
              ) : null}
              {canDeleteProduct ? (
                <button
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                  className="border-error/30 bg-error/10 text-error hover:bg-error/20 inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors disabled:opacity-50"
                  title="Xóa sản phẩm"
                >
                  <Trash2 size={15} />
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Cột trái - thông tin chung (khoảng 3/10) */}
        <div className="border-border bg-background-secondary shadow-xs flex min-w-0 flex-col gap-6 rounded-xl border p-5 lg:col-span-3">
          <div className="flex flex-col gap-6">
            <div className="border-border bg-background-tertiary flex aspect-square w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border">
              {activeItem.image ? (
                <Image
                  src={activeItem.image}
                  alt={activeItem.name}
                  className="h-full w-full object-cover"
                  width={400}
                  height={400}
                  unoptimized
                />
              ) : (
                <Box size={32} className="text-foreground-muted/50" />
              )}
            </div>
            <div className="flex flex-col gap-2">
              <h1 className="flex items-center gap-3 text-lg font-bold">{activeItem.name}</h1>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-foreground-muted border-border bg-background-tertiary rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wider">
                  {activeItemLabel}
                </span>
                {product.deletedAt ? (
                  <span className="badge rounded-full border border-red-500/20 bg-red-500/10 px-2 py-0.5 text-[10px] uppercase text-red-500">
                    Đã xóa
                  </span>
                ) : product.isActive !== false ? (
                  <span className="badge badge-success bg-success/10 text-success border-success/20 rounded-full border px-2 py-0.5 text-[10px] uppercase">
                    Đang bán
                  </span>
                ) : (
                  <span className="badge rounded-full border border-gray-500/20 bg-gray-500/10 px-2 py-0.5 text-[10px] uppercase text-gray-400">
                    Ngưng bán
                  </span>
                )}
              </div>
              {activeItem.formula && (
                <div className="text-foreground-muted mt-1 text-xs">{activeItem.formula}</div>
              )}
            </div>
          </div>

          <div className="border-border flex flex-col gap-3 border-t pt-6 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Phân loại
              </span>
              <span
                className="text-foreground max-w-[65%] truncate text-right font-medium"
                title={product.category || ''}
              >
                {product.category || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Dùng cho
              </span>
              <span className="text-foreground max-w-[65%] truncate text-right font-medium">
                {TARGET_SPECIES_MAP[product.targetSpecies as string] ||
                  product.targetSpecies ||
                  '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                {activeItem.kind === 'product' ? 'Mã chính' : 'SKU'}
              </span>
              <span
                className="text-foreground max-w-[65%] truncate text-right font-medium"
                title={activeItem.sku || ''}
              >
                {activeItem.sku || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Đơn vị đo lường
              </span>
              <span
                className="text-foreground max-w-[65%] truncate text-right font-medium"
                title={activeUnit}
              >
                {activeUnit}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Barcode
              </span>
              <span
                className="text-foreground max-w-[65%] truncate text-right font-medium"
                title={activeItem.barcode || ''}
              >
                {activeItem.barcode || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Trọng lượng
              </span>
              <span className="text-foreground text-right font-medium">
                {activeWeight !== null && activeWeight !== undefined
                  ? formatQuantity(Number(activeWeight))
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Tồn tối thiểu
              </span>
              <span className="text-foreground text-right font-medium">
                {activeItem.minStock !== null && activeItem.minStock !== undefined
                  ? formatQuantity(Number(activeItem.minStock))
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Nhãn hiệu
              </span>
              <span
                className="text-foreground max-w-[65%] truncate text-right font-medium"
                title={product.brand || ''}
              >
                {product.brand || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                VAT
              </span>
              <span className="text-foreground text-right font-medium">{product.vat ?? 0}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-muted shrink-0 text-[11px] font-bold uppercase tracking-wider">
                Ca kiểm kho
              </span>
              <span className="text-foreground text-right font-medium">
                {activeItem.lastCountShift ? (
                  <span className="inline-flex rounded-md border border-purple-500/20 bg-purple-500/15 px-2 py-0.5 text-[11px] text-purple-600 dark:text-purple-400">
                    {formatShift(activeItem.lastCountShift)}
                  </span>
                ) : (
                  '—'
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Cột phải - phiên bản và chi tiết (khoảng 7/10) */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-9">
          {/* Phần phiên bản & quy đổi mới (trên cùng bên phải) */}
          <div className="border-border bg-background-secondary shadow-xs flex min-w-0 flex-col overflow-hidden rounded-xl border">
            <div className="border-border bg-background-tertiary text-foreground-secondary flex items-center justify-between border-b px-4 py-2.5 text-[12px] font-bold uppercase tracking-wider">
              <div className="flex items-center gap-2">
                <Layers size={15} className="text-primary-500" /> Phiên bản & Quy đổi
              </div>
              <span className="border-border bg-background-secondary text-foreground-base flex h-5 min-w-5 items-center justify-center rounded-full border px-1.5 text-xs tabular-nums">
                {visualCount}
              </span>
            </div>

            <div className="flex flex-col gap-4 p-4">
              <div className="text-foreground-muted mb-2 flex items-center justify-between px-3 text-[11px] font-bold uppercase tracking-wider">
                <span>Tên</span>
                <div className="flex items-center gap-4">
                  {priceBooks.map((pb: any) => (
                    <span key={pb.id} className="w-20 truncate text-right" title={pb.name}>
                      {pb.name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="border-primary-500 relative border-l-2 pl-3">
                {detailTree.showRootRow ? (
                  <button
                    type="button"
                    onClick={() => setSelectedItemKey(detailTree.rootItem.key)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${activeItem.key === detailTree.rootItem.key ? 'bg-primary-500/10 ring-primary-500/30 ring-1' : 'hover:bg-background-secondary/60'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="bg-background-tertiary text-primary-500 relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
                        <Package size={16} />
                        <div className="bg-primary-500 border-background absolute -right-1 -top-1 h-3 w-3 rounded-full border-2" />
                      </div>
                      <div className="flex flex-col overflow-hidden">
                        <div
                          className={`truncate text-sm font-semibold ${activeItem.key === detailTree.rootItem.key ? 'text-primary-500' : 'text-foreground'}`}
                        >
                          {detailTree.rootItem.name}
                        </div>
                        <div className="text-foreground-muted truncate text-[10px]">
                          {detailTree.rootItem.sku || 'SKU N/A'}
                        </div>
                      </div>
                    </div>
                    {priceBooks.length > 0 && (
                      <div className="flex shrink-0 items-center gap-4">
                        {priceBooks.map((pb: any) => {
                          const price =
                            detailTree.rootItem.priceBookPrices?.[pb.id] ??
                            detailTree.rootItem.price ??
                            0;
                          return (
                            <span
                              key={pb.id}
                              className="text-primary-500 w-20 truncate text-right text-sm font-semibold"
                            >
                              {price.toLocaleString('vi-VN')}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>
                ) : (
                  <div className="relative flex flex-col gap-3 pl-5">
                    <div className="bg-border absolute bottom-0 left-0 top-0 w-px" />

                    {detailTree.groups.map(({ item, children }) => (
                      <div key={item.key} className="relative flex flex-col gap-2">
                        <div className="border-border absolute left-0 top-4 -ml-5 h-px w-4 border-t" />
                        <button
                          type="button"
                          onClick={() => setSelectedItemKey(item.key)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${activeItem.key === item.key ? 'bg-primary-500/10 ring-primary-500/30 ring-1' : 'hover:bg-background-secondary/60'}`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="bg-background-secondary border-border text-foreground-muted flex h-7 w-7 shrink-0 items-center justify-center rounded-md border">
                              <Package size={12} />
                            </div>
                            <div className="flex flex-col overflow-hidden leading-tight">
                              <div
                                className={`truncate text-sm font-medium ${activeItem.key === item.key ? 'text-primary-500' : 'text-foreground'}`}
                              >
                                {item.name}
                              </div>
                              <div className="text-foreground-muted mt-0.5 truncate text-[10px]">
                                {item.sku || 'Phiên bản'}
                              </div>
                            </div>
                          </div>
                          {priceBooks.length > 0 && (
                            <div className="flex shrink-0 items-center gap-4">
                              {priceBooks.map((pb: any) => {
                                const price = item.priceBookPrices?.[pb.id] ?? item.price ?? 0;
                                return (
                                  <span
                                    key={pb.id}
                                    className="text-primary-500 w-20 truncate text-right text-sm font-semibold"
                                  >
                                    {price.toLocaleString('vi-VN')}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </button>

                        {children.length > 0 && (
                          <div className="relative ml-5 flex flex-col gap-2">
                            <div className="bg-border absolute bottom-3 left-0 top-0 w-px" />
                            {children.map((child) => (
                              <div key={child.key} className="relative">
                                <div className="border-border absolute left-0 top-4 -ml-5 h-px w-4 border-t" />
                                <button
                                  type="button"
                                  onClick={() => setSelectedItemKey(child.key)}
                                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${activeItem.key === child.key ? 'bg-primary-500/10 ring-primary-500/30 ring-1' : 'hover:bg-background-secondary/60'}`}
                                >
                                  <div className="flex items-center gap-3">
                                    <div className="bg-background-secondary border-border text-foreground-muted flex h-7 w-7 shrink-0 items-center justify-center rounded-md border">
                                      <RefreshCw size={12} />
                                    </div>
                                    <div className="flex flex-col overflow-hidden leading-tight">
                                      <div
                                        className={`truncate text-sm font-medium ${activeItem.key === child.key ? 'text-primary-500' : 'text-foreground'}`}
                                      >
                                        {child.name}
                                      </div>
                                      <div className="text-foreground-muted mt-0.5 truncate text-[10px]">
                                        {[child.sku, child.formula || 'Quy đổi']
                                          .filter(Boolean)
                                          .join(' • ')}
                                      </div>
                                    </div>
                                  </div>
                                  {priceBooks.length > 0 && (
                                    <div className="flex shrink-0 items-center gap-4">
                                      {priceBooks.map((pb: any) => {
                                        const price =
                                          child.priceBookPrices?.[pb.id] ?? child.price ?? 0;
                                        return (
                                          <span
                                            key={pb.id}
                                            className="text-primary-500 w-20 truncate text-right text-sm font-semibold"
                                          >
                                            {price.toLocaleString('vi-VN')}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {detailTree.looseConversions.map((item) => (
                      <div key={item.key} className="relative">
                        <div className="border-border absolute left-0 top-4 -ml-5 h-px w-4 border-t" />
                        <button
                          type="button"
                          onClick={() => setSelectedItemKey(item.key)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${activeItem.key === item.key ? 'bg-primary-500/10 ring-primary-500/30 ring-1' : 'hover:bg-background-secondary/60'}`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="bg-background-secondary border-border text-foreground-muted flex h-7 w-7 shrink-0 items-center justify-center rounded-md border">
                              <RefreshCw size={12} />
                            </div>
                            <div className="flex flex-col overflow-hidden leading-tight">
                              <div
                                className={`truncate text-sm font-medium ${activeItem.key === item.key ? 'text-primary-500' : 'text-foreground'}`}
                              >
                                {item.name}
                              </div>
                              <div className="text-foreground-muted mt-0.5 truncate text-[10px]">
                                {[item.sku, item.formula || 'Quy đổi'].filter(Boolean).join(' • ')}
                              </div>
                            </div>
                          </div>
                          {priceBooks.length > 0 && (
                            <div className="flex shrink-0 items-center gap-4">
                              {priceBooks.map((pb: any) => {
                                const price = item.priceBookPrices?.[pb.id] ?? item.price ?? 0;
                                return (
                                  <span
                                    key={pb.id}
                                    className="text-primary-500 w-20 truncate text-right text-sm font-semibold"
                                  >
                                    {price.toLocaleString('vi-VN')}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Phần chi tiết tồn kho/lịch sử (dưới cùng bên phải) */}
          <div className="border-border bg-background-secondary shadow-xs flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border">
            <PageTabs
              tabs={DETAIL_TABS}
              activeTab={activeTab}
              onChange={(tabId) => setActiveTab(tabId as 'inventory' | 'history')}
              sticky={false}
              rightSlot={
                <div className="flex max-w-[360px] items-center gap-2">
                  <span className="border-border bg-background-tertiary text-foreground-muted shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                    {activeItemLabel}
                  </span>
                  <div
                    className="text-foreground-base truncate text-[13px] font-medium"
                    title={activeItem.name}
                  >
                    {activeItem.name}
                  </div>
                </div>
              }
            />

            <div className="min-h-[300px] w-full flex-1 overflow-x-auto overflow-y-auto">
              {activeTab === 'inventory' && (
                <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
                  <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
                    <tr className="h-9">
                      <th className="px-3 py-1.5">Chi nhánh</th>
                      <th className="px-3 py-1.5 text-right">Tồn kho</th>
                      <th className="px-3 py-1.5 text-right">Có thể bán</th>
                      <th className="px-3 py-1.5 text-right">Đang giao dịch</th>
                      <th className="px-3 py-1.5 text-right">Đang về</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border bg-background-secondary divide-y">
                    {activeStockRows.length > 0 ? (
                      activeStockRows.map((row, index) => {
                        const stock = row.stock ?? 0;
                        const reservedStock = row.reservedStock ?? 0;
                        const sellable = Math.max(0, stock - reservedStock);
                        const incoming = getIncomingStock(row);

                        return (
                          <tr
                            key={row.id ?? `${activeItem.key}-${index}`}
                            className="hover:bg-background-tertiary/50 h-9 transition-colors"
                          >
                            <td className="text-foreground-base px-3 py-1.5 font-semibold">
                              {row.branch?.name || `Chi nhánh ${index + 1}`}
                            </td>
                            <td className="text-error px-3 py-1.5 text-right font-semibold tabular-nums">
                              {formatInventoryQuantity(stock)}
                            </td>
                            <td className="text-foreground-base px-3 py-1.5 text-right tabular-nums">
                              {formatInventoryQuantity(sellable)}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums">
                              {reservedStock > 0 ? (
                                <Link
                                  href={`/orders?productId=${productId}&status=PROCESSING`}
                                  className="font-semibold text-amber-600 hover:underline dark:text-amber-400"
                                  title="Xem đơn hàng đang xử lý có chứa sản phẩm này"
                                >
                                  {formatInventoryQuantity(reservedStock)}
                                </Link>
                              ) : (
                                <span className="text-foreground-muted">0</span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums">
                              {incoming > 0 ? (
                                <Link
                                  href={`/inventory/receipts?productId=${productId}`}
                                  className="text-primary-600 dark:text-primary-400 font-semibold hover:underline"
                                  title="Xem phiếu nhập đang chờ hàng về có chứa sản phẩm này"
                                >
                                  {formatInventoryQuantity(incoming)}
                                </Link>
                              ) : (
                                <span className="text-foreground-muted">0</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={5} className="text-foreground-muted py-8 text-center text-sm">
                          Chưa có dữ liệu tồn kho cho mục đang chọn
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}

              {activeTab === 'history' && (
                <ProductHistoryTab
                  productId={productId}
                  sourceVariantId={activeHistorySourceVariantId}
                  displayUnit={activeHistoryUnit}
                  stockRows={activeHistoryStockRows}
                  itemName={activeItem.name}
                  itemSku={activeItem.sku}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {isEditModalOpen && (
        <ProductFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          initialData={product}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['product-detail', productId] });
            queryClient.invalidateQueries({ queryKey: ['products'] });
          }}
        />
      )}

      {isCopyModalOpen && (
        <ProductFormModal
          isOpen={isCopyModalOpen}
          onClose={() => setIsCopyModalOpen(false)}
          initialData={{
            ...product,
            id: undefined,
            name: `${product.name} (bản sao)`,
            sku: '',
            barcode: '',
          }}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            setIsCopyModalOpen(false);
          }}
        />
      )}
    </div>
  );
}

function resolveTransactionLink(tx: {
  referenceId?: string | null;
  referenceType?: string | null;
  referenceLookupId?: string | null;
}) {
  const lookupId = tx.referenceLookupId ?? tx.referenceId;
  if (!lookupId) return null;
  switch (tx.referenceType) {
    case 'STOCK_RECEIPT':
      return `/inventory/receipts/${lookupId}`;
    case 'SUPPLIER_RETURN':
      return `/inventory/receipts`; // supplier return không có route riêng, dẫn về danh sách
    case 'ORDER':
      return `/orders/${lookupId}`;
    default:
      return null;
  }
}

function ProductHistoryTab({
  productId,
  sourceVariantId,
  displayUnit,
  stockRows,
  itemName,
  itemSku,
}: {
  productId: string;
  sourceVariantId?: string | null;
  displayUnit?: string | null;
  stockRows: BranchStockRow[];
  itemName: string;
  itemSku?: string | null;
}) {
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  const { data: branchesRes } = useQuery({
    queryKey: ['branches-list'],
    queryFn: () => settingsApi.getBranches(),
    staleTime: 5 * 60 * 1000,
  });

  const branches = branchesRes ?? [];

  const { data, isLoading } = useQuery({
    queryKey: ['product-history', productId, sourceVariantId ?? 'all', selectedBranchId],
    queryFn: () =>
      inventoryApi.getProductTransactions(productId, {
        variantId: sourceVariantId ?? undefined,
        branchId: selectedBranchId || undefined,
      }),
  });

  const txs = useMemo(() => {
    const allTransactions: any[] = data?.data ?? [];

    return allTransactions.filter((tx: any) => {
      if (sourceVariantId === undefined) return true;
      if (sourceVariantId === null) return !tx.sourceProductVariantId && !tx.productVariantId;
      return (tx.sourceProductVariantId ?? tx.productVariantId ?? null) === sourceVariantId;
    });
  }, [data?.data, sourceVariantId]);

  const currentStock = useMemo(() => {
    const filteredRows = selectedBranchId
      ? stockRows.filter((row) => (row.branch?.id ?? row.branchId) === selectedBranchId)
      : stockRows;

    return filteredRows.reduce((total, row) => {
      const stock = Number(row.stock ?? 0);
      return total + (Number.isFinite(stock) ? stock : 0);
    }, 0);
  }, [selectedBranchId, stockRows]);

  const historyRows = useMemo(
    () => buildInventoryHistoryRows(txs, currentStock),
    [currentStock, txs],
  );

  const typeLabel = (type: string) => {
    switch (type) {
      case 'IN':
        return 'Nhập kho';
      case 'OUT':
        return 'Xuất kho';
      default:
        return 'Điều chỉnh';
    }
  };

  const selectedBranchName = branches.find((branch: any) => branch.id === selectedBranchId)?.name;
  const itemLabel = itemSku ? `${itemName} (${itemSku})` : itemName;

  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="border-border bg-background-secondary flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="text-foreground-muted flex items-center gap-2 text-[13px]">
          <History className="h-4 w-4" />
          <span className="text-foreground-base font-medium">
            {txs.length > 0 ? `${txs.length} giao dịch` : 'Lịch sử xuất nhập'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="history-branch-select"
            className="text-foreground-muted whitespace-nowrap text-xs"
          >
            Chi nhánh:
          </label>
          <select
            id="history-branch-select"
            className={`${uiSelectClass} h-8 min-w-[160px] text-[13px]`}
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
          >
            <option value="">Tất cả chi nhánh</option>
            {branches.map((branch: any) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-x-auto overflow-y-auto">
        {isLoading ? (
          <div className="text-foreground-muted p-10 text-center text-sm">Đang tải lịch sử...</div>
        ) : txs.length === 0 ? (
          <div className="text-foreground-muted flex flex-col items-center justify-center gap-3 py-14">
            <History className="h-9 w-9 opacity-30" />
            <p className="text-center text-sm">
              {selectedBranchId
                ? `Chưa có giao dịch cho ${itemLabel} tại ${selectedBranchName ?? 'chi nhánh này'}`
                : `Chưa có lịch sử giao dịch cho ${itemLabel}`}
            </p>
            {selectedBranchId && (
              <button
                onClick={() => setSelectedBranchId('')}
                className="text-primary-600 dark:text-primary-400 text-xs hover:underline"
              >
                Xem tất cả chi nhánh
              </button>
            )}
          </div>
        ) : (
          <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
            <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
              <tr className="h-9">
                <th className="whitespace-nowrap px-3 py-1.5">Thời gian</th>
                <th className="whitespace-nowrap px-3 py-1.5">Nhân viên</th>
                <th className="whitespace-nowrap px-3 py-1.5">Chi nhánh</th>
                <th className="whitespace-nowrap px-3 py-1.5 text-right">Nhập</th>
                <th className="whitespace-nowrap px-3 py-1.5 text-right">Xuất</th>
                <th className="whitespace-nowrap px-3 py-1.5 text-right">Tồn</th>
                <th className="whitespace-nowrap px-3 py-1.5">Loại</th>
                <th className="whitespace-nowrap px-3 py-1.5">Mã đơn</th>
              </tr>
            </thead>
            <tbody className="divide-border bg-background-secondary divide-y">
              {historyRows.map(
                ({ transaction: tx, inboundQuantity, outboundQuantity, balanceAfter }) => {
                  const txLink = resolveTransactionLink(tx);
                  const referenceCode = tx.referenceCode ?? tx.referenceId;
                  const inboundText =
                    inboundQuantity > 0 ? formatInventoryQuantity(inboundQuantity) : '—';
                  const outboundText =
                    outboundQuantity > 0 ? formatInventoryQuantity(outboundQuantity) : '—';
                  const balanceText = formatInventoryQuantity(balanceAfter);

                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-background-tertiary/50 h-9 transition-colors"
                    >
                      <td className="text-foreground-muted whitespace-nowrap px-3 py-1.5 tabular-nums">
                        {dayjs(tx.createdAt).format('DD/MM/YYYY HH:mm')}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {tx.staff?.fullName ?? <span className="text-foreground-muted">?</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {tx.branch?.name ?? <span className="text-foreground-muted">?</span>}
                      </td>
                      <td className="text-success whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">
                        {inboundText}
                        {inboundQuantity > 0 && displayUnit ? (
                          <span className="text-foreground-muted ml-1 text-xs font-medium">
                            {displayUnit}
                          </span>
                        ) : null}
                      </td>
                      <td className="text-error whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">
                        {outboundText}
                        {outboundQuantity > 0 && displayUnit ? (
                          <span className="text-foreground-muted ml-1 text-xs font-medium">
                            {displayUnit}
                          </span>
                        ) : null}
                      </td>
                      <td className="text-foreground-base whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums">
                        {balanceText}
                        {displayUnit ? (
                          <span className="text-foreground-muted ml-1 text-xs font-medium">
                            {displayUnit}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-1.5">
                        <span
                          className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase ${
                            tx.type === 'IN'
                              ? 'bg-success/10 text-success'
                              : tx.type === 'OUT'
                                ? 'bg-error/10 text-error'
                                : 'bg-primary-500/10 text-primary-600 dark:text-primary-400'
                          }`}
                        >
                          {typeLabel(tx.type)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {referenceCode ? (
                          txLink ? (
                            <Link
                              href={txLink}
                              target="_blank"
                              className="text-primary-600 dark:text-primary-400 inline-flex items-center gap-1 font-mono text-xs transition-colors hover:underline"
                            >
                              {referenceCode}
                            </Link>
                          ) : (
                            <span className="text-foreground-muted font-mono text-xs">
                              {referenceCode}
                            </span>
                          )
                        ) : (
                          <span className="text-foreground-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                },
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
