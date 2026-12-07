import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@petshop/database';
import {
  buildProductVariantName,
  isConversionVariant,
  resolveProductVariantLabels,
} from '@petshop/shared';
import { DatabaseService } from '../../database/database.service.js';
import {
  normalizeBulkDeleteIds,
  normalizeBulkUpdateIds,
  runBulkDelete,
  sanitizeBulkUpdatePayload,
} from '../../common/utils/bulk-delete.util.js';
import {
  analyzeProductExcelRows,
  buildAttributesFromRows,
  buildProductExcelRows,
  buildProductGuideSheetRows,
  buildVariantLabelFromRow,
  buildVariantPayloadFromRow,
  filterProductExcelRows,
  hasAnyPriceBookValue,
  matchPriceBookHeaders,
  resolvePrimaryPriceFromValues,
  type ProductExportRequest,
  type ProductImportAnalysisGroup,
  type ProductExcelPriceBook,
  type ProductImportPreviewItem,
  type ProductImportPreviewResult,
  type ProductImportRequest,
} from './product-excel.js';
import type {
  ServiceExcelRow,
  ServiceExcelRowType,
  ServiceExportRequest,
  ServiceImportPreviewResult,
  ServiceImportRequest,
} from './service-excel.js';
import type { JwtPayload } from '@petshop/shared';
import { workspaceScope } from '../../common/security/tenant-scope.util.js';

type AccessUser = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'workspaceId' | 'branchId' | 'authorizedBranchIds'
>;

function normalizeSearchValue(value?: string | null) {
  return `${value ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (char) => (char === 'đ' ? 'd' : 'D'))
    .toLowerCase()
    .trim();
}

function tokenizeSearch(value?: string | null) {
  return normalizeSearchValue(value)
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function buildProductSearchHaystack(product: Record<string, any>) {
  const variantText = Array.isArray(product.variants)
    ? product.variants
        .map((variant: Record<string, any>) => {
          const { variantLabel, unitLabel, displayName } = resolveProductVariantLabels(
            product.name,
            variant,
          );
          return [
            variant.name,
            displayName,
            variantLabel,
            unitLabel,
            variant.sku,
            variant.barcode,
            variant.conversions,
            variant.pricePolicies,
            variant.priceBookPrices,
          ]
            .filter(Boolean)
            .join(' ');
        })
        .join(' ')
    : '';

  return normalizeSearchValue(
    [
      product.name,
      product.category,
      product.brand,
      product.importName,
      product.tags,
      product.description,
      variantText,
    ]
      .filter(Boolean)
      .join(' '),
  );
}

function getProductVariants(product: Record<string, any>) {
  return Array.isArray(product.variants) ? product.variants : [];
}

function getProductBaseVariants(product: Record<string, any>) {
  return getProductVariants(product).filter((variant: any) => !isConversionVariant(variant));
}

function getProductMainVariant(product: Record<string, any>) {
  const baseVariants = getProductBaseVariants(product);
  return baseVariants.length === 1 ? baseVariants[0] : null;
}

function getProductImportGroupCode(product: Record<string, any>) {
  return getProductMainVariant(product)?.sku || product.id || '';
}

// â”€â”€â”€ DTOs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface FindProductsDto {
  search?: string;
  category?: string;
  brand?: string;
  saleStatus?: string;
  stockStatus?: string;
  supplierId?: string;
  branchId?: string;
  tags?: string;
  lowStock?: string;
  status?: string;
  page?: number;
  limit?: number;
}

type NormalizedServiceExcelRow = {
  rowNumber: number;
  groupCode: string;
  rowType: ServiceExcelRowType;
  code: string;
  name?: string;
  price?: number;
  costPrice?: number;
  durationMinutes?: number;
  unit?: string;
  vat?: number;
  type?: string;
  categoryId?: string;
  description?: string;
  isActive?: boolean;
  imageUrl?: string;
};

type ServiceImportGroup = {
  groupCode: string;
  rows: NormalizedServiceExcelRow[];
  service: any | null;
  messages: string[];
};

function normalizeExcelText(value: unknown) {
  const text = `${value ?? ''}`.trim();
  return text || undefined;
}

function normalizeExcelNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(`${value}`.replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeExcelBoolean(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = `${value}`.trim().toLowerCase();
  if (
    ['true', '1', 'yes', 'y', 'x', 'active', 'dang ban', 'đang bán', 'co', 'có'].includes(
      normalized,
    )
  )
    return true;
  if (
    ['false', '0', 'no', 'n', 'inactive', 'ngung ban', 'ngừng bán', 'khong', 'không'].includes(
      normalized,
    )
  )
    return false;
  return undefined;
}

function normalizeServiceExcelRow(
  row: ServiceExcelRow,
  rowNumber: number,
): NormalizedServiceExcelRow {
  const groupCode = normalizeExcelText(row.groupCode)?.toUpperCase() ?? '';
  const code = normalizeExcelText(row.code)?.toUpperCase() ?? '';
  const rawRowType = normalizeExcelText(row.rowType)?.toUpperCase();
  const rowType: ServiceExcelRowType = rawRowType === 'VARIANT' ? 'VARIANT' : 'SERVICE';
  return {
    rowNumber,
    groupCode,
    rowType,
    code,
    name: normalizeExcelText(row.name),
    price: normalizeExcelNumber(row.price),
    costPrice: normalizeExcelNumber(row.costPrice),
    durationMinutes: normalizeExcelNumber(row.durationMinutes),
    unit: normalizeExcelText(row.unit),
    vat: normalizeExcelNumber(row.vat),
    type: normalizeExcelText(row.type)?.toUpperCase(),
    categoryId: normalizeExcelText(row.categoryId),
    description: normalizeExcelText(row.description),
    isActive: normalizeExcelBoolean(row.isActive),
    imageUrl: normalizeExcelText(row.imageUrl),
  };
}

export interface FindAiInventoryDto {
  search?: string;
  branchId?: string;
  branchName?: string;
  limit?: number;
}

export interface CreateProductDto {
  name: string;
  /** Legacy input fields are accepted only to build the default variant. */
  sku?: string;
  groupCode?: string;
  barcode?: string;
  category?: string;
  targetSpecies?: string;
  brand?: string;
  unit?: string;
  costPrice?: number;
  price: number;
  wholesalePrice?: number;
  minStock?: number;
  weight?: number;
  vat?: number;
  conversionRate?: number;
  conversionUnit?: string;
  image?: string;
  description?: string;
  supplierId?: string;
  importName?: string;
  tags?: string;
  attributes?: string;
  isActive?: boolean;
  lastCountShift?: string;
  variants?: CreateVariantDto[] | { create?: CreateVariantDto[] };
}

export interface UpdateProductDto extends Partial<CreateProductDto> {}

export type BulkUpdateProductDto = Partial<
  Pick<UpdateProductDto, 'category' | 'brand' | 'price' | 'costPrice' | 'isActive'>
>;

export interface CreateVariantDto {
  name: string;
  variantLabel?: string;
  unitLabel?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  weight?: number;
  minStock?: number;
  lastCountShift?: string;
  costPrice?: number;
  price: number;
  image?: string;
  conversions?: string;
  pricePolicies?: string;
  priceBookPrices?: string;
  isActive?: boolean;
}

export interface FindServicesDto {
  search?: string;
  type?: string;
  page?: number;
  limit?: number;
}

export interface CreateServiceDto {
  name: string;
  type: string;
  description?: string;
  price?: number;
  basePrice?: number;
  code?: string;
  categoryId?: string;
  costPrice?: number;
  duration?: number;
  durationMinutes?: number;
  vat?: number;
  unit?: string;
  image?: string;
  isActive?: boolean;
}

export interface UpdateServiceDto extends Partial<CreateServiceDto> {}

function prepareVariantPayload(dto: Partial<CreateVariantDto>, productName?: string | null) {
  const variantLabel = dto.variantLabel?.trim() || null;
  const unitLabel = dto.unitLabel?.trim() || null;
  const unit = dto.unit === undefined ? undefined : dto.unit?.trim() || null;
  const minStock =
    dto.minStock === undefined || dto.minStock === null
      ? undefined
      : Math.max(0, Number(dto.minStock) || 0);
  const weight =
    dto.weight === undefined || dto.weight === null
      ? undefined
      : Math.max(0, Number(dto.weight) || 0);
  const lastCountShift =
    dto.lastCountShift === undefined ? undefined : dto.lastCountShift.trim() || null;

  return {
    ...dto,
    name: buildProductVariantName(productName, variantLabel, unitLabel) || dto.name,
    variantLabel,
    unitLabel,
    unit,
    minStock,
    weight,
    lastCountShift,
  };
}

function parseJson<T>(value?: string | null, fallback?: T): T | undefined {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function sumBranchStock(
  rows: Array<{ branchId?: string | null; stock?: number | null }> | undefined,
  branchId?: string,
) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  return rows.reduce((total, row) => {
    if (branchId && row.branchId !== branchId) return total;
    return total + Number(row.stock ?? 0);
  }, 0);
}

function getProductDisplayStockRows(
  product: { branchStocks?: any[]; variants?: any[] },
  branchId?: string,
) {
  const productRows = (Array.isArray(product.branchStocks) ? product.branchStocks : []).filter(
    (row) => !row?.productVariantId,
  );
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const trueVariants = variants.filter((variant) => !isConversionVariant(variant));
  const withVariantMinimum = (rows: any[], variant?: any) =>
    rows.map((row) => ({
      ...row,
      minStock: Number(variant?.minStock ?? row?.minStock ?? 0),
    }));

  const rows =
    variants.length === 1 && trueVariants.length === 1
      ? withVariantMinimum(
          [
            ...productRows,
            ...(Array.isArray(trueVariants[0].branchStocks) ? trueVariants[0].branchStocks : []),
          ],
          trueVariants[0],
        )
      : trueVariants.length > 0
        ? trueVariants.flatMap((variant) =>
            withVariantMinimum(
              Array.isArray(variant.branchStocks) ? variant.branchStocks : [],
              variant,
            ),
          )
        : withVariantMinimum(productRows);

  return branchId ? rows.filter((row) => row?.branchId === branchId) : rows;
}

function toQuantity(value: unknown) {
  const quantity = Number(value ?? 0);
  return Number.isFinite(quantity) ? quantity : 0;
}

function buildProductInventorySummary(
  product: { branchStocks?: any[]; variants?: any[] },
  branchId?: string | null,
) {
  const branchTotals = new Map<
    string,
    { onHand: number; reserved: number; incoming: number; min: number }
  >();

  for (const row of getProductDisplayStockRows(product, branchId ?? undefined)) {
    const key = row?.branchId ?? 'UNASSIGNED';
    const current = branchTotals.get(key) ?? { onHand: 0, reserved: 0, incoming: 0, min: 0 };
    current.onHand += toQuantity(row?.stock);
    current.reserved += toQuantity(row?.reservedStock);
    current.incoming += toQuantity(row?.incomingStock ?? row?.incoming ?? row?.onTheWay);
    current.min += toQuantity(row?.minStock);
    branchTotals.set(key, current);
  }

  const totals = [...branchTotals.values()];
  const trueVariants = (Array.isArray(product.variants) ? product.variants : []).filter(
    (variant) => !isConversionVariant(variant),
  );
  const minimumStock =
    trueVariants.length > 0
      ? trueVariants.reduce((sum, variant) => sum + toQuantity(variant.minStock), 0)
      : 0;
  return {
    onHand: totals.reduce((sum, row) => sum + row.onHand, 0),
    reserved: totals.reduce((sum, row) => sum + row.reserved, 0),
    sellable: totals.reduce((sum, row) => sum + Math.max(0, row.onHand - row.reserved), 0),
    incoming: totals.reduce((sum, row) => sum + row.incoming, 0),
    min: minimumStock,
  };
}

function buildBranchMetricKey(
  branchId: string | null | undefined,
  productId: string | null | undefined,
  productVariantId?: string | null,
) {
  return `${branchId ?? 'UNASSIGNED'}::${productId ?? 'NO_PRODUCT'}::${productVariantId ?? 'BASE'}`;
}

type BranchStockMetric = {
  branchId: string | null;
  productId: string;
  productVariantId: string | null;
  incomingStock: number;
  reservedStock: number;
};

// â”€â”€â”€ Service â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

@Injectable()
export class InventoryService {
  constructor(private readonly db: DatabaseService) {}

  private getProductInclude() {
    return {
      // @ts-ignore â€” Prisma nested include type limitation: `variants.include.branchStocks` not reflected in generated types
      variants: { include: { branchStocks: true } },
      branchStocks: true,
    };
  }

  private async getProductExcelPriceBooks(): Promise<ProductExcelPriceBook[]> {
    const priceBooks = await this.db.priceBook.findMany({
      orderBy: { sortOrder: 'asc' },
    });

    return priceBooks.map((priceBook: any) => ({
      id: priceBook.id,
      name: priceBook.name,
      isDefault: priceBook.isDefault,
      sortOrder: priceBook.sortOrder,
    }));
  }

  private collectProductIds(products: any[]) {
    return Array.from(new Set(products.map((product) => product?.id).filter(Boolean)));
  }

  private addMetric(metrics: Map<string, BranchStockMetric>, metric: BranchStockMetric) {
    const key = buildBranchMetricKey(metric.branchId, metric.productId, metric.productVariantId);
    const current = metrics.get(key) ?? {
      branchId: metric.branchId,
      productId: metric.productId,
      productVariantId: metric.productVariantId,
      incomingStock: 0,
      reservedStock: 0,
    };
    current.incomingStock += metric.incomingStock;
    current.reservedStock += metric.reservedStock;
    metrics.set(key, current);
  }

  private async buildBranchStockMetrics(products: any[], branchId?: string | null) {
    const productIds = this.collectProductIds(products);
    const metrics = new Map<string, BranchStockMetric>();
    if (productIds.length === 0) return metrics;

    const [receiptItems, orderItems] = await Promise.all([
      this.db.stockReceiptItem.findMany({
        where: {
          productId: { in: productIds },
          receipt: {
            status: { not: 'CANCELLED' },
            receiptStatus: { not: 'CANCELLED' },
            ...(branchId ? { branchId } : {}),
          },
        },
        select: {
          productId: true,
          productVariantId: true,
          quantity: true,
          receivedQuantity: true,
          closedQuantity: true,
          receipt: { select: { branchId: true, status: true, receiptStatus: true } },
        },
      }),
      this.db.orderItem.findMany({
        where: {
          productId: { in: productIds },
          type: 'product',
          isTemp: false,
          stockExportedAt: null,
          order: {
            status: 'PROCESSING',
            ...(branchId ? { branchId } : {}),
          },
        },
        select: {
          productId: true,
          productVariantId: true,
          quantity: true,
          stockExportedAt: true,
          order: { select: { branchId: true, status: true } },
        },
      }),
    ]);

    for (const item of receiptItems as any[]) {
      const incomingStock = Math.max(
        0,
        toQuantity(item.quantity) -
          toQuantity(item.receivedQuantity) -
          toQuantity(item.closedQuantity),
      );
      if (incomingStock <= 0 || !item.productId) continue;
      this.addMetric(metrics, {
        branchId: item.receipt?.branchId ?? null,
        productId: item.productId,
        productVariantId: item.productVariantId ?? null,
        incomingStock,
        reservedStock: 0,
      });
    }

    for (const item of orderItems as any[]) {
      const reservedStock = Math.max(0, toQuantity(item.quantity));
      if (reservedStock <= 0 || !item.productId) continue;
      this.addMetric(metrics, {
        branchId: item.order?.branchId ?? null,
        productId: item.productId,
        productVariantId: item.productVariantId ?? null,
        incomingStock: 0,
        reservedStock,
      });
    }

    return metrics;
  }

  private applyBranchStockMetrics(
    rows: any[] | undefined,
    metrics: Map<string, BranchStockMetric>,
    productId: string,
    productVariantId?: string | null,
  ) {
    const nextRows = Array.isArray(rows) ? rows.map((row) => ({ ...row })) : [];
    const seen = new Set<string>();

    for (const row of nextRows) {
      const key = buildBranchMetricKey(
        row.branchId,
        productId,
        productVariantId ?? row.productVariantId ?? null,
      );
      const metric = metrics.get(key);
      seen.add(key);
      row.reservedStock = toQuantity(row.reservedStock) + toQuantity(metric?.reservedStock);
      row.incomingStock = toQuantity(row.incomingStock) + toQuantity(metric?.incomingStock);
      row.incoming = row.incomingStock;
    }

    for (const metric of metrics.values()) {
      if (metric.productId !== productId) continue;
      if ((metric.productVariantId ?? null) !== (productVariantId ?? null)) continue;
      const key = buildBranchMetricKey(metric.branchId, productId, productVariantId ?? null);
      if (seen.has(key)) continue;
      nextRows.push({
        branchId: metric.branchId,
        productId,
        productVariantId: productVariantId ?? null,
        stock: 0,
        reservedStock: metric.reservedStock,
        incomingStock: metric.incomingStock,
        incoming: metric.incomingStock,
        minStock: 0,
      });
    }

    return nextRows;
  }

  private async enrichProductsInventoryQuantities(products: any[], branchId?: string | null) {
    const metrics = await this.buildBranchStockMetrics(products, branchId);
    if (metrics.size === 0) return products;

    return products.map((product) => ({
      ...product,
      branchStocks: this.applyBranchStockMetrics(product.branchStocks, metrics, product.id, null),
      variants: Array.isArray(product.variants)
        ? product.variants.map((variant: any) => ({
            ...variant,
            branchStocks: this.applyBranchStockMetrics(
              variant.branchStocks,
              metrics,
              product.id,
              variant.id,
            ),
          }))
        : product.variants,
    }));
  }

  private matchesProductFilters(product: Record<string, any>, query: FindProductsDto) {
    const searchTokens = tokenizeSearch(query.search);
    const haystack = searchTokens.length > 0 ? buildProductSearchHaystack(product) : '';
    const productBrand = normalizeSearchValue(product.brand);
    const totalStock = sumBranchStock(getProductDisplayStockRows(product, query.branchId));
    const minStock = buildProductInventorySummary(product).min;
    const saleStatus = `${query.saleStatus ?? ''}`.trim().toLowerCase();
    const stockStatus = `${query.stockStatus ?? ''}`.trim().toLowerCase();

    if (searchTokens.length > 0 && !searchTokens.some((token) => haystack.includes(token)))
      return false;
    if (query.brand && !productBrand.includes(normalizeSearchValue(query.brand))) return false;
    if (saleStatus === 'active' && !(product.isActive ?? true)) return false;
    if (saleStatus === 'inactive' && Boolean(product.isActive ?? true)) return false;
    if (query.lowStock === 'true' && totalStock > minStock) return false;
    if (stockStatus === 'in_stock' && totalStock <= 0) return false;
    if (stockStatus === 'out_of_stock' && totalStock > 0) return false;
    if (stockStatus === 'low_stock' && !(totalStock > 0 && totalStock <= minStock)) return false;

    return true;
  }

  private async listProducts(
    query: FindProductsDto,
    options?: { paginate?: boolean },
    user?: AccessUser,
  ) {
    const {
      search,
      category,
      brand,
      supplierId,
      branchId,
      tags,
      status,
      page = 1,
      limit = 20,
    } = query;

    const paginate = options?.paginate ?? true;
    const skip = (Number(page) - 1) * Number(limit);
    const searchTokens = tokenizeSearch(search);
    const saleStatus = `${query.saleStatus ?? ''}`.trim().toLowerCase();
    const stockStatus = `${query.stockStatus ?? ''}`.trim().toLowerCase();
    const where: any = { ...workspaceScope(user) };

    if (category) where.category = { contains: category, mode: 'insensitive' };
    if (brand) where.brand = { contains: brand, mode: 'insensitive' };
    if (supplierId) where.supplierId = supplierId;
    if (branchId) {
      where.OR = [
        { branchStocks: { some: { branchId } } },
        { variants: { some: { branchStocks: { some: { branchId } } } } },
      ];
    }
    if (tags) where.tags = { contains: tags, mode: 'insensitive' };
    if (status === 'DELETED') {
      where.deletedAt = { not: null };
    } else {
      where.deletedAt = null;
    }

    const shouldFilterInMemory =
      !paginate ||
      searchTokens.length > 0 ||
      saleStatus.length > 0 ||
      stockStatus.length > 0 ||
      query.lowStock === 'true';

    let data: any[] = [];
    let total = 0;

    if (shouldFilterInMemory) {
      const allProducts = await this.db.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: this.getProductInclude() as any,
      });

      const filteredProducts = allProducts.filter((product) =>
        this.matchesProductFilters(product, query),
      );
      total = filteredProducts.length;
      data = paginate ? filteredProducts.slice(skip, skip + Number(limit)) : filteredProducts;
    } else {
      const [productsPage, productCount] = await Promise.all([
        this.db.product.findMany({
          where,
          skip,
          take: Number(limit),
          orderBy: { createdAt: 'desc' },
          include: this.getProductInclude() as any,
        }),
        this.db.product.count({ where }),
      ]);
      data = productsPage;
      total = productCount;
    }

    data = await this.enrichProductsInventoryQuantities(data, branchId ?? null);
    data = data.map((product: any) => ({
      ...product,
      inventorySummary: buildProductInventorySummary(product, branchId ?? null),
    }));

    return {
      success: true,
      data,
      total,
      page: paginate ? Number(page) : 1,
      limit: paginate ? Number(limit) : total,
      totalPages: paginate ? Math.ceil(total / Number(limit)) : total > 0 ? 1 : 0,
    };
  }

  // â”€â”€â”€ Products â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  async findAllProducts(query: FindProductsDto, user?: AccessUser) {
    return this.listProducts(query, { paginate: true }, user);
  }

  async findProductsForAi(
    query: FindAiInventoryDto,
    allowedBranchIds?: string[],
    user?: AccessUser,
  ) {
    const limit = Math.min(Math.max(Number(query.limit ?? 50), 1), 50);
    const allowed = allowedBranchIds?.length ? new Set(allowedBranchIds) : undefined;
    const requestedBranchId = query.branchId?.trim() || undefined;
    const requestedBranchName = normalizeSearchValue(query.branchName);
    const branches = await this.db.branch.findMany({
      where: {
        isActive: true,
        ...(user?.workspaceId ? { workspaceId: user.workspaceId } : {}),
        ...(requestedBranchId ? { id: requestedBranchId } : {}),
        ...(allowed ? { id: { in: [...allowed] } } : {}),
      },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
    const matchingBranches = requestedBranchName
      ? branches.filter((branch) => {
          const name = normalizeSearchValue(branch.name);
          const code = normalizeSearchValue(branch.code);
          return (
            name === requestedBranchName ||
            code === requestedBranchName ||
            name.includes(requestedBranchName)
          );
        })
      : branches;

    if ((requestedBranchName || requestedBranchId) && matchingBranches.length === 0) {
      return { success: true, data: [], total: 0, branches: [], requestedBranch: query.branchName };
    }

    const selectedBranchIds = new Set(
      (requestedBranchId
        ? branches.filter((branch) => branch.id === requestedBranchId)
        : matchingBranches
      ).map((branch) => branch.id),
    );
    const products = await this.listProducts(
      { search: query.search, page: 1, limit },
      { paginate: false },
      user,
    );
    const searchTokens = tokenizeSearch(query.search);
    const relevantProducts = (products.data as any[]).filter((product) => {
      if (searchTokens.length === 0) return true;
      return searchTokens.every((token) => buildProductSearchHaystack(product).includes(token));
    });
    const branchMap = new Map(matchingBranches.map((branch) => [branch.id, branch]));
    const findings: Array<Record<string, unknown>> = [];
    const observedAt = new Date().toISOString();

    for (const product of relevantProducts) {
      const mainVariant = getProductMainVariant(product);
      const productIdentity = {
        id: product.id,
        name: product.name,
        sku: mainVariant?.sku ?? null,
        unit: mainVariant?.unit ?? null,
      };
      const addRows = (rows: any[] | undefined, variant?: any) => {
        for (const row of Array.isArray(rows) ? rows : []) {
          if (selectedBranchIds.size > 0 && !selectedBranchIds.has(row.branchId)) continue;
          const branch = branchMap.get(row.branchId);
          if (!branch) continue;
          const onHand = toQuantity(row.stock);
          const reserved = toQuantity(row.reservedStock);
          findings.push({
            product: productIdentity,
            variant: variant
              ? {
                  id: variant.id,
                  name: variant.name,
                  sku: variant.sku ?? null,
                  variantLabel: variant.variantLabel ?? null,
                  unitLabel: variant.unitLabel ?? null,
                }
              : null,
            branch,
            stock: {
              onHand,
              reserved,
              available: Math.max(0, onHand - reserved),
              incoming: toQuantity(row.incomingStock ?? row.incoming),
              min: toQuantity(variant?.minStock ?? row.minStock),
            },
            observedAt,
          });
        }
      };
      const variants = Array.isArray(product.variants) ? product.variants : [];
      const hasVariantStock = variants.some(
        (variant: any) => Array.isArray(variant.branchStocks) && variant.branchStocks.length > 0,
      );
      if (!hasVariantStock) addRows(product.branchStocks);
      for (const variant of variants) addRows(variant.branchStocks, variant);
    }

    return {
      success: true,
      data: findings.slice(0, limit),
      total: findings.length,
      branches: matchingBranches,
      requestedBranch: query.branchName ?? query.branchId ?? null,
    };
  }

  async legacyFindAllProducts(query: FindProductsDto) {
    const {
      search,
      category,
      brand,
      supplierId,
      branchId,
      tags,
      lowStock,
      status,
      page = 1,
      limit = 20,
    } = query;
    const skip = (Number(page) - 1) * Number(limit);
    const where: any = {};
    const searchTokens = tokenizeSearch(search);

    if (category) where.category = { contains: category, mode: 'insensitive' };
    if (brand) where.brand = { contains: brand, mode: 'insensitive' };
    if (supplierId) where.supplierId = supplierId;
    if (branchId) where.branchStocks = { some: { branchId } };
    if (tags) where.tags = { contains: tags, mode: 'insensitive' };
    // Low-stock filtering is applied in memory because the threshold belongs to variants.
    if (status === 'DELETED') {
      where.deletedAt = { not: null };
    } else {
      where.deletedAt = null;
    }

    let data: any[] = [];
    let total = 0;

    if (searchTokens.length > 0) {
      const allProducts = await this.db.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        // @ts-ignore â€” Prisma nested include type limitation: `variants.include.branchStocks` not reflected in generated types
        include: { variants: { include: { branchStocks: true } }, branchStocks: true },
      });

      const filteredProducts = allProducts.filter((product) => {
        const haystack = buildProductSearchHaystack(product);
        return searchTokens.some((token) => haystack.includes(token));
      });

      total = filteredProducts.length;
      data = filteredProducts.slice(skip, skip + Number(limit));
    } else {
      const [productsPage, productCount] = await Promise.all([
        this.db.product.findMany({
          where,
          skip,
          take: Number(limit),
          orderBy: { createdAt: 'desc' },
          // @ts-ignore â€” Prisma nested include type limitation: `variants.include.branchStocks` not reflected in generated types
          include: { variants: { include: { branchStocks: true } }, branchStocks: true },
        }),
        this.db.product.count({ where }),
      ]);
      data = productsPage;
      total = productCount;
    }

    return {
      success: true,
      data,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
    };
  }

  async exportProducts(body: ProductExportRequest) {
    const filters = (body.filters ?? {}) as FindProductsDto;
    const priceBooks = await this.getProductExcelPriceBooks();

    let products =
      (await this.listProducts(filters, { paginate: body.scope === 'page' })).data ?? [];
    if (body.scope === 'selected') {
      const selectedIds = new Set((body.productIds ?? []).filter(Boolean));
      products = products.filter((product: any) => selectedIds.has(product.id));
    }

    const selectedPriceBookNames = Array.isArray(body.priceBookColumns)
      ? priceBooks
          .filter(
            (priceBook) =>
              body.priceBookColumns!.includes(priceBook.id) ||
              body.priceBookColumns!.includes(priceBook.name),
          )
          .map((priceBook) => priceBook.name)
      : undefined;
    const rows = filterProductExcelRows(buildProductExcelRows(products, priceBooks), {
      columns: body.columns,
      priceBookColumns: selectedPriceBookNames,
    });
    return {
      success: true,
      data: {
        rows,
        guideRows: buildProductGuideSheetRows(priceBooks.map((priceBook) => priceBook.name)),
        priceBookHeaders: selectedPriceBookNames ?? priceBooks.map((priceBook) => priceBook.name),
        summary: {
          scope: body.scope,
          productCount: products.length,
          rowCount: rows.length,
        },
      },
    };
  }

  private buildImportPreviewResult(
    mode: ProductImportRequest['mode'],
    groups: ProductImportAnalysisGroup[],
  ): ProductImportPreviewResult {
    const items: ProductImportPreviewItem[] = [];
    let createCount = 0;
    let updateCount = 0;
    let skipCount = 0;
    let errorCount = 0;

    for (const group of groups) {
      const groupMessages = [...group.groupMessages];
      const rowErrors = group.rows.flatMap((row) => group.rowMessages.get(row.rowNumber) ?? []);
      const valid = groupMessages.length === 0 && rowErrors.length === 0;
      const action: 'create' | 'update' | 'skip' = valid
        ? mode === 'create'
          ? 'create'
          : 'update'
        : 'skip';

      for (const row of group.rows) {
        const messages = [...groupMessages, ...(group.rowMessages.get(row.rowNumber) ?? [])];
        if (messages.length > 0) errorCount += messages.length;

        if (action === 'create') createCount += 1;
        else if (action === 'update') updateCount += 1;
        else skipCount += 1;

        items.push({
          rowNumber: row.rowNumber,
          groupCode: group.groupCode,
          sku: row.sku,
          rowType: row.rowType,
          action,
          messages,
        });
      }
    }

    const validRows = items.filter((item) => item.action !== 'skip').length;

    return {
      mode,
      canCommit: validRows > 0,
      summary: {
        totalRows: items.length,
        validRows,
        skippedRows: items.length - validRows,
        errorCount,
        warningCount: 0,
        groupCount: groups.length,
        createCount,
        updateCount,
        skipCount,
      },
      items,
      groups: groups.map((group) => {
        const groupMessages = [
          ...group.groupMessages,
          ...group.rows.flatMap((row) => group.rowMessages.get(row.rowNumber) ?? []),
        ];
        const valid = groupMessages.length === 0;
        return {
          groupCode: group.groupCode,
          rowCount: group.rows.length,
          valid,
          action: valid ? (mode === 'create' ? 'create' : 'update') : 'skip',
          messages: Array.from(new Set(groupMessages)),
        };
      }),
    };
  }
  private async analyzeProductImport(body: ProductImportRequest) {
    const priceBooks = await this.getProductExcelPriceBooks();
    const { groups } = analyzeProductExcelRows(body.rows ?? [], {
      includedColumns: body.includedColumns,
      priceBookHeaders: body.priceBookHeaders,
      mode: body.mode,
    });
    const matchedPriceBooks = matchPriceBookHeaders(body.priceBookHeaders, priceBooks);
    const allSkus = Array.from(
      new Set(groups.flatMap((group) => group.rows.map((row) => row.sku)).filter(Boolean)),
    );
    const allSourceSkus = Array.from(
      new Set(groups.flatMap((group) => group.rows.map((row) => row.sourceSku)).filter(Boolean)),
    );
    const allGroupCodes = Array.from(
      new Set(groups.map((group) => group.groupCode).filter(Boolean)),
    );

    const [existingProducts, existingVariants] = await Promise.all([
      this.db.product.findMany({
        where: {
          OR: [
            { id: { in: allGroupCodes } },
            { variants: { some: { sku: { in: allGroupCodes } } } },
          ],
        },
        include: this.getProductInclude() as any,
      }),
      this.db.productVariant.findMany({
        where: {
          sku: {
            in: Array.from(
              new Set(
                [...allSkus, ...allSourceSkus].filter((value): value is string => Boolean(value)),
              ),
            ),
          },
        },
        include: { product: true },
      }),
    ]);

    const productsByGroupCode = new Map<string, any>();
    for (const product of existingProducts as any[]) {
      productsByGroupCode.set(product.id, product);
      const importGroupCode = getProductImportGroupCode(product);
      if (importGroupCode) productsByGroupCode.set(importGroupCode, product);
      for (const variant of getProductVariants(product)) {
        if (variant.sku) productsByGroupCode.set(variant.sku, product);
      }
    }
    const productsBySku = new Map(
      (existingVariants as any[])
        .filter((variant) => variant.sku)
        .map((variant) => [variant.sku, variant.product]),
    );
    const variantsBySku = new Map(existingVariants.map((variant: any) => [variant.sku, variant]));
    const skuOccurrences = new Map<string, number[]>();

    for (const group of groups) {
      for (const row of group.rows) {
        if (!row.sku) continue;
        if (!skuOccurrences.has(row.sku)) skuOccurrences.set(row.sku, []);
        skuOccurrences.get(row.sku)!.push(row.rowNumber);
      }
    }

    for (const group of groups) {
      if (matchedPriceBooks.unknown.length > 0) {
        group.groupMessages.push(
          `Không tim thay bang gia cho cac cot: ${matchedPriceBooks.unknown.join(', ')}.`,
        );
      }

      const primaryVariantRow = group.rows.find((row) => row.rowType === 'VARIANT');
      const attrs = buildAttributesFromRows(group);

      for (const row of group.rows) {
        const rowMessages = group.rowMessages.get(row.rowNumber)!;
        const duplicateRows = skuOccurrences.get(row.sku) ?? [];
        if (duplicateRows.length > 1) {
          rowMessages.push(`SKU ${row.sku} xuat hien nhieu lan trong file.`);
        }
      }

      if (!primaryVariantRow) {
        group.groupMessages.push('Moi nhom phải có ít nhất 1 dong VARIANT.');
        continue;
      }

      if (body.mode === 'create') {
        if (!group.commonValues.productName)
          group.groupMessages.push('Thieu ten sản phẩm trong nhom.');
        if (!primaryVariantRow.rowUnit)
          group.groupMessages.push('Thieu Đơn vị đo lường cho dong VARIANT chinh.');
        if (productsByGroupCode.has(group.groupCode)) {
          group.groupMessages.push(`Mã nhóm SP ${group.groupCode} da tồn tại trong hệ thống.`);
        }

        const localVariantSkus = new Set(
          group.rows.filter((row) => row.rowType === 'VARIANT').map((row) => row.sku),
        );

        for (const row of group.rows) {
          const rowMessages = group.rowMessages.get(row.rowNumber)!;
          if (productsBySku.has(row.sku) || variantsBySku.has(row.sku)) {
            rowMessages.push(`SKU ${row.sku} da tồn tại trong hệ thống.`);
          }
          if (
            row.rowType === 'CONVERSION' &&
            row.sourceSku &&
            !localVariantSkus.has(row.sourceSku)
          ) {
            rowMessages.push(`SKU nguon quy đổi ${row.sourceSku} không tồn tại trong cung nhom.`);
          }
        }
      } else {
        const existingProduct = productsByGroupCode.get(group.groupCode);
        if (!existingProduct) {
          group.groupMessages.push(`Không tim thay sản phẩm theo Mã nhóm SP ${group.groupCode}.`);
        }

        const existingGroupVariantSkus = new Set(
          Array.isArray(existingProduct?.variants)
            ? existingProduct.variants.map((variant: any) => variant.sku).filter(Boolean)
            : [],
        );
        for (const row of group.rows) {
          const rowMessages = group.rowMessages.get(row.rowNumber)!;
          const existingVariant = variantsBySku.get(row.sku);

          if (!existingVariant) {
            rowMessages.push(`Không tim thay SKU ${row.sku} để cập nhật.`);
            continue;
          }
          if (
            existingVariant &&
            existingProduct &&
            existingVariant.productId !== existingProduct.id
          ) {
            rowMessages.push(`SKU ${row.sku} không thuoc Mã nhóm SP ${group.groupCode}.`);
          }
          if (
            row.rowType === 'CONVERSION' &&
            row.sourceSku &&
            !existingGroupVariantSkus.has(row.sourceSku)
          ) {
            rowMessages.push(
              `SKU nguon quy đổi ${row.sourceSku} không thuoc Mã nhóm SP ${group.groupCode}.`,
            );
          }
        }
      }

      if (attrs.length > 3) {
        group.groupMessages.push('V1 chi hỗ trợ toi da 3 cap phan loai.');
      }
    }

    return {
      groups,
      preview: this.buildImportPreviewResult(body.mode, groups),
      priceBooks,
      productsByGroupCode,
      productsBySku,
      variantsBySku,
    };
  }
  async previewProductImport(body: ProductImportRequest) {
    const analysis = await this.analyzeProductImport(body);
    return {
      success: true,
      data: analysis.preview,
    };
  }

  private compactPatch<T extends Record<string, any>>(value: T) {
    return Object.fromEntries(
      Object.entries(value).filter(([, entry]) => entry !== undefined),
    ) as Partial<T>;
  }

  private async commitCreateProductImportGroup(
    tx: Prisma.TransactionClient,
    group: ProductImportAnalysisGroup,
    priceBooks: ProductExcelPriceBook[],
  ) {
    const primaryVariantRow = group.rows.find((row) => row.rowType === 'VARIANT')!;
    const productName = group.commonValues.productName!;
    const baseUnit = primaryVariantRow.rowUnit!;
    const attributes = buildAttributesFromRows(group);
    const productPrice =
      resolvePrimaryPriceFromValues(
        primaryVariantRow.priceBookValues,
        priceBooks,
        primaryVariantRow.price,
      ) ?? 0;
    const productPayload = this.compactPatch({
      name: productName,
      category: group.commonValues.category,
      brand: group.commonValues.brand,
      costPrice: primaryVariantRow.costPrice,
      price: productPrice,
      vat: group.commonValues.vat ?? 0,
      importName: group.commonValues.importName,
      tags: group.commonValues.tags,
      targetSpecies: group.commonValues.targetSpecies,
      isActive: group.commonValues.isActive ?? true,
      image: primaryVariantRow.imageUrl,
      attributes: attributes.length > 0 ? JSON.stringify(attributes) : undefined,
    });

    const product = await tx.product.create({ data: productPayload as any });
    const variantPayloads = group.rows.map((row) =>
      buildVariantPayloadFromRow(productName, baseUnit, row, priceBooks),
    );

    for (const variant of variantPayloads) {
      await tx.productVariant.create({
        data: {
          ...variant,
          productId: product.id,
        } as any,
      });
    }
  }
  private async commitUpdateProductImportGroup(
    tx: Prisma.TransactionClient,
    group: ProductImportAnalysisGroup,
    productsByGroupCode: Map<string, any>,
    variantsBySku: Map<string, any>,
    priceBooks: ProductExcelPriceBook[],
    includedColumns: Set<string>,
  ) {
    const product = productsByGroupCode.get(group.groupCode);
    if (!product) return;

    const primaryVariantRow = group.rows.find((row) => row.rowType === 'VARIANT')!;
    const shouldUpdateAttributes = [
      'attributeName1',
      'attributeName2',
      'attributeName3',
      'attributeValue1',
      'attributeValue2',
      'attributeValue3',
    ].some((column) => includedColumns.has(column));
    const attributes = shouldUpdateAttributes ? buildAttributesFromRows(group) : [];
    const nextProductName = group.commonValues.productName ?? product.name;
    const nextBaseUnit = primaryVariantRow.rowUnit ?? getProductMainVariant(product)?.unit ?? '';

    const parseSerializedJson = (value?: string | null) => {
      if (!value) return {};
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        return {};
      }
    };

    const parseStoredPriceBookValues = (raw?: string | null) => {
      const parsed = parseSerializedJson(raw) as Record<string, unknown>;
      return Object.fromEntries(
        priceBooks.map((priceBook) => {
          const value = parsed[priceBook.id];
          const normalized = typeof value === 'number' ? value : Number(value);
          return [priceBook.name, Number.isFinite(normalized) ? normalized : undefined];
        }),
      ) as Record<string, number | undefined>;
    };

    const buildMergedPriceBookUpdate = (
      existingSerialized: string | null | undefined,
      incomingValues: Record<string, number | undefined>,
      fallbackPrice?: number | null,
    ) => {
      if (!hasAnyPriceBookValue(incomingValues)) return null;

      const mergedValues = {
        ...parseStoredPriceBookValues(existingSerialized),
        ...Object.fromEntries(
          Object.entries(incomingValues).filter(([, value]) => value !== undefined),
        ),
      };

      return {
        primaryPrice: resolvePrimaryPriceFromValues(
          mergedValues,
          priceBooks,
          typeof fallbackPrice === 'number' ? fallbackPrice : undefined,
        ),
        serialized: JSON.stringify(
          Object.fromEntries(
            priceBooks.flatMap((priceBook) => {
              const value = mergedValues[priceBook.name];
              return value === undefined ? [] : [[priceBook.id, value]];
            }),
          ),
        ),
      };
    };

    const productPayload = this.compactPatch({
      name: group.commonValues.productName,
      category: group.commonValues.category,
      brand: group.commonValues.brand,
      costPrice: primaryVariantRow.costPrice,
      price: resolvePrimaryPriceFromValues(
        primaryVariantRow.priceBookValues,
        priceBooks,
        primaryVariantRow.price,
      ),
      vat: group.commonValues.vat,
      importName: group.commonValues.importName,
      tags: group.commonValues.tags,
      targetSpecies: group.commonValues.targetSpecies,
      isActive: group.commonValues.isActive,
      image: primaryVariantRow.imageUrl,
      attributes: shouldUpdateAttributes ? JSON.stringify(attributes) : undefined,
    });

    if (Object.keys(productPayload).length > 0) {
      await tx.product.update({ where: { id: product.id }, data: productPayload as any });
    }

    for (const row of group.rows) {
      const variant = variantsBySku.get(row.sku);
      const currentConversions = parseSerializedJson(variant?.conversions) as {
        rate?: number;
        unit?: string;
        sourceSku?: string;
      };
      const shouldUpdateVariantLabel =
        includedColumns.has('attributeValue1') ||
        includedColumns.has('attributeValue2') ||
        includedColumns.has('attributeValue3');
      const shouldUpdateUnitLabel = row.rowType === 'CONVERSION' && includedColumns.has('rowUnit');
      const shouldUpdateVariantName =
        includedColumns.has('productName') || shouldUpdateVariantLabel || shouldUpdateUnitLabel;
      const nextVariantLabel = shouldUpdateVariantLabel
        ? buildVariantLabelFromRow(row)
        : variant?.variantLabel;
      const nextUnitLabel =
        row.rowType === 'CONVERSION'
          ? shouldUpdateUnitLabel
            ? row.rowUnit
            : (variant?.unitLabel ?? currentConversions.unit)
          : variant?.unitLabel;
      const nextVariantName = shouldUpdateVariantName
        ? buildProductVariantName(nextProductName, nextVariantLabel, nextUnitLabel) ||
          row.productName ||
          nextProductName
        : undefined;
      const priceUpdate = buildMergedPriceBookUpdate(
        variant?.priceBookPrices,
        row.priceBookValues,
        variant?.price,
      );
      const nextConversions =
        row.rowType === 'CONVERSION' &&
        (includedColumns.has('rowUnit') ||
          includedColumns.has('conversionRate') ||
          includedColumns.has('sourceSku'))
          ? JSON.stringify({
              rate: includedColumns.has('conversionRate')
                ? row.conversionRate
                : currentConversions.rate,
              unit: includedColumns.has('rowUnit')
                ? (row.rowUnit ?? nextBaseUnit)
                : (currentConversions.unit ?? nextBaseUnit),
              sourceSku: includedColumns.has('sourceSku')
                ? row.sourceSku
                : currentConversions.sourceSku,
            })
          : undefined;

      const variantPayload = this.compactPatch({
        name: nextVariantName,
        variantLabel: shouldUpdateVariantLabel ? nextVariantLabel : undefined,
        unitLabel: shouldUpdateUnitLabel ? nextUnitLabel : undefined,
        barcode: row.barcode,
        unit: includedColumns.has('rowUnit') ? (row.rowUnit ?? nextBaseUnit) : undefined,
        weight: includedColumns.has('weight') ? row.weight : undefined,
        minStock: includedColumns.has('minStock') ? row.minStock : undefined,
        lastCountShift: includedColumns.has('lastCountShift') ? row.lastCountShift : undefined,
        costPrice: row.costPrice,
        image: row.imageUrl,
        price: priceUpdate?.primaryPrice ?? row.price,
        priceBookPrices: priceUpdate?.serialized,
        conversions: nextConversions,
      });

      if (!variant || Object.keys(variantPayload).length === 0) continue;
      await tx.productVariant.update({ where: { id: variant.id }, data: variantPayload as any });
    }
  }
  async commitProductImport(body: ProductImportRequest) {
    const analysis = await this.analyzeProductImport(body);
    const includedColumns = new Set(body.includedColumns ?? []);
    const executableGroups = analysis.groups.filter((group) => {
      if (group.groupMessages.length > 0) return false;
      return group.rows.every((row) => (group.rowMessages.get(row.rowNumber) ?? []).length === 0);
    });

    if (executableGroups.length > 0) {
      await this.db.$transaction(async (tx) => {
        for (const group of executableGroups) {
          if (body.mode === 'create') {
            await this.commitCreateProductImportGroup(tx, group, analysis.priceBooks);
          } else {
            await this.commitUpdateProductImportGroup(
              tx,
              group,
              analysis.productsByGroupCode,
              analysis.variantsBySku,
              analysis.priceBooks,
              includedColumns,
            );
          }
        }
      });
    }

    return {
      success: true,
      data: analysis.preview,
      message:
        executableGroups.length > 0
          ? `Da xu ly ${executableGroups.length} nhom sản phẩm.`
          : 'Không co nhom sản phẩm hợp lệ de xu ly.',
    };
  }
  async findProductById(id: string, user?: AccessUser) {
    const product = await this.db.product.findFirst({
      where: { id, ...workspaceScope(user) },
      // @ts-ignore â€” Prisma nested include type limitation: `variants.include.branchStocks.include.branch` not reflected
      include: {
        variants: { include: { branchStocks: { include: { branch: true } } } },
        branchStocks: { include: { branch: true } },
      },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');
    const [enrichedProduct] = await this.enrichProductsInventoryQuantities([product]);
    return {
      success: true,
      data: {
        ...enrichedProduct,
        inventorySummary: buildProductInventorySummary(enrichedProduct),
      },
    };
  }

  async createProduct(dto: CreateProductDto, user?: AccessUser) {
    const sourceVariants = Array.isArray(dto.variants)
      ? dto.variants
      : Array.isArray((dto.variants as any)?.create)
        ? (dto.variants as any).create
        : [];
    const legacySku = `${dto.sku ?? dto.groupCode ?? ''}`.trim() || undefined;
    const productData: any = {
      name: dto.name,
      category: dto.category,
      targetSpecies: dto.targetSpecies,
      brand: dto.brand,
      description: dto.description,
      price: dto.price,
      costPrice: dto.costPrice,
      wholesalePrice: dto.wholesalePrice,
      image: dto.image,
      isActive: dto.isActive,
      attributes: dto.attributes,
      importName: dto.importName,
      supplierId: dto.supplierId,
      tags: dto.tags,
      vat: dto.vat,
      ...workspaceScope(user),
    };
    const normalizeVariants = (variants: CreateVariantDto[]) =>
      variants.map((variant) => prepareVariantPayload(variant, dto.name));

    const variants =
      sourceVariants.length > 0
        ? sourceVariants
        : [
            {
              name: dto.name,
              sku: legacySku,
              barcode: dto.barcode,
              unit: dto.unit,
              weight: dto.weight,
              minStock: dto.minStock,
              lastCountShift: dto.lastCountShift,
              price: dto.price,
              costPrice: dto.costPrice,
              image: dto.image,
              isActive: dto.isActive,
            },
          ];

    if (variants.length > 0) {
      const variantSkus = variants
        .map((variant: CreateVariantDto) => `${variant.sku ?? ''}`.trim())
        .filter(Boolean);
      if (variantSkus.length > 0) {
        const duplicate = await this.db.productVariant.findFirst({
          where: { sku: { in: variantSkus } },
        });
        if (duplicate) throw new ConflictException('SKU phiên bản sản phẩm đã tồn tại');
      }
      productData.variants = {
        create: normalizeVariants(variants as CreateVariantDto[]),
      };
    }

    const product = await this.db.product.create({ data: productData as any });
    return { success: true, data: product };
  }

  async updateProduct(id: string, dto: UpdateProductDto, user?: AccessUser) {
    await this.findProductById(id, user);
    const {
      sku: _sku,
      groupCode: _groupCode,
      barcode: _barcode,
      unit: _unit,
      minStock: _minStock,
      weight: _weight,
      lastCountShift: _lastCountShift,
      conversionRate: _conversionRate,
      conversionUnit: _conversionUnit,
      variants: _variants,
      ...payload
    } = dto;
    const updated = await this.db.product.update({ where: { id }, data: payload as any });
    return { success: true, data: updated };
  }

  async removeProduct(id: string, user?: AccessUser) {
    const product = await this.db.product.findFirst({
      where: { id, ...workspaceScope(user) },
      include: {
        variants: { select: { id: true } },
      },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');

    const variantIds = product.variants.map((variant) => variant.id);
    const productOrVariantWhere: any = {
      OR: [
        { productId: id },
        ...(variantIds.length > 0 ? [{ productVariantId: { in: variantIds } }] : []),
      ],
    };

    await this.db.$transaction(async (tx) => {
      await (tx as any).orderReturnItem.deleteMany({
        where: { orderItem: productOrVariantWhere },
      });
      await (tx as any).orderItem.deleteMany({ where: productOrVariantWhere });
      await (tx as any).stockReceiptReceiveItem.deleteMany({ where: productOrVariantWhere });
      await (tx as any).supplierReturnItem.deleteMany({ where: productOrVariantWhere });
      await (tx as any).stockReceiptItem.deleteMany({ where: productOrVariantWhere });
      await (tx as any).stockCountItem.deleteMany({ where: productOrVariantWhere });
      await (tx as any).productSalesDaily.deleteMany({ where: { productId: id } });
      await (tx as any).stockTransaction.deleteMany({
        where: {
          OR: [
            { productId: id },
            ...(variantIds.length > 0
              ? [
                  { productVariantId: { in: variantIds } },
                  { sourceProductVariantId: { in: variantIds } },
                ]
              : []),
          ],
        },
      });
      await (tx as any).branchStock.deleteMany({ where: productOrVariantWhere });
      if (variantIds.length > 0) {
        await (tx as any).productVariant.deleteMany({ where: { id: { in: variantIds } } });
      }
      await (tx as any).product.delete({ where: { id } });
    });

    return { success: true, message: 'Xóa vĩnh viễn sản phẩm thành công' };
  }

  async restoreProduct(id: string, user?: AccessUser) {
    const product = await this.db.product.findFirst({
      where: { id, ...workspaceScope(user) },
      include: { variants: true },
    });
    if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');
    if (!product.deletedAt)
      return { success: true, message: 'Sản phẩm đang ở trạng thái hoạt động' };

    await this.db.product.update({
      where: { id },
      data: { deletedAt: null },
    });

    const variants = product.variants;
    for (const variant of variants) {
      if (!variant.deletedAt) continue;
      let vRestoredSku = variant.sku;
      if (vRestoredSku && vRestoredSku.includes('_deleted_')) {
        vRestoredSku = vRestoredSku.split('_deleted_')[0] ?? null;
        const existing = await this.db.productVariant.findFirst({
          where: { sku: vRestoredSku, deletedAt: null },
        });
        if (existing) vRestoredSku = variant.sku || null;
      }
      let vRestoredBarcode = variant.barcode;
      if (vRestoredBarcode && vRestoredBarcode.includes('_deleted_')) {
        vRestoredBarcode = vRestoredBarcode.split('_deleted_')[0] ?? null;
        const existing = await this.db.productVariant.findFirst({
          where: { barcode: vRestoredBarcode, deletedAt: null },
        });
        if (existing) vRestoredBarcode = variant.barcode || null;
      }
      await this.db.productVariant.update({
        where: { id: variant.id },
        data: { deletedAt: null, sku: vRestoredSku || null, barcode: vRestoredBarcode || null },
      });
    }
    return { success: true, message: 'Khôi phục sản phẩm thành công' };
  }

  async bulkRemoveProducts(ids: unknown, user?: AccessUser) {
    const normalizedIds = normalizeBulkDeleteIds(ids);
    return runBulkDelete(normalizedIds, (id) => this.removeProduct(id, user));
  }

  async bulkUpdateProducts(ids: unknown, updates: BulkUpdateProductDto, user?: AccessUser) {
    const normalizedIds = normalizeBulkUpdateIds(ids);
    const payload = sanitizeBulkUpdatePayload<BulkUpdateProductDto>(updates, [
      'category',
      'brand',
      'price',
      'costPrice',
      'isActive',
    ]);
    const result = await this.db.product.updateMany({
      where: { id: { in: normalizedIds }, ...workspaceScope(user) },
      data: payload as any,
    });
    return { success: true, updatedIds: normalizedIds, updatedCount: result.count };
  }

  async batchCreateVariants(productId: string, variants: CreateVariantDto[], user?: AccessUser) {
    const product = await this.findProductById(productId, user);
    const created = await this.db.$transaction(
      variants.map((v) =>
        this.db.productVariant.create({
          data: { ...prepareVariantPayload(v, product.data?.name), productId } as any,
        }),
      ),
    );
    return { success: true, data: created };
  }

  async updateVariant(vid: string, dto: Partial<CreateVariantDto>, user?: AccessUser) {
    const variant = await this.db.productVariant.findFirst({
      where: {
        id: vid,
        ...(user?.workspaceId ? { product: { workspaceId: user.workspaceId } } : {}),
      },
      include: { product: true },
    });
    if (!variant) throw new NotFoundException('Không tìm thấy phiên bản sản phẩm');
    const updated = await this.db.productVariant.update({
      where: { id: vid },
      data: prepareVariantPayload(dto, variant.product?.name) as any,
    });
    return { success: true, data: updated };
  }

  async removeVariant(vid: string, user?: AccessUser) {
    const variant = await this.db.productVariant.findFirst({
      where: {
        id: vid,
        ...(user?.workspaceId ? { product: { workspaceId: user.workspaceId } } : {}),
      },
    });
    if (!variant) throw new NotFoundException('Không tìm thấy phiên bản sản phẩm');
    try {
      await this.db.productVariant.delete({ where: { id: vid } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new BadRequestException('Không thể xóa phiên bản đã phát sinh giao dịch');
      }
      throw error;
    }
    return { success: true, message: 'Xóa phiên bản thành công' };
  }

  // â”€â”€â”€ Services â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  async findAllServices(query: FindServicesDto, user?: AccessUser) {
    const { search, type, page = 1, limit = 20 } = query;
    const skip = (Number(page) - 1) * Number(limit);
    const where: any = { ...workspaceScope(user), deletedAt: null };

    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }
    if (type) where.type = type;

    const [data, total] = await Promise.all([
      this.db.service.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
        include: { variants: true },
      }),
      this.db.service.count({ where }),
    ]);

    return {
      success: true,
      data,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
    };
  }

  async exportServices(body: ServiceExportRequest = {}, user?: AccessUser) {
    const includeInactive = body.includeInactive === true;
    const services = await this.db.service.findMany({
      where: {
        ...workspaceScope(user),
        deletedAt: null,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
      include: {
        variants: {
          where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
          orderBy: [{ name: 'asc' }, { code: 'asc' }],
        },
      },
    });

    const rows = services.flatMap((service: any) => [
      {
        itemType: 'SERVICE',
        groupCode: service.code ?? service.id,
        rowType: 'SERVICE',
        code: service.code ?? service.id,
        name: service.name,
        price: service.price,
        costPrice: service.costPrice,
        durationMinutes: service.durationMinutes ?? service.duration,
        unit: service.unit,
        vat: service.vat,
        type: service.type,
        categoryId: service.categoryId,
        description: service.description,
        isActive: service.isActive,
        imageUrl: service.image,
      },
      ...(service.variants ?? []).map((variant: any) => ({
        itemType: 'SERVICE',
        groupCode: service.code ?? service.id,
        rowType: 'VARIANT',
        code: variant.code ?? variant.id,
        name: variant.name,
        price: variant.price,
        costPrice: variant.costPrice,
        durationMinutes: variant.durationMinutes ?? variant.duration,
        isActive: variant.isActive,
      })),
    ]);

    return {
      success: true,
      data: {
        rows,
        summary: { serviceCount: services.length, rowCount: rows.length, includeInactive },
      },
    };
  }

  async previewServiceImport(body: ServiceImportRequest, user?: AccessUser) {
    const groups = await this.analyzeServiceImport(body, user);
    return { success: true, data: this.buildServiceImportPreview(body.mode, groups) };
  }

  async commitServiceImport(body: ServiceImportRequest, user?: AccessUser) {
    const groups = await this.analyzeServiceImport(body, user);
    const validGroups = groups.filter((group) => group.messages.length === 0);
    if (validGroups.length === 0) {
      throw new BadRequestException('Không có nhóm dịch vụ hợp lệ để nhập');
    }

    await this.db.$transaction(async (tx) => {
      for (const group of validGroups) {
        const base = group.rows.find((row) => row.rowType === 'SERVICE')!;
        const serviceData = {
          ...(base.name === undefined ? {} : { name: base.name }),
          ...(base.type === undefined ? {} : { type: base.type }),
          ...(base.price === undefined ? {} : { price: base.price }),
          ...(base.costPrice === undefined ? {} : { costPrice: base.costPrice }),
          ...(base.durationMinutes === undefined ? {} : { durationMinutes: base.durationMinutes }),
          ...(base.unit === undefined ? {} : { unit: base.unit }),
          ...(base.vat === undefined ? {} : { vat: base.vat }),
          ...(base.categoryId === undefined ? {} : { categoryId: base.categoryId }),
          ...(base.description === undefined ? {} : { description: base.description }),
          ...(base.imageUrl === undefined ? {} : { image: base.imageUrl }),
          ...(base.isActive === undefined ? {} : { isActive: base.isActive }),
        };

        const service =
          body.mode === 'create'
            ? await tx.service.create({
                data: {
                  workspaceId: user?.workspaceId,
                  code: group.groupCode,
                  name: base.name!,
                  type: base.type ?? 'OTHER',
                  price: base.price ?? 0,
                  ...serviceData,
                } as any,
              })
            : await tx.service.update({
                where: { id: group.service!.id },
                data: serviceData as any,
              });

        const existingVariants = new Map<string, any>(
          (group.service?.variants ?? [])
            .filter((variant: any) => variant.code)
            .map((variant: any) => [variant.code, variant]),
        );
        for (const row of group.rows.filter((item) => item.rowType === 'VARIANT')) {
          const variantData = {
            ...(row.name === undefined ? {} : { name: row.name }),
            ...(row.price === undefined ? {} : { price: row.price }),
            ...(row.costPrice === undefined ? {} : { costPrice: row.costPrice }),
            ...(row.durationMinutes === undefined ? {} : { durationMinutes: row.durationMinutes }),
            ...(row.isActive === undefined ? {} : { isActive: row.isActive }),
          };
          const existingVariant = existingVariants.get(row.code);
          if (existingVariant) {
            await tx.serviceVariant.update({
              where: { id: existingVariant.id },
              data: variantData as any,
            });
          } else {
            await tx.serviceVariant.create({
              data: {
                serviceId: service.id,
                code: row.code,
                name: row.name!,
                price: row.price ?? 0,
                ...variantData,
              } as any,
            });
          }
        }
      }
    });

    return {
      success: true,
      message: `Đã nhập ${validGroups.length} nhóm dịch vụ`,
      data: this.buildServiceImportPreview(body.mode, validGroups),
    };
  }

  private async analyzeServiceImport(
    body: ServiceImportRequest,
    user?: AccessUser,
  ): Promise<ServiceImportGroup[]> {
    const rows = (body.rows ?? []).map((row, index) => normalizeServiceExcelRow(row, index + 2));
    const groupsByCode = new Map<string, ServiceImportGroup>();
    for (const row of rows) {
      const group = groupsByCode.get(row.groupCode) ?? {
        groupCode: row.groupCode,
        rows: [],
        service: null,
        messages: [],
      };
      group.rows.push(row);
      groupsByCode.set(row.groupCode, group);
    }

    const services = await this.db.service.findMany({
      where: { ...workspaceScope(user), deletedAt: null },
      include: { variants: { where: { deletedAt: null } } },
    });
    const serviceByCode = new Map(
      services
        .filter((service: any) => service.code)
        .map((service: any) => [service.code.toUpperCase(), service]),
    );
    const variantByCode = new Map<string, any>();
    for (const service of services as any[]) {
      for (const variant of service.variants ?? []) {
        if (variant.code)
          variantByCode.set(variant.code.toUpperCase(), { ...variant, serviceId: service.id });
      }
    }

    for (const group of groupsByCode.values()) {
      if (!group.groupCode) group.messages.push('Thiếu Mã chính.');
      const baseRows = group.rows.filter((row) => row.rowType === 'SERVICE');
      if (baseRows.length !== 1)
        group.messages.push('Mỗi Mã chính phải có đúng một dòng dịch vụ gốc.');
      const base = baseRows[0];
      if (base && base.code !== group.groupCode)
        group.messages.push('Mã dịch vụ gốc phải trùng Mã chính.');
      if (body.mode === 'update') {
        group.service = serviceByCode.get(group.groupCode) ?? null;
        if (!group.service)
          group.messages.push(`Không tìm thấy dịch vụ có Mã chính ${group.groupCode}.`);
      } else if (serviceByCode.has(group.groupCode)) {
        group.messages.push(`Mã chính ${group.groupCode} đã tồn tại.`);
      }

      const seenCodes = new Set<string>();
      for (const row of group.rows) {
        if (!row.code) group.messages.push(`Dòng ${row.rowNumber}: thiếu mã dòng.`);
        if (row.code && seenCodes.has(row.code))
          group.messages.push(`Dòng ${row.rowNumber}: mã dòng bị trùng trong file.`);
        if (row.code) seenCodes.add(row.code);
        if (row.name === undefined && (body.mode === 'create' || row.rowType === 'VARIANT'))
          group.messages.push(`Dòng ${row.rowNumber}: thiếu tên.`);
        if (body.mode === 'create' && row.price === undefined)
          group.messages.push(`Dòng ${row.rowNumber}: thiếu giá bán.`);
        if (row.price !== undefined && row.price < 0)
          group.messages.push(`Dòng ${row.rowNumber}: giá bán không hợp lệ.`);
        if (row.vat !== undefined && row.vat < 0)
          group.messages.push(`Dòng ${row.rowNumber}: VAT không hợp lệ.`);

        const existingVariant = row.code ? variantByCode.get(row.code) : undefined;
        if (existingVariant && group.service && existingVariant.serviceId !== group.service.id) {
          group.messages.push(`Dòng ${row.rowNumber}: mã biến thể thuộc dịch vụ khác.`);
        }
        if (
          body.mode === 'create' &&
          row.code &&
          (serviceByCode.has(row.code) || variantByCode.has(row.code))
        ) {
          group.messages.push(`Dòng ${row.rowNumber}: mã dòng đã tồn tại.`);
        }
      }
    }

    return Array.from(groupsByCode.values());
  }

  private buildServiceImportPreview(
    mode: ServiceImportRequest['mode'],
    groups: ServiceImportGroup[],
  ): ServiceImportPreviewResult {
    const items = groups.flatMap((group) =>
      group.rows.map((row) => ({
        rowNumber: row.rowNumber,
        groupCode: group.groupCode,
        code: row.code,
        rowType: row.rowType,
        action: (group.messages.length === 0 ? mode : 'skip') as 'create' | 'update' | 'skip',
        messages: group.messages,
      })),
    );
    const validRows = items.filter((item) => item.action !== 'skip').length;
    const createCount = groups
      .filter((group) => group.messages.length === 0 && mode === 'create')
      .reduce((sum, group) => sum + group.rows.length, 0);
    const updateCount = groups
      .filter((group) => group.messages.length === 0 && mode === 'update')
      .reduce((sum, group) => sum + group.rows.length, 0);
    const skipCount = items.length - validRows;
    return {
      mode,
      canCommit: validRows > 0,
      summary: {
        totalRows: items.length,
        validRows,
        skippedRows: skipCount,
        errorCount: groups.reduce(
          (sum, group) => sum + (group.messages.length > 0 ? group.messages.length : 0),
          0,
        ),
        warningCount: 0,
        groupCount: groups.length,
        createCount,
        updateCount,
        skipCount,
      },
      items,
      groups: groups.map((group) => ({
        groupCode: group.groupCode,
        rowCount: group.rows.length,
        valid: group.messages.length === 0,
        action: group.messages.length === 0 ? mode : 'skip',
        messages: Array.from(new Set(group.messages)),
      })),
    };
  }

  async findServiceById(id: string, user?: AccessUser) {
    const service = await this.db.service.findFirst({
      where: { id, deletedAt: null, ...workspaceScope(user) },
      include: { variants: { where: { deletedAt: null } } },
    });
    if (!service) throw new NotFoundException('Không tìm thấy dịch vụ');
    return { success: true, data: service };
  }

  async createService(dto: CreateServiceDto, user?: AccessUser) {
    const { basePrice, price, ...serviceData } = dto;
    const service = await this.db.service.create({
      data: {
        ...serviceData,
        price: Number(price ?? basePrice ?? 0),
        durationMinutes: dto.durationMinutes ?? dto.duration ?? null,
        ...workspaceScope(user),
      } as any,
    });
    return { success: true, data: service };
  }

  async updateService(id: string, dto: UpdateServiceDto, user?: AccessUser) {
    await this.findServiceById(id, user);
    const { basePrice, price, ...serviceData } = dto;
    const updated = await this.db.service.update({
      where: { id },
      data: {
        ...serviceData,
        ...(price !== undefined || basePrice !== undefined
          ? { price: Number(price ?? basePrice) }
          : {}),
        ...(dto.durationMinutes !== undefined || dto.duration !== undefined
          ? { durationMinutes: dto.durationMinutes ?? dto.duration }
          : {}),
      } as any,
    });
    return { success: true, data: updated };
  }

  async removeService(id: string, user?: AccessUser) {
    await this.findServiceById(id, user);
    await this.db.service.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });
    return { success: true, message: 'Xóa dịch vụ thành công' };
  }

  async bulkRemoveServices(ids: unknown, user?: AccessUser) {
    const normalizedIds = normalizeBulkDeleteIds(ids);
    return runBulkDelete(normalizedIds, (id) => this.removeService(id, user));
  }

  async batchCreateServiceVariants(
    serviceId: string,
    variants: CreateVariantDto[],
    user?: AccessUser,
  ) {
    await this.findServiceById(serviceId, user);
    const created = await this.db.$transaction(
      variants.map((v) => this.db.serviceVariant.create({ data: { ...v, serviceId } as any })),
    );
    return { success: true, data: created };
  }

  async updateServiceVariant(vid: string, dto: Partial<CreateVariantDto>, user?: AccessUser) {
    const variant = await this.db.serviceVariant.findFirst({
      where: {
        id: vid,
        ...(user?.workspaceId ? { service: { workspaceId: user.workspaceId } } : {}),
      },
    });
    if (!variant) throw new NotFoundException('Không tìm thấy phiên bản dịch vụ');
    const updated = await this.db.serviceVariant.update({ where: { id: vid }, data: dto as any });
    return { success: true, data: updated };
  }

  async removeServiceVariant(vid: string, user?: AccessUser) {
    const variant = await this.db.serviceVariant.findFirst({
      where: {
        id: vid,
        ...(user?.workspaceId ? { service: { workspaceId: user.workspaceId } } : {}),
      },
    });
    if (!variant) throw new NotFoundException('Không tìm thấy phiên bản dịch vụ');
    await this.db.serviceVariant.delete({ where: { id: vid } });
    return { success: true, message: 'Xóa phiên bản dịch vụ thành công' };
  }

  // â”€â”€â”€ Dictionaries (Category, Brand, Unit, PriceBook) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  async findAllCategories(user?: AccessUser) {
    const data = await this.db.category.findMany({
      where: workspaceScope(user),
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, data };
  }

  async createCategory(dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    const name = `${dto?.name ?? ''}`.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của danh mục');
    if (!name) throw new BadRequestException('Tên danh mục là bắt buộc');

    const created = await this.db.category.create({
      data: {
        workspaceId,
        name,
        parentId: dto?.parentId ?? null,
        description: dto?.description ?? null,
        targetSpecies: dto?.targetSpecies ?? null,
        isActive: dto?.isActive ?? true,
      },
    });
    return { success: true, data: created };
  }

  async updateCategory(id: string, dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của danh mục');
    const existing = await this.db.category.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy danh mục');

    const name = dto?.name === undefined ? undefined : `${dto.name ?? ''}`.trim();
    if (name !== undefined && !name) throw new BadRequestException('Tên danh mục là bắt buộc');
    const updated = await this.db.category.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(dto?.parentId !== undefined ? { parentId: dto.parentId } : {}),
        ...(dto?.description !== undefined ? { description: dto.description } : {}),
        ...(dto?.targetSpecies !== undefined ? { targetSpecies: dto.targetSpecies } : {}),
        ...(dto?.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    return { success: true, data: updated };
  }

  async removeCategory(id: string, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của danh mục');
    const existing = await this.db.category.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy danh mục');
    await this.db.category.delete({ where: { id } });
    return { success: true, message: 'Xóa danh mục thành công' };
  }

  async findAllBrands(user?: AccessUser) {
    const data = await this.db.brand.findMany({
      where: workspaceScope(user),
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, data };
  }

  async createBrand(dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    const name = `${dto?.name ?? ''}`.trim();
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của thương hiệu');
    if (!name) throw new BadRequestException('Tên thương hiệu là bắt buộc');

    const findExisting = () =>
      this.db.brand.findFirst({
        where: {
          workspaceId,
          name: { equals: name, mode: 'insensitive' },
        },
      });
    const existing = await findExisting();
    if (existing) return { success: true, data: existing };

    try {
      const created = await this.db.brand.create({
        data: {
          workspaceId,
          name,
          description: dto?.description ?? null,
          isActive: dto?.isActive ?? true,
        },
      });
      return { success: true, data: created };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const conflicting = await findExisting();
        if (conflicting) return { success: true, data: conflicting };
      }
      throw error;
    }
  }

  async updateBrand(id: string, dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của thương hiệu');
    const existing = await this.db.brand.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy thương hiệu');

    const name = dto?.name === undefined ? undefined : `${dto.name ?? ''}`.trim();
    if (name !== undefined && !name) throw new BadRequestException('Tên thương hiệu là bắt buộc');
    const updated = await this.db.brand.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(dto?.description !== undefined ? { description: dto.description } : {}),
        ...(dto?.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    return { success: true, data: updated };
  }

  async removeBrand(id: string, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của thương hiệu');
    const existing = await this.db.brand.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy thương hiệu');
    await this.db.brand.delete({ where: { id } });
    return { success: true, message: 'Xóa nhãn hiệu thành công' };
  }

  async findAllUnits(user?: AccessUser) {
    const data = await this.db.unit.findMany({
      where: workspaceScope(user),
      orderBy: { createdAt: 'desc' },
    });
    return { success: true, data };
  }

  async createUnit(dto: any, user?: AccessUser) {
    const name = `${dto?.name ?? ''}`.trim();
    const workspaceId = user?.workspaceId?.trim();

    if (!name) throw new BadRequestException('Tên đơn vị tính là bắt buộc');
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của đơn vị tính');

    const findExisting = () =>
      this.db.unit.findFirst({
        where: {
          workspaceId,
          name: { equals: name, mode: 'insensitive' },
        },
      });

    const existing = await findExisting();
    if (existing) return { success: true, data: existing };

    try {
      const created = await this.db.unit.create({
        data: {
          workspaceId,
          name,
          description: dto?.description ?? null,
          isActive: dto?.isActive ?? true,
        },
      });
      return { success: true, data: created };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const conflicting = await findExisting();
        if (conflicting) return { success: true, data: conflicting };
      }
      throw error;
    }
  }

  async updateUnit(id: string, dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của đơn vị tính');
    const existing = await this.db.unit.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn vị tính');

    const name = dto?.name === undefined ? undefined : `${dto.name ?? ''}`.trim();
    if (name !== undefined && !name) throw new BadRequestException('Tên đơn vị tính là bắt buộc');
    const updated = await this.db.unit.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(dto?.description !== undefined ? { description: dto.description } : {}),
        ...(dto?.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    return { success: true, data: updated };
  }

  async removeUnit(id: string, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId)
      throw new BadRequestException('Không xác định được workspace của đơn vị tính');
    const existing = await this.db.unit.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy đơn vị tính');
    await this.db.unit.delete({ where: { id } });
    return { success: true, message: 'Xóa đơn vị tính thành công' };
  }

  async findAllPriceBooks(user?: AccessUser) {
    const data = await this.db.priceBook.findMany({
      where: workspaceScope(user),
      orderBy: { sortOrder: 'asc' },
    });
    return { success: true, data };
  }

  async createPriceBook(dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    const name = `${dto?.name ?? ''}`.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của bảng giá');
    if (!name) throw new BadRequestException('Tên bảng giá là bắt buộc');

    const created = await this.db.priceBook.create({
      data: {
        workspaceId,
        name,
        channel: `${dto?.channel ?? 'GENERAL'}`.trim() || 'GENERAL',
        branchIds: dto?.branchIds ?? null,
        isDefault: dto?.isDefault ?? false,
        isActive: dto?.isActive ?? true,
        sortOrder: Number.isFinite(Number(dto?.sortOrder)) ? Number(dto.sortOrder) : 0,
      },
    });
    return { success: true, data: created };
  }

  async updatePriceBook(id: string, dto: any, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của bảng giá');
    const existing = await this.db.priceBook.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy bảng giá');

    const name = dto?.name === undefined ? undefined : `${dto.name ?? ''}`.trim();
    if (name !== undefined && !name) throw new BadRequestException('Tên bảng giá là bắt buộc');
    const updated = await this.db.priceBook.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(dto?.channel !== undefined ? { channel: dto.channel } : {}),
        ...(dto?.branchIds !== undefined ? { branchIds: dto.branchIds } : {}),
        ...(dto?.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        ...(dto?.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto?.sortOrder !== undefined && Number.isFinite(Number(dto.sortOrder))
          ? { sortOrder: Number(dto.sortOrder) }
          : {}),
      },
    });
    return { success: true, data: updated };
  }

  async removePriceBook(id: string, user?: AccessUser) {
    const workspaceId = user?.workspaceId?.trim();
    if (!workspaceId) throw new BadRequestException('Không xác định được workspace của bảng giá');
    const existing = await this.db.priceBook.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException('Không tìm thấy bảng giá');
    await this.db.priceBook.delete({ where: { id } });
    return { success: true, message: 'Xóa bảng giá thành công' };
  }
}
