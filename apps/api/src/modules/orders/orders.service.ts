import { Injectable } from '@nestjs/common';
import type { JwtPayload } from '@petshop/shared';
import { OrderCreateService } from './application/order-create.service.js';
import { OrderCatalogService } from './application/order-catalog.service.js';
import { OrderDeletionService } from './application/order-deletion.service.js';
import { OrderLifecycleService } from './application/order-lifecycle.service.js';
import { OrderPaymentIntentService } from './application/order-payment-intent.service.js';
import { OrderPaymentService } from './application/order-payment.service.js';
import { OrderQueryService } from './application/order-query.service.js';
import { OrderReturnService } from './application/order-return.service.js';
import { OrderSwapService } from './application/order-swap.service.js';
import { OrderTimelineService } from './application/order-timeline.service.js';
import { OrderUpdateService } from './application/order-update.service.js';
import { CreatePaymentIntentDto } from './dto/create-payment-intent.dto.js';
import { CreateReturnRequestDto } from './dto/create-return-request.dto.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { UpdateOrderDto } from './dto/update-order.dto.js';
import { PayOrderDto } from './dto/pay-order.dto.js';
import { CompleteOrderDto } from './dto/complete-order.dto.js';
import { CancelOrderDto } from './dto/cancel-order.dto.js';
import { RefundOrderDto } from './dto/refund-order.dto.js';
import { SwapGroomingServiceDto } from './dto/swap-grooming-service.dto.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  normalizeBulkUpdateIds,
  sanitizeBulkUpdatePayload,
} from '../../common/utils/bulk-delete.util.js';
import { branchScope } from '../../common/security/tenant-scope.util.js';

type AccessUser = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'workspaceId' | 'branchId' | 'authorizedBranchIds'
>;
export type BulkUpdateOrderDto = Partial<Pick<UpdateOrderDto, 'branchId'>> & {
  status?: string;
  paymentStatus?: string;
  staffId?: string | null;
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly catalog: OrderCatalogService,
    private readonly query: OrderQueryService,
    private readonly createService: OrderCreateService,
    private readonly updateService: OrderUpdateService,
    private readonly payments: OrderPaymentService,
    private readonly paymentIntents: OrderPaymentIntentService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly returns: OrderReturnService,
    private readonly deletions: OrderDeletionService,
    private readonly swaps: OrderSwapService,
    private readonly timeline: OrderTimelineService,
    private readonly db?: DatabaseService,
  ) {}

  getProducts(user?: AccessUser) {
    return this.catalog.getProducts(user);
  }

  getServices(user?: AccessUser) {
    return this.catalog.getServices(user);
  }

  getCombos(user?: AccessUser) {
    return this.catalog.getCombos(user);
  }

  createOrder(
    data: CreateOrderDto,
    staffId: string,
    user?: AccessUser,
    idempotencyKey?: string | null,
  ): Promise<any> {
    return user?.workspaceId || idempotencyKey
      ? this.createService.createOrder(data, staffId, user, idempotencyKey)
      : user
        ? this.createService.createOrder(data, staffId, user)
        : this.createService.createOrder(data, staffId);
  }

  updateOrder(id: string, data: UpdateOrderDto, staffId: string, user?: AccessUser): Promise<any> {
    return this.updateService.updateOrder(id, data, staffId, user);
  }

  listPaymentIntents(id: string, user?: AccessUser) {
    return this.paymentIntents.listPaymentIntents(id, user);
  }

  getPaymentIntentByCode(code: string, user?: AccessUser) {
    return this.paymentIntents.getPaymentIntentByCode(code, user);
  }

  createPaymentIntent(
    id: string,
    dto: CreatePaymentIntentDto,
    user?: AccessUser,
    idempotencyKey?: string | null,
  ) {
    return idempotencyKey
      ? this.paymentIntents.createPaymentIntent(id, dto, user, idempotencyKey)
      : this.paymentIntents.createPaymentIntent(id, dto, user);
  }

  confirmPaymentIntentPaidFromWebhook(
    params: Parameters<OrderPaymentIntentService['confirmPaymentIntentPaidFromWebhook']>[0],
  ) {
    return this.paymentIntents.confirmPaymentIntentPaidFromWebhook(params);
  }

  payOrder(id: string, dto: PayOrderDto, staffId: string, user?: AccessUser): Promise<any> {
    return this.payments.payOrder(id, dto, staffId, user);
  }

  completeOrder(
    id: string,
    dto: CompleteOrderDto,
    staffId: string,
    user?: AccessUser,
  ): Promise<any> {
    return this.lifecycle.completeOrder(id, dto, staffId, user);
  }

  cancelOrder(id: string, dto: CancelOrderDto, staffId: string, user?: AccessUser): Promise<any> {
    return this.lifecycle.cancelOrder(id, dto, staffId, user);
  }

  deleteOrderCascade(
    id: string,
    staffId: string,
    user?: AccessUser,
  ): Promise<{ success: true; deletedIds: string[]; deletedOrderNumbers: string[] }> {
    return this.deletions.deleteOrderCascade(id, staffId, user);
  }

  bulkDeleteOrders(ids: string[], staffId: string, user?: AccessUser) {
    return this.deletions.bulkDeleteOrders(ids, staffId, user);
  }

  async bulkUpdateOrders(ids: unknown, updates: BulkUpdateOrderDto, user?: AccessUser) {
    if (!this.db) {
      throw new Error('DatabaseService is required for bulkUpdateOrders');
    }
    if (updates.branchId !== undefined) branchScope(user, updates.branchId);
    const normalizedIds = normalizeBulkUpdateIds(ids);
    const payload = sanitizeBulkUpdatePayload<BulkUpdateOrderDto>(updates, [
      'status',
      'paymentStatus',
      'branchId',
      'staffId',
    ]);
    const result = await this.db.order.updateMany({
      where: { id: { in: normalizedIds }, ...branchScope(user) },
      data: payload as any,
    });
    return { success: true, updatedIds: normalizedIds, updatedCount: result.count };
  }

  refundOrder(id: string, dto: RefundOrderDto, staffId: string, user?: AccessUser): Promise<any> {
    return this.returns.refundOrder(id, dto, staffId, user);
  }

  removeOrderItem(orderId: string, itemId: string, user?: AccessUser): Promise<any> {
    return this.returns.removeOrderItem(orderId, itemId, user);
  }

  findAll(params?: Parameters<OrderQueryService['findAll']>[0], user?: AccessUser): Promise<any> {
    return this.query.findAll(params, user);
  }

  findOne(id: string, user?: AccessUser): Promise<any> {
    return this.query.findOne(id, user);
  }

  getOrderTimeline(orderId: string, user: AccessUser) {
    return this.timeline.getOrderTimeline(orderId, user);
  }

  approveOrder(id: string, dto: { note?: string }, staffId: string, user: AccessUser) {
    return this.lifecycle.approveOrder(id, dto, staffId, user);
  }

  exportStock(
    id: string,
    dto: { note?: string; confirmServiceReturn?: boolean },
    staffId: string,
    user: AccessUser,
  ) {
    return this.lifecycle.exportStock(id, dto, staffId, user);
  }

  settleOrder(
    id: string,
    dto: { note?: string; additionalPayments?: any[] },
    staffId: string,
    user: AccessUser,
  ) {
    return this.lifecycle.settleOrder(id, dto, staffId, user);
  }

  getTimeline(orderId: string) {
    return this.timeline.getTimeline(orderId);
  }

  swapTempItem(
    orderId: string,
    itemId: string,
    dto: Parameters<OrderSwapService['swapTempItem']>[2],
    staffId: string,
    user?: AccessUser,
  ) {
    return this.swaps.swapTempItem(orderId, itemId, dto, staffId, user);
  }

  swapGroomingService(
    orderId: string,
    itemId: string,
    dto: SwapGroomingServiceDto,
    staffId: string,
    user?: AccessUser,
  ) {
    return this.swaps.swapGroomingService(orderId, itemId, dto, staffId, user);
  }

  createReturnRequest(
    orderId: string,
    dto: CreateReturnRequestDto,
    staffId: string,
    user?: AccessUser,
    idempotencyKey?: string | null,
  ): Promise<any> {
    return this.returns.createReturnRequest(orderId, dto, staffId, user, idempotencyKey);
  }
}
