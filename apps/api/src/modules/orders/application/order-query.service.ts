import { Injectable, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';
import { OrderAccessService } from '../domain/order-access.service.js';
import {
  buildComboStockLookupPlan,
  calculateFixedComboAvailabilityByBranch,
  resolveComboComponentStock,
} from '../../combo/combo-availability.js';
import { buildReturnedQuantityMap, getReturnableQuantity } from './order-return.application.js';

type AccessUser = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'branchId' | 'authorizedBranchIds'
>;

type OrderListParams = {
  search?: string | undefined;
  paymentStatus?: string | undefined;
  status?: string | undefined;
  customerId?: string | undefined;
  productId?: string | undefined;
  page?: number | undefined;
  limit?: number | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
};

const orderComboVersionInclude = {
  components: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      product: {
        include: {
          branchStocks: { include: { branch: { select: { id: true, name: true, code: true } } } },
          variants: {
            where: { isActive: true, deletedAt: null },
            include: {
              branchStocks: {
                include: { branch: { select: { id: true, name: true, code: true } } },
              },
            },
          },
        },
      },
      productVariant: {
        include: {
          branchStocks: { include: { branch: { select: { id: true, name: true, code: true } } } },
        },
      },
    },
  },
} as const;

function getComboRecipeComponents(item: any) {
  const snapshotComponents = Array.isArray(item?.comboComponents) ? item.comboComponents : [];
  if (snapshotComponents.length > 0) return snapshotComponents;

  const versionComponents = Array.isArray(item?.comboVersion?.components)
    ? item.comboVersion.components
    : [];
  if (versionComponents.length > 0) return versionComponents;

  return Array.isArray(item?.combo?.versions?.[0]?.components)
    ? item.combo.versions[0].components
    : [];
}

function buildOrderComboInventory(item: any) {
  const components = getComboRecipeComponents(item);
  if (
    (!item?.comboId && item?.type !== 'combo' && !item?.comboVersionId) ||
    components.length === 0
  ) {
    return {};
  }

  const productsById = new Map<string, any>();
  for (const component of components) {
    if (component.product?.id && !productsById.has(component.product.id)) {
      productsById.set(component.product.id, component.product);
    }
  }

  const references = components.map((component: any) => ({
    id: component.id,
    productId: component.productId,
    productVariantId: component.productVariantId ?? null,
  }));
  const lookup = buildComboStockLookupPlan(
    references,
    [...productsById.values()].map((product: any) => ({
      id: product.id,
      variants: Array.isArray(product.variants) ? product.variants : [],
    })),
  );
  const stockByKey = new Map<string, { stock: number; reservedStock: number }>();
  const branchById = new Map<string, { name?: string | null; code?: string | null }>();

  const addRows = (rows: any[], productId: string, productVariantId: string | null) => {
    for (const row of rows) {
      if (!row?.branchId) continue;
      const key = `${row.branchId}:${productId}:${productVariantId ?? ''}`;
      stockByKey.set(key, {
        stock: Number(row.stock ?? 0),
        reservedStock: Number(row.reservedStock ?? row.reserved ?? 0),
      });
      branchById.set(row.branchId, {
        name: row.branch?.name ?? null,
        code: row.branch?.code ?? null,
      });
    }
  };

  for (const product of productsById.values()) {
    addRows(Array.isArray(product.branchStocks) ? product.branchStocks : [], product.id, null);
    for (const variant of Array.isArray(product.variants) ? product.variants : []) {
      addRows(
        Array.isArray(variant.branchStocks) ? variant.branchStocks : [],
        product.id,
        variant.id,
      );
    }
  }
  for (const component of components) {
    if (component.productVariant?.id) {
      addRows(
        Array.isArray(component.productVariant.branchStocks)
          ? component.productVariant.branchStocks
          : [],
        component.productId,
        component.productVariant.id,
      );
    }
  }

  const branchInputs = [...branchById.entries()].map(([branchId, branch]) => ({
    branchId,
    branchName: branch.name ?? null,
    branchCode: branch.code ?? null,
    components: components.map((component: any) => {
      const stock = resolveComboComponentStock(
        stockByKey,
        branchId,
        component,
        lookup.mergeBaseStockComponentIds.has(component.id),
      );
      return {
        key: component.id,
        name:
          component.variantNameSnapshot ??
          component.productVariant?.name ??
          component.productNameSnapshot ??
          component.product?.name ??
          component.productId,
        quantityPerCombo: Number(component.quantityPerCombo ?? component.quantity ?? 0),
        stock: stock.stock,
        reservedStock: stock.reservedStock,
      };
    }),
  }));
  const availability = calculateFixedComboAvailabilityByBranch(branchInputs);

  return {
    stock: availability.onHandCombos,
    totalStock: availability.onHandCombos,
    availableStock: availability.availableCombos,
    branchStocks: availability.branches.map((branch) => ({
      branchId: branch.branchId,
      branchName: branch.branchName,
      branchCode: branch.branchCode,
      stock: branch.onHandCombos,
      reservedStock: branch.reservedCombos,
      availableStock: branch.availableCombos,
    })),
    comboAvailability: availability,
  };
}

@Injectable()
export class OrderQueryService {
  constructor(
    private readonly prisma: DatabaseService,
    private readonly accessService: OrderAccessService,
  ) {}

  private getAuthorizedBranchIds(user?: AccessUser): string[] {
    return this.accessService.getAuthorizedBranchIds(user);
  }

  private shouldRestrictToOrderBranches(user?: AccessUser): boolean {
    return this.accessService.shouldRestrictToOrderBranches(user);
  }

  private assertOrderScope(order: { branchId?: string | null }, user?: AccessUser) {
    this.accessService.assertOrderScope(order, user);
  }

  async loadOrderOrThrow(id: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNumber: id }],
      },
      include: {
        customer: true,
        payments: true,
        transactions: {
          orderBy: { createdAt: 'asc' },
        },
        items: {
          include: {
            product: {
              include: {
                branchStocks: {
                  include: { branch: { select: { id: true, name: true, code: true } } },
                },
                variants: {
                  where: { isActive: true, deletedAt: null },
                  include: {
                    branchStocks: {
                      include: { branch: { select: { id: true, name: true, code: true } } },
                    },
                  },
                },
              },
            },
            service: true,
            productVariant: {
              include: {
                branchStocks: {
                  include: { branch: { select: { id: true, name: true, code: true } } },
                },
              },
            },
            serviceVariant: true,
            hotelStay: true,
          },
        },
      },
    });

    if (!order) throw new NotFoundException('Không tim thay đơn hàng');
    return order;
  }

  async findAll(params?: OrderListParams, user?: AccessUser): Promise<any> {
    const page = params?.page || 1;
    const limit = params?.limit || 20;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (this.shouldRestrictToOrderBranches(user)) {
      where.branchId = { in: this.getAuthorizedBranchIds(user) };
    }

    if (params?.customerId) where.customerId = params.customerId;

    if (params?.paymentStatus) {
      const statusList = params.paymentStatus
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      where.paymentStatus = statusList.length > 1 ? { in: statusList } : statusList[0];
    }

    if (params?.status) where.status = params.status;

    if (params?.productId) {
      where.items = {
        some: {
          OR: [{ productId: params.productId }, { productVariantId: params.productId }],
        },
      };
    }

    if (params?.search) {
      where.OR = [
        { orderNumber: { contains: params.search, mode: 'insensitive' } },
        { customerName: { contains: params.search, mode: 'insensitive' } },
      ];
    }

    if (params?.dateFrom && params?.dateTo) {
      where.createdAt = {
        gte: new Date(params.dateFrom),
        lte: new Date(`${params.dateTo}T23:59:59`),
      };
    }

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: {
          customer: true,
          branch: { select: { id: true, name: true, code: true } },
          staff: { select: { id: true, fullName: true } },
          items: { include: { product: true, service: true } },
          payments: true,
          servicePrepayments: {
            select: {
              id: true,
              code: true,
              transactions: {
                where: { type: 'INCOME' },
                select: { paymentMethod: true, paymentAccountLabel: true },
                orderBy: { createdAt: 'asc' },
                take: 1,
              },
            },
          },
          transactions: { select: { voucherNumber: true, type: true } },
          groomingSessions: { select: { id: true, sessionCode: true, status: true } },
          hotelStays: { select: { stayCode: true } },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data: orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string, user?: AccessUser): Promise<any> {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNumber: id }],
      },
      include: {
        customer: { include: { pets: true } },
        staff: { select: { id: true, fullName: true } },
        items: {
          include: {
            product: {
              include: {
                branchStocks: {
                  include: { branch: { select: { id: true, name: true, code: true } } },
                },
                variants: {
                  where: { isActive: true, deletedAt: null },
                  include: {
                    branchStocks: {
                      include: { branch: { select: { id: true, name: true, code: true } } },
                    },
                  },
                },
              },
            },
            productVariant: {
              include: {
                branchStocks: {
                  include: { branch: { select: { id: true, name: true, code: true } } },
                },
              },
            },
            service: true,
            serviceVariant: true,
            hotelStay: true,
            comboComponents: {
              include: {
                product: {
                  include: {
                    branchStocks: {
                      include: { branch: { select: { id: true, name: true, code: true } } },
                    },
                    variants: {
                      where: { isActive: true, deletedAt: null },
                      include: {
                        branchStocks: {
                          include: { branch: { select: { id: true, name: true, code: true } } },
                        },
                      },
                    },
                  },
                },
                productVariant: {
                  include: {
                    branchStocks: {
                      include: { branch: { select: { id: true, name: true, code: true } } },
                    },
                  },
                },
              },
            },
            comboVersion: { include: orderComboVersionInclude },
            combo: {
              include: {
                versions: {
                  where: { status: 'PUBLISHED' },
                  orderBy: { version: 'desc' },
                  take: 1,
                  include: orderComboVersionInclude,
                },
              },
            },
          },
        },
        payments: true,
        transactions: true,
      },
    });
    if (!order) throw new NotFoundException('Không tim thay đơn hàng');
    this.assertOrderScope(order, user);

    const groomingSessionIds = order.items
      .map((item) => item.groomingSessionId)
      .filter((value): value is string => Boolean(value));

    const groomingSessions = groomingSessionIds.length
      ? await this.prisma.groomingSession.findMany({
          where: { id: { in: groomingSessionIds } },
          include: {
            weightBand: { select: { id: true, label: true } },
            orderItems: {
              select: {
                id: true,
                description: true,
                unitPrice: true,
                quantity: true,
                discountItem: true,
                type: true,
                serviceId: true,
                sku: true,
                petId: true,
                pricingSnapshot: true,
              },
            },
            timeline: {
              include: {
                performedByUser: { select: { id: true, fullName: true, username: true } },
              },
              orderBy: { createdAt: 'desc' as const },
              take: 5,
            },
          },
        })
      : [];

    const groomingById = new Map(groomingSessions.map((session) => [session.id, session]));
    const approvedReturnRequests = await (this.prisma as any).orderReturnRequest.findMany({
      where: {
        orderId: order.id,
        status: 'APPROVED',
      },
      include: { items: true },
    });
    const returnedQuantityByItemId = buildReturnedQuantityMap(approvedReturnRequests);
    const servicePrepayments = await (this.prisma as any).servicePrepayment.findMany({
      where: {
        OR: [{ orderId: order.id }, { allocations: { some: { orderId: order.id } } }],
      },
      include: {
        allocations: {
          where: { orderId: order.id },
          orderBy: { createdAt: 'asc' },
        },
        transactions: {
          where: { type: 'INCOME' },
          select: { paymentMethod: true, paymentAccountLabel: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    const heldOverpayment = Math.max(0, Number(order.paidAmount ?? 0) - Number(order.total ?? 0));

    return {
      ...order,
      heldOverpayment,
      servicePrepayments,
      items: order.items.map((item) => {
        const groomingSession = item.groomingSessionId
          ? groomingById.get(item.groomingSessionId)
          : null;
        const itemPricingSnapshot = item.pricingSnapshot as any;
        const hotelChargeLine = itemPricingSnapshot?.chargeLine;
        const isCombo = Boolean(item.comboId || item.comboVersionId || item.type === 'combo');
        const comboDisplayComponents = isCombo ? getComboRecipeComponents(item) : [];

        return {
          ...item,
          ...(isCombo ? buildOrderComboInventory(item) : {}),
          ...(comboDisplayComponents.length > 0 ? { comboDisplayComponents } : {}),
          returnAvailability: {
            returnedQuantity: returnedQuantityByItemId.get(item.id) ?? 0,
            returnableQuantity: getReturnableQuantity(item as any, returnedQuantityByItemId),
          },
          groomingSession: groomingSession
            ? {
                id: groomingSession.id,
                sessionCode: groomingSession.sessionCode,
                status: groomingSession.status,
                packageCode: groomingSession.packageCode,
                price: groomingSession.price,
                extraServices: Array.isArray(
                  (groomingSession.pricingSnapshot as any)?.extraServices,
                )
                  ? (groomingSession.pricingSnapshot as any).extraServices
                  : [],
                orderItems: groomingSession.orderItems,
                timeline: groomingSession.timeline,
              }
            : undefined,
          groomingDetails: groomingSession
            ? {
                petId: groomingSession.petId,
                performerId: groomingSession.staffId,
                startTime: groomingSession.startTime,
                notes: groomingSession.notes,
                packageCode:
                  itemPricingSnapshot?.serviceRole === 'EXTRA'
                    ? undefined
                    : groomingSession.packageCode,
                serviceRole: itemPricingSnapshot?.serviceRole ?? 'MAIN',
                pricingRuleId: itemPricingSnapshot?.pricingRuleId ?? undefined,
                durationMinutes: itemPricingSnapshot?.durationMinutes ?? null,
                weightAtBooking:
                  itemPricingSnapshot?.weightAtBooking ?? groomingSession.weightAtBooking,
                weightBandId: itemPricingSnapshot?.weightBandId ?? groomingSession.weightBandId,
                weightBandLabel:
                  itemPricingSnapshot?.weightBandLabel ??
                  groomingSession.weightBand?.label ??
                  (groomingSession.pricingSnapshot as any)?.weightBandLabel ??
                  null,
                pricingPrice: item.unitPrice,
                pricingSnapshot: itemPricingSnapshot ?? groomingSession.pricingSnapshot,
              }
            : undefined,
          hotelDetails: item.hotelStay
            ? {
                petId: item.hotelStay.petId,
                checkInDate: item.hotelStay.checkIn,
                checkOutDate: item.hotelStay.estimatedCheckOut ?? item.hotelStay.checkOut,
                branchId: item.hotelStay.branchId,
                cageId: item.hotelStay.cageId,
                lineType: item.hotelStay.lineType,
                rateTableId: item.hotelStay.rateTableId,
                dailyRate: item.hotelStay.dailyRate,
                depositAmount: item.hotelStay.depositAmount,
                promotion: item.hotelStay.promotion,
                surcharge: item.hotelStay.surcharge,
                notes: item.hotelStay.notes,
                accessories: item.hotelStay.accessories,
                slotIndex: item.hotelStay.slotIndex,
                serviceRole: itemPricingSnapshot?.serviceRole ?? 'MAIN',
                estimatedCheckOut: item.hotelStay.estimatedCheckOut,
                weightBandId: item.hotelStay.weightBandId,
                weightBandLabel:
                  hotelChargeLine?.weightBandLabel ??
                  (item.hotelStay.pricingSnapshot as any)?.weightBandLabel ??
                  undefined,
                bookingGroupKey: itemPricingSnapshot?.bookingGroupKey ?? undefined,
                chargeLineIndex: hotelChargeLine?.index ?? undefined,
                chargeLineLabel: hotelChargeLine?.label ?? undefined,
                chargeDayType: hotelChargeLine?.dayType ?? undefined,
                chargeQuantityDays: hotelChargeLine?.quantityDays ?? undefined,
                chargeUnitPrice: hotelChargeLine?.unitPrice ?? undefined,
                chargeSubtotal: hotelChargeLine?.subtotal ?? undefined,
                chargeWeightBandId: hotelChargeLine?.weightBandId ?? undefined,
                chargeWeightBandLabel: hotelChargeLine?.weightBandLabel ?? undefined,
              }
            : undefined,
        };
      }),
    };
  }
}
