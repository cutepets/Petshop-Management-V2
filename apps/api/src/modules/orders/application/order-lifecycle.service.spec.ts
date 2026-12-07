import { BadRequestException } from '@nestjs/common';
import { OrderLifecycleService } from './order-lifecycle.service.js';

describe('OrderLifecycleService', () => {
  const buildService = () => {
    const prisma = {
      order: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
      groomingSession: { findUnique: jest.fn() },
      hotelStay: { findUnique: jest.fn() },
    };
    const accessService = { assertOrderScope: jest.fn() };
    const queryService = { findOne: jest.fn().mockResolvedValue({ id: 'order-1' }) };
    const paymentService = {
      normalizePayments: jest.fn().mockResolvedValue([]),
      buildOrderServiceTraceParts: jest.fn().mockReturnValue([]),
      recordOrderPayments: jest.fn(),
      resolvePaymentAccount: jest.fn(),
      createOrderTransaction: jest.fn(),
      updateCustomerDebt: jest.fn(),
      incrementCustomerStats: jest.fn(),
    };
    const paymentIntentService = { expirePendingPaymentIntents: jest.fn() };
    const inventoryService = {
      deductProductBranchStock: jest.fn(),
      restoreProductBranchStock: jest.fn(),
      applyCompletedProductSalesDelta: jest.fn(),
    };
    const timelineService = {
      createTimelineEntry: jest.fn(),
      createStockExportTimelineEntry: jest.fn(),
    };

    return {
      prisma,
      inventoryService,
      queryService,
      timelineService,
      service: new OrderLifecycleService(
        prisma as any,
        accessService as any,
        queryService as any,
        paymentService as any,
        paymentIntentService as any,
        inventoryService as any,
        timelineService as any,
      ),
    };
  };

  it('rejects completing an already completed order', async () => {
    const { prisma, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH1',
      status: 'COMPLETED',
      items: [],
      customer: null,
    });

    await expect(service.completeOrder('order-1', {} as any, 'staff-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('approves pending orders and reloads the enriched view', async () => {
    const { prisma, queryService, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH1',
      status: 'PENDING',
      branchId: 'branch-1',
      items: [],
    });
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: jest.fn() },
      }),
    );

    await service.approveOrder('order-1', { note: 'ok' }, 'staff-1', { userId: 'u1' } as any);

    expect(timelineService.createTimelineEntry).toHaveBeenCalled();
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', { userId: 'u1' });
  });

  it('completes a paid service order when stock export finishes', async () => {
    const { prisma, queryService, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428003',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'hotel',
          productId: null,
          groomingSession: null,
          hotelStay: { id: 'stay-1', status: 'CHECKED_OUT' },
        },
        {
          id: 'item-2',
          type: 'product',
          productId: 'product-1',
          productVariantId: null,
          quantity: 1,
          isTemp: false,
          stockExportedAt: null,
          groomingSession: null,
          hotelStay: null,
        },
      ],
    });
    const orderUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: orderUpdate },
        orderItem: { update: jest.fn() },
      }),
    );

    await service.exportStock('DH260428003', { note: 'done' }, 'staff-1', { userId: 'u1' } as any);

    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        completedAt: expect.any(Date),
        stockExportedAt: expect.any(Date),
        stockExportedBy: 'staff-1',
      }),
    });
    expect(timelineService.createStockExportTimelineEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        fromStatus: 'PROCESSING',
        toStatus: 'COMPLETED',
        exportedItemCount: 1,
      }),
      expect.any(Object),
    );
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', { userId: 'u1' });
  });

  it('marks a paid service-only grooming order exported and completed when the pet has been returned', async () => {
    const { prisma, queryService, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428002',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-1', status: 'RETURNED' },
          hotelStay: null,
        },
      ],
    });
    const orderUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: orderUpdate },
        orderItem: { update: jest.fn() },
      }),
    );

    await service.exportStock('DH260428002', { note: 'done' }, 'staff-1', { userId: 'u1' } as any);

    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        completedAt: expect.any(Date),
        stockExportedAt: expect.any(Date),
        stockExportedBy: 'staff-1',
      }),
    });
    expect(timelineService.createStockExportTimelineEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        fromStatus: 'PROCESSING',
        toStatus: 'COMPLETED',
        exportedItemCount: 0,
        metadata: { hasServiceItems: true },
      }),
      expect.any(Object),
    );
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', { userId: 'u1' });
  });

  it('requires confirmation before exporting orders with unfinished services', async () => {
    const { prisma, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428004',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-1', status: 'IN_PROGRESS' },
          hotelStay: null,
        },
      ],
    });

    await expect(
      service.exportStock('DH260428004', {}, 'staff-1', { userId: 'u1' } as any),
    ).rejects.toThrow('Cần xác nhận cập nhật đã trả cho dịch vụ trước khi xuất kho.');

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('exports product-only orders without service confirmation', async () => {
    const { prisma, inventoryService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428006',
      status: 'PENDING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'product',
          productId: 'product-1',
          productVariantId: null,
          quantity: 1,
          isTemp: false,
          stockExportedAt: null,
          groomingSession: null,
          hotelStay: null,
        },
      ],
    });
    const orderUpdate = jest.fn();
    const orderItemUpdate = jest.fn();
    const groomingUpdate = jest.fn();
    const hotelUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: orderUpdate },
        orderItem: { update: orderItemUpdate },
        groomingSession: { update: groomingUpdate },
        hotelStay: { update: hotelUpdate },
      }),
    );

    await service.exportStock('DH260428006', {}, 'staff-1', { userId: 'u1' } as any);

    expect(inventoryService.deductProductBranchStock).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        productId: 'product-1',
        quantity: 1,
      }),
    );
    expect(groomingUpdate).not.toHaveBeenCalled();
    expect(hotelUpdate).not.toHaveBeenCalled();
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        stockExportedAt: expect.any(Date),
        stockExportedBy: 'staff-1',
      }),
    });
  });

  it('confirms service-only orders and completes them', async () => {
    const { prisma, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428007',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-1', status: 'COMPLETED' },
          hotelStay: null,
        },
      ],
    });
    const orderUpdate = jest.fn();
    const groomingUpdate = jest.fn();
    const hotelUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: orderUpdate },
        orderItem: { update: jest.fn() },
        groomingSession: { update: groomingUpdate },
        hotelStay: { update: hotelUpdate },
      }),
    );

    await service.exportStock('DH260428007', { confirmServiceReturn: true }, 'staff-1', {
      userId: 'u1',
    } as any);

    expect(groomingUpdate).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: expect.objectContaining({
        status: 'RETURNED',
        endTime: expect.any(Date),
      }),
    });
    expect(hotelUpdate).not.toHaveBeenCalled();
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        completedAt: expect.any(Date),
      }),
    });
    expect(timelineService.createStockExportTimelineEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        exportedItemCount: 0,
        metadata: {
          hasServiceItems: true,
          autoReturnedGroomingCount: 1,
          autoCheckedOutHotelCount: 0,
        },
      }),
      expect.any(Object),
    );
  });

  it('does not update services already returned checked out or cancelled', async () => {
    const { prisma, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428008',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-1', status: 'RETURNED' },
          hotelStay: null,
        },
        {
          id: 'item-2',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-2', status: 'CANCELLED' },
          hotelStay: null,
        },
        {
          id: 'item-3',
          type: 'hotel',
          productId: null,
          groomingSession: null,
          hotelStay: { id: 'stay-1', status: 'CHECKED_OUT' },
        },
        {
          id: 'item-4',
          type: 'hotel',
          productId: null,
          groomingSession: null,
          hotelStay: { id: 'stay-2', status: 'CANCELLED' },
        },
      ],
    });
    const groomingUpdate = jest.fn();
    const hotelUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: jest.fn() },
        orderItem: { update: jest.fn() },
        groomingSession: { update: groomingUpdate },
        hotelStay: { update: hotelUpdate },
      }),
    );

    await service.exportStock('DH260428008', { confirmServiceReturn: true }, 'staff-1', {
      userId: 'u1',
    } as any);

    expect(groomingUpdate).not.toHaveBeenCalled();
    expect(hotelUpdate).not.toHaveBeenCalled();
    expect(timelineService.createStockExportTimelineEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { hasServiceItems: true },
      }),
      expect.any(Object),
    );
  });

  it('confirms unfinished services and exports product stock in one operation', async () => {
    const { prisma, queryService, timelineService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      orderNumber: 'DH260428005',
      status: 'PROCESSING',
      paymentStatus: 'PAID',
      branchId: 'branch-1',
      items: [
        {
          id: 'item-1',
          type: 'grooming',
          productId: null,
          groomingSession: { id: 'session-1', status: 'IN_PROGRESS' },
          hotelStay: null,
        },
        {
          id: 'item-2',
          type: 'hotel',
          productId: null,
          groomingSession: null,
          hotelStay: { id: 'stay-1', status: 'IN_HOUSE' },
        },
        {
          id: 'item-3',
          type: 'product',
          productId: 'product-1',
          productVariantId: 'variant-1',
          quantity: 2,
          isTemp: false,
          stockExportedAt: null,
          groomingSession: null,
          hotelStay: null,
        },
      ],
    });
    const orderUpdate = jest.fn();
    const groomingUpdate = jest.fn();
    const hotelUpdate = jest.fn();
    const orderItemUpdate = jest.fn();
    prisma.$transaction.mockImplementation(async (callback: any) =>
      callback({
        order: { update: orderUpdate },
        orderItem: { update: orderItemUpdate },
        groomingSession: { update: groomingUpdate },
        hotelStay: { update: hotelUpdate },
      }),
    );

    await service.exportStock('DH260428005', { confirmServiceReturn: true } as any, 'staff-1', {
      userId: 'u1',
    } as any);

    expect(groomingUpdate).toHaveBeenCalledWith({
      where: { id: 'session-1' },
      data: expect.objectContaining({
        status: 'RETURNED',
        endTime: expect.any(Date),
      }),
    });
    expect(hotelUpdate).toHaveBeenCalledWith({
      where: { id: 'stay-1' },
      data: expect.objectContaining({
        status: 'CHECKED_OUT',
        checkOut: expect.any(Date),
        checkOutActual: expect.any(Date),
      }),
    });
    expect(orderItemUpdate).toHaveBeenCalledWith({
      where: { id: 'item-3' },
      data: expect.objectContaining({
        stockExportedAt: expect.any(Date),
        stockExportedBy: 'staff-1',
      }),
    });
    expect(orderUpdate).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        stockExportedAt: expect.any(Date),
        stockExportedBy: 'staff-1',
      }),
    });
    expect(timelineService.createStockExportTimelineEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        exportedItemCount: 1,
        metadata: {
          hasServiceItems: true,
          autoReturnedGroomingCount: 1,
          autoCheckedOutHotelCount: 1,
        },
      }),
      expect.any(Object),
    );
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', { userId: 'u1' });
  });
});
