import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';
import { WorkspaceDeletionRequestDto } from './workspace-lifecycle.types.js';

@ApiTags('Workspace')
@ApiBearerAuth()
@Controller('workspace')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class WorkspaceLifecycleController {
  constructor(private readonly lifecycleService: WorkspaceLifecycleService) {}

  @Get('lifecycle')
  @Permissions('settings.app.read')
  @ApiOperation({ summary: 'Preview tenant retention and deletion scope' })
  preview(@Req() req: Request & RequestWithActor) {
    return this.lifecycleService.preview(getActorContext(req));
  }

  @Post('lifecycle/deletion')
  @Permissions('settings.app.update')
  @ApiOperation({ summary: 'Request tenant deletion with retention and dry-run protection' })
  requestDeletion(
    @Req() req: Request & RequestWithActor,
    @Body() dto: WorkspaceDeletionRequestDto,
  ) {
    return this.lifecycleService.requestDeletion(getActorContext(req), dto);
  }
}
