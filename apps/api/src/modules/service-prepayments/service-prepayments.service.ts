import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';

type CreateServicePrepaymentInput = {
  branchId: string;
  customerId: string;
  petId: string;
  serviceType: 'HOTEL';
  amount: number;
  paymentMethod: string;
  paymentAccountId?: string | null;
  paymentAccountLabel?: string | null;
  notes?: string | null;
  createdBy: string;
};

type ApplyServicePrepaymentInput = {
  prepaymentId: string;
  orderId: string;
  amount: number;
  customerId?: string;
  branchId?: string;
  petId?: string;
  serviceType?: 'HOTEL';
  hotelStayId?: string | null;
};

@Injectable()
export class ServicePrepaymentsService {
  constructor(private readonly prisma: DatabaseService) {}

  private calculatePaymentStatus(total: number, paidAmount: number): 'UNPAID' | 'PARTIAL' | 'PAID' {
    if (paidAmount <= 0) return 'UNPAID';
    if (paidAmount >= total) return 'PAID';
    return 'PARTIAL';
  }

  private async generateCode(tx: {
    servicePrepayment: { count(args: { where: Record<string, unknown> }): Promise<number> };
  }) {
    const now = new Date();
    const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const count = await tx.servicePrepayment.count({
      where: {
        createdAt: {
          gte: new Date(`${dayKey}T00:00:00.000Z`),
          lt: new Date(`${dayKey}T23:59:59.999Z`),
        },
      },
    });

    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `HC${yy}${mm}${dd}${String(count + 1).padStart(3, '0')}`;
  }

  async createPrepayment(input: CreateServicePrepaymentInput, db?: any) {
    if (!input.branchId || !input.customerId || !input.petId) {
      throw new BadRequestException('Branch, customer, and pet are required');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new BadRequestException('Prepayment amount must be positive');
    }

    const createWithDb = async (tx: any) => {
      const [branch, customer, pet] = await Promise.all([
        (tx as any).branch.findUnique({
          where: { id: input.branchId },
          select: { id: true, code: true, name: true },
        }),
        (tx as any).customer.findUnique({
          where: { id: input.customerId },
          select: { id: true, fullName: true },
        }),
        (tx as any).pet.findUnique({
          where: { id: input.petId },
          select: { id: true, name: true, customerId: true },
        }),
      ]);

      if (!branch) throw new NotFoundException('Branch not found');
      if (!customer) throw new NotFoundException('Customer not found');
      if (!pet || pet.customerId !== input.customerId) {
        throw new BadRequestException('Pet does not belong to the selected customer');
      }

      const code = await this.generateCode(tx as any);
      const created = await (tx as any).servicePrepayment.create({
        data: {
          code,
          branchId: input.branchId,
          customerId: input.customerId,
          petId: input.petId,
          serviceType: input.serviceType,
          status: 'OPEN',
          collectedAmount: input.amount,
          appliedAmount: 0,
          remainingAmount: input.amount,
          notes: input.notes?.trim() || null,
          createdBy: input.createdBy,
        },
      });

      await (tx as any).transaction.create({
        data: {
          voucherNumber: code,
          type: 'INCOME',
          amount: input.amount,
          description: `Thu coc dịch vụ ${input.serviceType} ${code}`,
          paymentMethod: input.paymentMethod,
          paymentAccountId: input.paymentAccountId ?? null,
          paymentAccountLabel: input.paymentAccountLabel ?? null,
          branchId: input.branchId,
          refType: 'SERVICE_PREPAYMENT',
          refId: created.id,
          refNumber: code,
          payerId: input.customerId,
          payerName: customer.fullName,
          notes: input.notes?.trim() || null,
          source: 'SERVICE_PREPAYMENT',
          isManual: false,
          staffId: input.createdBy,
          servicePrepaymentId: created.id,
        },
      });

      return created;
    };

    if (db) {
      return createWithDb(db);
    }

    return this.prisma.$transaction(async (tx) => createWithDb(tx as any));
  }

  validateApplication(prepayment: any, input: ApplyServicePrepaymentInput) {
    if (!prepayment) {
      throw new NotFoundException('Service prepayment not found');
    }
    if (!['OPEN', 'PARTIALLY_APPLIED'].includes(String(prepayment.status ?? ''))) {
      throw new BadRequestException('Service prepayment is no longer available');
    }
    if (input.serviceType && prepayment.serviceType !== input.serviceType) {
      throw new BadRequestException('Service prepayment type mismatch');
    }
    if (
      (input.branchId && prepayment.branchId !== input.branchId) ||
      (input.customerId && prepayment.customerId !== input.customerId) ||
      (input.petId && prepayment.petId !== input.petId)
    ) {
      throw new BadRequestException('Service prepayment does not match branch/customer/pet');
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new BadRequestException('Applied amount must be positive');
    }
    if (Number(input.amount) > Number(prepayment.remainingAmount ?? 0)) {
      throw new BadRequestException('Applied amount exceeds remaining prepayment balance');
    }
  }

  async listOpen(params: {
    branchId?: string;
    customerId?: string;
    petId?: string;
    serviceType?: 'HOTEL';
  }) {
    return (this.prisma as any).servicePrepayment.findMany({
      where: {
        branchId: params.branchId ?? undefined,
        customerId: params.customerId ?? undefined,
        petId: params.petId ?? undefined,
        serviceType: params.serviceType ?? undefined,
        status: { in: ['OPEN', 'PARTIALLY_APPLIED'] },
        remainingAmount: { gt: 0 },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  private async applyToOrderWithDb(
    db: any,
    input: ApplyServicePrepaymentInput & { createdBy?: string | null },
  ) {
    const prepayment = await db.servicePrepayment.findUnique({
      where: { id: input.prepaymentId },
    });
    this.validateApplication(prepayment, input);

    const order = await db.order.findUnique({
      where: { id: input.orderId },
      include: {
        hotelStays: {
          select: { id: true, petId: true },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const appliedAmount = Number(input.amount);
    const nextAppliedAmount = Number(prepayment.appliedAmount ?? 0) + appliedAmount;
    const nextRemainingAmount = Number(prepayment.remainingAmount ?? 0) - appliedAmount;
    const nextStatus =
      nextRemainingAmount <= 0 ? 'APPLIED' : nextAppliedAmount > 0 ? 'PARTIALLY_APPLIED' : 'OPEN';
    const targetHotelStayId =
      input.hotelStayId ??
      order.hotelStays?.find((stay: any) => stay.petId === (input.petId ?? prepayment.petId))?.id ??
      null;
    const nextPaidAmount = Number(order.paidAmount ?? 0) + appliedAmount;
    const nextPaymentStatus = this.calculatePaymentStatus(Number(order.total ?? 0), nextPaidAmount);

    await db.servicePrepaymentAllocation.create({
      data: {
        servicePrepaymentId: prepayment.id,
        orderId: order.id,
        hotelStayId: targetHotelStayId,
        amount: appliedAmount,
        createdBy: input.createdBy ?? null,
      },
    });

    await db.orderPayment.create({
      data: {
        orderId: order.id,
        method: 'PREPAYMENT',
        amount: appliedAmount,
        note: `Ap coc ${prepayment.code}`,
        paymentAccountId: prepayment.id,
        paymentAccountLabel: prepayment.code,
        servicePrepaymentId: prepayment.id,
      },
    });

    await db.servicePrepayment.update({
      where: { id: prepayment.id },
      data: {
        orderId: order.id,
        hotelStayId: targetHotelStayId,
        appliedAmount: nextAppliedAmount,
        remainingAmount: nextRemainingAmount,
        status: nextStatus,
      },
    });

    await db.order.update({
      where: { id: order.id },
      data: {
        paidAmount: nextPaidAmount,
        remainingAmount: Math.max(0, Number(order.total ?? 0) - nextPaidAmount),
        paymentStatus: nextPaymentStatus,
      },
    });

    if (targetHotelStayId) {
      await db.hotelStay.update({
        where: { id: targetHotelStayId },
        data: {
          depositAmount: {
            increment: appliedAmount,
          },
        },
      });
    }

    return {
      prepaymentId: prepayment.id,
      orderId: order.id,
      appliedAmount,
      remainingAmount: nextRemainingAmount,
      paymentStatus: nextPaymentStatus,
    };
  }

  async applyToOrder(input: ApplyServicePrepaymentInput & { createdBy?: string | null }, db?: any) {
    if (db) {
      return this.applyToOrderWithDb(db, input);
    }

    return this.prisma.$transaction(async (tx) => this.applyToOrderWithDb(tx as any, input));
  }

  async cancel(id: string, note?: string | null, staffId?: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const prepayment = await (tx as any).servicePrepayment.findUnique({ where: { id } });
      if (!prepayment) throw new NotFoundException('Service prepayment not found');
      if (Number(prepayment.appliedAmount ?? 0) > 0) {
        throw new BadRequestException('Applied service prepayments cannot be cancelled');
      }
      if (String(prepayment.status) === 'CANCELLED') return prepayment;

      await (tx as any).servicePrepayment.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          notes: note?.trim()
            ? `${prepayment.notes ? `${prepayment.notes} | ` : ''}[VOID] ${note.trim()}`
            : prepayment.notes,
        },
      });

      await (tx as any).transaction.create({
        data: {
          voucherNumber: `${prepayment.code}-VOID`,
          type: 'EXPENSE',
          amount: Number(prepayment.collectedAmount ?? 0),
          description: `Void service prepayment ${prepayment.code}`,
          branchId: prepayment.branchId,
          refType: 'SERVICE_PREPAYMENT',
          refId: prepayment.id,
          refNumber: prepayment.code,
          payerId: prepayment.customerId,
          notes: note?.trim() || null,
          source: 'SERVICE_PREPAYMENT_VOID',
          isManual: false,
          staffId: staffId ?? null,
          servicePrepaymentId: prepayment.id,
        },
      });

      return (tx as any).servicePrepayment.findUnique({ where: { id } });
    });
  }
}
