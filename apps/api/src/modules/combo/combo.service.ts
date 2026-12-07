import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ComboPriceMode, ComboVersionStatus, Prisma } from '@petshop/database';
import type { ActorContext } from '@petshop/shared';
import { getScopedBranchIds } from '../../common/utils/branch-scope.util.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  buildComboStockLookupPlan,
  calculateFixedComboAvailabilityByBranch,
  resolveComboComponentStock,
  type ComboBranchAvailabilityInput,
} from './combo-availability.js';
import {
  type ComboComponentDto,
  CreateComboDto,
  CreateComboVersionDto,
  FindComboSalesHistoryDto,
  FindCombosDto,
  UpdateComboDto,
} from './combo.dto.js';
import type {
  ComboComponentExcelRow,
  ComboExcelRow,
  ComboExportRequest,
  ComboImportPreviewResult,
  ComboImportRequest,
} from './combo-excel.js';

const comboVersionInclude = {
  components: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      product: { select: { id: true, name: true, price: true } },
      productVariant: {
        select: {
          id: true,
          name: true,
          sku: true,
          unitLabel: true,
          price: true,
          priceBookPrices: true,
        },
      },
    },
  },
} as const;

type ComboActor = Pick<
  ActorContext,
  'userId' | 'workspaceId' | 'workspaceRole' | 'permissions' | 'branchId' | 'allowedBranchIds'
>;

function normalizeCode(value: string) {
  return value.trim().toUpperCase();
}

function normalizeText(value?: string | null) {
  const normalized = value?.trim();
  return normalized || null;
}

type NormalizedComboExcelRow = {
  rowNumber: number;
  groupCode: string;
  name?: string;
  description?: string;
  categoryId?: string;
  isActive?: boolean;
  imageUrl?: string;
  version: number;
  basePrice?: number;
  vat?: number;
  priceMode: ComboPriceMode;
  priceBookPrices?: string;
};

type ResolvedComboComponent = {
  rowNumber: number;
  groupCode: string;
  version: number;
  componentSku: string;
  quantity: number;
  sortOrder: number;
  productId: string;
  productVariantId?: string;
};

type ComboImportGroup = {
  groupCode: string;
  rows: NormalizedComboExcelRow[];
  components: ResolvedComboComponent[];
  combo: any | null;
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

function normalizeComboRow(row: ComboExcelRow, rowNumber: number): NormalizedComboExcelRow {
  const rawMode = normalizeExcelText(row.priceMode)?.toUpperCase();
  return {
    rowNumber,
    groupCode: normalizeExcelText(row.groupCode)?.toUpperCase() ?? '',
    name: normalizeExcelText(row.name),
    description: normalizeExcelText(row.description),
    categoryId: normalizeExcelText(row.categoryId),
    isActive: normalizeExcelBoolean(row.isActive),
    imageUrl: normalizeExcelText(row.imageUrl),
    version: Math.max(1, Math.trunc(normalizeExcelNumber(row.version) ?? 1)),
    basePrice: normalizeExcelNumber(row.basePrice),
    vat: normalizeExcelNumber(row.vat),
    priceMode:
      rawMode === ComboPriceMode.FIXED_PLUS_ADJUSTMENT
        ? ComboPriceMode.FIXED_PLUS_ADJUSTMENT
        : ComboPriceMode.FIXED,
    priceBookPrices: normalizeExcelText(row.priceBookPrices),
  };
}

function normalizeComboComponent(row: ComboComponentExcelRow, rowNumber: number) {
  return {
    rowNumber,
    groupCode: normalizeExcelText(row.groupCode)?.toUpperCase() ?? '',
    version: Math.max(1, Math.trunc(normalizeExcelNumber(row.version) ?? 1)),
    componentSku: normalizeExcelText(row.componentSku)?.toUpperCase() ?? '',
    quantity: Math.trunc(normalizeExcelNumber(row.quantity) ?? 0),
    sortOrder: Math.max(0, Math.trunc(normalizeExcelNumber(row.sortOrder) ?? 0)),
  };
}

function branchScopeActor(actor: ComboActor) {
  return {
    userId: actor.userId,
    role: actor.workspaceRole,
    permissions: actor.permissions,
    branchId: actor.branchId,
    authorizedBranchIds: actor.allowedBranchIds,
    workspaceId: actor.workspaceId,
  };
}

@Injectable()
export class ComboService {
  constructor(private readonly db: DatabaseService) {}

  async findAll(actor: ComboActor, query: FindCombosDto) {
    const search = query.q?.trim();
    const combos = await this.db.combo.findMany({
      where: {
        workspaceId: actor.workspaceId,
        ...(query.includeInactive ? {} : { isActive: true }),
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: 'insensitive' } },
                { name: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: {
        versions: {
          where: { status: ComboVersionStatus.PUBLISHED },
          orderBy: { version: 'desc' },
          take: 1,
          include: comboVersionInclude,
        },
      },
    });

    return { items: combos, total: combos.length };
  }

  async exportExcel(actor: ComboActor, body: ComboExportRequest = {}) {
    const includeInactive = body.includeInactive === true;
    const combos = await this.db.combo.findMany({
      where: {
        workspaceId: actor.workspaceId,
        deletedAt: null,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
      include: {
        versions: {
          where: { status: ComboVersionStatus.PUBLISHED },
          orderBy: { version: 'desc' },
          take: 1,
          include: comboVersionInclude,
        },
      },
    });

    const rows: Record<string, unknown>[] = [];
    const components: Record<string, unknown>[] = [];
    for (const combo of combos) {
      const version = combo.versions[0];
      rows.push({
        itemType: 'COMBO',
        groupCode: combo.code,
        name: combo.name,
        description: combo.description,
        categoryId: combo.categoryId,
        isActive: combo.isActive,
        imageUrl: combo.image,
        version: version?.version ?? 1,
        basePrice: version?.basePrice ?? 0,
        vat: version?.vat ?? 0,
        priceMode: version?.priceMode ?? ComboPriceMode.FIXED,
        priceBookPrices: version?.priceBookPrices,
      });
      for (const component of version?.components ?? []) {
        components.push({
          groupCode: combo.code,
          version: version?.version ?? 1,
          componentSku: component.productVariant?.sku ?? '',
          quantity: component.quantity,
          sortOrder: component.sortOrder,
        });
      }
    }

    return {
      success: true,
      data: {
        rows,
        components,
        summary: {
          comboCount: combos.length,
          rowCount: rows.length,
          componentCount: components.length,
          includeInactive,
        },
      },
    };
  }

  async previewExcelImport(actor: ComboActor, body: ComboImportRequest) {
    const groups = await this.analyzeExcelImport(actor, body);
    return { success: true, data: this.buildExcelImportPreview(body.mode, groups) };
  }

  async commitExcelImport(actor: ComboActor, body: ComboImportRequest) {
    const groups = await this.analyzeExcelImport(actor, body);
    const validGroups = groups.filter((group) => group.messages.length === 0);
    if (validGroups.length === 0) throw new BadRequestException('Không có Combo hợp lệ để nhập');

    await this.db.$transaction(async (tx) => {
      for (const group of validGroups) {
        const row = group.rows[0]!;
        const currentVersion = group.combo?.versions?.[0];
        const comboData = {
          ...(row.name === undefined ? {} : { name: row.name }),
          ...(row.description === undefined ? {} : { description: row.description }),
          ...(row.categoryId === undefined ? {} : { categoryId: row.categoryId }),
          ...(row.isActive === undefined ? {} : { isActive: row.isActive }),
          ...(row.imageUrl === undefined ? {} : { image: row.imageUrl }),
        };
        const combo =
          body.mode === 'create'
            ? await tx.combo.create({
                data: {
                  workspaceId: actor.workspaceId,
                  code: group.groupCode,
                  name: row.name!,
                  ...comboData,
                } as any,
              })
            : await tx.combo.update({ where: { id: group.combo!.id }, data: comboData as any });

        const latest = await tx.comboVersion.findFirst({
          where: { comboId: combo.id },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;
        await tx.comboVersion.updateMany({
          where: { comboId: combo.id, status: ComboVersionStatus.PUBLISHED },
          data: { status: ComboVersionStatus.ARCHIVED },
        });
        await tx.comboVersion.create({
          data: {
            comboId: combo.id,
            version: nextVersion,
            status: ComboVersionStatus.PUBLISHED,
            priceMode: row.priceMode,
            basePrice: row.basePrice ?? currentVersion?.basePrice ?? 0,
            priceBookPrices: row.priceBookPrices ?? currentVersion?.priceBookPrices ?? null,
            vat: row.vat ?? currentVersion?.vat ?? 0,
            publishedAt: new Date(),
            publishedBy: actor.userId,
            components: {
              create: group.components.map((component) => ({
                productId: component.productId,
                productVariantId: component.productVariantId ?? null,
                quantity: component.quantity,
                sortOrder: component.sortOrder,
              })),
            },
          },
        });
      }
    });

    return {
      success: true,
      message: `Đã nhập ${validGroups.length} Combo`,
      data: this.buildExcelImportPreview(body.mode, validGroups),
    };
  }

  private async analyzeExcelImport(
    actor: ComboActor,
    body: ComboImportRequest,
  ): Promise<ComboImportGroup[]> {
    const rows = (body.rows ?? []).map((row, index) => normalizeComboRow(row, index + 2));
    const groupsByCode = new Map<string, ComboImportGroup>();
    for (const row of rows) {
      const group = groupsByCode.get(row.groupCode) ?? {
        groupCode: row.groupCode,
        rows: [],
        components: [],
        combo: null,
        messages: [],
      };
      group.rows.push(row);
      groupsByCode.set(row.groupCode, group);
    }
    for (const [index, rawComponent] of (body.components ?? []).entries()) {
      const component = normalizeComboComponent(rawComponent, index + 2);
      const group = groupsByCode.get(component.groupCode) ?? {
        groupCode: component.groupCode,
        rows: [],
        components: [],
        combo: null,
        messages: [],
      };
      group.components.push(component as ResolvedComboComponent);
      groupsByCode.set(component.groupCode, group);
    }

    const [combos, products] = await Promise.all([
      this.db.combo.findMany({
        where: { workspaceId: actor.workspaceId, deletedAt: null },
        include: {
          versions: {
            where: { status: ComboVersionStatus.PUBLISHED },
            orderBy: { version: 'desc' },
            take: 1,
          },
        },
      }),
      this.db.product.findMany({
        where: { workspaceId: actor.workspaceId, isActive: true, deletedAt: null },
        select: {
          id: true,
          variants: {
            where: { isActive: true, deletedAt: null },
            select: { id: true, sku: true, productId: true },
          },
        },
      }),
    ]);
    const comboByCode = new Map(combos.map((combo: any) => [combo.code.toUpperCase(), combo]));
    const variantBySku = new Map<string, any>();
    for (const product of products as any[]) {
      for (const variant of product.variants ?? []) {
        if (variant.sku)
          variantBySku.set(variant.sku.toUpperCase(), { ...variant, productId: product.id });
      }
    }

    for (const group of groupsByCode.values()) {
      if (!group.groupCode) group.messages.push('Thiếu Mã chính.');
      if (group.rows.length !== 1) group.messages.push('Mỗi Mã chính phải có đúng một dòng Combo.');
      const row = group.rows[0];
      if (body.mode === 'create') {
        if (comboByCode.has(group.groupCode))
          group.messages.push(`Mã chính ${group.groupCode} đã tồn tại.`);
        if (!row?.name) group.messages.push('Thiếu tên Combo.');
        if (row?.basePrice === undefined) group.messages.push('Thiếu giá bán Combo.');
      } else {
        group.combo = comboByCode.get(group.groupCode) ?? null;
        if (!group.combo)
          group.messages.push(`Không tìm thấy Combo có Mã chính ${group.groupCode}.`);
      }
      if (row?.basePrice !== undefined && row.basePrice < 0)
        group.messages.push('Giá bán Combo không hợp lệ.');
      if (row?.vat !== undefined && row.vat < 0) group.messages.push('VAT không hợp lệ.');
      if (group.components.length === 0)
        group.messages.push('Combo phải có ít nhất một thành phần.');

      let totalQuantity = 0;
      for (const component of group.components) {
        if (!component.componentSku)
          group.messages.push(`Dòng thành phần ${component.rowNumber}: thiếu SKU thành phần.`);
        if (!Number.isInteger(component.quantity) || component.quantity < 1)
          group.messages.push(
            `Dòng thành phần ${component.rowNumber}: số lượng phải là số nguyên dương.`,
          );
        totalQuantity += component.quantity;
        const variant = component.componentSku
          ? variantBySku.get(component.componentSku)
          : undefined;
        if (!variant) {
          group.messages.push(
            `Dòng thành phần ${component.rowNumber}: không tìm thấy SKU ${component.componentSku}.`,
          );
          continue;
        }
        if (variant && !component.componentSku) {
          group.messages.push(
            `Dòng thành phần ${component.rowNumber}: sản phẩm có biến thể, hãy dùng SKU biến thể.`,
          );
          continue;
        }
        component.productId = variant.productId;
        component.productVariantId = variant.id;
      }
      if (totalQuantity < 2)
        group.messages.push('Tổng số lượng thành phần của Combo phải tối thiểu là 2.');
    }

    return Array.from(groupsByCode.values());
  }

  private buildExcelImportPreview(
    mode: ComboImportRequest['mode'],
    groups: ComboImportGroup[],
  ): ComboImportPreviewResult {
    const items = groups.map((group) => ({
      rowNumber: group.rows[0]?.rowNumber ?? group.components[0]?.rowNumber ?? 0,
      groupCode: group.groupCode,
      version: group.rows[0]?.version ?? group.components[0]?.version ?? 1,
      action: (group.messages.length === 0 ? mode : 'skip') as 'create' | 'update' | 'skip',
      messages: group.messages,
    }));
    const validRows = items.filter((item) => item.action !== 'skip').length;
    const componentCount = groups.reduce((sum, group) => sum + group.components.length, 0);
    return {
      mode,
      canCommit: validRows > 0,
      summary: {
        totalRows: items.length,
        validRows,
        skippedRows: items.length - validRows,
        errorCount: groups.reduce((sum, group) => sum + group.messages.length, 0),
        warningCount: 0,
        groupCount: groups.length,
        componentCount,
        createCount: mode === 'create' ? validRows : 0,
        updateCount: mode === 'update' ? validRows : 0,
        skipCount: items.length - validRows,
      },
      items,
      groups: groups.map((group) => ({
        groupCode: group.groupCode,
        rowCount: group.rows.length,
        componentCount: group.components.length,
        valid: group.messages.length === 0,
        action: group.messages.length === 0 ? mode : 'skip',
        messages: Array.from(new Set(group.messages)),
      })),
    };
  }

  async findOne(actor: ComboActor, id: string) {
    const combo = await this.db.combo.findFirst({
      where: { id, workspaceId: actor.workspaceId },
      include: {
        versions: {
          where: { status: { in: [ComboVersionStatus.PUBLISHED, ComboVersionStatus.ARCHIVED] } },
          orderBy: { version: 'desc' },
          include: comboVersionInclude,
        },
      },
    });

    if (!combo) throw new NotFoundException('Combo không tồn tại trong workspace hiện tại');
    return combo;
  }

  async salesHistory(actor: ComboActor, comboId: string, query: FindComboSalesHistoryDto) {
    await this.requireCombo(actor, comboId);

    const page = query.page || 1;
    const limit = query.limit || 20;
    const branchIds = getScopedBranchIds(branchScopeActor(actor));
    const where = {
      comboId,
      ...(branchIds ? { order: { branchId: { in: branchIds } } } : {}),
    };

    const [items, total] = await Promise.all([
      this.db.orderItem.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          orderId: true,
          comboVersionId: true,
          description: true,
          quantity: true,
          unitPrice: true,
          discountItem: true,
          subtotal: true,
          createdAt: true,
          order: {
            select: {
              id: true,
              orderNumber: true,
              customerName: true,
              status: true,
              paymentStatus: true,
              createdAt: true,
              branch: { select: { id: true, name: true, code: true } },
              staff: { select: { id: true, fullName: true } },
            },
          },
        },
      }),
      this.db.orderItem.count({ where }),
    ]);

    return {
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async create(actor: ComboActor, dto: CreateComboDto) {
    try {
      return await this.db.combo.create({
        data: {
          workspaceId: actor.workspaceId,
          code: normalizeCode(dto.code),
          name: dto.name.trim(),
          description: normalizeText(dto.description),
          image: normalizeText(dto.image),
          categoryId: normalizeText(dto.categoryId),
          isActive: dto.isActive ?? true,
        },
      });
    } catch (error) {
      this.rethrowConflict(error, 'Mã Combo đã tồn tại trong workspace');
      throw error;
    }
  }

  async update(actor: ComboActor, id: string, dto: UpdateComboDto) {
    await this.requireCombo(actor, id);

    try {
      return await this.db.combo.update({
        where: { id },
        data: {
          ...(dto.code === undefined ? {} : { code: normalizeCode(dto.code) }),
          ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
          ...(dto.description === undefined ? {} : { description: normalizeText(dto.description) }),
          ...(dto.image === undefined ? {} : { image: normalizeText(dto.image) }),
          ...(dto.categoryId === undefined ? {} : { categoryId: normalizeText(dto.categoryId) }),
          ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        },
      });
    } catch (error) {
      this.rethrowConflict(error, 'Mã Combo đã tồn tại trong workspace');
      throw error;
    }
  }

  async archive(actor: ComboActor, id: string) {
    await this.requireCombo(actor, id);
    try {
      return await this.db.combo.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('Không thể xóa Combo đã phát sinh đơn hàng hoặc lịch sử bán');
      }
      throw error;
    }
  }

  async createVersion(actor: ComboActor, comboId: string, dto: CreateComboVersionDto) {
    await this.requireCombo(actor, comboId);
    await this.validateReferences(actor, dto.components);
    if (dto.components.length === 0) {
      throw new BadRequestException('Combo phải có ít nhất một sản phẩm');
    }
    const totalComponentQuantity = dto.components.reduce(
      (total, component) => total + component.quantity,
      0,
    );
    if (totalComponentQuantity < 2) {
      throw new BadRequestException('Combo phải có tổng số lượng thành phần tối thiểu là 2');
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const latest = await tx.comboVersion.findFirst({
          where: { comboId },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const nextVersion = (latest?.version ?? 0) + 1;

        await tx.comboVersion.updateMany({
          where: { comboId, status: ComboVersionStatus.PUBLISHED },
          data: { status: ComboVersionStatus.ARCHIVED },
        });

        return tx.comboVersion.create({
          data: {
            comboId,
            version: nextVersion,
            status: ComboVersionStatus.PUBLISHED,
            priceMode: dto.priceMode,
            basePrice: dto.basePrice,
            priceBookPrices: dto.priceBookPrices ?? null,
            vat: dto.vat,
            publishedAt: new Date(),
            publishedBy: actor.userId,
            components: {
              create: dto.components.map((component) => ({
                productId: component.productId,
                productVariantId: component.productVariantId ?? null,
                quantity: component.quantity,
                sortOrder: component.sortOrder,
              })),
            },
          },
          include: comboVersionInclude,
        });
      });
    } catch (error) {
      this.rethrowConflict(error, 'Combo đang được cập nhật bởi yêu cầu khác');
      throw error;
    }
  }

  async availability(actor: ComboActor, comboId: string, branchId?: string) {
    const combo = await this.db.combo.findFirst({
      where: { id: comboId, workspaceId: actor.workspaceId, isActive: true, deletedAt: null },
      include: {
        versions: {
          where: { status: ComboVersionStatus.PUBLISHED },
          orderBy: { version: 'desc' },
          take: 1,
          include: comboVersionInclude,
        },
      },
    });
    if (!combo) throw new NotFoundException('Combo đang bán không tồn tại');

    const version = combo.versions[0];
    if (!version) {
      return {
        comboId,
        versionId: null,
        onHandCombos: 0,
        availableCombos: 0,
        limitingComponent: null,
        components: [],
        branches: [],
        reason: 'NO_PUBLISHED_VERSION',
      };
    }

    const scope = getScopedBranchIds(branchScopeActor(actor), branchId);
    const branches = await this.db.branch.findMany({
      where: {
        workspaceId: actor.workspaceId,
        isActive: true,
        ...(scope ? { id: { in: scope } } : {}),
      },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    });
    const productIds = [...new Set(version.components.map((component) => component.productId))];
    const products =
      productIds.length === 0
        ? []
        : await this.db.product.findMany({
            where: { workspaceId: actor.workspaceId, id: { in: productIds } },
            select: {
              id: true,
              variants: {
                where: { isActive: true, deletedAt: null },
                select: { id: true, conversions: true },
              },
            },
          });
    const stockLookup = buildComboStockLookupPlan(version.components, products);
    const stockKeys = stockLookup.keys;
    const stockRows =
      stockKeys.length === 0
        ? []
        : await this.db.branchStock.findMany({
            where: {
              ...(scope ? { branchId: { in: scope } } : {}),
              OR: stockKeys,
            },
            select: {
              branchId: true,
              productId: true,
              productVariantId: true,
              stock: true,
              reservedStock: true,
            },
          });

    const stockByKey = new Map<string, { stock: number; reservedStock: number }>();
    for (const row of stockRows) {
      const key = `${row.branchId}:${row.productId ?? ''}:${row.productVariantId ?? ''}`;
      const current = stockByKey.get(key) ?? { stock: 0, reservedStock: 0 };
      current.stock += row.stock;
      current.reservedStock += row.reservedStock;
      stockByKey.set(key, current);
    }

    const branchInputs: ComboBranchAvailabilityInput[] = branches.map((branch) => ({
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
      components: version.components.map((component) => {
        const stock = resolveComboComponentStock(
          stockByKey,
          branch.id,
          component,
          stockLookup.mergeBaseStockComponentIds.has(component.id),
        );
        return {
          key: component.id,
          name: component.productVariant?.name ?? component.product.name,
          quantityPerCombo: component.quantity,
          stock: stock.stock,
          reservedStock: stock.reservedStock,
        };
      }),
    }));
    const fixedAvailability = calculateFixedComboAvailabilityByBranch(branchInputs);

    return {
      comboId: combo.id,
      versionId: version.id,
      version: version.version,
      price: version.basePrice,
      priceBookPrices: version.priceBookPrices,
      onHandCombos: fixedAvailability.onHandCombos,
      availableCombos: fixedAvailability.availableCombos,
      limitingComponent: fixedAvailability.limitingComponent,
      components: fixedAvailability.components,
      branches: fixedAvailability.branches,
    };
  }

  private async requireCombo(actor: ComboActor, id: string) {
    const combo = await this.db.combo.findFirst({ where: { id, workspaceId: actor.workspaceId } });
    if (!combo) throw new NotFoundException('Combo không tồn tại trong workspace hiện tại');
    return combo;
  }

  private async validateReferences(actor: ComboActor, components: readonly ComboComponentDto[]) {
    const entries = components.map((item) => ({
      productId: item.productId,
      productVariantId: item.productVariantId,
    }));
    const productIds = [...new Set(entries.map((entry) => entry.productId))];
    const variantIds = [
      ...new Set(
        entries.map((entry) => entry.productVariantId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const [products, variants] = await Promise.all([
      this.db.product.findMany({
        where: { workspaceId: actor.workspaceId, id: { in: productIds } },
        select: {
          id: true,
          variants: {
            where: { isActive: true, deletedAt: null },
            select: { id: true },
          },
        },
      }),
      this.db.productVariant.findMany({
        where: { id: { in: variantIds }, isActive: true, deletedAt: null },
        select: { id: true, productId: true },
      }),
    ]);

    if (products.length !== productIds.length)
      throw new BadRequestException('Một hoặc nhiều sản phẩm không thuộc workspace hiện tại');
    const productSet = new Set(products.map((product) => product.id));
    const productsById = new Map(products.map((product) => [product.id, product]));
    const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
    for (const entry of entries) {
      if (!productSet.has(entry.productId))
        throw new BadRequestException('Sản phẩm trong Combo không hợp lệ');
      const product = productsById.get(entry.productId);
      if (product && (product.variants?.length ?? 0) > 0 && !entry.productVariantId) {
        throw new BadRequestException('Sản phẩm có biến thể phải chọn phiên bản cuối trong Combo');
      }
      if (entry.productVariantId) {
        const variant = variantsById.get(entry.productVariantId);
        if (!variant || variant.productId !== entry.productId) {
          throw new BadRequestException('Phiên bản sản phẩm không thuộc sản phẩm đã chọn');
        }
      }
    }
  }

  private rethrowConflict(error: unknown, message: string): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException(message);
    }
  }
}
