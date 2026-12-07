import { vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { OrderUpdateService } from './order-update.service.js';

describe('OrderUpdateService', () => {
  const buildService = () => {
    const prisma = {
      order: {
        findFirst: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    const accessService = { assertOrderScope: vi.fn() };
    const orderItemService = {
      calculateOrderSubtotal: vi.fn().mockReturnValue(10_000),
      validateAndNormalizeCreateItems: vi.fn(),
      buildOrderItemData: vi.fn(),
      buildHotelOrderItemPricingSnapshot: vi.fn(),
    };
    const numberingService = { generateHotelStayCode: vi.fn() };
    const paymentHelperService = { calculatePaymentStatus: vi.fn().mockReturnValue('UNPAID') };
    const queryService = { findOne: vi.fn().mockResolvedValue({ id: 'order-1' }) };
    const syncService = {
      syncGroomingSession: vi.fn(),
      syncHotelStay: vi.fn(),
      syncGroupedHotelStay: vi.fn(),
    };

    return {
      prisma,
      orderItemService,
      syncService,
      queryService,
      service: new OrderUpdateService(
        prisma as any,
        accessService as any,
        orderItemService as any,
        numberingService as any,
        paymentHelperService as any,
        queryService as any,
        syncService as any,
      ),
    };
  };

  it('rejects items that are both grooming and hotel', async () => {
    const { prisma, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      status: 'PENDING',
      paidAmount: 0,
      createdAt: new Date(),
      items: [],
      customer: null,
    });

    await expect(
      service.updateOrder(
        'order-1',
        {
          items: [
            {
              description: 'invalid',
              quantity: 1,
              unitPrice: 10_000,
              groomingDetails: { petId: 'pet-1' },
              hotelDetails: { petId: 'pet-1' },
            },
          ],
        } as any,
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('groups hotel lines through the shared sync service', async () => {
    const { prisma, orderItemService, syncService, queryService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      status: 'PENDING',
      paidAmount: 0,
      createdAt: new Date('2026-04-26T09:00:00.000Z'),
      items: [],
      customer: null,
    });
    const tx = {
      branch: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1', isMain: false }),
        findFirst: vi.fn(),
      },
      pet: {
        findUnique: vi.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findUnique: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'stay-1' }),
        update: vi.fn(),
      },
      orderItem: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi
          .fn()
          .mockResolvedValueOnce({ id: 'item-1' })
          .mockResolvedValueOnce({ id: 'item-2' }),
        update: vi.fn(),
        delete: vi.fn(),
      },
      order: {
        update: vi.fn().mockResolvedValue({ id: 'order-1' }),
      },
    };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));
    orderItemService.validateAndNormalizeCreateItems.mockResolvedValue([
      {
        description: 'Ngay thuong',
        quantity: 1,
        unitPrice: 100_000,
        discountItem: 0,
        type: 'hotel',
        hotelDetails: {
          petId: 'pet-1',
          bookingGroupKey: 'group-1',
          chargeLineIndex: 0,
          chargeQuantityDays: 1,
          checkInDate: '2026-04-26',
          checkOutDate: '2026-04-27',
        },
      },
      {
        description: 'Ngay le',
        quantity: 1,
        unitPrice: 120_000,
        discountItem: 0,
        type: 'hotel',
        hotelDetails: {
          petId: 'pet-1',
          bookingGroupKey: 'group-1',
          chargeLineIndex: 1,
          chargeQuantityDays: 1,
          chargeDayType: 'HOLIDAY',
          checkInDate: '2026-04-26',
          checkOutDate: '2026-04-27',
        },
      },
    ]);
    orderItemService.buildOrderItemData.mockImplementation((item: any) => item);

    await service.updateOrder(
      'order-1',
      {
        branchId: 'branch-1',
        items: [
          {
            description: 'Ngay thuong',
            quantity: 1,
            unitPrice: 100_000,
            type: 'hotel',
            hotelDetails: {
              petId: 'pet-1',
              bookingGroupKey: 'group-1',
              chargeLineIndex: 0,
              chargeQuantityDays: 1,
              checkInDate: '2026-04-26',
              checkOutDate: '2026-04-27',
            },
          },
          {
            description: 'Ngay le',
            quantity: 1,
            unitPrice: 120_000,
            type: 'hotel',
            hotelDetails: {
              petId: 'pet-1',
              bookingGroupKey: 'group-1',
              chargeLineIndex: 1,
              chargeQuantityDays: 1,
              chargeDayType: 'HOLIDAY',
              checkInDate: '2026-04-26',
              checkOutDate: '2026-04-27',
            },
          },
        ],
      } as any,
      'staff-1',
    );

    expect(tx.hotelStay.create).toHaveBeenCalledTimes(1);
    expect(tx.orderItem.update).toHaveBeenCalledTimes(2);
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', undefined);
  });

  it('preserves checked-in hotel stays and refreshes order item quantities from stay charge lines', async () => {
    const { prisma, orderItemService, queryService, service } = buildService();
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      status: 'PENDING',
      paidAmount: 0,
      createdAt: new Date('2026-05-06T10:00:00.000Z'),
      items: [{ id: 'item-1', hotelStayId: 'stay-1' }],
      customer: null,
    });
    const tx = {
      branch: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1', isMain: false }),
        findFirst: vi.fn(),
      },
      pet: {
        findUnique: vi.fn().mockResolvedValue({ id: 'pet-1', name: 'Gogi' }),
      },
      hotelStay: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'stay-1',
          status: 'CHECKED_IN',
          chargeLines: [
            {
              label: 'Hotel 4-6kg',
              dayType: 'REGULAR',
              quantityDays: 3.5,
              unitPrice: 70_000,
              subtotal: 245_000,
              weightBandId: 'band-1',
              pricingSnapshot: { weightBandLabel: '4-6kg' },
            },
          ],
        }),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      orderItem: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 'item-1', hotelStayId: 'stay-1' }])
          .mockResolvedValueOnce([{ subtotal: 245_000 }]),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      order: {
        update: vi.fn().mockResolvedValue({ id: 'order-1' }),
      },
    };
    prisma.$transaction.mockImplementation(async (callback: any) => callback(tx));
    orderItemService.validateAndNormalizeCreateItems.mockResolvedValue([
      {
        id: 'item-1',
        description: 'Hotel lưu trú - Mèo',
        quantity: 1,
        unitPrice: 70_000,
        discountItem: 0,
        type: 'hotel',
        hotelDetails: {
          petId: 'pet-1',
          bookingGroupKey: 'group-1',
          checkInDate: '2026-05-06',
          checkOutDate: undefined,
        },
      },
    ]);
    orderItemService.buildOrderItemData.mockImplementation((item: any) => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountItem: item.discountItem ?? 0,
      subtotal: item.unitPrice * item.quantity,
      type: item.type,
    }));

    await service.updateOrder(
      'order-1',
      {
        branchId: 'branch-1',
        customerName: 'A Lương',
        items: [
          {
            id: 'item-1',
            description: 'Hotel lưu trú - Mèo',
            quantity: 1,
            unitPrice: 70_000,
            type: 'hotel',
            hotelDetails: { petId: 'pet-1', bookingGroupKey: 'group-1', checkInDate: '2026-05-06' },
          },
        ],
      } as any,
      'staff-1',
    );

    expect(tx.hotelStay.update).not.toHaveBeenCalled();
    expect(tx.orderItem.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'item-1' },
        data: expect.objectContaining({
          description: 'Hotel 4-6kg',
          quantity: 3.5,
          unitPrice: 70_000,
          subtotal: 245_000,
          hotelStayId: 'stay-1',
        }),
      }),
    );
    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotal: 245_000,
          total: 245_000,
        }),
      }),
    );
    expect(queryService.findOne).toHaveBeenCalledWith('order-1', undefined);
  });
});
