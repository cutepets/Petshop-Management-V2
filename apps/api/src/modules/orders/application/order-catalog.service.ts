import { Injectable } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';
import { getScopedBranchIds } from '../../../common/utils/branch-scope.util.js';
import {
  buildComboStockLookupPlan,
  calculateFixedComboAvailabilityByBranch,
  resolveComboComponentStock,
  type ComboBranchAvailabilityInput,
} from '../../combo/combo-availability.js';

type SalesMetrics = ReturnType<OrderCatalogService['createEmptySalesMetrics']>;
type AccessUser = Pick<
  JwtPayload,
  'workspaceId' | 'role' | 'permissions' | 'branchId' | 'authorizedBranchIds'
>;

@Injectable()
export class OrderCatalogService {
  constructor(private readonly prisma: DatabaseService) {}

  private createEmptySalesMetrics() {
    return {
      totalQuantitySold: 0,
      totalRevenue: 0,
      weekQuantitySold: 0,
      weekRevenue: 0,
      monthQuantitySold: 0,
      monthRevenue: 0,
      yearQuantitySold: 0,
      yearRevenue: 0,
    };
  }

  private async loadProductSalesMetrics(productIds: string[]) {
    const uniqueProductIds = [...new Set(productIds.filter(Boolean))];
    if (uniqueProductIds.length === 0) {
      return {
        byProductId: new Map<string, SalesMetrics>(),
        byVariantId: new Map<string, SalesMetrics>(),
      };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const whereBase = { productId: { in: uniqueProductIds } };

    const [totalRows, weekRows, monthRows, yearRows] = await Promise.all([
      this.prisma.productSalesDaily.groupBy({
        by: ['productId', 'productVariantId'],
        where: whereBase,
        _sum: { quantitySold: true, revenue: true },
      }),
      this.prisma.productSalesDaily.groupBy({
        by: ['productId', 'productVariantId'],
        where: {
          ...whereBase,
          date: { gte: startOfWeek },
        },
        _sum: { quantitySold: true, revenue: true },
      }),
      this.prisma.productSalesDaily.groupBy({
        by: ['productId', 'productVariantId'],
        where: {
          ...whereBase,
          date: { gte: startOfMonth },
        },
        _sum: { quantitySold: true, revenue: true },
      }),
      this.prisma.productSalesDaily.groupBy({
        by: ['productId', 'productVariantId'],
        where: {
          ...whereBase,
          date: { gte: startOfYear },
        },
        _sum: { quantitySold: true, revenue: true },
      }),
    ]);

    const byProductId = new Map<string, SalesMetrics>();
    const byVariantId = new Map<string, SalesMetrics>();

    const mergeRows = (
      rows: Array<{
        productId: string | null;
        productVariantId: string | null;
        _sum: { quantitySold: number | null; revenue: number | null };
      }>,
      quantityKey:
        | 'totalQuantitySold'
        | 'weekQuantitySold'
        | 'monthQuantitySold'
        | 'yearQuantitySold',
      revenueKey: 'totalRevenue' | 'weekRevenue' | 'monthRevenue' | 'yearRevenue',
    ) => {
      for (const row of rows) {
        if (!row.productId) continue;

        const productMetrics = byProductId.get(row.productId) ?? this.createEmptySalesMetrics();
        productMetrics[quantityKey] += row._sum.quantitySold ?? 0;
        productMetrics[revenueKey] += row._sum.revenue ?? 0;
        byProductId.set(row.productId, productMetrics);

        if (!row.productVariantId) continue;

        const variantMetrics =
          byVariantId.get(row.productVariantId) ?? this.createEmptySalesMetrics();
        variantMetrics[quantityKey] += row._sum.quantitySold ?? 0;
        variantMetrics[revenueKey] += row._sum.revenue ?? 0;
        byVariantId.set(row.productVariantId, variantMetrics);
      }
    };

    mergeRows(totalRows as any, 'totalQuantitySold', 'totalRevenue');
    mergeRows(weekRows as any, 'weekQuantitySold', 'weekRevenue');
    mergeRows(monthRows as any, 'monthQuantitySold', 'monthRevenue');
    mergeRows(yearRows as any, 'yearQuantitySold', 'yearRevenue');

    return { byProductId, byVariantId };
  }

  async getProducts(user?: AccessUser) {
    const products = await this.prisma.product.findMany({
      where: {
        ...(user?.workspaceId ? { workspaceId: user.workspaceId } : {}),
        isActive: true,
        deletedAt: null,
      },
      include: {
        variants: {
          where: { isActive: true, deletedAt: null },
          include: {
            branchStocks: { include: { branch: { select: { name: true } } } },
          },
        },
        branchStocks: { include: { branch: { select: { name: true } } } },
      },
      orderBy: { name: 'asc' },
    });

    const { byProductId, byVariantId } = await this.loadProductSalesMetrics(
      products.map((product) => product.id),
    );

    return products.map((product) => {
      const productMetrics = byProductId.get(product.id) ?? this.createEmptySalesMetrics();

      return {
        ...product,
        soldCount: productMetrics.totalQuantitySold,
        salesMetrics: productMetrics,
        variants: product.variants.map((variant) => {
          const variantMetrics = byVariantId.get(variant.id) ?? this.createEmptySalesMetrics();

          return {
            ...variant,
            soldCount: variantMetrics.totalQuantitySold,
            salesMetrics: variantMetrics,
          };
        }),
      };
    });
  }

  async getServices(user?: AccessUser) {
    return this.prisma.service.findMany({
      where: {
        ...(user?.workspaceId ? { workspaceId: user.workspaceId } : {}),
        isActive: true,
        deletedAt: null,
      },
      include: { variants: { where: { isActive: true, deletedAt: null } } },
      orderBy: { name: 'asc' },
    });
  }

  async getCombos(user?: AccessUser) {
    const combos = await this.prisma.combo.findMany({
      where: {
        ...(user?.workspaceId ? { workspaceId: user.workspaceId } : {}),
        isActive: true,
        deletedAt: null,
      },
      include: {
        versions: {
          where: { status: 'PUBLISHED' },
          orderBy: { version: 'desc' },
          take: 1,
          include: {
            components: {
              orderBy: { sortOrder: 'asc' },
              include: {
                product: { select: { id: true, name: true, costPrice: true } },
                productVariant: {
                  select: {
                    id: true,
                    name: true,
                    sku: true,
                    unit: true,
                    unitLabel: true,
                    costPrice: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const components = combos.flatMap((combo) => {
      const version = combo.versions[0];
      return (
        version?.components.map((component) => ({
          id: component.id,
          productId: component.productId,
          productVariantId: component.productVariantId,
        })) ?? []
      );
    });
    const productIds = [...new Set(components.map((component) => component.productId))];
    const products =
      productIds.length === 0
        ? []
        : ((await this.prisma.product.findMany({
            where: {
              ...(user?.workspaceId ? { workspaceId: user.workspaceId } : {}),
              id: { in: productIds },
            },
            select: {
              id: true,
              variants: {
                where: { isActive: true, deletedAt: null },
                select: { id: true, conversions: true },
              },
            },
          })) ?? []);
    const stockLookup = buildComboStockLookupPlan(components, products);
    // POS can switch branches without refetching the catalog. Return every
    // authorized branch so the client can resolve the active branch locally.
    const branchIds = user ? getScopedBranchIds(user as any) : null;
    const stocks =
      stockLookup.keys.length === 0
        ? []
        : await this.prisma.branchStock.findMany({
            where: {
              ...(branchIds ? { branchId: { in: branchIds } } : {}),
              OR: stockLookup.keys.map((key) => ({
                productId: key.productId,
                productVariantId: key.productVariantId ?? null,
              })),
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
    for (const stock of stocks) {
      const key = `${stock.branchId}:${stock.productId ?? ''}:${stock.productVariantId ?? ''}`;
      const current = stockByKey.get(key) ?? { stock: 0, reservedStock: 0 };
      current.stock += stock.stock;
      current.reservedStock += stock.reservedStock;
      stockByKey.set(key, current);
    }

    const availabilityBranchIds =
      branchIds ??
      ([...new Set(stocks.map((stock) => stock.branchId).filter(Boolean))] as string[]);

    return combos.flatMap((combo) => {
      const version = combo.versions[0];
      if (!version) return [];
      const branchInputs: ComboBranchAvailabilityInput[] = availabilityBranchIds.map(
        (branchId) => ({
          branchId,
          components: version.components.map((component) => {
            const stock = resolveComboComponentStock(
              stockByKey,
              branchId,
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
        }),
      );
      const availability = calculateFixedComboAvailabilityByBranch(branchInputs);
      return [
        {
          id: combo.id,
          entryId: `combo:${combo.id}:${version.id}`,
          entryType: 'combo',
          type: 'product',
          comboId: combo.id,
          comboVersionId: version.id,
          code: combo.code,
          sku: combo.code,
          name: combo.name,
          description: combo.description,
          image: combo.image,
          price: version.basePrice,
          sellingPrice: version.basePrice,
          priceBookPrices: version.priceBookPrices,
          availableStock: version.components.length > 0 ? availability.availableCombos : null,
          branchStocks: availability.branches.map((branch) => ({
            branchId: branch.branchId,
            stock: branch.onHandCombos,
            reservedStock: branch.reservedCombos,
            availableStock: branch.availableCombos,
          })),
          comboAvailability: availability,
          components: version.components,
        },
      ];
    });
  }
}
