'use client';

import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Minus, PackagePlus, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  DataListBulkBar,
  DataListColumnPanel,
  DataListPagination,
  DataListShell,
  DataListTable,
  DataListToolbar,
  TableCheckbox,
  toolbarSelectClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list';
import { PageContainer } from '@/components/layout/PageLayout';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { useAuthorization } from '@/hooks/useAuthorization';
import { uploadApi } from '@/lib/api';
import { comboApi, type ComboComponentPayload } from '@/lib/api/combo.api';
import type { ComboImportMode, ComboImportPreviewResult } from '@/lib/api/combo.api';
import { inventoryApi } from '@/lib/api/inventory.api';
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books';
import { ImageCell } from './product-list.cells';
import { CatalogExcelActionMenu } from '@/components/catalog/CatalogExcelActionMenu';
import {
  downloadComboTemplate,
  exportComboWorkbook,
  parseComboExcel,
  type ParsedComboExcel,
} from '@/lib/catalog-excel/combo-excel';

const CatalogExcelImportModal = dynamic(
  () =>
    import('@/components/catalog/CatalogExcelImportModal').then(
      (mod) => mod.CatalogExcelImportModal,
    ),
  { ssr: false },
) as typeof import('@/components/catalog/CatalogExcelImportModal').CatalogExcelImportModal;

type DraftComponent = ComboComponentPayload & { key: string };
type ProductChoice = {
  key: string;
  product: any;
  variant?: any;
  productId: string;
  productVariantId?: string;
};
type ComboColumn = 'image' | 'code' | 'name' | 'price' | 'availability' | 'status';

const COMBO_COLUMNS: Array<{
  id: ComboColumn;
  label: string;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}> = [
  { id: 'image', label: 'Ảnh', width: 'w-16' },
  { id: 'code', label: 'Mã Combo', minWidth: 'min-w-[120px]' },
  { id: 'name', label: 'Combo', minWidth: 'min-w-[260px]' },
  { id: 'price', label: 'Giá bán', minWidth: 'min-w-[120px]', align: 'right' },
  { id: 'availability', label: 'Tồn có thể bán', minWidth: 'min-w-[130px]', align: 'right' },
  { id: 'status', label: 'Trạng thái', minWidth: 'min-w-[120px]' },
];

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

function parsePriceBookPrices(value: unknown): Record<string, number> {
  if (!value) return {};
  if (typeof value === 'object') return value as Record<string, number>;
  if (typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function extractProducts(response: any): any[] {
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.items)) return response.items;
  return Array.isArray(response) ? response : [];
}

function productPrice(product: any, variantId?: string, priceBookId?: string) {
  const variant = product?.variants?.find((item: any) => item.id === variantId);
  const source = variant ?? product;
  const priceBooks = parsePriceBookPrices(source?.priceBookPrices);
  const price = priceBookId ? priceBooks[priceBookId] : undefined;
  return Number(price ?? source?.price ?? source?.basePrice ?? product?.price ?? 0);
}

function productLabel(product: any) {
  return [product?.name, product?.sku].filter(Boolean).join(' · ');
}

function choiceLabel(choice: ProductChoice) {
  if (!choice.variant) return productLabel(choice.product);
  return [
    choice.product?.name,
    choice.variant.name || choice.variant.variantLabel || choice.variant.sku,
  ]
    .filter(Boolean)
    .join(' · ');
}

function choiceSearchText(choice: ProductChoice) {
  return [
    choice.product?.name,
    choice.product?.sku,
    choice.product?.barcode,
    choice.variant?.name,
    choice.variant?.variantLabel,
    choice.variant?.sku,
    choice.variant?.barcode,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function ProductSearchBox({
  choices,
  onSelect,
  placeholder = 'Tìm và chọn phiên bản cuối...',
}: {
  choices: ProductChoice[];
  onSelect: (choice: ProductChoice) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState('');
  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? choices.filter((choice) => choiceSearchText(choice).includes(normalizedQuery)).slice(0, 10)
    : [];

  return (
    <div className="relative">
      <Search
        size={16}
        className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
      />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        className={`${uiInputClass} pl-9 pr-3`}
      />
      {matches.length > 0 && (
        <div className="border-border bg-background-secondary absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-y-auto rounded-lg border p-1 shadow-xl">
          {matches.map((choice) => (
            <button
              type="button"
              key={choice.key}
              onClick={() => {
                onSelect(choice);
                setQuery('');
              }}
              className="hover:bg-background flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{choiceLabel(choice)}</span>
                <span className="text-foreground-muted block truncate text-xs">
                  {choice.variant?.sku || choice.product?.sku || 'Không có SKU'} ·{' '}
                  {choice.variant?.unitLabel || choice.product?.unit || 'cái'}
                </span>
              </span>
              <span className="text-foreground-muted shrink-0 text-xs">
                {formatMoney(productPrice(choice.product, choice.productVariantId))}
              </span>
            </button>
          ))}
        </div>
      )}
      {normalizedQuery && matches.length === 0 && (
        <div className="border-border bg-background-secondary text-foreground-muted absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-lg border p-3 text-xs shadow-xl">
          Không tìm thấy phiên bản sản phẩm đang bán.
        </div>
      )}
    </div>
  );
}

export function ComboCatalog() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const canRead = hasAnyPermission(['combo.read']);
  const canCreate = hasAnyPermission(['combo.create']);
  const canImport = hasAnyPermission(['combo.create', 'combo.update']);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [fallbackPrice, setFallbackPrice] = useState('');
  const [priceBookPrices, setPriceBookPrices] = useState<Record<string, number>>({});
  const [image, setImage] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [components, setComponents] = useState<DraftComponent[]>([]);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const dataListState = useDataListCore<ComboColumn, 'status'>({
    initialColumnOrder: COMBO_COLUMNS.map((column) => column.id),
    storageKey: 'combo-list-columns-v2',
  });
  const { columnOrder, visibleColumns, orderedVisibleColumns, draggingColumnId } = dataListState;

  const combosQuery = useQuery({
    queryKey: ['combos', search],
    queryFn: () => comboApi.list({ q: search || undefined, includeInactive: true }),
    enabled: canRead,
  });
  const productsQuery = useQuery({
    queryKey: ['combo-product-options'],
    queryFn: () => inventoryApi.getProducts({ limit: 200, saleStatus: 'active' }),
    enabled: showCreate,
  });
  const priceBooksQuery = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
    enabled: showCreate,
  });
  const products = useMemo(() => extractProducts(productsQuery.data), [productsQuery.data]);
  const productChoices = useMemo<ProductChoice[]>(
    () =>
      products.flatMap((product) => {
        const variants = (product.variants ?? []).filter(
          (variant: any) => variant.isActive !== false && !variant.deletedAt,
        );
        if (variants.length === 0) {
          return [{ key: `${product.id}:base`, product, productId: product.id }];
        }
        return variants.map((variant: any) => ({
          key: `${product.id}:${variant.id}`,
          product,
          variant,
          productId: product.id,
          productVariantId: variant.id,
        }));
      }),
    [products],
  );
  const priceBooks = useMemo(
    () =>
      extractPriceBooks(priceBooksQuery.data).filter(
        (priceBook: any) => priceBook.isActive !== false,
      ),
    [priceBooksQuery.data],
  );
  const retailPriceBook =
    priceBooks.find((priceBook: any) => /lẻ|retail/i.test(priceBook.name ?? '')) ?? priceBooks[0];
  const combos = useMemo(
    () =>
      (combosQuery.data?.items ?? []).filter((combo: any) => {
        if (status === 'active') return combo.isActive !== false;
        if (status === 'inactive') return combo.isActive === false;
        return true;
      }),
    [combosQuery.data?.items, status],
  );
  const totalCombos = combos.length;
  const totalPages = Math.max(1, Math.ceil(totalCombos / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedCombos = useMemo(
    () => combos.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [combos, currentPage, pageSize],
  );
  const visibleRowIds = useMemo(() => pagedCombos.map((combo: any) => combo.id), [pagedCombos]);
  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);
  const visibleTableColumns = useMemo(
    () =>
      orderedVisibleColumns.flatMap((columnId) => {
        const col = COMBO_COLUMNS.find((item) => item.id === columnId);
        return col ? [col] : [];
      }),
    [orderedVisibleColumns],
  );

  useEffect(() => {
    setPage(1);
  }, [search, status]);
  const availabilityListQuery = useQuery({
    queryKey: ['combo-availability-list', combos.map((combo: any) => combo.id)],
    queryFn: async () => {
      const entries = await Promise.all(
        combos
          .filter((combo: any) => combo.isActive !== false && combo.versions?.[0])
          .map(async (combo: any) => [combo.id, await comboApi.availability(combo.id)] as const),
      );
      return Object.fromEntries(entries) as Record<string, { availableCombos?: number }>;
    },
    enabled: canRead && combos.length > 0,
  });

  useEffect(() => {
    if (priceBooks.length === 0) return;
    setPriceBookPrices((current) => {
      const next = { ...current };
      let changed = false;
      for (const priceBook of priceBooks) {
        if (next[priceBook.id] === undefined) {
          next[priceBook.id] = 0;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [priceBooks]);

  const resetForm = () => {
    setCode('');
    setName('');
    setDescription('');
    setIsActive(true);
    setFallbackPrice('');
    setPriceBookPrices({});
    setImage('');
    setComponents([]);
  };

  const addComponent = (choice: ProductChoice) => {
    setComponents((current) => {
      const existing = current.find(
        (component) =>
          component.productId === choice.productId &&
          component.productVariantId === choice.productVariantId,
      );
      if (existing) {
        return current.map((component) =>
          component.key === existing.key
            ? { ...component, quantity: component.quantity + 1 }
            : component,
        );
      }
      return [
        ...current,
        {
          key: `component-${Date.now()}-${choice.key}`,
          productId: choice.productId,
          productVariantId: choice.productVariantId,
          quantity: 1,
        },
      ];
    });
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const basePrice = retailPriceBook
        ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
        : Number(fallbackPrice);
      const combo = await comboApi.create({
        code,
        name,
        description: description.trim() || undefined,
        image: image || undefined,
        isActive,
      });
      await comboApi.createVersion(combo.id, {
        basePrice,
        priceBookPrices: priceBooks.length > 0 ? JSON.stringify(priceBookPrices) : undefined,
        components: components.map(({ key: _key, ...component }) => ({
          ...component,
          productVariantId: component.productVariantId || undefined,
        })),
      });
      return combo;
    },
    onSuccess: () => {
      toast.success('Đã tạo Combo');
      queryClient.invalidateQueries({ queryKey: ['combos'] });
      setShowCreate(false);
      resetForm();
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể tạo Combo'),
  });

  const updateComponent = (key: string, patch: Partial<DraftComponent>) =>
    setComponents((current) =>
      current.map((component) => (component.key === key ? { ...component, ...patch } : component)),
    );
  const fixedTotal = useMemo(
    () =>
      components.reduce(
        (total, component) =>
          total +
          productPrice(
            products.find((product) => product.id === component.productId),
            component.productVariantId,
            retailPriceBook?.id,
          ) *
            Number(component.quantity || 0),
        0,
      ),
    [components, products, retailPriceBook?.id],
  );
  const comboPrice = retailPriceBook
    ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
    : Number(fallbackPrice || 0);
  const priceDifference = comboPrice - fixedTotal;
  const hasValidPrices =
    priceBooks.length > 0
      ? priceBooks.every(
          (priceBook: any) =>
            Number.isFinite(Number(priceBookPrices[priceBook.id])) &&
            Number(priceBookPrices[priceBook.id]) >= 0,
        )
      : Number.isFinite(Number(fallbackPrice)) && Number(fallbackPrice) >= 0;
  const totalComponentQuantity = components.reduce(
    (total, component) => total + Number(component.quantity || 0),
    0,
  );
  const canSave = Boolean(
    code.trim() &&
      name.trim() &&
      components.length > 0 &&
      hasValidPrices &&
      totalComponentQuantity >= 2 &&
      components.every((component) => component.productId && component.quantity > 0),
  );

  const exportCombos = async () => {
    try {
      const result = await comboApi.exportExcel({ includeInactive: status !== 'active' });
      await exportComboWorkbook(result?.data?.rows ?? [], result?.data?.components ?? []);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể xuất Excel Combo.');
    }
  };

  const requestComboPreview = async (mode: ComboImportMode, payload: ParsedComboExcel) => {
    const result = await comboApi.previewExcelImport({ mode, ...payload });
    return result.data as ComboImportPreviewResult;
  };

  const commitComboImport = async (mode: ComboImportMode, payload: ParsedComboExcel) => {
    const result = await comboApi.commitExcelImport({ mode, ...payload });
    return { message: result.message };
  };

  if (!authLoading && !canRead) {
    router.replace('/dashboard');
    return null;
  }

  return (
    <PageContainer maxWidth="full" variant="data-list">
      <DataListShell>
        <DataListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm kiếm Combo..."
          filterSlot={
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className={toolbarSelectClass}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang kích hoạt</option>
              <option value="inactive">Đã lưu trữ</option>
            </select>
          }
          columnPanelContent={
            <DataListColumnPanel
              columns={COMBO_COLUMNS}
              columnOrder={columnOrder}
              visibleColumns={visibleColumns}
              draggingColumnId={draggingColumnId}
              onToggle={(id) => dataListState.toggleColumn(id as ComboColumn)}
              onReorder={(sourceId, targetId) =>
                dataListState.reorderColumn(sourceId as ComboColumn, targetId as ComboColumn)
              }
              onDragStart={(id) => dataListState.setDraggingColumnId(id as ComboColumn)}
              onDragEnd={() => dataListState.setDraggingColumnId(null)}
            />
          }
          extraActions={
            <div className="flex flex-wrap items-center gap-2">
              <CatalogExcelActionMenu
                canImport={canImport}
                onExport={exportCombos}
                onTemplate={downloadComboTemplate}
                onImport={() => setShowExcelImport(true)}
              />
              <button
                type="button"
                onClick={() => combosQuery.refetch()}
                className="border-input-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors"
                title="Làm mới"
                aria-label="Làm mới danh sách Combo"
              >
                <RefreshCw size={16} />
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className={`${uiButtonPrimaryClass} h-9 whitespace-nowrap px-3 text-[12.5px]`}
                >
                  <Plus size={16} /> Tạo Combo
                </button>
              )}
            </div>
          }
        />

        <DataListTable
          columns={visibleTableColumns}
          isLoading={combosQuery.isLoading}
          isEmpty={pagedCombos.length === 0}
          emptyText="Chưa có Combo"
          allSelected={allVisibleSelected}
          onSelectAll={toggleSelectAllVisible}
          bulkBar={
            selectedRowIds.size > 0 ? (
              <DataListBulkBar selectedCount={selectedRowIds.size} onClear={clearSelection}>
                <span className="text-foreground-muted text-xs font-medium">
                  Đã chọn {selectedRowIds.size} Combo
                </span>
              </DataListBulkBar>
            ) : undefined
          }
          footer={
            <DataListPagination
              page={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              total={totalCombos}
              rangeStart={totalCombos === 0 ? 0 : (currentPage - 1) * pageSize + 1}
              rangeEnd={Math.min(totalCombos, currentPage * pageSize)}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              attachedToTable
              totalItemText={
                <p className="text-foreground-muted shrink-0 text-xs">
                  Tổng <strong className="text-foreground-base">{totalCombos}</strong> Combo
                </p>
              }
            />
          }
        >
          {pagedCombos.map((combo: any) => {
            const version = combo.versions?.[0];
            const isSelected = selectedRowIds.has(combo.id);
            return (
              <tr
                key={combo.id}
                className="border-border/60 hover:bg-background-tertiary/50 border-b align-middle transition-colors"
              >
                <td className="px-4 py-1.5">
                  <TableCheckbox
                    checked={isSelected}
                    onCheckedChange={(_, shiftKey) => toggleRowSelection(combo.id, shiftKey)}
                  />
                </td>
                {orderedVisibleColumns.map((columnId) => {
                  switch (columnId) {
                    case 'image':
                      return (
                        <td key={columnId} className="px-3 py-1.5">
                          <ImageCell image={combo.image} size="sm" />
                        </td>
                      );
                    case 'code':
                      return (
                        <td key={columnId} className="px-3 py-1.5 font-mono text-[12.5px]">
                          {combo.code}
                        </td>
                      );
                    case 'name':
                      return (
                        <td
                          key={columnId}
                          className="min-w-[260px] px-3 py-1.5 text-[13px] font-semibold"
                        >
                          <Link
                            href={`/products/combos/${combo.id}`}
                            className="hover:text-primary-500 block truncate transition-colors"
                          >
                            {combo.name}
                          </Link>
                        </td>
                      );
                    case 'price':
                      return (
                        <td
                          key={columnId}
                          className="text-primary-600 dark:text-primary-400 whitespace-nowrap px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums"
                        >
                          {version ? formatMoney(Number(version.basePrice ?? 0)) : '—'}
                        </td>
                      );
                    case 'availability':
                      return (
                        <td
                          key={columnId}
                          className="px-3 py-1.5 text-right text-[13px] tabular-nums"
                        >
                          {version
                            ? availabilityListQuery.isLoading
                              ? '...'
                              : (availabilityListQuery.data?.[combo.id]?.availableCombos ?? '—')
                            : '—'}
                        </td>
                      );
                    case 'status':
                      return (
                        <td key={columnId} className="px-3 py-1.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${combo.isActive === false ? 'bg-background-tertiary text-foreground-muted' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}
                          >
                            {combo.isActive === false ? 'Ngừng bán' : 'Có thể bán'}
                          </span>
                        </td>
                      );
                  }
                })}
              </tr>
            );
          })}
        </DataListTable>
      </DataListShell>

      <AppDialog
        open={showCreate}
        onOpenChange={(open) => {
          if (!open) setShowCreate(false);
        }}
        title="Tạo Combo"
        description="Cấu hình giá, ảnh và thành phần của gói."
        contentClassName="max-w-6xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={createMutation.isPending || imageUploading || !canSave}
              onClick={() => createMutation.mutate()}
              className={uiButtonPrimaryClass}
            >
              {createMutation.isPending ? (
                <Loader2 className="animate-spin" size={15} />
              ) : (
                <PackagePlus size={15} />
              )}{' '}
              Lưu Combo
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid min-w-0 gap-3 md:grid-cols-2">
            <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
              Mã Combo
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className={`${uiInputClass} mt-1`}
                placeholder="COMBO-001"
              />
            </label>
            <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
              Tên Combo
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={`${uiInputClass} mt-1`}
                placeholder="Gói chăm sóc cơ bản"
              />
            </label>
            <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
              Mô tả
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={`${uiTextareaClass} mt-1 min-h-20`}
                placeholder="Mô tả ngắn về gói Combo"
              />
            </label>
            <div className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
              <span>Ảnh Combo</span>
              <div className="border-border bg-background-tertiary/50 mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3">
                {image ? (
                  <Image
                    src={image}
                    alt="Ảnh Combo"
                    width={72}
                    height={72}
                    unoptimized
                    className="h-[72px] w-[72px] rounded-lg object-cover"
                  />
                ) : (
                  <div className="bg-background-secondary text-foreground-muted flex h-[72px] w-[72px] items-center justify-center rounded-lg">
                    <ImagePlus size={24} />
                  </div>
                )}
                <label className="border-border bg-background-secondary text-foreground-base hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                  <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={imageUploading}
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      setImageUploading(true);
                      try {
                        setImage(
                          await uploadApi.uploadImage(file, {
                            scope: 'combos',
                            ownerType: 'COMBO',
                            ownerId: 'new-combo',
                            fieldName: 'image',
                            displayName: name || 'combo',
                          }),
                        );
                      } catch (error: any) {
                        toast.error(error?.message || 'Không thể tải ảnh');
                      } finally {
                        setImageUploading(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-3 text-sm md:col-span-2">
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${isActive ? 'bg-primary-500' : 'bg-border'}`}
              >
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(event) => setIsActive(event.target.checked)}
                  className="sr-only"
                  role="switch"
                  aria-checked={isActive}
                />
                <span
                  aria-hidden
                  className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${isActive ? 'translate-x-5' : ''}`}
                />
              </span>
              <span>
                <span className="text-foreground-base block font-medium">
                  {isActive ? 'Có thể bán' : 'Ngừng bán'}
                </span>
                <span className="text-foreground-muted block text-xs">
                  Cho phép Combo xuất hiện trong các luồng bán hàng.
                </span>
              </span>
            </label>
          </div>

          <div className="border-border border-t pt-4">
            <div className="mb-3">
              <h3 className="text-foreground-base text-[13.5px] font-semibold">Bảng giá Combo</h3>
              <p className="text-foreground-muted text-xs">
                Mỗi bảng giá có một giá riêng; giá bán cơ bản dùng bảng giá bán lẻ.
              </p>
            </div>
            {priceBooks.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-3">
                {priceBooks.map((priceBook: any) => (
                  <label
                    key={priceBook.id}
                    className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold"
                  >
                    {priceBook.name}
                    <input
                      type="number"
                      min="0"
                      value={priceBookPrices[priceBook.id] ?? 0}
                      onChange={(event) =>
                        setPriceBookPrices((current) => ({
                          ...current,
                          [priceBook.id]: Math.max(0, Number(event.target.value) || 0),
                        }))
                      }
                      className={`${uiInputClass} mt-1 tabular-nums`}
                    />
                  </label>
                ))}
              </div>
            ) : (
              <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
                Giá bán cơ bản
                <input
                  type="number"
                  min="0"
                  value={fallbackPrice}
                  onChange={(event) => setFallbackPrice(event.target.value)}
                  className={`${uiInputClass} mt-1 tabular-nums`}
                />
              </label>
            )}
          </div>

          <div className="border-border border-t pt-4">
            <div className="mb-3">
              <h3 className="text-foreground-base text-[13.5px] font-semibold">Chọn sản phẩm</h3>
            </div>
            <ProductSearchBox choices={productChoices} onSelect={addComponent} />
            {productsQuery.isLoading && (
              <p className="text-foreground-muted mt-2 text-xs">
                Đang tải danh sách phiên bản sản phẩm...
              </p>
            )}
            <div className="border-border bg-background-secondary mt-3 overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
                <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
                  <tr className="h-9">
                    <th className="w-12 px-3 py-1.5 text-right">#</th>
                    <th className="min-w-[300px] px-3 py-1.5">Sản phẩm</th>
                    <th className="w-24 px-3 py-1.5">ĐVT</th>
                    <th className="w-36 px-3 py-1.5">Số lượng</th>
                    <th className="w-28 px-3 py-1.5 text-right">Đơn giá</th>
                    <th className="w-24 px-3 py-1.5 text-right">Chiết khấu</th>
                    <th className="w-32 px-3 py-1.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-border bg-background-secondary divide-y">
                  {components.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="text-foreground-muted px-4 py-8 text-center text-xs"
                      >
                        Tìm và chọn phiên bản sản phẩm để thêm vào Combo.
                      </td>
                    </tr>
                  ) : (
                    components.map((component, index) => {
                      const choice = productChoices.find(
                        (item) =>
                          item.productId === component.productId &&
                          item.productVariantId === component.productVariantId,
                      );
                      const product =
                        choice?.product ?? products.find((item) => item.id === component.productId);
                      const unitPrice = productPrice(
                        product,
                        component.productVariantId,
                        retailPriceBook?.id,
                      );
                      const lineTotal = unitPrice * Number(component.quantity || 0);
                      return (
                        <tr key={component.key} className="hover:bg-background-tertiary/40 h-10">
                          <td className="text-foreground-muted px-3 py-1.5 text-right tabular-nums">
                            {index + 1}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <ImageCell
                                image={choice?.variant?.image ?? product?.image}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="text-foreground-base truncate font-semibold">
                                  {choice ? choiceLabel(choice) : productLabel(product)}
                                </div>
                                <div className="text-foreground-muted truncate font-mono text-xs">
                                  {choice?.variant?.sku || product?.sku || 'Không có SKU'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setComponents((current) =>
                                    current.filter((item) => item.key !== component.key),
                                  )
                                }
                                className="text-foreground-muted ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-red-500/10 hover:text-red-600"
                                title="Xóa sản phẩm"
                                aria-label="Xóa sản phẩm"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          </td>
                          <td className="text-foreground-muted px-3 py-1.5">
                            {choice?.variant?.unitLabel || product?.unit || 'cái'}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="border-border bg-background-tertiary inline-flex h-8 items-center rounded-lg border">
                              <button
                                type="button"
                                onClick={() =>
                                  updateComponent(component.key, {
                                    quantity: Math.max(1, component.quantity - 1),
                                  })
                                }
                                className="text-foreground-muted hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center"
                                title="Giảm số lượng"
                                aria-label="Giảm số lượng"
                              >
                                <Minus size={13} />
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={component.quantity}
                                onChange={(event) =>
                                  updateComponent(component.key, {
                                    quantity: Math.max(1, Number(event.target.value) || 1),
                                  })
                                }
                                className="border-border h-7 w-12 border-x bg-transparent text-center text-[13px] font-semibold tabular-nums outline-none"
                                aria-label="Số lượng"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateComponent(component.key, {
                                    quantity: component.quantity + 1,
                                  })
                                }
                                className="text-foreground-muted hover:text-foreground-base inline-flex h-7 w-7 items-center justify-center"
                                title="Tăng số lượng"
                                aria-label="Tăng số lượng"
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                            {formatMoney(unitPrice)}
                          </td>
                          <td className="text-foreground-muted px-3 py-1.5 text-right">-</td>
                          <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                            {formatMoney(lineTotal)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border-border grid gap-3 border-t pt-4 md:grid-cols-3">
            <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
              <div className="text-foreground-muted text-xs">Tổng giá thành phần</div>
              <div className="text-foreground-base mt-1 text-base font-semibold tabular-nums">
                {formatMoney(fixedTotal)}
              </div>
            </div>
            <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
              <div className="text-foreground-muted text-xs">Giá Combo</div>
              <div className="text-foreground-base mt-1 text-base font-semibold tabular-nums">
                {formatMoney(comboPrice)}
              </div>
            </div>
            <div className="border-border bg-background-tertiary/60 rounded-xl border p-3">
              <div className="text-foreground-muted text-xs">Chênh lệch so với thành phần</div>
              <div
                className={`mt-1 text-base font-semibold tabular-nums ${priceDifference < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}
              >
                {priceDifference >= 0 ? '+' : ''}
                {formatMoney(priceDifference)}
              </div>
            </div>
          </div>
        </div>
      </AppDialog>

      <CatalogExcelImportModal<ParsedComboExcel>
        isOpen={showExcelImport}
        title="Nhập Combo từ Excel"
        description="File Combo gồm sheet Combos và sheet ComboComponents để quản lý thành phần."
        helperText={[
          'Mỗi Mã chính có một dòng trong sheet Combos.',
          'SKU thành phần phải khớp SKU sản phẩm hoặc SKU biến thể đang hoạt động.',
          'Tổng số lượng thành phần của mỗi Combo phải từ 2.',
        ]}
        onClose={() => setShowExcelImport(false)}
        parseFile={parseComboExcel}
        requestPreview={requestComboPreview}
        commit={commitComboImport}
        onSuccess={() => {
          void combosQuery.refetch();
        }}
      />
    </PageContainer>
  );
}
