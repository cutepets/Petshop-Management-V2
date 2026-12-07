import { BadRequestException } from '@nestjs/common';
import { OrderReturnService } from './order-return.service.js';

describe('OrderReturnService', () => {
  const buildService = () => {
    const prisma = {
      order: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(),
      systemConfig: { findFirst: jest.fn() },
    };
    const accessService = { assertOrderScope: jest.fn() };
    const numberingService = { generateOrderNumber: jest.fn() };
    const orderItemService = {
      validateAndNormalizeCreateItems: jest.fn(),
      buildOrderItemData: jest.fn(),
    };
    const inventoryService = {
      restoreProductBranchStock: jest.fn(),
      deductProductBranchStock: jest.fn(),
    };
    const timelineService = {
      createTimelineEntry: jest.fn(),
      createStockExportTimelineEntry: jest.fn(),
    };
    const paymentService = {
      resolvePaymentAccount: jest.fn().mockResolvedValue({
        paymentMethod: 'CASH',
        paymentAccountId: null,
        paymentAccountLabel: null,
      }),
      getPaymentLabel: jest.fn().mockReturnValue('Tiền mặt'),
      createOrderTransaction: jest.fn().mockResolvedValue({ id: 'tx-1' }),
      updateCustomerDebt: jest.fn().mockResolvedValue(undefined),
    };

    return {
      prisma,
      timelineService,
      paymentService,
      service: new OrderReturnService(
        prisma as any,
        accessService as any,
        numberingService as any,
        orderItemService as any,
        inventoryService as any,
        timelineService as any,
        paymentService as any,
      ),
    };
  };

  it('rejects removing items from completed orders', async () => {
    const { prisma, service } = buildService();
    prisma.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: 'COMPLETED',
      items: [{ id: 'item-1' }],
    });

    await expect(service.removeOrderItem('order-1', 'item-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('removes an item and recalculates totals', async () => {
    const { prisma, service } = buildService();
    prisma.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: 'PENDING',
      shippingFee: 5_000,
      discount: 1_000,
      paidAmount: 10_000,
      items: [
        { id: 'item-1', subtotal: 20_000, groomingSessionId: 'gs-1', hotelStayId: null },
        { id: 'item-2', subtotal: 15_000, groomingSessionId: null, hotelStayId: null },
      ],
    });
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        groomingSession: { update: jest.fn() },
        hotelStay: { findUnique: jest.fn(), update: jest.fn() },
        orderItem: { delete: jest.fn() },
        order: {
          update: jest
            .fn()
            .mockResolvedValue({ id: 'order-1', total: 19_000, remainingAmount: 9_000 }),
        },
      }),
    );

    const result = await service.removeOrderItem('order-1', 'item-1');

    expect(result.total).toBe(19_000);
    expect(result.remainingAmount).toBe(9_000);
  });

  it('creates an expense transaction when refund settlement is paid out', async () => {
    const { prisma, service, paymentService } = buildService();
    const order = {
      id: 'order-1',
      orderNumber: 'DH260507003',
      status: 'COMPLETED',
      completedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      customerId: 'customer-1',
      customerName: 'Chi Thao',
      customer: { fullName: 'Chi Thao' },
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'product',
          quantity: 1,
          unitPrice: 90_000,
          discountItem: 0,
          productId: 'product-1',
          productVariantId: 'variant-1',
          description: 'Pate',
        },
      ],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    (prisma.systemConfig.findFirst as jest.Mock).mockResolvedValue({ orderReturnWindowDays: 7 });
    const tx = {
      orderReturnRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'return-1', items: [] }),
      },
      order: { update: jest.fn().mockResolvedValue({ id: 'order-1' }) },
    };
    (prisma as any).orderReturnRequest = { findMany: jest.fn().mockResolvedValue([]) };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));

    await service.createReturnRequest(
      'order-1',
      {
        type: 'PARTIAL',
        items: [{ orderItemId: 'item-1', quantity: 1, action: 'RETURN' }],
        refundAmount: 90_000,
        refundMethod: 'CASH',
        refundSettlementAction: 'EXPENSE',
      } as any,
      'staff-1',
    );

    expect(paymentService.createOrderTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        order: expect.objectContaining({
          id: 'order-1',
          orderNumber: 'DH260507003',
          customerId: 'customer-1',
          customerName: 'Chi Thao',
        }),
        type: 'EXPENSE',
        amount: 90_000,
        paymentMethod: 'CASH',
        paymentAccountLabel: 'Tiền mặt',
        description: 'Hoan tien doi/tra hang DH260507003',
        source: 'ORDER_ADJUSTMENT',
        staffId: 'staff-1',
      }),
    );
    expect(paymentService.updateCustomerDebt).not.toHaveBeenCalled();
  });

  it('keeps refund as customer credit by reducing customer debt', async () => {
    const { prisma, service, paymentService } = buildService();
    const order = {
      id: 'order-1',
      orderNumber: 'DH260507003',
      status: 'COMPLETED',
      completedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      customerId: 'customer-1',
      customerName: 'Chi Thao',
      customer: { fullName: 'Chi Thao' },
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'product',
          quantity: 1,
          unitPrice: 90_000,
          discountItem: 0,
          productId: 'product-1',
          productVariantId: 'variant-1',
          description: 'Pate',
        },
      ],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    (prisma.systemConfig.findFirst as jest.Mock).mockResolvedValue({ orderReturnWindowDays: 7 });
    const tx = {
      orderReturnRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'return-1', items: [] }),
      },
      order: { update: jest.fn().mockResolvedValue({ id: 'order-1' }) },
    };
    (prisma as any).orderReturnRequest = { findMany: jest.fn().mockResolvedValue([]) };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));

    await service.createReturnRequest(
      'order-1',
      {
        type: 'PARTIAL',
        items: [{ orderItemId: 'item-1', quantity: 1, action: 'RETURN' }],
        refundAmount: 90_000,
        refundMethod: 'CASH',
        refundSettlementAction: 'KEEP_CREDIT',
      } as any,
      'staff-1',
    );

    expect(paymentService.updateCustomerDebt).toHaveBeenCalledWith(tx, 'customer-1', -90_000);
    expect(paymentService.createOrderTransaction).not.toHaveBeenCalled();
  });

  it('returns the existing request when a return idempotency key is replayed', async () => {
    const { prisma, service } = buildService();
    const existingRequest = {
      id: 'return-existing',
      status: 'PENDING',
      refundAmount: 90_000,
      items: [],
    };
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      status: 'COMPLETED',
      branchId: 'branch-1',
      items: [],
    });
    (prisma as any).orderReturnRequest = {
      findFirst: jest.fn().mockResolvedValue(existingRequest),
    };

    const result = await service.createReturnRequest(
      'order-1',
      { type: 'PARTIAL', items: [] } as any,
      'staff-1',
      { workspaceId: 'workspace-a', authorizedBranchIds: ['branch-1'] } as any,
      'return-key-1',
    );

    expect(result).toEqual(
      expect.objectContaining({
        idempotent: true,
        returnRequest: existingRequest,
      }),
    );
    expect((prisma as any).orderReturnRequest.findFirst).toHaveBeenCalledWith({
      where: { orderId: 'order-1', idempotencyKey: 'return-key-1' },
      include: { items: true },
    });
  });

  it('restores each Combo component proportionally and keeps partial return status', async () => {
    const { prisma, service } = buildService();
    const order = {
      id: 'order-1',
      orderNumber: 'DH260507004',
      status: 'COMPLETED',
      completedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      customerId: null,
      customerName: 'Khach le',
      customer: null,
      branchId: 'branch-1',
      items: [
        {
          id: 'item-combo',
          type: 'combo',
          comboId: 'combo-1',
          quantity: 5,
          unitPrice: 500_000,
          discountItem: 0,
          description: 'Goi A/B/C',
          comboComponents: [
            { productId: 'product-a', productVariantId: null, quantityPerCombo: 1, quantity: 5 },
            { productId: 'product-b', productVariantId: null, quantityPerCombo: 2, quantity: 10 },
            { productId: 'product-c', productVariantId: null, quantityPerCombo: 3, quantity: 15 },
          ],
        },
      ],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    (prisma.systemConfig.findFirst as jest.Mock).mockResolvedValue({ orderReturnWindowDays: 7 });
    (prisma as any).orderReturnRequest = { findMany: jest.fn().mockResolvedValue([]) };
    const tx = {
      orderReturnRequest: {
        create: jest.fn().mockResolvedValue({ id: 'return-1', items: [] }),
      },
      order: {
        update: jest.fn().mockResolvedValue({ id: 'order-1', status: 'PARTIALLY_REFUNDED' }),
      },
    };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));

    await service.createReturnRequest(
      'order-1',
      {
        type: 'PARTIAL',
        items: [{ orderItemId: 'item-combo', quantity: 2, action: 'RETURN' }],
      } as any,
      'staff-1',
    );

    expect(
      (service as any).inventoryService.restoreProductBranchStock.mock.calls.map(
        ([, payload]: any[]) => payload.quantity,
      ),
    ).toEqual([2, 4, 6]);
    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PARTIALLY_REFUNDED' }),
      }),
    );
  });
});
