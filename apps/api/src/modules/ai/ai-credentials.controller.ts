import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { AiCredentialsService } from './ai-credentials.service.js';
import { AiOAuthService } from './ai-oauth.service.js';
import {
  CreateAiProviderCredentialDto,
  ReorderAiProviderCredentialsDto,
  UpdateAiProviderCredentialDto,
} from './ai-credentials.types.js';

type AuthenticatedRequest = RequestWithActor & { user: JwtPayload };

@Controller('ai/providers')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class AiCredentialsController {
  constructor(
    private readonly service: AiCredentialsService,
    private readonly oauth: AiOAuthService,
  ) {}

  private user(req: AuthenticatedRequest) {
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
  @Permissions('ai.manage_credentials')
  list(@Req() req: AuthenticatedRequest) {
    return this.service.list(this.user(req));
  }

  @Get('capabilities')
  @Permissions('ai.manage_credentials')
  async capabilities() {
    return { data: await this.oauth.listCapabilities() };
  }

  @Put('reorder')
  @Permissions('ai.manage_credentials')
  reorder(@Req() req: AuthenticatedRequest, @Body() dto: ReorderAiProviderCredentialsDto) {
    return this.service.reorder(this.user(req), dto);
  }

  @Post()
  @Permissions('ai.manage_credentials')
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateAiProviderCredentialDto) {
    return this.service.create(this.user(req), dto);
  }

  @Patch(':id')
  @Permissions('ai.manage_credentials')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateAiProviderCredentialDto,
  ) {
    return this.service.update(this.user(req), id, dto);
  }

  @Delete(':id')
  @Permissions('ai.manage_credentials')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.remove(this.user(req), id);
  }

  @Post(':id/test')
  @Permissions('ai.manage_credentials')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  test(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.test(this.user(req), id);
  }

  @Post(':id/account-login/start')
  @Permissions('ai.manage_credentials')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  startAccountLogin(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.oauth.start(this.user(req), id);
  }

  @Get(':id/account-login/status')
  @Permissions('ai.manage_credentials')
  statusAccountLogin(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.oauth.status(this.user(req), id);
  }

  @Post(':id/account-login/disconnect')
  @Permissions('ai.manage_credentials')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  disconnectAccount(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.oauth
      .disconnect(this.user(req), id)
      .then((item) => this.service.presentCredential(item));
  }
}
