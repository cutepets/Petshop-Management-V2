import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';
import { OrderItemService } from '../domain/order-item.service.js';
import { OrderNumberingService } from '../domain/order-numbering.service.js';
import { CreateOrderDto } from '../dto/create-order.dto.js';
import { applyCreateOrderPostActions } from './order-create.application.js';
import { OrderInventoryService } from './order-inventory.service.js';
import { OrderPaymentService } from './order-payment.service.js';
import { OrderServiceSyncService } from './order-service-sync.service.js';
import { buildCreateOrderDraft } from './order-workflow.application.js';
import { createOrderFinanceTransaction } from './order-finance.application.js';
import {
  applyHotelCheckInConfirmationToItems,
  getPrimaryHotelPetId,
  splitDepositAcrossTargets,
} from './order-hotel-checkin-confirmation.application.js';
import { PromotionApplicationService } from '../../promotions/promotion-application.service.js';
import { ServicePrepaymentsService } from '../../service-prepayments/service-prepayments.service.js';
import { resolveTenantBranch } from '../../../common/security/tenant-scope.util.js';

type AccessUser = Pick<
  JwtPayload,
  'workspaceId' | 'role' | 'permissions' | 'branchId' | 'authorizedBranchIds' | 'userId'
>;

@Injectable()
export class OrderCreateService {
  private static readonly ORDER_NUMBER_RETRY_LIMIT = 3;

  constructor(
    private readonly prisma: DatabaseService,
    private readonly orderItemService: OrderItemService,
    private readonly numberingService: OrderNumberingService,
    private readonly paymentService: OrderPaymentService,
    private readonly inventoryService: OrderInventoryService,
    private readonly syncService: OrderServiceSyncService,
    private readonly promotionApplication?: PromotionApplicationService,
    private readonly prepaymentService?: ServicePrepaymentsService,
  ) {}

  private async generateOrderNumberFor(prisma: Pick<DatabaseService, 'order'>): Promise<string> {
    return this.numberingService.generateOrderNumber(prisma);
  }

  private isOrderNumberUniqueError(error: unknown): boolean {
    const prismaError = error as {
      code?: string;
      meta?: { target?: string[] | string };
    };
    const target = prismaError?.meta?.target;
    const fields = Array.isArray(target) ? target : typeof target === 'string' ? [target] : [];
    return prismaError?.code === 'P2002' && fields.includes('orderNumber');
  }

  private isOrderIdempotencyError(error: unknown): boolean {
    const prismaError = error as { code?: string; meta?: { target?: string[] | string } };
    const target = prismaError?.meta?.target;
    const fields = Array.isArray(target) ? target : typeof target === 'string' ? [target] : [];
    return prismaError?.code === 'P2002' && fields.includes('idempotencyKey');
  }

  async createOrder(
    data: CreateOrderDto,
    staffId: string,
    user?: AccessUser,
    idempotencyKey?: string | null,
  ): Promise<any> {
    const scopedBranchId = user?.workspaceId
      ? resolveTenantBranch(user, data.branchId ?? user.branchId)
      : (data.branchId ?? null);
    if (user?.workspaceId && !scopedBranchId) {
      throw new BadRequestException('Đơn hàng phải thuộc một chi nhánh trong workspace hiện tại');
    }

    const normalizedIdempotencyKey = idempotencyKey?.trim() || null;
    if (normalizedIdempotencyKey && scopedBranchId) {
      const existing = await this.prisma.order.findFirst({
        where: { branchId: scopedBranchId, idempotencyKey: normalizedIdempotencyKey },
        include: { items: true, payments: true, customer: true },
      });
      if (existing) return existing;
    }

    const { items, payments = [], discount = 0, shippingFee = 0 } = data;

    if (!items || items.length === 0) {
      throw new BadRequestException('Đơn hàng phải có ít nhất 1 sản phẩm');
    }

    const hotelConfirmedItems = applyHotelCheckInConfirmationToItems(
      items as any[],
      data.hotelCheckInConfirmation as any,
    );
    const normalizedPayments = await this.paymentService.normalizePayments(
      this.prisma as any,
      payments,
    );
    const promotionDraft = this.promotionApplication
      ? await this.promotionApplication.applyToOrderDraft({
          branchId: scopedBranchId,
          customerId: data.customerId ?? null,
          items: hotelConfirmedItems as any,
          manualDiscount: data.manualDiscount ?? discount,
          voucherCode: data.voucherCode ?? null,
          actor: user,
        })
      : {
          result: { enabled: false, previewToken: '', promotionDiscount: 0 } as any,
          discount,
          promotionDiscount: 0,
          manualDiscount: discount,
          items: hotelConfirmedItems,
        };
    const orderItems = promotionDraft.items as CreateOrderDto['items'];

    const { orderType, orderStatus, paymentStatus, subtotal, total, totalPaid, remainingAmount } =
      buildCreateOrderDraft({
        items: orderItems,
        payments: normalizedPayments,
        discount: promotionDraft.discount,
        shippingFee,
      });

    for (let attempt = 1; attempt <= OrderCreateService.ORDER_NUMBER_RETRY_LIMIT; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const normalizedItems = user?.workspaceId
            ? await this.orderItemService.validateAndNormalizeCreateItems(
                tx as any,
                orderItems,
                user.workspaceId,
              )
            : await this.orderItemService.validateAndNormalizeCreateItems(tx as any, orderItems);
          const orderNumber = await this.generateOrderNumberFor(tx as any);

          const order = await tx.order.create({
            data: {
              orderNumber,
              customerName: data.customerName,
              customerId: data.customerId ?? null,
              staffId,
              branchId: scopedBranchId,
              idempotencyKey: normalizedIdempotencyKey,
              status: orderStatus as any,
              paymentStatus: paymentStatus as any,
              completedAt: orderStatus === 'COMPLETED' ? new Date() : null,
              stockExportedAt: orderStatus === 'COMPLETED' ? new Date() : null,
              stockExportedBy: orderStatus === 'COMPLETED' ? staffId : null,
              subtotal,
              discount: promotionDraft.discount,
              manualDiscount: promotionDraft.manualDiscount,
              promotionDiscount: promotionDraft.promotionDiscount,
              promotionSnapshot: promotionDraft.result as any,
              promotionPreviewToken: promotionDraft.result.previewToken,
              shippingFee,
              total,
              paidAmount: totalPaid,
              remainingAmount,
              notes: data.notes ?? null,
              items: {
                create: normalizedItems.map((item) =>
                  this.orderItemService.buildOrderItemData(item),
                ),
              },
              payments: {
                create: normalizedPayments.map((payment) => ({
                  method: payment.method,
                  amount: payment.amount,
                  note: payment.note ?? null,
                  paymentAccountId: payment.paymentAccountId ?? null,
                  paymentAccountLabel: payment.paymentAccountLabel ?? null,
                })),
              },
            } as any,
            include: {
              items: true,
              payments: true,
              customer: true,
            },
          });

          if (typeof (this.orderItemService as any).createComboItemComponents === 'function') {
            await (this.orderItemService as any).createComboItemComponents(
              tx as any,
              (order as any).items,
              normalizedItems,
            );
          }

          await applyCreateOrderPostActions(
            {
              order: {
                id: order.id,
                orderNumber: order.orderNumber,
                createdAt: order.createdAt,
                completedAt: order.completedAt,
                branchId: order.branchId ?? null,
                items: (order as any).items.map((item: any) => ({
                  id: item.id,
                  productId: item.productId ?? null,
                  productVariantId: item.productVariantId ?? null,
                  comboId: item.comboId ?? null,
                  quantity: item.quantity,
                  subtotal: item.subtotal,
                  unitPrice: item.unitPrice,
                  discountItem: item.discountItem,
                  promotionDiscount: item.promotionDiscount,
                  promotionSnapshot: item.promotionSnapshot,
                  promotionRedemptionId: item.promotionRedemptionId,
                  isPromotionGift: item.isPromotionGift,
                })),
              },
              normalizedItems,
              orderType,
              orderStatus,
              paymentStatus,
              normalizedPayments,
              customerId: data.customerId ?? null,
              branchId: scopedBranchId,
              total,
              notes: data.notes ?? null,
              staffId,
            },
            {
              handleQuickProductItem: async ({
                item,
                orderItem,
                order,
                branchId,
                orderStatus,
                staffId,
              }) => {
                if (item.comboId) {
                  const components = await (tx as any).orderItemComponent.findMany({
                    where: { orderItemId: orderItem.id },
                  });
                  for (const component of components) {
                    await this.inventoryService.deductProductBranchStock(tx as any, {
                      branchId,
                      productId: component.productId,
                      productVariantId: component.productVariantId ?? null,
                      quantity: Number(component.quantity ?? 0),
                      orderId: order.id,
                      staffId,
                      reason: `Ban hang Combo don ${order.orderNumber}`,
                    });
                    await (tx as any).orderItemComponent.update({
                      where: { id: component.id },
                      data: { stockExportedAt: order.completedAt ?? new Date() },
                    });
                  }
                  await tx.orderItem.update({
                    where: { id: orderItem.id },
                    data: {
                      stockExportedAt: order.completedAt ?? new Date(),
                      stockExportedBy: staffId,
                    } as any,
                  });
                  return;
                }

                const product = await tx.product.findUnique({
                  where: { id: item.productId },
                });
                if (!product)
                  throw new BadRequestException(`Sản phẩm ${item.productId} không tồn tại`);

                if (orderStatus === 'COMPLETED') {
                  await this.inventoryService.deductProductBranchStock(tx as any, {
                    branchId,
                    productId: item.productId,
                    productVariantId: item.productVariantId ?? null,
                    quantity: item.quantity,
                    orderId: order.id,
                    staffId,
                    reason: `Bán hàng đơn ${order.orderNumber}`,
                  });

                  await tx.orderItem.update({
                    where: { id: orderItem.id },
                    data: {
                      stockExportedAt: order.completedAt ?? new Date(),
                      stockExportedBy: staffId,
                    } as any,
                  });
                }
              },
              syncGroomingSession: ({ item, orderItem, order, customerId, branchId, staffId }) =>
                this.syncService.syncGroomingSession(tx as any, {
                  orderId: order.id,
                  orderItemId: orderItem.id,
                  customerId,
                  branchId,
                  serviceId: item.serviceId ?? null,
                  orderCreatedAt: order.createdAt,
                  staffId,
                  item,
                }),
              syncHotelStay: ({ item, orderItem, order, customerId, branchId }) =>
                this.syncService.syncHotelStay(tx as any, {
                  orderId: order.id,
                  orderItemId: orderItem.id,
                  customerId,
                  branchId,
                  orderCreatedAt: order.createdAt,
                  item,
                }),
              syncGroupedHotelStay: ({ entries, order, customerId, branchId }) =>
                this.syncService.syncGroupedHotelStay(tx as any, {
                  entries,
                  order,
                  customerId,
                  branchId,
                }),
              recordInitialPayments: async ({
                order,
                normalizedPayments,
                notes,
                staffId,
                serviceTraceParts,
              }) => {
                const pointPaymentTotal = normalizedPayments
                  .filter((payment) => payment.method === 'POINTS')
                  .reduce((sum, payment) => sum + payment.amount, 0);
                if (pointPaymentTotal > 0) {
                  if (!data.customerId) {
                    throw new BadRequestException(
                      'Phải thiet lap khách hàng de thanh toán bang diem',
                    );
                  }
                  const customer = await (tx as any).customer.findUnique({
                    where: { id: data.customerId },
                  });
                  const sysConfig = await (tx as any).systemConfig.findFirst({
                    select: { loyaltyPointValue: true },
                  });
                  const pointRedemptionRate = Number(sysConfig?.loyaltyPointValue ?? 1) || 1;
                  const pointsToDeduct = Math.ceil(pointPaymentTotal / pointRedemptionRate);
                  if (!customer || customer.points < pointsToDeduct) {
                    throw new BadRequestException('Khách hàng không du diem de thanh toán');
                  }
                  await (tx as any).customer.update({
                    where: { id: customer.id },
                    data: {
                      points: { decrement: pointsToDeduct },
                      pointsUsed: { increment: pointsToDeduct },
                    },
                  });
                }

                for (const payment of normalizedPayments) {
                  if (payment.amount <= 0) continue;

                  if (payment.method !== 'POINTS') {
                    const label = this.paymentService.getPaymentLabel(payment.method);
                    await createOrderFinanceTransaction(
                      tx as any,
                      {
                        getPaymentLabel: (method) => this.paymentService.getPaymentLabel(method),
                        buildServiceTraceTags: (parts) =>
                          this.paymentService.buildServiceTraceTags(parts),
                        mergeTransactionNotes: (note, parts) =>
                          this.paymentService.mergeTransactionNotes(note, parts),
                        generateVoucherNumber: () =>
                          this.paymentService.generateVoucherNumberFor(tx as any, 'INCOME'),
                      },
                      {
                        order: {
                          id: order.id,
                          orderNumber: order.orderNumber,
                          branchId: scopedBranchId,
                          customerId: data.customerId ?? null,
                          customerName: data.customerName,
                        },
                        type: 'INCOME',
                        amount: payment.amount,
                        paymentMethod: payment.method,
                        paymentAccountId: payment.paymentAccountId ?? null,
                        paymentAccountLabel: payment.paymentAccountLabel ?? null,
                        description: `Thu từ đơn hàng ${order.orderNumber} - ${label}`,
                        note: payment.note ?? notes ?? null,
                        source: 'ORDER_PAYMENT',
                        staffId,
                        traceParts: serviceTraceParts,
                      },
                    );
                  }

                  if (payment.method === 'POINTS') {
                    await (tx as any).orderPayment.create({
                      data: {
                        orderId: order.id,
                        method: payment.method,
                        amount: payment.amount,
                        note: payment.note ?? notes ?? null,
                        paymentAccountId: payment.paymentAccountId ?? null,
                        paymentAccountLabel: payment.paymentAccountLabel ?? null,
                      },
                    });
                  }
                }
              },
              incrementCustomerStats: (customerId, total, items) =>
                this.paymentService.incrementCustomerStats(tx as any, customerId, total, items),
              applyCompletedProductSalesDelta: ({ order }) =>
                this.inventoryService.applyCompletedProductSalesDelta(tx as any, {
                  completedAt: order.completedAt ?? order.createdAt,
                  branchId: order.branchId ?? null,
                  items: order.items.map((item) => ({
                    productId: item.productId ?? null,
                    productVariantId: item.productVariantId ?? null,
                    quantity: item.quantity,
                    subtotal: item.subtotal,
                  })),
                }),
              createQuickStockExportTimeline: async ({ order, physicalItemCount, staffId }) => {
                await tx.orderTimeline.create({
                  data: {
                    orderId: order.id,
                    action: 'STOCK_EXPORTED',
                    fromStatus: null,
                    toStatus: 'COMPLETED',
                    note: `Xuất kho ${physicalItemCount} sản phẩm`,
                    performedBy: staffId,
                    metadata: { source: 'POS_CREATE' },
                    createdAt: order.completedAt ?? new Date(),
                  } as any,
                });
              },
            },
          );

          await this.promotionApplication?.recordRedemptions(tx as any, {
            order: {
              id: order.id,
              orderNumber: order.orderNumber,
              customerId: order.customerId ?? null,
              branchId: order.branchId ?? null,
            },
            staffId,
            preview: promotionDraft.result,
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

            if (data.customerId && scopedBranchId && hotelPetId) {
              if (!paymentMethod) {
                throw new BadRequestException('Cần chọn hình thức cọc khi thu tiền cọc hotel');
              }

              const createdPrepayment = await this.prepaymentService.createPrepayment(
                {
                  branchId: scopedBranchId,
                  customerId: data.customerId,
                  petId: hotelPetId,
                  serviceType: 'HOTEL',
                  amount: Number(data.hotelCheckInConfirmation.depositAmount),
                  paymentMethod,
                  paymentAccountId: data.hotelCheckInConfirmation.paymentAccountId,
                  paymentAccountLabel: data.hotelCheckInConfirmation.paymentAccountLabel,
                  notes: `Coc tao dịch vụ ${order.orderNumber}`,
                  createdBy: staffId,
                },
                tx as any,
              );

              await this.prepaymentService.applyToOrder(
                {
                  prepaymentId: createdPrepayment.id,
                  orderId: order.id,
                  amount: Number(data.hotelCheckInConfirmation.depositAmount),
                  customerId: data.customerId,
                  branchId: scopedBranchId,
                  petId: hotelPetId,
                  serviceType: 'HOTEL',
                  createdBy: staffId,
                },
                tx as any,
              );

              if (typeof (tx as any).hotelStay?.findMany === 'function') {
                const targetStays = await (tx as any).hotelStay.findMany({
                  where: {
                    orderId: order.id,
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

              const nextPaidAmount =
                Number(order.paidAmount ?? 0) + Number(data.hotelCheckInConfirmation.depositAmount);
              Object.assign(order, {
                paidAmount: nextPaidAmount,
                remainingAmount: Math.max(0, Number(order.total ?? total) - nextPaidAmount),
                paymentStatus:
                  nextPaidAmount >= Number(order.total ?? total)
                    ? 'PAID'
                    : nextPaidAmount > 0
                      ? 'PARTIAL'
                      : 'UNPAID',
              });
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
                  orderId: order.id,
                  amount: application.amount,
                  customerId: data.customerId ?? undefined,
                  branchId: scopedBranchId ?? undefined,
                  petId: hotelPetId,
                  serviceType: 'HOTEL',
                  createdBy: staffId,
                },
                tx as any,
              );
            }
          }

          return order;
        });
      } catch (error) {
        if (this.isOrderIdempotencyError(error) && normalizedIdempotencyKey && scopedBranchId) {
          const existing = await this.prisma.order.findFirst({
            where: { branchId: scopedBranchId, idempotencyKey: normalizedIdempotencyKey },
            include: { items: true, payments: true, customer: true },
          });
          if (existing) return existing;
          throw new ConflictException('Idempotency key is already bound to another order');
        }
        if (
          !this.isOrderNumberUniqueError(error) ||
          attempt === OrderCreateService.ORDER_NUMBER_RETRY_LIMIT
        ) {
          throw error;
        }
      }
    }

    throw new BadRequestException('Không the tao ma đơn hàng moi');
  }
}
