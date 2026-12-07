import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { AiDefinitionService } from './ai-definition.service.js';
import { AiCredentialsService } from './ai-credentials.service.js';
import {
  AttachAiCredentialDto,
  CreateAiDefinitionDto,
  UpdateAiDefinitionDto,
} from './ai-definitions.types.js';

type AuthenticatedRequest = RequestWithActor & { user: JwtPayload };

@Controller('ai/definitions')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class AiDefinitionsController {
  constructor(
    private readonly service: AiDefinitionService,
    private readonly credentials: AiCredentialsService,
  ) {}

  private actor(req: AuthenticatedRequest) {
    const actor = getActorContext(req);
    return {
      userId: actor.userId,
      workspaceId: actor.workspaceId,
      branchId: actor.branchId,
      requestId: actor.requestId,
      sessionId: actor.sessionId,
      role: String(actor.workspaceRole),
      permissions: actor.permissions,
    };
  }

  @Get()
  @Permissions('ai.manage_definitions')
  list(@Req() req: AuthenticatedRequest) {
    return this.service.list(this.actor(req));
  }

  @Get(':id')
  @Permissions('ai.manage_definitions')
  get(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.get(this.actor(req), id);
  }

  @Get(':id/revisions')
  @Permissions('ai.manage_definitions')
  revisions(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.revisions(this.actor(req), id);
  }

  @Post()
  @Permissions('ai.manage_definitions')
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateAiDefinitionDto) {
    return this.service.create(this.actor(req), dto);
  }

  @Patch(':id')
  @Permissions('ai.manage_definitions')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateAiDefinitionDto,
  ) {
    return this.service.update(this.actor(req), id, dto);
  }

  @Delete(':id')
  @Permissions('ai.manage_definitions')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.remove(this.actor(req), id);
  }

  @Post(':id/credential')
  @Permissions('ai.manage_definitions')
  attachCredential(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: AttachAiCredentialDto,
  ) {
    return this.credentials.attachToDefinition(this.actor(req), id, dto.credentialId);
  }

  @Delete(':id/credential')
  @Permissions('ai.manage_definitions')
  detachCredential(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.credentials.detachFromDefinition(this.actor(req), id);
  }

  @Delete(':id/credential/:credentialId')
  @Permissions('ai.manage_definitions')
  detachCredentialFromAi(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('credentialId') credentialId: string,
  ) {
    return this.credentials.detachFromDefinition(this.actor(req), id, credentialId);
  }

  @Post('restore-defaults')
  @Permissions('ai.manage_definitions')
  restoreDefaults(@Req() req: AuthenticatedRequest) {
    return this.service.restoreDefaults(this.actor(req));
  }

  @Post(':id/restore-default')
  @Permissions('ai.manage_definitions')
  restoreDefault(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.restoreDefault(this.actor(req), id);
  }
}
