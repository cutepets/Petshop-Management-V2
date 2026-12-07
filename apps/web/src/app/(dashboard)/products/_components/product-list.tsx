'use client';

import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BadgeCheck,
  ChevronDown,
  CornerDownRight,
  FileSpreadsheet,
  ImagePlus,
  PackageCheck,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { inventoryApi } from '@/lib/api/inventory.api';
import {
  findParentTrueVariant,
  getDisplayBranchStocks,
  getResolvedVariantLabels,
  groupVariantsWithConversions,
  formatQuantity,
  parseConversionRate,
} from '@/lib/inventory-conversion-stock';
import { toast } from 'sonner';
import { downloadProductTemplate, exportProductWorkbook } from './product-excel';
import type { ExportColumnOption, ExportScope } from '@/components/export/ExportDataModal';
import { useAuthorization } from '@/hooks/useAuthorization';
import { uploadApi } from '@/lib/api';
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books';
import {
  DataListShell,
  DataListToolbar,
  DataListFilterPanel,
  DataListColumnPanel,
  DataListTable,
  DataListBulkBar,
  DataListPagination,
  TableCheckbox,
  toolbarSelectClass,
  filterSelectClass,
  filterInputClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import { ImageCell, NameCell } from './product-list.cells';
import { getUniqueOptionValues } from './product-options';
import { confirmDialog } from '@/components/ui/confirmation-provider';

const ProductFormModal = dynamic(
  () => import('./product-form-modal').then((mod) => mod.ProductFormModal),
  { ssr: false },
);
const ProductExcelModal = dynamic(
  () => import('./product-excel-modal').then((mod) => mod.ProductExcelModal),
  { ssr: false },
);
const ExportDataModal = dynamic(
  () => import('@/components/export/ExportDataModal').then((mod) => mod.ExportDataModal),
  { ssr: false },
);

type BranchStockRow = {
  branchId?: string | null;
  stock?: number | null;
  reservedStock?: number | null;
  minStock?: number | null;
};

type ListVariantItem = {
  id: string;
  kind: 'variant' | 'conversion';
  name: string;
  sku?: string | null;
  barcode?: string | null;
  image?: string | null;
  unit?: string | null;
  weight?: number | null;
  minStock?: number | null;
  lastCountShift?: string | null;
  price?: number | null;
  costPrice?: number | null;
  priceBookPrices?: unknown;
  formula?: string | null;
  branchStocks: BranchStockRow[];
};

type VariantGroup = {
  item: ListVariantItem;
  children: ListVariantItem[];
};

type DisplayColumnId =
  | 'image'
  | 'product'
  | 'sku'
  | 'barcode'
  | 'category'
  | 'stock'
  | 'sellableStock'
  | 'minStock'
  | 'costPrice'
  | 'status'
  | 'lastCountShift'
  | `priceBook:${string}`;
type SaleStatusFilter = 'all' | 'active' | 'inactive';
type SystemStatusFilter = 'ACTIVE' | 'DELETED';
type StockStatusFilter = 'all' | 'in_stock' | 'out_of_stock' | 'low_stock';
type PinFilterId = 'category' | 'stock' | 'sale';
type SortDirection = 'asc' | 'desc';
type BulkEditableField = 'image' | 'category' | 'brand' | 'price' | 'costPrice';

const COLUMN_OPTIONS: Array<{
  id: DisplayColumnId;
  label: string;
  sortable?: boolean;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}> = [
  { id: 'image', label: 'Ảnh', width: 'w-14' },
  { id: 'product', label: 'Sản phẩm', sortable: true, minWidth: 'min-w-[220px]' },
  { id: 'sku', label: 'SKU', sortable: true, minWidth: 'min-w-[96px]' },
  { id: 'barcode', label: 'Mã vạch', sortable: true, minWidth: 'min-w-[116px]' },
  { id: 'category', label: 'Danh mục', sortable: true, minWidth: 'min-w-[110px]' },
  { id: 'stock', label: 'Tồn kho', sortable: true, minWidth: 'min-w-[82px]', align: 'right' },
  {
    id: 'sellableStock',
    label: 'Khả dụng',
    sortable: true,
    minWidth: 'min-w-[86px]',
    align: 'right',
  },
  { id: 'minStock', label: 'Tồn min', sortable: true, minWidth: 'min-w-[82px]', align: 'right' },
  { id: 'costPrice', label: 'Giá vốn', sortable: true, minWidth: 'min-w-[96px]', align: 'right' },
  { id: 'status', label: 'Trạng thái', sortable: true, minWidth: 'min-w-[104px]' },
  { id: 'lastCountShift', label: 'Ca kiểm', sortable: true, minWidth: 'min-w-[88px]' },
];

const PRODUCT_EXPORT_COLUMNS: ExportColumnOption[] = [
  { id: 'groupCode', label: 'Mã chính', group: 'Sản phẩm', required: true },
  { id: 'productName', label: 'Tên sản phẩm', group: 'Sản phẩm' },
  { id: 'category', label: 'Danh mục', group: 'Sản phẩm' },
  { id: 'brand', label: 'Thương hiệu', group: 'Sản phẩm' },
  { id: 'importName', label: 'Tên nhập', group: 'Sản phẩm', defaultSelected: false },
  { id: 'sku', label: 'SKU', group: 'Phân loại / SKU', required: true },
  { id: 'sourceSku', label: 'SKU nguồn quy đổi', group: 'Phân loại / SKU' },
  { id: 'conversionRate', label: 'Tỷ lệ quy đổi', group: 'Phân loại / SKU' },
  { id: 'attributeName1', label: 'Tên phân loại 1', group: 'Phân loại / SKU' },
  { id: 'attributeValue1', label: 'Giá trị phân loại 1', group: 'Phân loại / SKU' },
  {
    id: 'attributeName2',
    label: 'Tên phân loại 2',
    group: 'Phân loại / SKU',
    defaultSelected: false,
  },
  {
    id: 'attributeValue2',
    label: 'Giá trị phân loại 2',
    group: 'Phân loại / SKU',
    defaultSelected: false,
  },
  {
    id: 'attributeName3',
    label: 'Tên phân loại 3',
    group: 'Phân loại / SKU',
    defaultSelected: false,
  },
  {
    id: 'attributeValue3',
    label: 'Giá trị phân loại 3',
    group: 'Phân loại / SKU',
    defaultSelected: false,
  },
  { id: 'rowUnit', label: 'Đơn vị đo lường', group: 'Tồn kho / đơn vị' },
  { id: 'barcode', label: 'Mã vạch', group: 'Tồn kho / đơn vị' },
  { id: 'minStock', label: 'Tồn tối thiểu', group: 'Tồn kho / đơn vị' },
  { id: 'costPrice', label: 'Giá vốn', group: 'Giá' },
  { id: 'vat', label: 'VAT', group: 'Thuế / khối lượng', defaultSelected: false },
  { id: 'weight', label: 'Khối lượng', group: 'Thuế / khối lượng', defaultSelected: false },
  { id: 'isActive', label: 'Đang bán', group: 'Trạng thái' },
  { id: 'lastCountShift', label: 'Ca kiểm gần nhất', group: 'Trạng thái', defaultSelected: false },
  { id: 'imageUrl', label: 'Ảnh link', group: 'Ảnh / ghi chú', defaultSelected: false },
  { id: 'tags', label: 'Tags', group: 'Ảnh / ghi chú', defaultSelected: false },
];

const SORTABLE_COLUMNS = new Set<DisplayColumnId>([
  'product',
  'sku',
  'barcode',
  'category',
  'stock',
  'sellableStock',
  'minStock',
  'costPrice',
  'status',
  'lastCountShift',
]);

function sumStock(rows: BranchStockRow[] | undefined, fallback = 0) {
  if (!rows || rows.length === 0) return fallback;
  return rows.reduce((total, row) => total + (row.stock ?? 0), 0);
}

function sumReservedStock(rows: BranchStockRow[] | undefined) {
  if (!rows || rows.length === 0) return 0;
  return rows.reduce((total, row) => total + (row.reservedStock ?? 0), 0);
}

function sumMinStock(rows: BranchStockRow[] | undefined, fallback = 0) {
  if (!rows || rows.length === 0) return fallback;
  return rows.reduce((total, row) => total + (row.minStock ?? 0), 0);
}

function formatMoney(value?: number | null) {
  return `${(value ?? 0).toLocaleString('vi-VN')}₫`;
}

function parsePriceBookPrices(raw: unknown): Record<string, number> {
  if (!raw) return {};
  let source = raw;
  if (typeof raw === 'string') {
    try {
      source = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return {};

  return Object.fromEntries(
    Object.entries(source as Record<string, unknown>)
      .map(([key, value]) => [key, Number(value)] as const)
      .filter(([, value]) => Number.isFinite(value)),
  );
}

function getPriceBookColumnId(priceBookId: string): DisplayColumnId {
  return `priceBook:${priceBookId}`;
}

function getPriceBookIdFromColumnId(columnId: DisplayColumnId) {
  return columnId.startsWith('priceBook:') ? columnId.slice('priceBook:'.length) : null;
}

function getPriceBookPrice(
  row: {
    price?: number | null;
    priceBookPrices?: unknown;
    variants?: Array<{
      price?: number | null;
      priceBookPrices?: unknown;
      conversions?: string | null;
    }>;
  },
  priceBookId: string,
) {
  const trueVariants = (row.variants ?? []).filter(
    (variant) => !parseConversionRate(variant.conversions),
  );
  const priceSources = trueVariants.length === 1 ? [row, trueVariants[0]] : [row];

  for (const source of priceSources) {
    const configuredPrice = parsePriceBookPrices(source?.priceBookPrices)[priceBookId];
    if (configuredPrice !== undefined) return configuredPrice;
  }

  const fallbackPrice = Number(
    row.price ?? (trueVariants.length === 1 ? trueVariants[0]?.price : undefined),
  );
  return Number.isFinite(fallbackPrice) ? fallbackPrice : undefined;
}

function PriceBookPriceCell({ value }: { value?: number }) {
  if (value === undefined) {
    return (
      <td className="text-foreground-muted px-3 py-1.5 text-right text-[13px] tabular-nums">—</td>
    );
  }
  return (
    <td className="text-primary-600 dark:text-primary-400 px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums">
      {formatMoney(value)}
    </td>
  );
}

function buildVariantGroups(product: any) {
  const rawVariants = Array.isArray(product.variants) ? product.variants : [];
  const items: ListVariantItem[] = rawVariants.map((variant: any) => {
    const conversionRate = parseConversionRate(variant.conversions);
    const parentVariant = conversionRate
      ? findParentTrueVariant(rawVariants, variant, product.name)
      : null;
    const { variantLabel, unitLabel } = getResolvedVariantLabels(product.name, variant);
    const displayUnit = conversionRate ? unitLabel || variant.unit : variant.unit;

    return {
      id: variant.id,
      kind: conversionRate ? 'conversion' : 'variant',
      name: variantLabel || variant.name,
      sku: variant.sku,
      barcode: variant.barcode,
      image: variant.image ?? product.image,
      unit: displayUnit,
      weight: variant.weight,
      minStock: variant.minStock,
      lastCountShift: variant.lastCountShift,
      price: variant.price ?? product.price,
      costPrice: variant.costPrice ?? product.costPrice,
      priceBookPrices: variant.priceBookPrices ?? product.priceBookPrices,
      formula: conversionRate
        ? `${conversionRate} ${parentVariant?.unit || 'đơn vị gốc'} = 1 ${displayUnit || 'đơn vị'}`
        : null,
      branchStocks: getDisplayBranchStocks(product, variant.id) as BranchStockRow[],
    };
  });

  const itemMap = new Map<string, ListVariantItem>(items.map((item) => [item.id, item]));
  const grouped = groupVariantsWithConversions(rawVariants, product.name);
  const groups: VariantGroup[] = grouped.groups.map(({ item, children }) => ({
    item: itemMap.get(item.id)!,
    children: children
      .map((child) => itemMap.get(child.id))
      .filter((child): child is ListVariantItem => Boolean(child)),
  }));

  return {
    groups,
    looseConversions: grouped.looseConversions
      .map((item) => itemMap.get(item.id))
      .filter((item): item is ListVariantItem => Boolean(item)),
    totalChildren: grouped.totalItems,
  };
}

function getSingleProductVariant(product: any) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  return variants.length === 1 && !parseConversionRate(variants[0]?.conversions)
    ? variants[0]
    : null;
}

function getProductMainCode(product: any) {
  return getSingleProductVariant(product)?.sku || null;
}

function getProductMainBarcode(product: any) {
  return getSingleProductVariant(product)?.barcode || null;
}

function getProductMainShift(product: any) {
  return getSingleProductVariant(product)?.lastCountShift || null;
}

function reorderList<T>(items: T[], source: T, target: T) {
  const sourceIndex = items.indexOf(source);
  const targetIndex = items.indexOf(target);
  if (sourceIndex === -1 || targetIndex === -1 || sourceIndex === targetIndex) return items;
  const next = [...items];
  next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, source);
  return next;
}

function compareText(left?: string | null, right?: string | null) {
  return `${left ?? ''}`.localeCompare(`${right ?? ''}`, 'vi', { sensitivity: 'base' });
}

const fileToDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result?.toString() || ''));
    reader.addEventListener('error', () => reject(new Error('Không thể đọc file ảnh')));
    reject(new Error('Unused local data URL helper'));
  });

export function ProductList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission, isLoading: isAuthLoading, isSuperAdmin } = useAuthorization();
  const canReadProducts = hasPermission('product.read');
  const canCreateProduct = hasPermission('product.create');
  const canUpdateProduct = hasPermission('product.update');
  const canDeleteProduct = hasPermission('product.delete');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [saleStatus, setSaleStatus] = useState<SaleStatusFilter>('all');
  const [brandQuery, setBrandQuery] = useState('');
  const [stockStatus, setStockStatus] = useState<StockStatusFilter>('all');
  const [systemStatus, setSystemStatus] = useState<SystemStatusFilter>('ACTIVE');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [showExcelMenu, setShowExcelMenu] = useState(false);
  const [expandedProductIds, setExpandedProductIds] = useState<Set<string>>(new Set());
  const excelMenuRef = useRef<HTMLDivElement | null>(null);
  const canImportProducts = canCreateProduct || canUpdateProduct;

  // Reset page when any filter changes
  useEffect(() => {
    setPage(1);
  }, [search, category, saleStatus, brandQuery, stockStatus, systemStatus]);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((column) => column.id),
    initialTopFilterVisibility: { category: true, stock: false, sale: true },
    storageKey: 'product-list-columns-v4',
  });
  const {
    topFilterVisibility,
    columnSort,
    orderedVisibleColumns,
    visibleColumns,
    columnOrder,
    draggingColumnId,
    setColumnOrder,
    setVisibleColumns,
  } = dataListState;

  const { data: priceBooksRes } = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
  });
  const priceBooks = useMemo(
    () => extractPriceBooks(priceBooksRes).filter((priceBook: any) => priceBook.isActive !== false),
    [priceBooksRes],
  );
  const priceBookColumns = useMemo(
    () =>
      priceBooks.map((priceBook) => ({
        id: getPriceBookColumnId(priceBook.id),
        label: priceBook.name,
        sortable: true,
        minWidth: 'min-w-[115px]',
        align: 'right' as const,
      })),
    [priceBooks],
  );
  const columnOptions = useMemo(() => [...COLUMN_OPTIONS, ...priceBookColumns], [priceBookColumns]);
  const sortableColumns = useMemo(
    () =>
      new Set<DisplayColumnId>([
        ...SORTABLE_COLUMNS,
        ...priceBookColumns.map((column) => column.id),
      ]),
    [priceBookColumns],
  );

  useEffect(() => {
    if (priceBookColumns.length === 0) return;
    const priceBookColumnIds = priceBookColumns.map((column) => column.id);

    setColumnOrder((current) => {
      const existing = new Set(current);
      const missing = priceBookColumnIds.filter((id) => !existing.has(id));
      return missing.length === 0 ? current : [...current, ...missing];
    });
    setVisibleColumns((current) => {
      const next = new Set(current);
      let changed = false;
      for (const id of priceBookColumnIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [priceBookColumns, setColumnOrder, setVisibleColumns]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadProducts) {
      router.replace('/dashboard');
    }
  }, [canReadProducts, isAuthLoading, router]);

  useEffect(() => {
    if (!showExcelMenu) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!excelMenuRef.current?.contains(event.target as Node)) {
        setShowExcelMenu(false);
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [showExcelMenu]);

  const { data, isLoading } = useQuery({
    queryKey: [
      'products',
      search,
      category,
      brandQuery,
      saleStatus,
      stockStatus,
      systemStatus,
      page,
      pageSize,
    ],
    queryFn: () =>
      inventoryApi.getProducts({
        search: search || undefined,
        category: category || undefined,
        brand: brandQuery || undefined,
        saleStatus,
        stockStatus,
        status: systemStatus,
        page,
        limit: pageSize,
      }),
  });

  const { data: categories } = useQuery({
    queryKey: ['categories'],
    queryFn: () => inventoryApi.getCategories(),
  });

  const rawProducts = useMemo(() => (data as any)?.data ?? [], [data]);
  const total = (data as any)?.total ?? 0;
  const totalPages = (data as any)?.totalPages ?? 1;

  const categoryOptions = getUniqueOptionValues(
    Array.isArray(categories) ? categories : ((categories as any)?.data ?? []),
  );

  const productRows = useMemo(() => {
    const rows = rawProducts.map((product: any) => {
      const { groups, looseConversions, totalChildren } = buildVariantGroups(product);
      const productStocks = getDisplayBranchStocks(product) as BranchStockRow[];
      const hasVariants = totalChildren > 0;
      const summary = product.inventorySummary;
      const summaryOnHand = Number(summary?.onHand);
      const summarySellable = Number(summary?.sellable);
      const summaryMin = Number(summary?.min);
      const totalStock = Number.isFinite(summaryOnHand)
        ? summaryOnHand
        : sumStock(productStocks, 0);
      const sellableStock = Number.isFinite(summarySellable)
        ? summarySellable
        : Math.max(totalStock - sumReservedStock(productStocks), 0);
      const minStock = Number.isFinite(summaryMin) ? summaryMin : sumMinStock(productStocks, 0);

      return {
        ...product,
        groups,
        looseConversions,
        hasChildren: hasVariants,
        isExpandable: totalChildren > 1,
        totalStock,
        sellableStock,
        minStock,
      };
    });

    if (!columnSort.columnId || !columnSort.direction) return rows;

    const directionFactor = columnSort.direction === 'asc' ? 1 : -1;

    return [...rows].sort((left: any, right: any) => {
      let comparison = 0;

      switch (columnSort.columnId) {
        case 'product':
          comparison = compareText(left.name, right.name);
          break;
        case 'sku':
          comparison = compareText(getProductMainCode(left), getProductMainCode(right));
          break;
        case 'barcode':
          comparison = compareText(getProductMainBarcode(left), getProductMainBarcode(right));
          break;
        case 'category':
          comparison = compareText(left.category, right.category);
          break;
        case 'stock':
          comparison = left.totalStock - right.totalStock;
          break;
        case 'sellableStock':
          comparison = left.sellableStock - right.sellableStock;
          break;
        case 'minStock':
          comparison = left.minStock - right.minStock;
          break;
        case 'costPrice':
          comparison = Number(left.costPrice ?? 0) - Number(right.costPrice ?? 0);
          break;
        case 'status':
          comparison =
            Number(Boolean(left.isActive ?? true)) - Number(Boolean(right.isActive ?? true));
          break;
        case 'lastCountShift':
          comparison = compareText(getProductMainShift(left), getProductMainShift(right));
          break;
        default:
          if (columnSort.columnId) {
            const priceBookId = getPriceBookIdFromColumnId(columnSort.columnId);
            comparison = priceBookId
              ? Number(getPriceBookPrice(left, priceBookId) ?? 0) -
                Number(getPriceBookPrice(right, priceBookId) ?? 0)
              : 0;
          }
      }

      if (comparison === 0) comparison = compareText(left.name, right.name);
      return comparison * directionFactor;
    });
  }, [columnSort, rawProducts]);

  const visibleProductRowIds = useMemo(
    () => productRows.map((product: any) => `product:${product.id}`),
    [productRows],
  );

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleProductRowIds);

  const selectedProductIds = useMemo(() => {
    return Array.from(selectedRowIds)
      .filter((id) => id.startsWith('product:'))
      .map((id) => id.replace('product:', ''));
  }, [selectedRowIds]);

  const bulkDeleteMutation = useMutation({
    mutationFn: (productIds: string[]) => inventoryApi.bulkDeleteProducts(productIds),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} sản phẩm`);
      if (result.blocked.length > 0) toast.error(`${result.blocked.length} sản phẩm không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      clearSelection();
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.message || '';
      if (msg.includes('P2003')) {
        toast.error('Không thể xoá vì sản phẩm đã phát sinh dữ liệu (đơn hàng, nhập kho...)');
      } else {
        toast.error(msg || 'Không thể xóa một hoặc nhiều sản phẩm đã chọn');
      }
    },
  });

  const productFilters = useMemo(
    () => ({
      search: search || undefined,
      category: category || undefined,
      brand: brandQuery || undefined,
      saleStatus,
      stockStatus,
      status: systemStatus,
    }),
    [brandQuery, category, saleStatus, search, stockStatus, systemStatus],
  );

  const productExportColumns = useMemo<ExportColumnOption[]>(
    () => [
      ...PRODUCT_EXPORT_COLUMNS,
      ...priceBooks.map((priceBook: any) => ({
        id: `priceBook:${priceBook.id}`,
        label: priceBook.name,
        group: 'Bảng giá',
      })),
    ],
    [priceBooks],
  );

  const exportMutation = useMutation({
    mutationFn: async (payload: { scope: ExportScope; columns: string[] }) => {
      const staticColumns = payload.columns.filter((column) => !column.startsWith('priceBook:'));
      const priceBookColumns = payload.columns
        .filter((column) => column.startsWith('priceBook:'))
        .map((column) => column.slice('priceBook:'.length));
      const filters =
        payload.scope === 'all'
          ? { status: systemStatus }
          : payload.scope === 'page'
            ? { ...productFilters, page, limit: pageSize }
            : {
                ...productFilters,
              };

      const response = await inventoryApi.exportProducts({
        scope: payload.scope,
        filters,
        productIds: payload.scope === 'selected' ? selectedProductIds : undefined,
        columns: staticColumns,
        priceBookColumns,
      });
      const exportData = response?.data ?? {};
      const rows = exportData.rows ?? [];
      if (!Array.isArray(rows)) {
        throw new Error('Phản hồi xuất Excel sản phẩm không hợp lệ.');
      }

      await exportProductWorkbook({
        rows,
        guideRows: exportData.guideRows ?? [],
        priceBookHeaders: exportData.priceBookHeaders ?? [],
        columns: staticColumns,
        fileName: `san-pham-${exportData.summary?.scope ?? 'export'}-${new Date().toISOString().slice(0, 10)}.xlsx`,
      });

      return rows.length as number;
    },
    onSuccess: (rowCount) => {
      toast.success(`Đã xuất ${rowCount} dòng dữ liệu sản phẩm ra Excel.`);
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message || error?.message || 'Không thể xuất Excel sản phẩm.',
      );
    },
  });

  const handleExportProducts = (payload: { scope: ExportScope; columns: string[] }) => {
    if (payload.scope === 'selected' && selectedProductIds.length === 0) {
      toast.error('Hãy chọn ít nhất một sản phẩm để xuất.');
      return;
    }

    exportMutation.mutate(payload, {
      onSuccess: () => setIsExportModalOpen(false),
    });
  };

  const toggleExpanded = (productId: string) => {
    setExpandedProductIds((current) => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleColumnSort = (columnId: DisplayColumnId) => {
    if (!sortableColumns.has(columnId)) return;
    dataListState.toggleColumnSort(columnId);
  };

  const clearFilters = () => {
    setCategory('');
    setBrandQuery('');
    setStockStatus('all');
    setSaleStatus('all');
    setSystemStatus('ACTIVE');
    setPage(1);
  };

  const visibleRangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const visibleRangeEnd =
    total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + rawProducts.length);
  const activeVisibleColumns = useMemo(() => {
    const optionIds = new Set(columnOptions.map((column) => column.id));
    return orderedVisibleColumns.filter((columnId) => optionIds.has(columnId));
  }, [columnOptions, orderedVisibleColumns]);

  // Computed columns for DataListTable
  const tableColumns = activeVisibleColumns.flatMap((columnId) => {
    const col = columnOptions.find((item) => item.id === columnId);
    return col ? [{ ...col, id: columnId as DisplayColumnId }] : [];
  });

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadProducts) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center">
        Đang chuyển hướng...
      </div>
    );
  }

  return (
    <DataListShell>
      {/* ── Toolbar ─────────────────────────────────────── */}
      <DataListToolbar
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Tìm kiếm sản phẩm..."
        filterSlot={
          <>
            {topFilterVisibility.category && (
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  setPage(1);
                }}
                className={`${toolbarSelectClass} min-w-[140px]`}
              >
                <option value="">Danh mục</option>
                {Array.from(
                  new Set(
                    categoryOptions
                      .map((item: any) =>
                        typeof item === 'string' ? item : (item?.name ?? item?.value ?? ''),
                      )
                      .filter(Boolean),
                  ),
                ).map((value: any) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            )}

            {topFilterVisibility.sale && (
              <select
                value={saleStatus}
                onChange={(event) => {
                  setSaleStatus(event.target.value as SaleStatusFilter);
                  setPage(1);
                }}
                className={`${toolbarSelectClass} min-w-[128px]`}
              >
                <option value="all">Trạng thái</option>
                <option value="active">Đang bán</option>
                <option value="inactive">Ngưng bán</option>
              </select>
            )}

            {topFilterVisibility.stock && (
              <select
                value={stockStatus}
                onChange={(event) => {
                  setStockStatus(event.target.value as StockStatusFilter);
                  setPage(1);
                }}
                className={`${toolbarSelectClass} min-w-[150px]`}
              >
                <option value="all">Tồn kho</option>
                <option value="in_stock">Còn hàng</option>
                <option value="out_of_stock">Hết hàng</option>
                <option value="low_stock">Sắp hết hàng</option>
              </select>
            )}

            <select
              value={systemStatus}
              onChange={(event) => {
                setSystemStatus(event.target.value as SystemStatusFilter);
                setPage(1);
              }}
              className={`${toolbarSelectClass} min-w-[140px]`}
            >
              <option value="ACTIVE">Đang kích hoạt</option>
              <option value="DELETED">Đã xóa (Thùng rác)</option>
            </select>
          </>
        }
        columnPanelContent={
          <DataListColumnPanel
            columns={columnOptions}
            columnOrder={columnOrder}
            visibleColumns={visibleColumns}
            sortInfo={columnSort}
            sortableColumns={sortableColumns}
            draggingColumnId={draggingColumnId}
            onToggle={(id) => dataListState.toggleColumn(id as DisplayColumnId)}
            onReorder={(sourceId, targetId) =>
              dataListState.reorderColumn(sourceId as DisplayColumnId, targetId as DisplayColumnId)
            }
            onToggleSort={(id) => toggleColumnSort(id as DisplayColumnId)}
            onDragStart={(id) => dataListState.setDraggingColumnId(id as DisplayColumnId)}
            onDragEnd={() => dataListState.setDraggingColumnId(null)}
          />
        }
        extraActions={
          <div className="flex flex-wrap items-center gap-2">
            {canReadProducts ? (
              <div ref={excelMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowExcelMenu((current) => !current)}
                  className="border-input-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors"
                >
                  <FileSpreadsheet size={16} className="text-primary-500" />
                  Thao tác Excel
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${showExcelMenu ? 'rotate-180' : ''}`}
                  />
                </button>

                {showExcelMenu ? (
                  <div className="border-border bg-background absolute right-0 top-[calc(100%+10px)] z-30 w-64 overflow-hidden rounded-2xl border shadow-2xl">
                    <div className="text-foreground-muted px-4 py-2 text-[10px] font-bold uppercase tracking-[0.18em]">
                      Thao tác Excel
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExcelMenu(false);
                        setIsExportModalOpen(true);
                      }}
                      disabled={exportMutation.isPending}
                      className="text-foreground hover:bg-background-secondary flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors disabled:opacity-50"
                    >
                      <span>Xuất Excel</span>
                      <span className="text-foreground-muted text-xs">Chọn phạm vi và cột</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExcelMenu(false);
                        void downloadProductTemplate().catch((error: any) => {
                          toast.error(error?.message || 'Không thể tạo file mẫu sản phẩm.');
                        });
                      }}
                      className="border-border text-foreground hover:bg-background-secondary flex w-full items-center justify-between border-t px-4 py-3 text-left text-sm transition-colors"
                    >
                      <span>Tải file mẫu</span>
                      <span className="text-foreground-muted text-xs">Đúng schema hiện tại</span>
                    </button>
                    {canImportProducts ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setShowExcelMenu(false);
                          setIsExcelModalOpen(true);
                        }}
                        className="border-border text-primary-500 hover:bg-primary-500/5 flex w-full items-center justify-between border-t px-4 py-3 text-left text-sm font-semibold transition-colors"
                      >
                        <span>Nhập từ Excel</span>
                        <span className="text-foreground-muted text-xs">
                          Xem trước trước khi ghi
                        </span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {canCreateProduct ? (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className={`${uiButtonPrimaryClass} h-9 whitespace-nowrap px-3 text-[12.5px]`}
              >
                <Plus size={16} />
                Thêm sản phẩm
              </button>
            ) : null}
          </div>
        }
      />

      <DataListFilterPanel onClearAll={clearFilters}>
        <label className="space-y-2">
          <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
            <span>Danh mục</span>
            <button
              type="button"
              onClick={() => dataListState.toggleTopFilterVisibility('category')}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                topFilterVisibility.category
                  ? 'bg-primary-500/12 text-primary-500'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              {topFilterVisibility.category ? <Pin size={12} /> : <PinOff size={12} />}
            </button>
          </span>
          <select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="">Tất cả</option>
            {categoryOptions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
            <BadgeCheck size={14} className="text-primary-500" />
            Nhãn hiệu
          </span>
          <input
            value={brandQuery}
            onChange={(event) => {
              setBrandQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Tên nhãn hiệu..."
            className={filterInputClass}
          />
        </label>

        <label className="space-y-2">
          <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <PackageCheck size={14} className="text-primary-500" />
              Trạng thái tồn
            </span>
            <button
              type="button"
              onClick={() => dataListState.toggleTopFilterVisibility('stock')}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                topFilterVisibility.stock
                  ? 'bg-primary-500/12 text-primary-500'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              {topFilterVisibility.stock ? <Pin size={12} /> : <PinOff size={12} />}
            </button>
          </span>
          <select
            value={stockStatus}
            onChange={(event) => {
              setStockStatus(event.target.value as StockStatusFilter);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="all">Mọi trạng thái</option>
            <option value="in_stock">Còn hàng</option>
            <option value="out_of_stock">Hết hàng</option>
            <option value="low_stock">Sắp hết hàng</option>
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <Tag size={14} className="text-primary-500" />
              Trạng thái bán
            </span>
            <button
              type="button"
              onClick={() => dataListState.toggleTopFilterVisibility('sale')}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                topFilterVisibility.sale
                  ? 'bg-primary-500/12 text-primary-500'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              {topFilterVisibility.sale ? <Pin size={12} /> : <PinOff size={12} />}
            </button>
          </span>
          <select
            value={saleStatus}
            onChange={(event) => {
              setSaleStatus(event.target.value as SaleStatusFilter);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="all">Mọi trạng thái</option>
            <option value="active">Đang bán</option>
            <option value="inactive">Ngưng bán</option>
          </select>
        </label>
      </DataListFilterPanel>

      {/* ── Table ───────────────────────────────────────── */}
      <DataListTable
        columns={tableColumns}
        isLoading={isLoading}
        isEmpty={productRows.length === 0}
        emptyText="Không có sản phẩm phù hợp."
        allSelected={allVisibleSelected}
        onSelectAll={toggleSelectAllVisible}
        footer={
          <DataListPagination
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            total={total}
            rangeStart={visibleRangeStart}
            rangeEnd={visibleRangeEnd}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            attachedToTable
            totalItemText={
              <p className="text-foreground-muted shrink-0 text-xs">
                Tổng <strong className="text-foreground">{total}</strong> sản phẩm
                {search && <span> · tìm kiếm &quot;{search}&quot;</span>}
              </p>
            }
          />
        }
        bulkBar={
          selectedProductIds.length > 0 && (canUpdateProduct || canDeleteProduct) ? (
            <DataListBulkBar selectedCount={selectedProductIds.length} onClear={clearSelection}>
              {canUpdateProduct ? (
                <button
                  type="button"
                  onClick={() => setIsBulkEditOpen(true)}
                  className={uiButtonSecondaryClass}
                >
                  <Pencil size={15} />
                  Chỉnh sửa
                </button>
              ) : null}
              {canDeleteProduct && isSuperAdmin() ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmDialog(`Xóa ${selectedProductIds.length} sản phẩm đã chọn?`)) {
                      bulkDeleteMutation.mutate(selectedProductIds);
                    }
                  }}
                  disabled={bulkDeleteMutation.isPending}
                  className={uiButtonDangerClass}
                >
                  <Trash2 size={15} />
                  Xóa
                </button>
              ) : null}
            </DataListBulkBar>
          ) : undefined
        }
      >
        {productRows.map((product: any) => (
          <ProductRowBlock
            key={product.id}
            product={product}
            orderedVisibleColumns={activeVisibleColumns}
            expanded={expandedProductIds.has(product.id)}
            selectedRowIds={selectedRowIds}
            onToggleExpanded={toggleExpanded}
            onToggleRowSelection={toggleRowSelection}
          />
        ))}
      </DataListTable>

      <ProductFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['products'] });
          setIsModalOpen(false);
        }}
      />

      <ExportDataModal
        isOpen={isExportModalOpen}
        title="Xuất file danh sách sản phẩm"
        storageKey="product-export-columns-v1"
        scopeOptions={[
          {
            id: 'all',
            label: 'Tất cả sản phẩm',
            description: 'Xuất toàn bộ theo trạng thái hệ thống đang chọn',
            count: total,
          },
          {
            id: 'page',
            label: 'Sản phẩm trên trang này',
            description: 'Chỉ xuất các sản phẩm đang hiển thị ở trang hiện tại',
            count: productRows.length,
          },
          {
            id: 'filtered',
            label: `${total.toLocaleString('vi-VN')} sản phẩm phù hợp với bộ lọc hiện tại`,
            description: 'Xuất toàn bộ kết quả tìm kiếm và bộ lọc hiện tại',
            count: total,
          },
          {
            id: 'selected',
            label: 'Sản phẩm đã chọn',
            description: 'Chỉ xuất các sản phẩm được tick trong bảng',
            count: selectedProductIds.length,
            disabled: selectedProductIds.length === 0,
          },
        ]}
        columns={productExportColumns}
        isExporting={exportMutation.isPending}
        onClose={() => setIsExportModalOpen(false)}
        onExport={handleExportProducts}
      />

      <ProductExcelModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['products'] });
          clearSelection();
          setIsExcelModalOpen(false);
        }}
      />

      <BulkEditProductsModal
        isOpen={isBulkEditOpen}
        selectedCount={selectedProductIds.length}
        selectedProductIds={selectedProductIds}
        onClose={() => setIsBulkEditOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['products'] });
          clearSelection();
          setIsBulkEditOpen(false);
        }}
      />
    </DataListShell>
  );
}

function BulkEditProductsModal({
  isOpen,
  selectedCount,
  selectedProductIds,
  onClose,
  onSuccess,
}: {
  isOpen: boolean;
  selectedCount: number;
  selectedProductIds: string[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [enabledFields, setEnabledFields] = useState<Record<BulkEditableField, boolean>>({
    image: false,
    category: false,
    brand: false,
    price: false,
    costPrice: false,
  });
  const [formData, setFormData] = useState({
    image: '',
    category: '',
    brand: '',
    price: '',
    costPrice: '',
  });

  const { data: categories } = useQuery({
    queryKey: ['categories'],
    queryFn: () => inventoryApi.getCategories(),
    enabled: isOpen,
  });
  const { data: brands } = useQuery({
    queryKey: ['brands'],
    queryFn: () => inventoryApi.getBrands(),
    enabled: isOpen,
  });
  const categoryOptions = getUniqueOptionValues(
    Array.isArray(categories) ? categories : ((categories as any)?.data ?? []),
  );
  const brandOptions = Array.isArray(brands) ? brands : ((brands as any)?.data ?? []);
  const resetState = () => {
    setEnabledFields({
      image: false,
      category: false,
      brand: false,
      price: false,
      costPrice: false,
    });
    setFormData({
      image: '',
      category: '',
      brand: '',
      price: '',
      costPrice: '',
    });
  };

  const bulkUpdateMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {};

      if (enabledFields.image && formData.image) payload.image = formData.image;
      if (enabledFields.category) payload.category = formData.category || null;
      if (enabledFields.brand) payload.brand = formData.brand || null;
      if (enabledFields.price) payload.price = Number(formData.price || 0);
      if (enabledFields.costPrice) payload.costPrice = Number(formData.costPrice || 0);

      await Promise.all(
        selectedProductIds.map((productId) => inventoryApi.updateProduct(productId, payload)),
      );
    },
    onSuccess: () => {
      toast.success('Đã áp dụng chỉnh sửa hàng loạt');
      resetState();
      onSuccess();
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể áp dụng chỉnh sửa hàng loạt');
    },
  });

  const handleClose = () => {
    resetState();
    onClose();
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      title="Chỉnh sửa hàng loạt"
      description={
        <span>
          Áp dụng cho{' '}
          <span className="text-primary-600 dark:text-primary-400 font-semibold">
            {selectedCount} sản phẩm
          </span>{' '}
          đã chọn
        </span>
      }
      icon={
        <div className="border-primary-500/20 bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl border">
          <Pencil size={17} />
        </div>
      }
      contentClassName="max-w-[820px]"
      footer={
        <>
          <button type="button" onClick={handleClose} className={uiButtonSecondaryClass}>
            Hủy
          </button>
          <button
            type="button"
            onClick={() => bulkUpdateMutation.mutate()}
            disabled={!Object.values(enabledFields).some(Boolean) || bulkUpdateMutation.isPending}
            className={uiButtonPrimaryClass}
          >
            <Pencil size={15} />
            Áp dụng
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <BulkEditField
          checked={enabledFields.image}
          label="Ảnh"
          onToggle={() => setEnabledFields((current) => ({ ...current, image: !current.image }))}
        >
          <label
            className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed px-3.5 text-[13px] font-semibold transition-colors ${
              enabledFields.image
                ? 'border-primary-500/60 bg-primary-500/5 text-primary-600 dark:text-primary-400'
                : 'border-border bg-background-secondary text-foreground-muted hover:border-primary-500/50 hover:text-foreground-base'
            }`}
          >
            <ImagePlus size={16} />
            <span>{formData.image ? 'Đổi ảnh' : 'Chọn ảnh'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  const image = await uploadApi.uploadImage(file, {
                    scope: 'products',
                    ownerType: 'PRODUCT',
                    ownerId: selectedProductIds.length === 1 ? selectedProductIds[0] : 'bulk',
                    fieldName: 'image',
                    displayName: selectedProductIds.length === 1 ? 'product' : 'bulk-products',
                  });
                  setFormData((current) => ({ ...current, image }));
                  setEnabledFields((current) => ({ ...current, image: true }));
                } catch (error: any) {
                  toast.error(error?.message || 'Không thể tải ảnh');
                } finally {
                  event.target.value = '';
                }
              }}
            />
          </label>
        </BulkEditField>

        <BulkEditField
          checked={enabledFields.category}
          label="Danh mục"
          onToggle={() =>
            setEnabledFields((current) => ({ ...current, category: !current.category }))
          }
        >
          <select
            value={formData.category}
            onChange={(event) =>
              setFormData((current) => ({ ...current, category: event.target.value }))
            }
            disabled={!enabledFields.category}
            className={uiSelectClass}
          >
            <option value="">Chọn hoặc gõ tìm...</option>
            {categoryOptions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </BulkEditField>

        <BulkEditField
          checked={enabledFields.brand}
          label="Nhãn hiệu"
          onToggle={() => setEnabledFields((current) => ({ ...current, brand: !current.brand }))}
        >
          <select
            value={formData.brand}
            onChange={(event) =>
              setFormData((current) => ({ ...current, brand: event.target.value }))
            }
            disabled={!enabledFields.brand}
            className={uiSelectClass}
          >
            <option value="">Chọn hoặc gõ tìm...</option>
            {brandOptions.map((item: any) => {
              const value = typeof item === 'string' ? item : (item?.name ?? item?.value ?? '');
              if (!value) return null;
              return (
                <option key={value} value={value}>
                  {value}
                </option>
              );
            })}
          </select>
        </BulkEditField>

        <BulkEditField
          checked={enabledFields.price}
          label="Giá bán"
          onToggle={() => setEnabledFields((current) => ({ ...current, price: !current.price }))}
        >
          <div className="relative">
            <input
              type="number"
              min="0"
              value={formData.price}
              onChange={(event) =>
                setFormData((current) => ({ ...current, price: event.target.value }))
              }
              disabled={!enabledFields.price}
              className={`${uiInputClass} pr-9 tabular-nums`}
              placeholder="0"
            />
            <span className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs">
              ₫
            </span>
          </div>
        </BulkEditField>

        <BulkEditField
          checked={enabledFields.costPrice}
          label="Giá vốn"
          onToggle={() =>
            setEnabledFields((current) => ({ ...current, costPrice: !current.costPrice }))
          }
        >
          <div className="relative">
            <input
              type="number"
              min="0"
              value={formData.costPrice}
              onChange={(event) =>
                setFormData((current) => ({ ...current, costPrice: event.target.value }))
              }
              disabled={!enabledFields.costPrice}
              className={`${uiInputClass} pr-9 tabular-nums`}
              placeholder="0"
            />
            <span className="text-foreground-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs">
              ₫
            </span>
          </div>
        </BulkEditField>
      </div>
    </AppDialog>
  );
}

function BulkEditField({
  checked,
  label,
  onToggle,
  children,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${checked ? 'border-primary-500/40 bg-primary-500/5' : 'border-border bg-background-tertiary/60'}`}
    >
      <div className="grid items-center gap-3 md:grid-cols-[200px_minmax(0,1fr)]">
        <label className="text-foreground-base inline-flex min-w-0 items-center gap-2.5 text-[13px] font-semibold">
          <TableCheckbox checked={checked} onCheckedChange={onToggle} size="md" />
          <span className="truncate">{label}</span>
        </label>
        <div className="grid items-center gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">{children}</div>
          <span
            className={`inline-flex h-7 items-center justify-center rounded-lg px-2.5 text-xs font-semibold ${checked ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400' : 'bg-background-secondary text-foreground-muted'}`}
          >
            {checked ? 'Cập nhật' : 'Không đổi'}
          </span>
        </div>
      </div>
    </div>
  );
}

function ProductRowBlock({
  product,
  orderedVisibleColumns,
  expanded,
  selectedRowIds,
  onToggleExpanded,
  onToggleRowSelection,
}: {
  product: any;
  orderedVisibleColumns: DisplayColumnId[];
  expanded: boolean;
  selectedRowIds: Set<string>;
  onToggleExpanded: (productId: string) => void;
  onToggleRowSelection: (rowId: string, shiftKey?: boolean) => void;
}) {
  const rowId = `product:${product.id}`;
  const isSelected = selectedRowIds.has(rowId);

  return (
    <>
      <tr
        data-selected={isSelected ? 'true' : undefined}
        className="border-border/60 border-b align-middle transition-colors"
      >
        <td className="px-4 py-1.5">
          <TableCheckbox
            checked={isSelected}
            onCheckedChange={(checked, shiftKey) => onToggleRowSelection(rowId, shiftKey)}
          />
        </td>

        {orderedVisibleColumns.map((columnId) => {
          switch (columnId) {
            case 'image':
              return (
                <td key={columnId} className="px-3 py-1.5">
                  <ImageCell image={product.image} size="sm" />
                </td>
              );
            case 'product':
              return (
                <td key={columnId} className="min-w-[220px] px-3 py-1.5 text-[13px]">
                  <NameCell
                    name={product.name}
                    href={`/products/${product.id}`}
                    toggle={
                      product.isExpandable ? (
                        <button
                          type="button"
                          onClick={() => onToggleExpanded(product.id)}
                          className="text-foreground-muted hover:text-foreground-base inline-flex h-5 w-5 items-center justify-center rounded transition-colors"
                        >
                          <ChevronDown size={14} className={expanded ? '' : '-rotate-90'} />
                        </button>
                      ) : null
                    }
                  />
                </td>
              );
            case 'sku':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
                >
                  {getProductMainCode(product) || '—'}
                </td>
              );
            case 'barcode':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
                >
                  {getProductMainBarcode(product) || '—'}
                </td>
              );
            case 'category':
              return (
                <td key={columnId} className="text-foreground-base px-3 py-1.5 text-[13px]">
                  {product.category || '—'}
                </td>
              );
            case 'stock':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums"
                >
                  {formatQuantity(product.totalStock)}
                </td>
              );
            case 'sellableStock':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                >
                  {formatQuantity(product.sellableStock)}
                </td>
              );
            case 'minStock':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                >
                  {formatQuantity(product.minStock)}
                </td>
              );
            case 'costPrice':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                >
                  {formatMoney(product.costPrice)}
                </td>
              );
            case 'status':
              if (product.deletedAt) {
                return (
                  <td key={columnId} className="px-3 py-1.5">
                    <span className="inline-flex rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-semibold text-red-600 dark:text-red-400">
                      Đã xóa
                    </span>
                  </td>
                );
              }
              return (
                <td key={columnId} className="px-3 py-1.5">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                      (product.isActive ?? true)
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-background-tertiary text-foreground-muted'
                    }`}
                  >
                    {(product.isActive ?? true) ? 'Đang bán' : 'Ngưng bán'}
                  </span>
                </td>
              );
            case 'lastCountShift':
              return (
                <td
                  key={columnId}
                  className="text-foreground-base px-3 py-1.5 text-[13px] font-medium"
                >
                  {getProductMainShift(product) ? (
                    <span className="inline-flex rounded-md border border-purple-500/20 bg-purple-500/10 px-2 py-0.5 text-xs text-purple-700 dark:text-purple-400">
                      {getProductMainShift(product)?.replace('_', ' - ')}
                    </span>
                  ) : (
                    <span className="text-foreground-muted text-xs">—</span>
                  )}
                </td>
              );
            default:
              {
                const priceBookId = getPriceBookIdFromColumnId(columnId);
                if (priceBookId) {
                  return (
                    <PriceBookPriceCell
                      key={columnId}
                      value={getPriceBookPrice(product, priceBookId)}
                    />
                  );
                }
              }
              return null;
          }
        })}
      </tr>

      {expanded && <VariantRows product={product} orderedVisibleColumns={orderedVisibleColumns} />}
    </>
  );
}

function VariantRows({
  product,
  orderedVisibleColumns,
}: {
  product: any;
  orderedVisibleColumns: DisplayColumnId[];
}) {
  return (
    <>
      {product.groups.map((group: VariantGroup) => {
        const variantSellable = Math.max(
          sumStock(group.item.branchStocks) - sumReservedStock(group.item.branchStocks),
          0,
        );

        return (
          <FragmentRows key={group.item.id}>
            <tr className="border-border/40 bg-background-tertiary/40 border-b align-middle">
              <td className="px-4 py-1.5">
                <span className="block h-4 w-4" aria-hidden />
              </td>

              {orderedVisibleColumns.map((columnId) => {
                switch (columnId) {
                  case 'image':
                    return (
                      <td key={columnId} className="px-3 py-1.5">
                        <ImageCell image={group.item.image} size="sm" />
                      </td>
                    );
                  case 'product':
                    return (
                      <td key={columnId} className="min-w-[220px] px-3 py-1.5 text-[13px]">
                        <NameCell
                          name={group.item.name}
                          href={`/products/${product.id}`}
                          prefix={
                            <CornerDownRight
                              size={14}
                              className="text-foreground-muted mt-1 flex-shrink-0"
                            />
                          }
                          tone="variant"
                        />
                      </td>
                    );
                  case 'sku':
                    return (
                      <td
                        key={columnId}
                        className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
                      >
                        {group.item.sku || '—'}
                      </td>
                    );
                  case 'barcode':
                    return (
                      <td
                        key={columnId}
                        className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
                      >
                        {group.item.barcode || '—'}
                      </td>
                    );
                  case 'category':
                    return (
                      <td key={columnId} className="text-foreground-base px-3 py-1.5 text-[13px]">
                        {product.category || '—'}
                      </td>
                    );
                  case 'stock':
                    return (
                      <td
                        key={columnId}
                        className="px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums text-red-600 dark:text-red-400"
                      >
                        {formatQuantity(sumStock(group.item.branchStocks))}
                      </td>
                    );
                  case 'sellableStock':
                    return (
                      <td
                        key={columnId}
                        className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                      >
                        {variantSellable}
                      </td>
                    );
                  case 'minStock':
                    return (
                      <td
                        key={columnId}
                        className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                      >
                        {formatQuantity(
                          group.item.minStock ?? sumMinStock(group.item.branchStocks),
                        )}
                      </td>
                    );
                  case 'costPrice':
                    return (
                      <td
                        key={columnId}
                        className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
                      >
                        {formatMoney(group.item.costPrice)}
                      </td>
                    );
                  case 'status':
                    return (
                      <td key={columnId} className="px-3 py-1.5">
                        <span className="inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          Phiên bản
                        </span>
                      </td>
                    );
                  case 'lastCountShift':
                    return (
                      <td key={columnId} className="text-foreground-base px-3 py-1.5 text-[13px]">
                        {group.item.lastCountShift ? (
                          <span className="inline-flex rounded-md border border-purple-500/20 bg-purple-500/10 px-2 py-0.5 text-xs text-purple-700 dark:text-purple-400">
                            {group.item.lastCountShift.replace('_', ' - ')}
                          </span>
                        ) : (
                          <span className="text-foreground-muted text-xs">—</span>
                        )}
                      </td>
                    );
                  default:
                    {
                      const priceBookId = getPriceBookIdFromColumnId(columnId);
                      if (priceBookId) {
                        return (
                          <PriceBookPriceCell
                            key={columnId}
                            value={getPriceBookPrice(group.item, priceBookId)}
                          />
                        );
                      }
                    }
                    return null;
                }
              })}
            </tr>

            {group.children.map((item) => (
              <ConversionRow
                key={item.id}
                item={item}
                orderedVisibleColumns={orderedVisibleColumns}
                productCategory={product.category}
                productId={product.id}
              />
            ))}
          </FragmentRows>
        );
      })}

      {product.looseConversions.map((item: ListVariantItem) => (
        <ConversionRow
          key={item.id}
          item={item}
          orderedVisibleColumns={orderedVisibleColumns}
          productCategory={product.category}
          productId={product.id}
        />
      ))}
    </>
  );
}

function ConversionRow({
  item,
  orderedVisibleColumns,
  productCategory,
  productId,
}: {
  item: ListVariantItem;
  orderedVisibleColumns: DisplayColumnId[];
  productCategory?: string | null;
  productId: string;
}) {
  const sellable = Math.max(sumStock(item.branchStocks) - sumReservedStock(item.branchStocks), 0);

  return (
    <tr className="border-border/30 bg-background-tertiary/20 border-b align-middle">
      <td className="px-4 py-1.5">
        <span className="block h-4 w-4" aria-hidden />
      </td>

      {orderedVisibleColumns.map((columnId) => {
        switch (columnId) {
          case 'image':
            return (
              <td key={columnId} className="px-3 py-1.5">
                <ImageCell image={item.image} size="sm" />
              </td>
            );
          case 'product':
            return (
              <td key={columnId} className="min-w-[280px] px-3 py-1.5 text-[13px]">
                <NameCell
                  name={item.name}
                  href={`/products/${productId}`}
                  prefix={
                    <CornerDownRight
                      size={14}
                      className="text-foreground-muted ml-6 mt-1 flex-shrink-0"
                    />
                  }
                  tone="conversion"
                />
              </td>
            );
          case 'sku':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
              >
                {item.sku || '—'}
              </td>
            );
          case 'barcode':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 font-mono text-[12.5px]"
              >
                {item.barcode || '—'}
              </td>
            );
          case 'category':
            return (
              <td key={columnId} className="text-foreground-base px-3 py-1.5 text-[13px]">
                {productCategory || '—'}
              </td>
            );
          case 'stock':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums"
              >
                {formatQuantity(sumStock(item.branchStocks))}
              </td>
            );
          case 'sellableStock':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
              >
                {formatQuantity(sellable)}
              </td>
            );
          case 'minStock':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
              >
                {formatQuantity(item.minStock ?? sumMinStock(item.branchStocks))}
              </td>
            );
          case 'costPrice':
            return (
              <td
                key={columnId}
                className="text-foreground-base px-3 py-1.5 text-right text-[13px] tabular-nums"
              >
                {formatMoney(item.costPrice)}
              </td>
            );
          case 'status':
            return (
              <td key={columnId} className="px-3 py-1.5">
                <span className="bg-primary-500/15 text-primary-600 dark:text-primary-400 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold">
                  Quy đổi
                </span>
              </td>
            );
          case 'lastCountShift':
            return (
              <td key={columnId} className="text-foreground-base px-3 py-1.5 text-[13px]">
                {item.lastCountShift ? (
                  <span className="inline-flex rounded-md border border-purple-500/20 bg-purple-500/10 px-2 py-0.5 text-xs text-purple-700 dark:text-purple-400">
                    {item.lastCountShift.replace('_', ' - ')}
                  </span>
                ) : (
                  <span className="text-foreground-muted text-xs">—</span>
                )}
              </td>
            );
          default:
            {
              const priceBookId = getPriceBookIdFromColumnId(columnId);
              if (priceBookId) {
                return (
                  <PriceBookPriceCell key={columnId} value={getPriceBookPrice(item, priceBookId)} />
                );
              }
            }
            return null;
        }
      })}
    </tr>
  );
}

function FragmentRows({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
