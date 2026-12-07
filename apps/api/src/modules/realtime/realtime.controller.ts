import { Controller, Get, Header, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { assertRequestedBranchAccess } from '../../common/security/branch-scope.policy.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { RealtimeEventsService, type RealtimeEvent } from './realtime-events.service.js';

@ApiTags('Realtime')
@ApiBearerAuth()
@Controller('events')
@UseGuards(JwtGuard, WorkspaceMembershipGuard)
export class RealtimeController {
  constructor(private readonly events: RealtimeEventsService) {}

  @Get('stream')
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('Connection', 'keep-alive')
  @ApiOperation({ summary: 'Authenticated workspace event stream' })
  stream(
    @Req() req: Request & RequestWithActor,
    @Res() res: Response,
    @Query('branchId') branchId?: string,
    @Query('types') types?: string,
  ) {
    const actor = getActorContext(req);
    assertRequestedBranchAccess(actor, branchId);
    const requestedTypes = new Set(
      String(types ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );
    const lastEventId =
      typeof req.headers['last-event-id'] === 'string' ? req.headers['last-event-id'] : null;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const matches = (event: RealtimeEvent) => {
      if (event.workspaceId !== actor.workspaceId) return false;
      if (branchId && event.branchId !== branchId) return false;
      return requestedTypes.size === 0 || requestedTypes.has(event.type);
    };
    const writeEvent = (event: RealtimeEvent) => {
      if (!matches(event)) return;
      res.write(`id: ${event.eventId}\n`);
      res.write(`event: ${event.type}\n`);
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    for (const event of this.events.replay(actor.workspaceId, lastEventId)) writeEvent(event);
    const unsubscribe = this.events.subscribe(actor.workspaceId, writeEvent);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
}
