import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { RealtimeEventsService } from '../realtime/realtime-events.service.js';

type PaymentIntentPaidPayload = {
  code: string;
  intentId: string;
  orderId?: string | null;
  amount: number;
  paidAt?: string | Date | null;
  provider?: string | null;
  externalTxnId?: string | null;
  workspaceId?: string | null;
  branchId?: string | null;
};

@Injectable()
export class PaymentIntentEventsService {
  private readonly emitter = new EventEmitter();

  constructor(private readonly realtime?: RealtimeEventsService) {}

  subscribe(code: string, listener: (payload: PaymentIntentPaidPayload) => void): () => void {
    const channel = this.getChannel(code);
    this.emitter.on(channel, listener);

    return () => {
      this.emitter.off(channel, listener);
    };
  }

  emitPaid(payload: PaymentIntentPaidPayload) {
    this.emitter.emit(this.getChannel(payload.code), payload);
    if (payload.workspaceId) {
      this.realtime?.publish({
        type: 'payment.paid',
        workspaceId: payload.workspaceId,
        branchId: payload.branchId ?? null,
        entityId: payload.intentId,
        payload: { code: payload.code, orderId: payload.orderId ?? null, amount: payload.amount },
      });
    }
  }

  private getChannel(code: string) {
    return `payment-intent:${code}`;
  }
}
