import { OrderServiceSyncService } from './order-service-sync.service.js';

describe('OrderServiceSyncService', () => {
  const buildService = () => {
    const numberingService = {
      generateHotelStayCode: jest.fn().mockResolvedValue('H2604NK001'),
    };
    const orderItemService = {
      buildHotelOrderItemPricingSnapshot: jest.fn().mockReturnValue({ source: 'TEST' }),
      getGroomingOrderItemRole: jest.fn(),
      getGroomingOrderItemSnapshot: jest.fn(),
    };

    return {
      numberingService,
      orderItemService,
      service: new OrderServiceSyncService(numberingService as any, orderItemService as any),
    };
  };

  it('does not send derived totalDays as a HotelStay column when syncing grouped hotel lines', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'stay-1' }),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await service.syncGroupedHotelStay(tx as any, {
      order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
      customerId: 'customer-1',
      branchId: 'branch-1',
      entries: [
        {
          orderItem: { id: 'item-1' },
          item: {
            description: 'Hotel lưu trú - Mèo',
            quantity: 1,
            unitPrice: 70_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-29T04:10:37.683Z',
              lineType: 'REGULAR',
              chargeQuantityDays: 1,
              chargeUnitPrice: 70_000,
              chargeSubtotal: 70_000,
            },
          },
        },
      ],
    });

    expect(tx.hotelStay.create).toHaveBeenCalledTimes(1);
    expect(tx.hotelStay.create.mock.calls[0][0].data).not.toHaveProperty('totalDays');
    expect(tx.hotelStay.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ status: 'BOOKED' }),
    );
    expect(tx.hotelStay.create.mock.calls[0][0].data).not.toHaveProperty('checkedInAt');
    expect(tx.hotelStay.create.mock.calls[0][0].data.breakdownSnapshot).toEqual(
      expect.objectContaining({ totalDays: 1 }),
    );
  });

  it('creates grouped hotel stays as checked-in when POS create-service flow requests check-in now', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'stay-1' }),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await service.syncGroupedHotelStay(tx as any, {
      order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
      customerId: 'customer-1',
      branchId: 'branch-1',
      entries: [
        {
          orderItem: { id: 'item-1' },
          item: {
            description: 'Hotel lưu trú - Mèo',
            quantity: 1,
            unitPrice: 70_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-29T04:10:37.683Z',
              checkInNow: true,
              lineType: 'REGULAR',
              chargeQuantityDays: 1,
              chargeUnitPrice: 70_000,
              chargeSubtotal: 70_000,
            },
          },
        },
      ],
    });

    expect(tx.hotelStay.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        status: 'CHECKED_IN',
        checkedInAt: expect.any(Date),
      }),
    );
  });

  it('rejects hotel extra services when the group has no main hotel line', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await expect(
      service.syncGroupedHotelStay(tx as any, {
        order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
        customerId: 'customer-1',
        branchId: 'branch-1',
        entries: [
          {
            orderItem: { id: 'item-extra' },
            item: {
              description: 'Dịch vụ phụ',
              quantity: 1,
              unitPrice: 20_000,
              discountItem: 0,
              hotelDetails: {
                petId: 'pet-1',
                serviceRole: 'EXTRA',
                checkInDate: '2026-04-28T04:10:37.683Z',
                checkOutDate: '2026-04-29T04:10:37.683Z',
                lineType: 'REGULAR',
                chargeQuantityDays: 1,
                chargeUnitPrice: 20_000,
                chargeSubtotal: 20_000,
              },
            },
          },
        ],
      }),
    ).rejects.toThrow('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
    expect(tx.hotelStay.create).not.toHaveBeenCalled();
  });

  it('keeps hotel extra services in the same stay without treating them as main charge lines', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'stay-1' }),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await service.syncGroupedHotelStay(tx as any, {
      order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
      customerId: 'customer-1',
      branchId: 'branch-1',
      entries: [
        {
          orderItem: { id: 'item-main' },
          item: {
            description: 'Hotel lưu trú - Meo',
            quantity: 2,
            unitPrice: 70_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              serviceRole: 'MAIN',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-30T04:10:37.683Z',
              lineType: 'REGULAR',
              chargeQuantityDays: 2,
              chargeUnitPrice: 70_000,
              chargeSubtotal: 140_000,
            },
          },
        },
        {
          orderItem: { id: 'item-extra' },
          item: {
            description: 'Don ve sinh dem',
            quantity: 3,
            unitPrice: 20_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              serviceRole: 'EXTRA',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-30T04:10:37.683Z',
              lineType: 'REGULAR',
              chargeQuantityDays: 1,
              chargeUnitPrice: 20_000,
              chargeSubtotal: 20_000,
            },
          },
        },
      ],
    });

    expect(tx.hotelStay.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        price: 200_000,
        totalPrice: 200_000,
        pricingSnapshot: expect.objectContaining({
          chargeLines: [
            expect.objectContaining({ label: 'Hotel lưu trú - Meo', subtotal: 140_000 }),
          ],
          extraServices: [
            expect.objectContaining({
              label: 'Don ve sinh dem',
              quantityDays: 3,
              subtotal: 60_000,
            }),
          ],
        }),
        breakdownSnapshot: expect.objectContaining({
          totalPrice: 200_000,
          chargeLines: [
            expect.objectContaining({ label: 'Hotel lưu trú - Meo', subtotal: 140_000 }),
          ],
          extraServices: [
            expect.objectContaining({
              label: 'Don ve sinh dem',
              quantityDays: 3,
              subtotal: 60_000,
            }),
          ],
        }),
      }),
    );
  });

  it('persists check-in metadata like slot, accessories, note, and estimated checkout for grouped hotel stays', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'stay-1' }),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await service.syncGroupedHotelStay(tx as any, {
      order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
      customerId: 'customer-1',
      branchId: 'branch-1',
      entries: [
        {
          orderItem: { id: 'item-1' },
          item: {
            description: 'Hotel lưu trú - Meo',
            quantity: 1,
            unitPrice: 70_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-29T04:10:37.683Z',
              checkInNow: true,
              lineType: 'REGULAR',
              chargeQuantityDays: 1,
              chargeUnitPrice: 70_000,
              chargeSubtotal: 70_000,
              slotIndex: 6,
              accessories: 'Long van chuyen',
              notes: 'Deo no',
              estimatedCheckOut: '2026-04-29T08:30:00.000Z',
            },
          },
        },
      ],
    });

    expect(tx.hotelStay.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        status: 'CHECKED_IN',
        slotIndex: 6,
        accessories: 'Long van chuyen',
        notes: 'Deo no',
        estimatedCheckOut: new Date('2026-04-29T08:30:00.000Z'),
      }),
    );
  });

  it('keeps estimated checkout empty when it is omitted in grouped hotel confirmation', async () => {
    const { service } = buildService();
    const tx = {
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      hotelStay: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'stay-1' }),
      },
      orderItem: {
        update: jest.fn(),
      },
    };

    await service.syncGroupedHotelStay(tx as any, {
      order: { id: 'order-1', createdAt: new Date('2026-04-28T04:10:37.683Z') },
      customerId: 'customer-1',
      branchId: 'branch-1',
      entries: [
        {
          orderItem: { id: 'item-1' },
          item: {
            description: 'Hotel lưu trú - Meo',
            quantity: 1,
            unitPrice: 70_000,
            discountItem: 0,
            hotelDetails: {
              petId: 'pet-1',
              checkInDate: '2026-04-28T04:10:37.683Z',
              checkOutDate: '2026-04-29T04:10:37.683Z',
              checkInNow: true,
              lineType: 'REGULAR',
              chargeQuantityDays: 1,
              chargeUnitPrice: 70_000,
              chargeSubtotal: 70_000,
              slotIndex: 6,
            },
          },
        },
      ],
    });

    expect(tx.hotelStay.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          checkIn: { lt: new Date('2026-04-29T04:10:37.683Z') },
        }),
      }),
    );
    expect(tx.hotelStay.create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        estimatedCheckOut: null,
      }),
    );
  });

  it('refreshes grooming sessions from grouped order items', async () => {
    const numberingService = {};
    const orderItemService = {
      getGroomingOrderItemRole: jest
        .fn()
        .mockImplementation((item: any) => (item.id === 'item-2' ? 'EXTRA' : 'MAIN')),
      getGroomingOrderItemSnapshot: jest.fn().mockImplementation((item: any) =>
        item.id === 'item-2'
          ? {
              pricingRuleId: 'rule-extra',
              pricingSnapshot: {},
              serviceName: 'Nail',
              price: 20_000,
            }
          : {
              packageCode: 'BATH',
              weightAtBooking: 5,
              weightBandId: 'wb-1',
              pricingSnapshot: {},
            },
      ),
    };
    const tx = {
      orderItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'item-1',
            serviceId: 'service-1',
            description: 'Tam',
            unitPrice: 100_000,
            quantity: 1,
            discountItem: 0,
          },
          {
            id: 'item-2',
            serviceId: null,
            description: 'Nail',
            unitPrice: 20_000,
            quantity: 1,
            discountItem: 0,
            sku: 'NAIL',
          },
        ]),
      },
      groomingSession: {
        update: jest.fn(),
      },
    };

    const service = new OrderServiceSyncService(numberingService as any, orderItemService as any);
    await service.refreshGroomingSessionFromOrderItems(tx as any, 'session-1');

    expect(tx.groomingSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'session-1' },
        data: expect.objectContaining({
          serviceId: 'service-1',
          pricingSnapshot: expect.objectContaining({
            grossAmount: 120_000,
            extraServices: expect.any(Array),
          }),
        }),
      }),
    );
  });

  it('creates a grooming session for a pet when the first grooming order item is extra-only', async () => {
    const numberingService = {
      generateGroomingSessionCode: jest.fn().mockResolvedValue('SP2604BR001'),
    };
    const orderItemService = {
      buildGroomingOrderItemPricingSnapshot: jest.fn().mockReturnValue({
        source: 'POS_GROOMING_PRICE',
        serviceRole: 'EXTRA',
        serviceName: 'Cat mong',
        price: 30_000,
      }),
      getGroomingOrderItemRole: jest.fn().mockReturnValue('EXTRA'),
      getGroomingOrderItemSnapshot: jest.fn().mockReturnValue({
        pricingRuleId: 'rule-extra',
        serviceName: 'Cat mong',
        price: 30_000,
        pricingSnapshot: {},
      }),
    };
    const tx = {
      pet: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pet-1', name: 'Milu' }),
      },
      branch: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'BR1', name: 'Branch 1' }),
      },
      service: {
        findFirst: jest.fn(),
      },
      groomingSession: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'session-1' }),
        update: jest.fn(),
      },
      orderItem: {
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'item-extra',
            serviceId: null,
            description: 'Cat mong',
            unitPrice: 30_000,
            quantity: 1,
            discountItem: 0,
            sku: 'NAIL',
            pricingSnapshot: { serviceRole: 'EXTRA' },
          },
        ]),
      },
    };
    const service = new OrderServiceSyncService(numberingService as any, orderItemService as any);

    await expect(
      service.syncGroomingSession(tx as any, {
        orderId: 'order-1',
        orderItemId: 'item-extra',
        customerId: 'customer-1',
        branchId: 'branch-1',
        orderCreatedAt: new Date('2026-04-28T04:10:37.683Z'),
        item: {
          type: 'grooming',
          description: 'Cat mong',
          quantity: 1,
          unitPrice: 30_000,
          groomingDetails: {
            petId: 'pet-1',
            serviceRole: 'EXTRA',
          },
        },
      }),
    ).resolves.toBe('session-1');

    expect(tx.groomingSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionCode: 'SP2604BR001',
          petId: 'pet-1',
          serviceId: null,
          packageCode: null,
          price: 30_000,
        }),
      }),
    );
    expect(tx.orderItem.update).toHaveBeenCalledWith({
      where: { id: 'item-extra' },
      data: { groomingSessionId: 'session-1' },
    });
  });
});
