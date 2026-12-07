import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service.js';
import { CreateOrderDto } from '../dto/create-order.dto.js';
import { UpdateOrderItemDto } from '../dto/update-order.dto.js';

function normalizeHotelLineType(value?: string | null): 'REGULAR' | 'HOLIDAY' {
  return value === 'HOLIDAY' ? 'HOLIDAY' : 'REGULAR';
}

function buildHotelOrderItemPricingSnapshot(item: {
  description: string;
  quantity: number;
  unitPrice: number;
  discountItem?: number;
  hotelDetails?: any;
}) {
  if (!item.hotelDetails) return undefined;

  const details = item.hotelDetails;
  const subtotal =
    details.chargeSubtotal ?? item.unitPrice * item.quantity - (item.discountItem ?? 0);

  return {
    source: 'POS_HOTEL_CHARGE_LINE',
    serviceRole: details.serviceRole ?? 'MAIN',
    bookingGroupKey: details.bookingGroupKey ?? null,
    chargeLine: {
      index: details.chargeLineIndex ?? null,
      label: details.chargeLineLabel ?? item.description,
      dayType: normalizeHotelLineType(details.chargeDayType ?? details.lineType),
      quantityDays: details.chargeQuantityDays ?? item.quantity,
      unitPrice: details.chargeUnitPrice ?? item.unitPrice,
      subtotal,
      weightBandId: details.chargeWeightBandId || null,
      weightBandLabel: details.chargeWeightBandLabel ?? null,
    },
  };
}

function buildGroomingOrderItemPricingSnapshot(item: {
  description: string;
  quantity: number;
  unitPrice: number;
  discountItem?: number;
  sku?: string | null;
  groomingDetails?: any;
}) {
  if (
    !item.groomingDetails?.packageCode &&
    !item.groomingDetails?.pricingSnapshot &&
    !item.groomingDetails?.serviceRole
  )
    return undefined;

  const details = item.groomingDetails;
  const pricingSnapshot = details.pricingSnapshot ?? {};
  const serviceRole = details.serviceRole ?? pricingSnapshot.serviceRole ?? 'MAIN';

  return {
    source: 'POS_GROOMING_PRICE',
    serviceRole,
    pricingRuleId: details.pricingRuleId ?? pricingSnapshot.pricingRuleId ?? null,
    packageCode: details.packageCode ?? null,
    weightAtBooking: details.weightAtBooking ?? null,
    weightBandId: details.weightBandId ?? null,
    weightBandLabel: details.weightBandLabel ?? null,
    durationMinutes: details.durationMinutes ?? pricingSnapshot.durationMinutes ?? null,
    serviceName: details.serviceItems ?? item.description ?? null,
    sku: item.sku ?? pricingSnapshot.sku ?? null,
    price: details.pricingPrice ?? item.unitPrice * item.quantity,
    discountItem: item.discountItem ?? 0,
    totalPrice: item.unitPrice * item.quantity - (item.discountItem ?? 0),
    pricingSnapshot: details.pricingSnapshot ?? null,
  };
}

@Injectable()
export class OrderItemService {
  buildHotelOrderItemPricingSnapshot(item: {
    description: string;
    quantity: number;
    unitPrice: number;
    discountItem?: number;
    hotelDetails?: any;
  }) {
    return buildHotelOrderItemPricingSnapshot(item);
  }

  buildGroomingOrderItemPricingSnapshot(item: {
    description: string;
    quantity: number;
    unitPrice: number;
    discountItem?: number;
    sku?: string | null;
    groomingDetails?: any;
  }) {
    return buildGroomingOrderItemPricingSnapshot(item);
  }

  getGroomingOrderItemSnapshot(item: any) {
    return ((item?.pricingSnapshot as Record<string, any> | null) ?? {}) as Record<string, any>;
  }

  getGroomingOrderItemRole(item: any): 'MAIN' | 'EXTRA' {
    const details = item?.groomingDetails ?? null;
    const snapshot = details?.pricingSnapshot ?? this.getGroomingOrderItemSnapshot(item);
    return details?.serviceRole === 'EXTRA' || snapshot?.serviceRole === 'EXTRA' ? 'EXTRA' : 'MAIN';
  }

  calculateOrderSubtotal(
    items: Array<{ unitPrice: number; quantity: number; discountItem?: number }>,
  ) {
    return items.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity - (item.discountItem ?? 0),
      0,
    );
  }

  async validateAndNormalizeCreateItems<
    T extends {
      productId?: string;
      productVariantId?: string;
      serviceId?: string;
      serviceVariantId?: string;
      comboId?: string;
      comboVersionId?: string;
      description: string;
      type: string;
      quantity: number;
      isTemp?: boolean;
    },
  >(
    tx: Pick<
      DatabaseService,
      'product' | 'productVariant' | 'service' | 'serviceVariant' | 'combo' | 'comboVersion'
    >,
    items: T[],
    workspaceId?: string | null,
  ): Promise<T[]> {
    const productIds = [
      ...new Set(
        items.map((item) => item.productId).filter((value): value is string => Boolean(value)),
      ),
    ];
    const productVariantIds = [
      ...new Set(
        items
          .map((item) => item.productVariantId)
          .filter((value): value is string => Boolean(value)),
      ),
    ];
    const serviceIds = [
      ...new Set(
        items.map((item) => item.serviceId).filter((value): value is string => Boolean(value)),
      ),
    ];
    const serviceVariantIds = [
      ...new Set(
        items
          .map((item) => item.serviceVariantId)
          .filter((value): value is string => Boolean(value)),
      ),
    ];
    const comboIds = [
      ...new Set(
        items.map((item) => item.comboId).filter((value): value is string => Boolean(value)),
      ),
    ];
    const comboVersionIds = [
      ...new Set(
        items.map((item) => item.comboVersionId).filter((value): value is string => Boolean(value)),
      ),
    ];

    const [
      directProducts,
      productVariants,
      directServices,
      serviceVariants,
      combos,
      comboVersions,
    ] = await Promise.all([
      productIds.length > 0
        ? tx.product.findMany({
            where: { id: { in: productIds }, ...(workspaceId ? { workspaceId } : {}) },
            select: { id: true },
          })
        : [],
      productVariantIds.length > 0
        ? tx.productVariant.findMany({
            where: {
              id: { in: productVariantIds },
              ...(workspaceId ? { product: { workspaceId } } : {}),
            },
            select: { id: true, productId: true },
          })
        : [],
      serviceIds.length > 0
        ? tx.service.findMany({
            where: { id: { in: serviceIds }, ...(workspaceId ? { workspaceId } : {}) },
            select: { id: true },
          })
        : [],
      serviceVariantIds.length > 0
        ? tx.serviceVariant.findMany({
            where: {
              id: { in: serviceVariantIds },
              ...(workspaceId ? { service: { workspaceId } } : {}),
            },
            select: { id: true, serviceId: true },
          })
        : [],
      comboIds.length > 0
        ? tx.combo.findMany({
            where: {
              id: { in: comboIds },
              ...(workspaceId ? { workspaceId } : {}),
              isActive: true,
              deletedAt: null,
            },
            select: { id: true },
          })
        : [],
      comboIds.length > 0 || comboVersionIds.length > 0
        ? tx.comboVersion.findMany({
            where: {
              status: 'PUBLISHED',
              ...(workspaceId ? { combo: { workspaceId } } : {}),
              OR: [
                ...(comboIds.length > 0 ? [{ comboId: { in: comboIds } }] : []),
                ...(comboVersionIds.length > 0 ? [{ id: { in: comboVersionIds } }] : []),
              ],
            },
            include: {
              components: true,
            },
          })
        : [],
    ]);

    const inferredProductIds = [
      ...new Set(
        productVariants.map((item) => item.productId).filter((id) => !productIds.includes(id)),
      ),
    ];
    const inferredServiceIds = [
      ...new Set(
        serviceVariants.map((item) => item.serviceId).filter((id) => !serviceIds.includes(id)),
      ),
    ];

    const [inferredProducts, inferredServices] = await Promise.all([
      inferredProductIds.length > 0
        ? tx.product.findMany({
            where: { id: { in: inferredProductIds }, ...(workspaceId ? { workspaceId } : {}) },
            select: { id: true },
          })
        : [],
      inferredServiceIds.length > 0
        ? tx.service.findMany({
            where: { id: { in: inferredServiceIds }, ...(workspaceId ? { workspaceId } : {}) },
            select: { id: true },
          })
        : [],
    ]);

    const products = [...directProducts, ...inferredProducts];
    const services = [...directServices, ...inferredServices];

    const productSet = new Set(products.map((item) => item.id));
    const serviceSet = new Set(services.map((item) => item.id));
    const productVariantMap = new Map(productVariants.map((item) => [item.id, item]));
    const serviceVariantMap = new Map(serviceVariants.map((item) => [item.id, item]));
    const comboSet = new Set(combos.map((item) => item.id));
    const typedComboVersions = comboVersions as Array<any>;
    const comboVersionsByComboId = new Map<string, any[]>();
    for (const version of typedComboVersions) {
      const versions = comboVersionsByComboId.get(version.comboId) ?? [];
      versions.push(version);
      comboVersionsByComboId.set(version.comboId, versions);
    }

    return items.map((item, index) => {
      const itemLabel = item.description?.trim() ? `"${item.description}"` : `muc ${index + 1}`;
      let productId = item.productId;
      let serviceId = item.serviceId;
      let comboId = item.comboId;
      let comboVersionId = item.comboVersionId;
      const isComboItem = item.type === 'combo' || Boolean(comboId);

      if (isComboItem) {
        if (!comboId || !comboSet.has(comboId)) {
          throw new BadRequestException(`Combo cua ${itemLabel} khong ton tai hoac da bi luu tru`);
        }

        const versions = comboVersionsByComboId.get(comboId) ?? [];
        const selectedVersion = comboVersionId
          ? versions.find((version: any) => version.id === comboVersionId)
          : [...versions].sort((left: any, right: any) => right.version - left.version)[0];
        if (!selectedVersion) {
          throw new BadRequestException(`Combo cua ${itemLabel} chua co phien ban dang ban`);
        }
        comboVersionId = selectedVersion.id;
        productId = undefined;
        serviceId = undefined;
      }

      if (item.productVariantId) {
        const variant = productVariantMap.get(item.productVariantId);
        if (!variant) {
          throw new BadRequestException(`Biến thể sản phẩm cua ${itemLabel} không tồn tại`);
        }

        if (!productId) {
          productId = variant.productId;
        } else if (productId !== variant.productId) {
          throw new BadRequestException(`Sản phẩm va biến thể cua ${itemLabel} không khớp nhau`);
        }
      }

      if (item.serviceVariantId) {
        const variant = serviceVariantMap.get(item.serviceVariantId);
        if (!variant) {
          throw new BadRequestException(`Biến thể dịch vụ cua ${itemLabel} không tồn tại`);
        }

        if (!serviceId) {
          serviceId = variant.serviceId;
        } else if (serviceId !== variant.serviceId) {
          throw new BadRequestException(`Dịch vụ và biến thể cua ${itemLabel} không khớp nhau`);
        }
      }

      if (productId && !productSet.has(productId)) {
        throw new BadRequestException(`Sản phẩm cua ${itemLabel} không tồn tại hoặc đã bị xóa`);
      }

      if (serviceId && !serviceSet.has(serviceId)) {
        throw new BadRequestException(`Dịch vụ của ${itemLabel} không tồn tại hoặc đã bị xóa`);
      }

      if (item.type === 'product' && !isComboItem && !productId && !item.isTemp) {
        throw new BadRequestException(`Muc ${itemLabel} dang la sản phẩm nhung thieu productId`);
      }

      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new BadRequestException(`Số lượng cua ${itemLabel} không hợp lệ`);
      }

      if ((item.type === 'product' || isComboItem || productId) && !Number.isInteger(quantity)) {
        throw new BadRequestException(`Số lượng sản phẩm cua ${itemLabel} phải là so nguyen`);
      }

      if (item.type === 'service' && !isComboItem && !serviceId) {
        throw new BadRequestException(`Muc ${itemLabel} dang la dịch vụ nhung thieu serviceId`);
      }

      const normalizedItem = { ...item } as T;
      if (isComboItem) {
        normalizedItem.type = 'combo';
        normalizedItem.comboId = comboId;
        normalizedItem.comboVersionId = comboVersionId;
      } else {
        delete normalizedItem.comboId;
        delete normalizedItem.comboVersionId;
      }

      if (productId) {
        normalizedItem.productId = productId;
      } else {
        delete normalizedItem.productId;
      }

      if (serviceId) {
        normalizedItem.serviceId = serviceId;
      } else {
        delete normalizedItem.serviceId;
      }

      return normalizedItem;
    });
  }

  buildOrderItemData(item: CreateOrderDto['items'][number] | UpdateOrderItemDto) {
    return {
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountItem: item.discountItem ?? 0,
      promotionDiscount: (item as any).promotionDiscount ?? 0,
      promotionSnapshot: (item as any).promotionSnapshot ?? null,
      promotionRedemptionId: (item as any).promotionRedemptionId ?? null,
      isPromotionGift: (item as any).isPromotionGift ?? false,
      vatRate: item.vatRate ?? 0,
      subtotal: item.unitPrice * item.quantity - (item.discountItem ?? 0),
      pricingSnapshot: (this.buildHotelOrderItemPricingSnapshot(item) ??
        this.buildGroomingOrderItemPricingSnapshot(item)) as any,
      type: item.type,
      productId: item.productId ?? null,
      productVariantId: item.productVariantId ?? null,
      sku: 'sku' in item ? (item.sku ?? null) : null,
      serviceId: item.serviceId ?? null,
      serviceVariantId: item.serviceVariantId ?? null,
      comboId: (item as any).comboId ?? null,
      comboVersionId: (item as any).comboVersionId ?? null,
      petId: item.petId ?? null,
      isTemp: item.isTemp ?? false,
      tempLabel: item.tempLabel ?? null,
    };
  }

  async createComboItemComponents(
    tx: DatabaseService,
    orderItems: Array<{ id: string }>,
    normalizedItems: Array<any>,
  ) {
    const comboItems = normalizedItems
      .map((item, index) => ({ item, orderItem: orderItems[index] }))
      .filter(
        ({ item, orderItem }) =>
          item.type === 'combo' && item.comboId && item.comboVersionId && orderItem?.id,
      );
    if (comboItems.length === 0) return;

    const versionIds = [...new Set(comboItems.map(({ item }) => item.comboVersionId as string))];
    const versions = await (tx as any).comboVersion.findMany({
      where: { id: { in: versionIds } },
      include: {
        components: {
          include: { product: true, productVariant: true },
        },
      },
    });
    const versionsById = new Map<string, any>(
      versions.map((version: any): [string, any] => [version.id, version]),
    );
    const snapshotRows: any[] = [];

    for (const { item, orderItem } of comboItems) {
      const orderItemId = orderItem?.id;
      if (!orderItemId) continue;
      const version = versionsById.get(item.comboVersionId);
      if (!version) throw new BadRequestException('Khong tim thay phien ban Combo de tao snapshot');

      for (const component of version.components) {
        snapshotRows.push({
          orderItemId,
          comboId: item.comboId,
          comboVersionId: version.id,
          productId: component.productId,
          productVariantId: component.productVariantId ?? null,
          quantityPerCombo: component.quantity,
          quantity: Number(item.quantity) * component.quantity,
          productNameSnapshot: component.product.name,
          variantNameSnapshot: component.productVariant?.name ?? null,
          skuSnapshot: component.productVariant?.sku ?? null,
          unitSnapshot:
            component.productVariant?.unit ?? component.productVariant?.unitLabel ?? null,
          unitCostSnapshot:
            component.productVariant?.costPrice ?? component.product.costPrice ?? null,
          selectionSnapshot: null,
        });
      }
    }

    if (snapshotRows.length > 0) {
      await (tx as any).orderItemComponent.createMany({ data: snapshotRows });
    }
  }
}
