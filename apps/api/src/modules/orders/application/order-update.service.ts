import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';
import { resolveBranchIdentity } from '../../../common/utils/branch-identity.util.js';
import { OrderAccessService } from '../domain/order-access.service.js';
import { OrderItemService } from '../domain/order-item.service.js';
import { OrderNumberingService } from '../domain/order-numbering.service.js';
import { OrderPaymentHelperService } from '../domain/order-payment-helper.service.js';
import { UpdateOrderDto } from '../dto/update-order.dto.js';
import {
  buildGroupedHotelStayPlan,
  parseOptionalHotelDate,
} from './order-hotel-sync.application.js';
import {
  applyHotelCheckInConfirmationToItems,
  getPrimaryHotelPetId,
  splitDepositAcrossTargets,
} from './order-hotel-checkin-confirmation.application.js';
import { OrderQueryService } from './order-query.service.js';
import { OrderServiceSyncService } from './order-service-sync.service.js';
import { PromotionApplicationService } from '../../promotions/promotion-application.service.js';
import { ServicePrepaymentsService } from '../../service-prepayments/service-prepayments.service.js';

type AccessUser = Pick<
  JwtPayload,
  'userId' | 'workspaceId' | 'role' | 'permissions' | 'branchId' | 'authorizedBranchIds'
>;

@Injectable()
export class OrderUpdateService {
  constructor(
    private readonly prisma: DatabaseService,
    private readonly accessService: OrderAccessService,
    private readonly orderItemService: OrderItemService,
    private readonly numberingService: OrderNumberingService,
    private readonly paymentHelperService: OrderPaymentHelperService,
    private readonly queryService: OrderQueryService,
    private readonly syncService: OrderServiceSyncService,
    private readonly promotionApplication?: PromotionApplicationService,
    private readonly prepaymentService?: ServicePrepaymentsService,
  ) {}

  private assertOrderScope(order: { branchId?: string | null }, user?: AccessUser) {
    this.accessService.assertOrderScope(order, user);
  }

  private calculatePaymentStatus(total: number, paidAmount: number): 'UNPAID' | 'PARTIAL' | 'PAID' {
    return this.paymentHelperService.calculatePaymentStatus(total, paidAmount);
  }

  private isHotelExtraOrderItem(item: any) {
    const details = item?.hotelDetails ?? {};
    const snapshot = details?.pricingSnapshot ?? item?.pricingSnapshot ?? {};
    return (
      details?.serviceRole === 'EXTRA' ||
      snapshot?.serviceRole === 'EXTRA' ||
      snapshot?.chargeLine?.serviceRole === 'EXTRA'
    );
  }

  private buildSyncedHotelChargeLineSnapshot(line: any, index: number) {
    return {
      source: 'HOTEL_STAY_CHARGE_LINE_SYNC',
      serviceRole: 'MAIN',
      chargeLine: {
        index,
        label: line.label,
        dayType: line.dayType,
        quantityDays: Number(line.quantityDays ?? 0),
        unitPrice: Number(line.unitPrice ?? 0),
        subtotal: Number(line.subtotal ?? 0),
        weightBandId: line.weightBandId ?? null,
        weightBandLabel: line.pricingSnapshot?.weightBandLabel ?? null,
      },
    };
  }

  private async syncCheckedInStayOrderItems(
    tx: any,
    orderId: string,
    stay: any,
    sortedGroupItems: Array<{ item: any; orderItem: any }>,
  ) {
    const chargeLines = Array.isArray(stay.chargeLines) ? stay.chargeLines : [];
    if (chargeLines.length === 0) return;

    const mainEntries = sortedGroupItems.filter((entry) => !this.isHotelExtraOrderItem(entry.item));
    const firstEntry = mainEntries[0] ?? sortedGroupItems[0];
    if (!firstEntry) return;

    for (const [index, line] of chargeLines.entries()) {
      const target = mainEntries[index]?.orderItem;
      const discountItem =
        index === 0
          ? Math.max(0, Number(target?.discountItem ?? firstEntry.item.discountItem ?? 0))
          : 0;
      const quantity = Number(line.quantityDays ?? 0);
      const unitPrice = Number(line.unitPrice ?? 0);
      const subtotal = Math.max(0, Number(line.subtotal ?? quantity * unitPrice) - discountItem);
      const itemData = this.orderItemService.buildOrderItemData({
        ...firstEntry.item,
        description: line.label,
        quantity,
        unitPrice,
        discountItem,
        hotelDetails: {
          ...(firstEntry.item.hotelDetails ?? {}),
          serviceRole: 'MAIN',
          chargeLineIndex: index,
          chargeLineLabel: line.label,
          chargeDayType: line.dayType,
          chargeQuantityDays: quantity,
          chargeUnitPrice: unitPrice,
          chargeSubtotal: subtotal,
          chargeWeightBandId: line.weightBandId ?? null,
          chargeWeightBandLabel: line.pricingSnapshot?.weightBandLabel ?? null,
        },
      } as any);
      const data = {
        ...itemData,
        subtotal,
        pricingSnapshot: this.buildSyncedHotelChargeLineSnapshot(line, index) as any,
        hotelStayId: stay.id,
      };

      if (target) {
        await tx.orderItem.update({
          where: { id: target.id },
          data,
        });
      } else {
        await tx.orderItem.create({
          data: {
            orderId,
            ...data,
          },
        });
      }
    }

    for (const surplus of mainEntries.slice(chargeLines.length)) {
      await tx.orderItem.delete({ where: { id: surplus.orderItem.id } });
    }

    for (const extraEntry of sortedGroupItems.filter((entry) =>
      this.isHotelExtraOrderItem(entry.item),
    )) {
      await tx.orderItem.update({
        where: { id: extraEntry.orderItem.id },
        data: { hotelStayId: stay.id },
      });
    }
  }

  async updateOrder(
    id: string,
    data: UpdateOrderDto,
    staffId: string,
    user?: AccessUser,
  ): Promise<any> {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNumber: id }],
      },
      include: {
        items: true,
        customer: true,
      },
    });
    if (order) this.assertOrderScope(order, user);

    if (!order) throw new NotFoundException('Không tim thay đơn hàng');
    id = order.id;

    if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException('Không the sua don da hoàn tất hoac đã hủy');
    }
    if (!data.items?.length) {
      throw new BadRequestException('Đơn hàng phải có ít nhất 1 sản phẩm hoac dịch vụ');
    }

    for (const item of data.items) {
      if (item.groomingDetails && item.hotelDetails) {
        throw new BadRequestException(
          `Item "${item.description}" không the vua la spa vua la hotel`,
        );
      }
    }

    const hotelConfirmedItems = applyHotelCheckInConfirmationToItems(
      data.items as any[],
      data.hotelCheckInConfirmation as any,
    );
    const promotionDraft = this.promotionApplication
      ? await this.promotionApplication.applyToOrderDraft({
          branchId: data.branchId ?? null,
          customerId: data.customerId ?? null,
          items: hotelConfirmedItems as any,
          manualDiscount: data.manualDiscount ?? data.discount ?? 0,
          voucherCode: data.voucherCode ?? null,
          actor: user,
        })
      : {
          result: { enabled: false, previewToken: '', promotionDiscount: 0 } as any,
          discount: data.discount ?? 0,
          promotionDiscount: 0,
          manualDiscount: data.discount ?? 0,
          items: hotelConfirmedItems,
        };
    const orderItems = promotionDraft.items as UpdateOrderDto['items'];
    const discount = promotionDraft.discount;
    const shippingFee = data.shippingFee ?? 0;

    await this.prisma.$transaction(async (tx) => {
      const normalizedItems = await this.orderItemService.validateAndNormalizeCreateItems(
        tx as any,
        orderItems,
        user?.workspaceId,
      );
      const existingItems = await tx.orderItem.findMany({
        where: { orderId: id },
      });
      const existingById = new Map(existingItems.map((item) => [item.id, item]));
      if (typeof tx.orderItemComponent?.deleteMany === 'function' && existingItems.length > 0) {
        await tx.orderItemComponent.deleteMany({
          where: { orderItemId: { in: existingItems.map((item) => item.id) } },
        });
      }
      const persistedItems: Array<{ id: string }> = [];
      const incomingIds = new Set(
        normalizedItems.map((item) => item.id).filter(Boolean) as string[],
      );
      const incomingHotelStayIds = new Set(
        normalizedItems
          .map((item) => (item.id ? existingById.get(item.id)?.hotelStayId : null))
          .filter((value): value is string => Boolean(value)),
      );
      const hotelStayGroups = new Map<
        string,
        Array<{ item: any; orderItem: any; existingStayId?: string | null }>
      >();

      for (const currentItem of existingItems) {
        if (incomingIds.has(currentItem.id)) continue;

        await this.syncService.syncGroomingSession(tx as any, {
          orderId: id,
          orderItemId: currentItem.id,
          branchId: data.branchId ?? null,
          orderCreatedAt: order.createdAt,
          staffId,
          item: {
            description: currentItem.description,
            quantity: currentItem.quantity,
            unitPrice: currentItem.unitPrice,
            discountItem: currentItem.discountItem,
            type: currentItem.type,
          } as any,
          existingSessionId: currentItem.groomingSessionId,
        });
        await this.syncService.syncHotelStay(tx as any, {
          orderId: id,
          orderItemId: currentItem.id,
          branchId: data.branchId ?? null,
          orderCreatedAt: order.createdAt,
          item: {
            description: currentItem.description,
            quantity: currentItem.quantity,
            unitPrice: currentItem.unitPrice,
            discountItem: currentItem.discountItem,
            type: currentItem.type,
          } as any,
          existingStayId: incomingHotelStayIds.has(currentItem.hotelStayId ?? '')
            ? null
            : currentItem.hotelStayId,
        });
        await tx.orderItem.delete({ where: { id: currentItem.id } });
      }

      for (const item of normalizedItems) {
        const itemData = this.orderItemService.buildOrderItemData(item);
        const existingItem = item.id ? existingById.get(item.id) : null;

        if (existingItem) {
          await tx.orderItem.update({
            where: { id: existingItem.id },
            data: itemData,
          });
          persistedItems.push({ id: existingItem.id });

          await this.syncService.syncGroomingSession(tx as any, {
            orderId: id,
            orderItemId: existingItem.id,
            customerId: data.customerId ?? null,
            branchId: data.branchId ?? null,
            serviceId: item.serviceId ?? null,
            orderCreatedAt: order.createdAt,
            staffId,
            item,
            existingSessionId: existingItem.groomingSessionId,
          });
          if (item.hotelDetails?.bookingGroupKey) {
            const group = hotelStayGroups.get(item.hotelDetails.bookingGroupKey) ?? [];
            group.push({ item, orderItem: existingItem, existingStayId: existingItem.hotelStayId });
            hotelStayGroups.set(item.hotelDetails.bookingGroupKey, group);
          } else {
            await this.syncService.syncHotelStay(tx as any, {
              orderId: id,
              orderItemId: existingItem.id,
              customerId: data.customerId ?? null,
              branchId: data.branchId ?? null,
              orderCreatedAt: order.createdAt,
              item,
              existingStayId: existingItem.hotelStayId,
            });
          }
          continue;
        }

        const createdItem = await tx.orderItem.create({
          data: {
            orderId: id,
            ...itemData,
          },
        });
        persistedItems.push({ id: createdItem.id });

        await this.syncService.syncGroomingSession(tx as any, {
          orderId: id,
          orderItemId: createdItem.id,
          customerId: data.customerId ?? null,
          branchId: data.branchId ?? null,
          serviceId: item.serviceId ?? null,
          orderCreatedAt: order.createdAt,
          staffId,
          item,
        });
        if (item.hotelDetails?.bookingGroupKey) {
          const group = hotelStayGroups.get(item.hotelDetails.bookingGroupKey) ?? [];
          group.push({ item, orderItem: createdItem, existingStayId: null });
          hotelStayGroups.set(item.hotelDetails.bookingGroupKey, group);
        } else {
          await this.syncService.syncHotelStay(tx as any, {
            orderId: id,
            orderItemId: createdItem.id,
            customerId: data.customerId ?? null,
            branchId: data.branchId ?? null,
            orderCreatedAt: order.createdAt,
            item,
          });
        }
      }

      if (typeof (this.orderItemService as any).createComboItemComponents === 'function') {
        await (this.orderItemService as any).createComboItemComponents(
          tx as any,
          persistedItems,
          normalizedItems,
        );
      }

      for (const groupItems of hotelStayGroups.values()) {
        const existingCheckedInStayId =
          groupItems.find((entry) => entry.existingStayId)?.existingStayId ?? null;
        if (existingCheckedInStayId && !data.hotelCheckInConfirmation) {
          const currentStay = await tx.hotelStay.findUnique({
            where: { id: existingCheckedInStayId },
            include: {
              chargeLines: {
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              },
            },
          });
          if (currentStay && !['BOOKED', 'CHECKED_IN'].includes(currentStay.status)) {
            throw new BadRequestException(
              `Lượt lưu trú ${currentStay.id} đã checkout hoặc hủy, không the cập nhật lai tu POS.`,
            );
          }
          if (currentStay?.status === 'CHECKED_IN') {
            await this.syncCheckedInStayOrderItems(tx as any, id, currentStay, groupItems);
            continue;
          }
        }

        const groupedPlan = buildGroupedHotelStayPlan(groupItems);
        if (!groupedPlan) continue;

        const {
          sortedGroupItems,
          first,
          firstDetails,
          checkInDate,
          checkOutDate,
          estimatedCheckOutDate,
          totalPrice,
          displayLineType,
          pricingSnapshot,
          breakdownSnapshot,
        } = groupedPlan;
        const existingStayId =
          sortedGroupItems.find((entry) => entry.existingStayId)?.existingStayId ?? null;
        const branch = await resolveBranchIdentity(
          tx as any,
          firstDetails.branchId ?? data.branchId ?? null,
        );
        const pet = await tx.pet.findUnique({ where: { id: firstDetails.petId } });
        const checkInNow = sortedGroupItems.some(
          (entry) => entry.item.hotelDetails?.checkInNow === true,
        );
        const stayPayload = {
          petId: firstDetails.petId,
          petName: pet?.name ?? '',
          customerId: data.customerId ?? null,
          branchId: branch.id,
          cageId: firstDetails.cageId ?? null,
          slotIndex: firstDetails.slotIndex ?? null,
          checkIn: checkInDate,
          estimatedCheckOut: estimatedCheckOutDate,
          lineType: displayLineType as any,
          price: totalPrice,
          dailyRate: firstDetails.dailyRate ?? first.item.unitPrice,
          depositAmount: firstDetails.depositAmount ?? 0,
          promotion: firstDetails.promotion ?? 0,
          surcharge: firstDetails.surcharge ?? 0,
          totalPrice,
          rateTableId: firstDetails.rateTableId ?? null,
          notes: firstDetails.notes ?? null,
          accessories: firstDetails.accessories ?? null,
          orderId: id,
          pricingSnapshot: pricingSnapshot as any,
          breakdownSnapshot: breakdownSnapshot as any,
          ...(checkInNow
            ? {
                status: 'CHECKED_IN' as const,
                checkedInAt: parseOptionalHotelDate(firstDetails.checkedInAt ?? null) ?? new Date(),
              }
            : {}),
        };

        let stayId = existingStayId;
        if (stayId) {
          const currentStay = await tx.hotelStay.findUnique({
            where: { id: stayId },
            include: {
              chargeLines: {
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
              },
            },
          });
          if (currentStay && !['BOOKED', 'CHECKED_IN'].includes(currentStay.status)) {
            throw new BadRequestException(
              `Lượt lưu trú ${currentStay.id} đã checkout hoặc hủy, không the cập nhật lai tu POS.`,
            );
          }
          await tx.hotelStay.update({
            where: { id: stayId },
            data: stayPayload as any,
          });
        } else {
          const overlap = await tx.hotelStay.findFirst({
            where: {
              petId: firstDetails.petId,
              status: { in: ['BOOKED', 'CHECKED_IN'] },
              checkIn: { lt: checkOutDate },
              OR: [
                { estimatedCheckOut: null },
                { estimatedCheckOut: { gt: checkInDate } },
                { checkOutActual: { gt: checkInDate } },
                { checkOut: { gt: checkInDate } },
              ],
            },
            select: { id: true, stayCode: true },
          });
          if (overlap) {
            throw new BadRequestException(
              `Thu cung da co luot lưu trú dang hieu luc (${overlap.stayCode ?? overlap.id}).`,
            );
          }

          const stayCode = await this.numberingService.generateHotelStayCode(
            tx as any,
            order.createdAt,
            branch.code,
          );
          const createdStay = await tx.hotelStay.create({
            data: {
              stayCode,
              ...stayPayload,
              status: checkInNow ? 'CHECKED_IN' : 'BOOKED',
              paymentStatus: 'UNPAID',
            } as any,
          });
          stayId = createdStay.id;
        }

        for (const entry of sortedGroupItems) {
          await tx.orderItem.update({
            where: { id: entry.orderItem.id },
            data: {
              hotelStayId: stayId,
              pricingSnapshot: this.orderItemService.buildHotelOrderItemPricingSnapshot(
                entry.item,
              ) as any,
            },
          });
        }
      }

      const syncedItemsForTotals = await tx.orderItem.findMany({
        where: { orderId: id },
        select: { subtotal: true },
      });
      const syncedSubtotal = syncedItemsForTotals.reduce(
        (sum, item) => sum + Number(item.subtotal ?? 0),
        0,
      );
      const syncedTotal = syncedSubtotal + shippingFee - discount;
      const syncedPaymentStatus = this.calculatePaymentStatus(syncedTotal, order.paidAmount);

      await tx.order.update({
        where: { id },
        data: {
          customerName: data.customerName,
          customerId: data.customerId ?? null,
          branchId: data.branchId ?? null,
          subtotal: syncedSubtotal,
          discount,
          manualDiscount: promotionDraft.manualDiscount,
          promotionDiscount: promotionDraft.promotionDiscount,
          promotionSnapshot: promotionDraft.result as any,
          promotionPreviewToken: promotionDraft.result.previewToken,
          shippingFee,
          total: syncedTotal,
          remainingAmount: Math.max(0, syncedTotal - order.paidAmount),
          paymentStatus: syncedPaymentStatus as any,
          notes: data.notes ?? null,
        } as any,
      });

      if (
        this.prepaymentService &&
        data.hotelCheckInConfirmation &&
        Number(data.hotelCheckInConfirmation.depositAmount) > 0
      ) {
        const hotelPetId = getPrimaryHotelPetId(
          normalizedItems as any[],
          data.hotelCheckInConfirmation as any,
        );
        const paymentMethod = data.hotelCheckInConfirmation.paymentMethod?.trim();

        if (data.customerId && data.branchId && hotelPetId) {
          if (!paymentMethod) {
            throw new BadRequestException('Cần chọn hình thức cọc khi thu tiền cọc hotel');
          }

          const createdPrepayment = await this.prepaymentService.createPrepayment(
            {
              branchId: data.branchId,
              customerId: data.customerId,
              petId: hotelPetId,
              serviceType: 'HOTEL',
              amount: Number(data.hotelCheckInConfirmation.depositAmount),
              paymentMethod,
              paymentAccountId: data.hotelCheckInConfirmation.paymentAccountId,
              paymentAccountLabel: data.hotelCheckInConfirmation.paymentAccountLabel,
              notes: `Cọc cập nhật đơn ${order.orderNumber}`,
              createdBy: staffId,
            },
            tx as any,
          );

          await this.prepaymentService.applyToOrder(
            {
              prepaymentId: createdPrepayment.id,
              orderId: id,
              amount: Number(data.hotelCheckInConfirmation.depositAmount),
              customerId: data.customerId,
              branchId: data.branchId,
              petId: hotelPetId,
              serviceType: 'HOTEL',
              createdBy: staffId,
            },
            tx as any,
          );

          if (typeof (tx as any).hotelStay?.findMany === 'function') {
            const targetStays = await (tx as any).hotelStay.findMany({
              where: {
                orderId: id,
                petId: {
                  in: (data.hotelCheckInConfirmation.petAssignments ?? []).map(
                    (assignment) => assignment.petId,
                  ),
                },
              },
              select: { id: true },
              orderBy: { createdAt: 'asc' },
            });
            const depositAllocations = splitDepositAcrossTargets(
              Number(data.hotelCheckInConfirmation.depositAmount),
              targetStays.length,
            );

            await Promise.all(
              targetStays.map((stay: any, index: number) =>
                (tx as any).hotelStay.update({
                  where: { id: stay.id },
                  data: {
                    depositAmount: depositAllocations[index] ?? 0,
                  },
                }),
              ),
            );
          }
        }
      } else if (
        this.prepaymentService &&
        Array.isArray(data.prepaymentApplications) &&
        data.prepaymentApplications.length > 0
      ) {
        const hotelPetId = getPrimaryHotelPetId(normalizedItems as any[]);

        for (const application of data.prepaymentApplications) {
          await this.prepaymentService.applyToOrder(
            {
              prepaymentId: application.prepaymentId,
              orderId: id,
              amount: application.amount,
              customerId: data.customerId ?? undefined,
              branchId: data.branchId ?? undefined,
              petId: hotelPetId,
              serviceType: 'HOTEL',
              createdBy: staffId,
            },
            tx as any,
          );
        }
      }

      await this.promotionApplication?.recordRedemptions(tx as any, {
        order: {
          id,
          orderNumber: order.orderNumber,
          customerId: data.customerId ?? null,
          branchId: data.branchId ?? null,
        },
        staffId,
        preview: promotionDraft.result,
      });
    });

    return this.queryService.findOne(id, user);
  }
}
