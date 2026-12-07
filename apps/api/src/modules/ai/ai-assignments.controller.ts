import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { AiAssignmentService } from './ai-assignment.service.js';
import {
  CreateAiAssignmentDto,
  ReorderAiAssignmentsDto,
  UpdateAiAssignmentDto,
} from './ai-assignments.types.js';

type AuthenticatedRequest = RequestWithActor & { user: JwtPayload };

@Controller('ai/assignments')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class AiAssignmentsController {
  constructor(private readonly service: AiAssignmentService) {}

  private actor(req: AuthenticatedRequest) {
    const actor = getActorContext(req);
    return {
      userId: actor.userId,
      workspaceId: actor.workspaceId,
      branchId: actor.branchId,
      requestId: actor.requestId,
      sessionId: actor.sessionId,
    };
  }

  @Get('accounts/search')
  @Permissions('ai.manage_definitions')
  searchAccounts(@Req() req: AuthenticatedRequest, @Query('q') query = '') {
    return this.service.searchAccounts(query, this.actor(req));
  }

  @Get()
  @Permissions('ai.manage_definitions')
  list(@Req() req: AuthenticatedRequest, @Query('accountId') accountId = '') {
    return this.service.list(this.actor(req), accountId);
  }

  @Post()
  @Permissions('ai.manage_definitions')
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateAiAssignmentDto) {
    return this.service.create(this.actor(req), dto);
  }

  @Put('reorder')
  @Permissions('ai.manage_definitions')
  reorder(@Req() req: AuthenticatedRequest, @Body() dto: ReorderAiAssignmentsDto) {
    return this.service.reorder(this.actor(req), dto);
  }

  @Patch(':id')
  @Permissions('ai.manage_definitions')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateAiAssignmentDto,
  ) {
    return this.service.update(this.actor(req), id, dto);
  }

  @Delete(':id')
  @Permissions('ai.manage_definitions')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.remove(this.actor(req), id);
  }
}
