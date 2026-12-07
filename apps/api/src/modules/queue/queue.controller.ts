import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { QueueService } from './queue.service.js';

@Controller('jobs')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Get(':id')
  @Permissions('settings.app.read')
  getStatus(@Param('id') id: string, @Req() req: Request & RequestWithActor) {
    const actor = getActorContext(req);
    return this.queueService.getJobStatus(id, actor.workspaceId);
  }

  @Post(':id/replay')
  @Permissions('settings.app.update')
  replay(@Param('id') id: string, @Req() req: Request & RequestWithActor) {
    const actor = getActorContext(req);
    return this.queueService.replayJob(id, actor.workspaceId);
  }
}
