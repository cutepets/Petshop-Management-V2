import { vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ShiftsService } from './shifts.service';

function makeShift(overrides: Record<string, any> = {}) {
  const now = new Date();
  return {
    id: 'shift-1',
    branchId: 'branch-1',
    staffId: 'staff-1',
    openAmount: 888_000,
    closeAmount: 5_675_000,
    reserveTargetAmount: 2_000_000,
    collectedAmount: 0,
    openedAt: now,
    closedAt: now,
    status: 'CLOSED',
    reviewStatus: 'PENDING',
    branch: { id: 'branch-1', name: 'To Hieu' },
    staff: { id: 'staff-1', fullName: 'Pham Phu Trung' },
    ...overrides,
  };
}

function makeDb(shift: Record<string, any>) {
  return {
    shiftSession: {
      findUnique: vi.fn().mockResolvedValue(shift),
      update: vi.fn().mockImplementation(async ({ data }) => ({ ...shift, ...data })),
    },
    paymentMethod: {
      findMany: vi.fn().mockResolvedValue([{ id: 'cash-method', name: 'CASH', type: 'CASH' }]),
    },
    transaction: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    cashVaultEntry: {
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: 'vault-1' }),
    },
  };
}

describe('ShiftsService.updateShiftReview permissions', () => {
  it('allows the shift staff member to edit same-day pending cash amounts and employee note', async () => {
    const shift = makeShift();
    const db = makeDb(shift);
    const service = new ShiftsService(db as any);

    await service.updateShiftReview(
      shift.id,
      { openAmount: 900_000, closeAmount: 5_700_000, employeeNote: 'dem lai tien' },
      'staff-1',
      { userId: 'staff-1', role: 'STAFF', permissions: ['order.pay'], branchId: 'branch-1' },
    );

    expect(db.shiftSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          openAmount: 900_000,
          closeAmount: 5_700_000,
          employeeNote: 'dem lai tien',
        }),
      }),
    );
  });

  it('rejects a staff member editing a cash shift from another day', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const shift = makeShift({ openedAt: yesterday, closedAt: yesterday });
    const db = makeDb(shift);
    const service = new ShiftsService(db as any);

    await expect(
      service.updateShiftReview(shift.id, { closeAmount: 5_700_000 }, 'staff-1', {
        userId: 'staff-1',
        role: 'STAFF',
        permissions: ['order.pay'],
        branchId: 'branch-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a staff member changing review-only fields', async () => {
    const shift = makeShift();
    const db = makeDb(shift);
    const service = new ShiftsService(db as any);

    await expect(
      service.updateShiftReview(
        shift.id,
        { reviewStatus: 'APPROVED', managerConclusion: 'ok' },
        'staff-1',
        { userId: 'staff-1', role: 'STAFF', permissions: ['order.pay'], branchId: 'branch-1' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects manager edits after the cash shift has been approved', async () => {
    const shift = makeShift({ reviewStatus: 'APPROVED' });
    const db = makeDb(shift);
    const service = new ShiftsService(db as any);

    await expect(
      service.updateShiftReview(
        shift.id,
        { closeAmount: 5_700_000, managerConclusion: 'sua lai' },
        'manager-1',
        {
          userId: 'manager-1',
          role: 'MANAGER',
          permissions: ['report.cashbook'],
          branchId: 'branch-1',
        },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
