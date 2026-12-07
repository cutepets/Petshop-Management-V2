import { vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ServicePrepaymentsService } from './service-prepayments.service.js';

describe('ServicePrepaymentsService', () => {
  beforeEach(() => {
    vi.useFakeTimers().setSystemTime(new Date('2026-05-02T08:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a hotel prepayment transaction and stores an open balance', async () => {
    const tx = {
      branch: {
        findUnique: vi.fn().mockResolvedValue({ id: 'branch-1', code: 'HN', name: 'Hà Nội' }),
      },
      customer: {
        findUnique: vi.fn().mockResolvedValue({ id: 'customer-1', fullName: 'Alice' }),
      },
      pet: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'pet-1', name: 'Milu', customerId: 'customer-1' }),
      },
      servicePrepayment: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({
          id: 'prepay-1',
          code: 'HC260502001',
          collectedAmount: 250_000,
          remainingAmount: 250_000,
          status: 'OPEN',
        }),
      },
      transaction: {
        create: vi.fn().mockResolvedValue({ id: 'trx-1' }),
      },
    };
    const prisma = {
      $transaction: vi.fn().mockImplementation(async (callback: any) => callback(tx)),
    };

    const service = new ServicePrepaymentsService(prisma as any);

    const result = await service.createPrepayment({
      branchId: 'branch-1',
      customerId: 'customer-1',
      petId: 'pet-1',
      serviceType: 'HOTEL',
      amount: 250_000,
      paymentMethod: 'CASH',
      paymentAccountId: 'cashbox-1',
      paymentAccountLabel: 'Quay thu ngân',
      notes: 'Thu coc truoc POS',
      createdBy: 'staff-1',
    });

    expect(result).toEqual(expect.objectContaining({ id: 'prepay-1', remainingAmount: 250_000 }));
    expect(tx.servicePrepayment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: 'HC260502001',
        branchId: 'branch-1',
        customerId: 'customer-1',
        petId: 'pet-1',
        serviceType: 'HOTEL',
        status: 'OPEN',
        collectedAmount: 250_000,
        appliedAmount: 0,
        remainingAmount: 250_000,
        notes: 'Thu coc truoc POS',
        createdBy: 'staff-1',
      }),
    });
    expect(tx.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 250_000,
        paymentMethod: 'CASH',
        paymentAccountId: 'cashbox-1',
        paymentAccountLabel: 'Quay thu ngân',
        source: 'SERVICE_PREPAYMENT',
        refType: 'SERVICE_PREPAYMENT',
        refId: 'prepay-1',
      }),
    });
  });

  it('rejects apply requests that exceed remaining balance', async () => {
    const service = new ServicePrepaymentsService({} as any);

    expect(() =>
      service.validateApplication(
        {
          id: 'prepay-1',
          serviceType: 'HOTEL',
          branchId: 'branch-1',
          customerId: 'customer-1',
          petId: 'pet-1',
          status: 'OPEN',
          remainingAmount: 100_000,
        } as any,
        {
          prepaymentId: 'prepay-1',
          orderId: 'order-1',
          amount: 120_000,
          customerId: 'customer-1',
          branchId: 'branch-1',
          petId: 'pet-1',
          serviceType: 'HOTEL',
        },
      ),
    ).toThrow(BadRequestException);
  });
});
