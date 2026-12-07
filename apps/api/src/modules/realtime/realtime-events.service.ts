import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

export type RealtimeEvent = {
  eventId: string;
  type: string;
  workspaceId: string;
  branchId: string | null;
  entityId: string | null;
  version: number;
  occurredAt: string;
  payload: Record<string, unknown>;
};

type RealtimeEventInput = Omit<RealtimeEvent, 'eventId' | 'occurredAt' | 'version'> & {
  version?: number;
};

const MAX_REPLAY_EVENTS = 200;

@Injectable()
export class RealtimeEventsService implements OnModuleDestroy {
  private readonly emitter = new EventEmitter();
  private readonly history = new Map<string, RealtimeEvent[]>();

  constructor() {
    this.emitter.setMaxListeners(0);
  }

  publish(input: RealtimeEventInput) {
    const event: RealtimeEvent = {
      eventId: randomUUID(),
      occurredAt: new Date().toISOString(),
      version: input.version ?? 1,
      ...input,
    };
    const events = this.history.get(event.workspaceId) ?? [];
    events.push(event);
    if (events.length > MAX_REPLAY_EVENTS) events.splice(0, events.length - MAX_REPLAY_EVENTS);
    this.history.set(event.workspaceId, events);
    this.emitter.emit(event.workspaceId, event);
    return event;
  }

  replay(workspaceId: string, afterEventId?: string | null) {
    const events = this.history.get(workspaceId) ?? [];
    if (!afterEventId) return events;
    const index = events.findIndex((event) => event.eventId === afterEventId);
    return index < 0 ? [] : events.slice(index + 1);
  }

  subscribe(workspaceId: string, listener: (event: RealtimeEvent) => void) {
    this.emitter.on(workspaceId, listener);
    return () => this.emitter.off(workspaceId, listener);
  }

  onModuleDestroy() {
    this.emitter.removeAllListeners();
    this.history.clear();
  }
}
