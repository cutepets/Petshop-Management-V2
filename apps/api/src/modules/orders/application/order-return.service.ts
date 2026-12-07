import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';
import { OrderAccessService } from '../domain/order-access.service.js';
import { OrderItemService } from '../domain/order-item.service.js';
import { OrderNumberingService } from '../domain/order-numbering.service.js';
import { CreateReturnRequestDto } from '../dto/create-return-request.dto.js';
import { RefundOrderDto } from '../dto/refund-order.dto.js';
import {
  buildCurrentReturnQuantityMap,
  buildExchangeOrderData,
  buildReturnItemSummary,
  buildReturnedQuantityMap,
  calculateExchangeOrderSubtotal,
  calculateReturnCreditBreakdown,
  formatExchangeCreditPaymentNote,
  formatExchangeOrderNote,
  formatExchangePaymentAccountLabel,
  formatExchangeStockExportReason,
  getReturnableQuantity,
  getReturnedUnitCredit,
  hasRemainingReturnableProductQuantity,
  isOrderReturnWindowExpired,
  isReturnAction,
  resolveOrderReturnWindowDays,
  resolveReturnRefundAmount,
  validateExchangeOrderItems,
} from './order-return.application.js';
import { OrderInventoryService } from './order-inventory.service.js';
import { OrderTimelineService } from './order-timeline.service.js';
import { OrderPaymentService } from './order-payment.service.js';
import { isDiscountedOrPromotedItem } from './order-loyalty.application.js';
import { exportCompletedOrderItems } from './order-lifecycle.application.js';

type AccessUser = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'workspaceId' | 'branchId' | 'authorizedBranchIds'
>;

@Injectable()
export class OrderReturnService {
  constructor(
    private readonly prisma: DatabaseService,
    private readonly accessService: OrderAccessService,
    private readonly numberingService: OrderNumberingService,
    private readonly orderItemService: OrderItemService,
    private readonly inventoryService: OrderInventoryService,
    private readonly timelineService: OrderTimelineService,
    private readonly paymentService: OrderPaymentService,
  ) {}

  private assertOrderScope(order: { branchId?: string | null }, user?: AccessUser) {
    this.accessService.assertOrderScope(order, user);
  }

  private async generateOrderNumber(): Promise<string> {
    return this.numberingService.generateOrderNumber(this.prisma);
  }

  private async settleRefundAmount(
    tx: DatabaseService,
    params: {
      order: {
        id: string;
        orderNumber: string;
        branchId?: string | null;
        customerId?: string | null;
        customerName?: string | null;
        customer?: { fullName?: string | null; name?: string | null } | null;
      };
      amount: number;
      action?: string | null;
      refundMethod?: string | null;
      refundPaymentAccountId?: string | null;
      refundPaymentAccountLabel?: string | null;
      note?: string | null;
      staffId: string;
    },
  ) {
    const amount = Math.max(0, Number(params.amount ?? 0));
    if (amount <= 0 || !params.action) return;

    if (params.action === 'KEEP_CREDIT') {
      if (!params.order.customerId) {
        throw new BadRequestException('Can co khách hàng de bu tru công nợ');
      }
      await this.paymentService.updateCustomerDebt(tx, params.order.customerId, -amount);
      return;
    }

    if (params.action !== 'EXPENSE') return;

    const refundPaymentAccount = await this.paymentService.resolvePaymentAccount(
      tx as any,
      params.refundMethod ?? 'CASH',
      params.refundPaymentAccountId,
    );
    await this.paymentService.createOrderTransaction(tx as any, {
      order: {
        id: params.order.id,
        orderNumber: params.order.orderNumber,
        branchId: params.order.branchId ?? null,
        customerId: params.order.customerId ?? null,
        customerName:
          params.order.customer?.fullName ??
          params.order.customer?.name ??
          params.order.customerName ??
          null,
      },
      type: 'EXPENSE',
      amount,
      paymentMethod: refundPaymentAccount.paymentMethod ?? params.refundMethod ?? 'CASH',
      paymentAccountId: refundPaymentAccount.paymentAccountId,
      paymentAccountLabel:
        params.refundPaymentAccountLabel?.trim() ||
        refundPaymentAccount.paymentAccountLabel ||
        this.paymentService.getPaymentLabel(
          refundPaymentAccount.paymentMethod ?? params.refundMethod ?? 'CASH',
        ),
      description: `Hoan tien doi/tra hang ${params.order.orderNumber}`,
      note: params.note ?? null,
      source: 'ORDER_ADJUSTMENT',
      staffId: params.staffId,
    });
  }

  refundOrder(id: string, dto: RefundOrderDto, staffId: string, user?: AccessUser): Promise<any> {
    void staffId;
    return this.prisma.order.findUnique({ where: { id } }).then(async (order) => {
      if (order) this.assertOrderScope(order, user);
      if (!order) throw new NotFoundException('Không tim thay đơn hàng');

      return this.prisma.$transaction(async (tx) => {
        return tx.order.update({
          where: { id },
          data: {
            status: dto.status as any,
            notes: dto.reason ? `[HOAN TIEN] ${dto.reason}\n${order.notes ?? ''}` : order.notes,
          },
          include: { items: true, payments: true },
        });
      });
    });
  }

  async removeOrderItem(orderId: string, itemId: string, user?: AccessUser): Promise<any> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (order) this.assertOrderScope(order, user);
    if (!order) throw new NotFoundException('Không tim thay đơn hàng');
    if (order.status === 'COMPLETED')
      throw new BadRequestException('Không the sua don đã hoàn thành');

    const item = order.items.find((entry) => entry.id === itemId);
    if (!item) throw new NotFoundException('Không tim thay item trong don');

    return this.prisma.$transaction(async (tx) => {
      if (item.groomingSessionId) {
        await tx.groomingSession.update({
          where: { id: item.groomingSessionId },
          data: { status: 'CANCELLED' },
        });
      }
      if (item.hotelStayId) {
        const stay = await tx.hotelStay.findUnique({ where: { id: item.hotelStayId } });
        if (stay && stay.status !== 'CANCELLED') {
          await tx.hotelStay.update({
            where: { id: item.hotelStayId },
            data: { status: 'CANCELLED' },
          });
        }
      }

      await tx.orderItem.delete({ where: { id: itemId } });

      const remaining = order.items.filter((entry) => entry.id !== itemId);
      const newSubtotal = remaining.reduce((sum, entry) => sum + entry.subtotal, 0);
      const newTotal = newSubtotal + order.shippingFee - order.discount;
      const newRemaining = Math.max(0, newTotal - order.paidAmount);
      const newPaymentStatus =
        order.paidAmount <= 0 ? 'UNPAID' : newRemaining <= 0 ? 'PAID' : 'PARTIAL';

      return tx.order.update({
        where: { id: orderId },
        data: {
          subtotal: newSubtotal,
          total: newTotal,
          remainingAmount: newRemaining,
          paymentStatus: newPaymentStatus,
        },
        include: {
          items: { include: { product: true, service: true } },
          payments: true,
          customer: true,
        },
      });
    });
  }

  async createReturnRequest(
    orderId: string,
    dto: CreateReturnRequestDto,
    staffId: string,
    user?: AccessUser,
    idempotencyKey?: string | null,
  ): Promise<any> {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: orderId }, { orderNumber: orderId }],
        ...(user?.workspaceId ? { branch: { workspaceId: user.workspaceId } } : {}),
      },
      include: { items: { include: { comboComponents: true } }, customer: true, branch: true },
    });
    if (!order) throw new NotFoundException('Không tim thay đơn hàng');
    this.assertOrderScope(order, user);
    orderId = order.id;
    const normalizedIdempotencyKey = idempotencyKey?.trim() || null;
    if (normalizedIdempotencyKey) {
      const existing = await (this.prisma as any).orderReturnRequest.findFirst({
        where: { orderId, idempotencyKey: normalizedIdempotencyKey },
        include: { items: true },
      });
      if (existing) {
        return {
          returnRequest: existing,
          exchangeOrderId: null,
          exchangeOrderNumber: null,
          totalCredit: 0,
          refundAmount: Number(existing.refundAmount ?? 0),
          idempotent: true,
        };
      }
    }

    if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(order.status)) {
      throw new BadRequestException('Chi co the doi/tra hang cho don đã hoàn thành');
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Phải chon it nhat mot sản phẩm doi/tra');
    }

    const now = new Date();
    const returnConfig = await (this.prisma as any).systemConfig.findFirst({
      where: user?.workspaceId ? { workspaceId: user.workspaceId } : undefined,
      select: { orderReturnWindowDays: true, loyaltyExcludeDiscountedItems: true },
    });
    const returnWindowDays = resolveOrderReturnWindowDays(returnConfig?.orderReturnWindowDays);
    if (
      isOrderReturnWindowExpired({
        completedAt: order.completedAt ?? order.createdAt,
        windowDays: returnWindowDays,
        now,
      })
    ) {
      throw new BadRequestException(`Đơn hàng da qua thoi han doi/tra ${returnWindowDays} ngay`);
    }

    const approvedReturnRequests = await (this.prisma as any).orderReturnRequest.findMany({
      where: {
        orderId,
        status: 'APPROVED',
      },
      include: { items: true },
    });
    const returnedQuantityByItemId = buildReturnedQuantityMap(approvedReturnRequests);
    const orderItemMap = new Map(order.items.map((item: any) => [item.id, item]));

    for (const reqItem of dto.items) {
      if (!isReturnAction(reqItem.action)) {
        throw new BadRequestException('Hanh dong doi/tra không hợp lệ');
      }
      if (!orderItemMap.has(reqItem.orderItemId)) {
        throw new BadRequestException(`Sản phẩm ${reqItem.orderItemId} không thuoc don nay`);
      }
      const orderItem = orderItemMap.get(reqItem.orderItemId) as any;
      const returnableQuantity = getReturnableQuantity(orderItem, returnedQuantityByItemId);
      if (reqItem.quantity > returnableQuantity) {
        throw new BadRequestException(
          `Số lượng tra không the vuot qua so luong da mua (${orderItem.quantity})`,
        );
      }
    }

    const creditBreakdown = calculateReturnCreditBreakdown(dto.items, orderItemMap as any);
    const returnPointEligibleAmount = dto.items.reduce((sum, item) => {
      if (item.action !== 'RETURN') return sum;
      const orderItem = orderItemMap.get(item.orderItemId) as any;
      if (!orderItem) return sum;
      if (returnConfig?.loyaltyExcludeDiscountedItems && isDiscountedOrPromotedItem(orderItem))
        return sum;
      return sum + Math.max(0, getReturnedUnitCredit(orderItem) * Number(item.quantity ?? 0));
    }, 0);
    const hasExchange = dto.items.some((item) => item.action === 'EXCHANGE');
    const hasReturn = dto.items.some((item) => item.action === 'RETURN');
    const exchangeItems = Array.isArray(dto.exchangeItems) ? dto.exchangeItems : [];
    if (!hasExchange && exchangeItems.length > 0) {
      throw new BadRequestException('Chi được chon sản phẩm doi moi khi co hang doi');
    }
    try {
      validateExchangeOrderItems(exchangeItems);
    } catch (error: any) {
      throw new BadRequestException(error?.message || 'Sản phẩm doi moi không hợp lệ');
    }

    const refundAmount = resolveReturnRefundAmount({
      hasReturn,
      requestedRefundAmount: dto.refundAmount,
      returnCredit: creditBreakdown.returnCredit,
    });

    const totalCredit = creditBreakdown.totalCredit;
    const itemSummary = buildReturnItemSummary(dto.items, orderItemMap as any);

    return this.prisma.$transaction(async (tx) => {
      const returnRequest = await (tx as any).orderReturnRequest.create({
        data: {
          orderId,
          idempotencyKey: normalizedIdempotencyKey,
          type: dto.type,
          reason: dto.reason ?? null,
          refundAmount,
          refundMethod: hasReturn ? (dto.refundMethod ?? null) : null,
          status: 'APPROVED',
          performedBy: staffId,
          items: {
            create: dto.items.map((item) => ({
              orderItemId: item.orderItemId,
              quantity: item.quantity,
              action: item.action,
              reason: item.reason ?? null,
            })),
          },
          updatedAt: now,
        },
        include: { items: true },
      });

      const stockRestoredItems: string[] = [];
      for (const reqItem of dto.items) {
        if (reqItem.action !== 'RETURN') continue;
        const orderItem = orderItemMap.get(reqItem.orderItemId) as any;
        if (orderItem?.comboId || orderItem?.type === 'combo') {
          const components = Array.isArray(orderItem.comboComponents)
            ? orderItem.comboComponents
            : await (tx as any).orderItemComponent.findMany({
                where: { orderItemId: orderItem.id },
              });
          if (components.length === 0) {
            throw new BadRequestException(
              `Combo ${orderItem.description ?? orderItem.comboId} chua co snapshot thanh phan`,
            );
          }
          for (const component of components) {
            await this.inventoryService.restoreProductBranchStock(tx as any, {
              branchId: order.branchId ?? null,
              productId: component.productId,
              productVariantId: component.productVariantId ?? null,
              quantity: Number(component.quantityPerCombo ?? 0) * Number(reqItem.quantity ?? 0),
              orderId,
              staffId,
              reason: `Hoan kho Combo don #${order.orderNumber}`,
            });
          }
          stockRestoredItems.push(
            `+${reqItem.quantity} x ${orderItem.description ?? orderItem.comboId}`,
          );
          continue;
        }
        if (!orderItem?.productId) continue;
        await this.inventoryService.restoreProductBranchStock(tx as any, {
          branchId: order.branchId ?? null,
          productId: orderItem.productId,
          productVariantId: orderItem.productVariantId ?? null,
          quantity: reqItem.quantity,
          orderId,
          staffId,
          reason: `Tra hang don #${order.orderNumber}`,
        });
        stockRestoredItems.push(
          `+${reqItem.quantity} x ${orderItem.description ?? orderItem.sku ?? orderItem.productVariantId}`,
        );
      }

      const currentReturnQuantityByItemId = buildCurrentReturnQuantityMap(dto.items);
      const newStatus = hasRemainingReturnableProductQuantity(
        order.items as any,
        returnedQuantityByItemId,
        currentReturnQuantityByItemId,
      )
        ? 'PARTIALLY_REFUNDED'
        : 'FULLY_REFUNDED';
      await (tx as any).order.update({
        where: { id: orderId },
        data: { status: newStatus, updatedAt: now },
      });

      await this.timelineService.createTimelineEntry(
        {
          orderId,
          action: 'REFUNDED',
          fromStatus: 'COMPLETED',
          toStatus: newStatus,
          note:
            `Doi/tra: ${itemSummary}` +
            (dto.reason ? ` - Ly do: ${dto.reason}` : '') +
            `. Credit: ${totalCredit.toLocaleString('vi-VN')}d` +
            (stockRestoredItems.length > 0 ? ` | Hoan kho: ${stockRestoredItems.join(', ')}` : ''),
          performedBy: staffId,
          metadata: {
            returnRequestId: returnRequest.id,
            returnFlow: 'ORDER_RETURN_EXCHANGE',
            type: dto.type,
            totalCredit,
            returnCredit: creditBreakdown.returnCredit,
            exchangeCredit: creditBreakdown.exchangeCredit,
            refundAmount,
            hasExchange,
            hasReturn,
            stockRestored: stockRestoredItems,
          },
        },
        tx as any,
      );

      let exchangeOrder: any = null;
      if (hasExchange) {
        const exchangeOrderNumber = await this.generateOrderNumber();
        const creditForExchange = creditBreakdown.exchangeCredit;
        const normalizedExchangeItems =
          exchangeItems.length > 0
            ? await this.orderItemService.validateAndNormalizeCreateItems(
                tx as any,
                exchangeItems as any,
                user?.workspaceId,
              )
            : [];
        const exchangeSubtotal = calculateExchangeOrderSubtotal(normalizedExchangeItems as any);
        const creditAppliedToExchange = Math.min(creditForExchange, exchangeSubtotal);
        const exchangeSurplus = Math.max(0, creditForExchange - exchangeSubtotal);
        const exchangeOrderData = buildExchangeOrderData({
          orderNumber: exchangeOrderNumber,
          sourceOrder: order as any,
          staffId,
          returnRequestId: returnRequest.id,
          creditAmount: creditAppliedToExchange,
          subtotal: exchangeSubtotal,
          createdAt: now,
        });

        exchangeOrder = await (tx as any).order.create({
          data: {
            ...exchangeOrderData,
            ...(normalizedExchangeItems.length > 0
              ? {
                  items: {
                    create: normalizedExchangeItems.map((item: any) =>
                      this.orderItemService.buildOrderItemData(item),
                    ),
                  },
                }
              : {}),
            orderNumber: exchangeOrderNumber,
            customerId: order.customerId,
            customerName:
              (order.customer as any)?.fullName ??
              (order.customer as any)?.name ??
              (order as any).customerName ??
              'Khách lẻ',
            staffId,
            branchId: order.branchId ?? null,
            status: 'PENDING',
            paymentStatus: exchangeOrderData.paymentStatus,
            subtotal: exchangeOrderData.subtotal,
            discount: 0,
            shippingFee: 0,
            total: exchangeOrderData.total,
            paidAmount: creditAppliedToExchange,
            remainingAmount: exchangeOrderData.remainingAmount,
            creditAmount: creditAppliedToExchange,
            linkedReturnId: returnRequest.id,
            notes: formatExchangeOrderNote(order.orderNumber, creditAppliedToExchange),
            createdAt: now,
            updatedAt: now,
          } as any,
          include: { items: true },
        });

        if (typeof (this.orderItemService as any).createComboItemComponents === 'function') {
          await (this.orderItemService as any).createComboItemComponents(
            tx as any,
            exchangeOrder.items ?? [],
            normalizedExchangeItems,
          );
        }

        const autoExportExchangeItems =
          exchangeOrderData.paymentStatus === 'PAID'
            ? (exchangeOrder.items ?? []).filter(
                (item: any) =>
                  ((item.type === 'product' && item.productId) ||
                    (item.type === 'combo' && item.comboId)) &&
                  item.isTemp !== true &&
                  !item.stockExportedAt,
              )
            : [];

        if (autoExportExchangeItems.length > 0) {
          await exportCompletedOrderItems(
            tx as any,
            {
              items: autoExportExchangeItems,
              branchId: order.branchId ?? null,
              orderId: exchangeOrder.id,
              orderNumber: exchangeOrder.orderNumber ?? exchangeOrderNumber,
              staffId,
              exportedAt: now,
            },
            {
              deductProductBranchStock: (transaction, payload) =>
                this.inventoryService.deductProductBranchStock(transaction, {
                  ...payload,
                  reason: formatExchangeStockExportReason(
                    exchangeOrder.orderNumber ?? exchangeOrderNumber,
                  ),
                }),
            },
          );

          await (tx as any).order.update({
            where: { id: exchangeOrder.id },
            data: {
              status: 'COMPLETED',
              completedAt: now,
              stockExportedAt: now,
              stockExportedBy: staffId,
              updatedAt: now,
            } as any,
          });

          await this.timelineService.createStockExportTimelineEntry(
            {
              orderId: exchangeOrder.id,
              fromStatus: 'PENDING',
              toStatus: 'COMPLETED',
              performedBy: staffId,
              occurredAt: now,
              exportedItemCount: autoExportExchangeItems.length,
              pendingTempCount: 0,
              metadata: {
                source: 'EXCHANGE_CREDIT_AUTO_EXPORT',
                returnRequestId: returnRequest.id,
              },
            },
            tx as any,
          );
        }

        if (creditAppliedToExchange > 0) {
          await (tx as any).orderPayment.create({
            data: {
              orderId: exchangeOrder.id,
              method: 'ORDER_CREDIT',
              amount: creditAppliedToExchange,
              note: `Credit từ đơn #${order.orderNumber}`,
              paymentAccountId: null,
              paymentAccountLabel: formatExchangePaymentAccountLabel(order.orderNumber),
              createdAt: now,
            } as any,
          });

          await this.timelineService.createTimelineEntry(
            {
              orderId: exchangeOrder.id,
              action: 'CREATED',
              fromStatus: null,
              toStatus: 'PENDING',
              note: formatExchangeCreditPaymentNote(order.orderNumber, creditAppliedToExchange),
              performedBy: staffId,
              metadata: {
                sourceOrderId: orderId,
                sourceOrderNumber: order.orderNumber,
                returnRequestId: returnRequest.id,
                returnFlow: 'ORDER_RETURN_EXCHANGE',
                creditAmount: creditAppliedToExchange,
                historyLink: {
                  label: `#${order.orderNumber}`,
                  href: `/orders/${orderId}`,
                },
              },
            },
            tx as any,
          );
        }

        const refundSettlementAmount = refundAmount + exchangeSurplus;
        if (refundSettlementAmount > 0) {
          await this.settleRefundAmount(tx as any, {
            order: order as any,
            amount: refundSettlementAmount,
            action: dto.refundSettlementAction,
            refundMethod: dto.refundMethod,
            refundPaymentAccountId: dto.refundPaymentAccountId,
            refundPaymentAccountLabel: dto.refundPaymentAccountLabel,
            note: dto.reason ?? null,
            staffId,
          });
        }
      } else if (refundAmount > 0) {
        await this.settleRefundAmount(tx as any, {
          order: order as any,
          amount: refundAmount,
          action: dto.refundSettlementAction,
          refundMethod: dto.refundMethod,
          refundPaymentAccountId: dto.refundPaymentAccountId,
          refundPaymentAccountLabel: dto.refundPaymentAccountLabel,
          note: dto.reason ?? null,
          staffId,
        });
      }

      await this.paymentService.revokeCustomerPointsForReturn?.(
        tx as any,
        order.customerId,
        returnPointEligibleAmount,
      );

      return {
        returnRequest,
        exchangeOrderId: exchangeOrder?.id ?? null,
        exchangeOrderNumber: exchangeOrder?.orderNumber ?? null,
        totalCredit,
        refundAmount,
      };
    });
  }
}
