import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { AiService } from './ai.service.js';
import { AiToolRegistryService } from './ai-tool-registry.service.js';
import { AiCredentialsService } from './ai-credentials.service.js';
import { AiDefinitionService } from './ai-definition.service.js';
import { UpdateAiConversationDto } from './ai-conversations.types.js';

type AuthenticatedRequest = RequestWithActor & { user: JwtPayload };

@Controller('ai')
@UseGuards(JwtGuard, WorkspaceMembershipGuard, PermissionsGuard)
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly tools: AiToolRegistryService,
    private readonly credentials: AiCredentialsService,
    private readonly definitions: AiDefinitionService,
  ) {}

  @Get('available')
  @Permissions('ai.use')
  async available(@Req() req: AuthenticatedRequest) {
    const actor = this.actor(req);
    const configured = await this.credentials.listActiveDefinitions(actor);
    const configuredItems = configured
      .filter((item) => item.definition)
      .map((item) => {
        const definition = item.definition!;
        return {
          assignmentId: item.id as string | null,
          priority: item.priority,
          id: definition.id,
          key: definition.key,
          name: definition.name,
          description: definition.description,
          provider: item.credential.provider,
          model: item.credential.model,
          source: definition.source,
        };
      });
    if (configuredItems.length > 0) return { data: configuredItems };

    const definitions = (await this.definitions.list(actor)) as any[];
    return {
      data: definitions
        .filter((item) => item.enabled)
        .map((item, index) => ({
          assignmentId: null,
          priority: index + 1,
          id: item.id,
          key: item.key,
          name: item.name,
          description: item.description,
          provider: item.provider,
          model: item.model,
          source: item.source,
        })),
    };
  }

  @Get('tools')
  @Permissions('ai.use')
  listTools(@Req() req: AuthenticatedRequest) {
    return { data: this.tools.list(this.actor(req)) };
  }

  @Post('tools/:name')
  @Permissions('ai.use')
  executeTool(
    @Param('name') name: string,
    @Body() input: Record<string, unknown>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ai.executeTool(name, input ?? {}, this.actor(req), this.tools);
  }

  @Post('chat')
  @Permissions('ai.use')
  chat(
    @Body() body: {
      provider?: string;
      model?: string;
      definitionId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ai.chat(body, this.actor(req), this.tools);
  }

  @Post('chat/stream')
  @Permissions('ai.use')
  async stream(
    @Body() body: {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    const send = (event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      await this.ai.stream(body, this.actor(req), this.tools, send);
    } catch {
      // The service emits a sanitized error event; keep the connection protocol valid.
    } finally {
      res.end();
    }
  }

  @Get('runs/:id')
  @Permissions('ai.use')
  getRun(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.ai.getRun(id, this.actor(req));
  }
  @Post('runs/:id/cancel')
  @Permissions('ai.use')
  cancelRun(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.ai.cancelRun(id, this.actor(req));
  }
  @Post('runs/:id/resume')
  @Permissions('ai.use')
  resumeRun(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.ai.resumeRun(id, this.actor(req), this.tools);
  }
  @Get('conversations')
  @Permissions('ai.use')
  getConversations(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.ai.getConversations(this.actor(req), {
      page: this.parsePositiveInt(page, 1),
      limit: Math.min(this.parsePositiveInt(limit, 20), 50),
      includeArchived: includeArchived === 'true',
    });
  }

  @Get('conversations/:id')
  @Permissions('ai.use')
  getConversation(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.ai.getConversation(id, this.actor(req));
  }

  @Patch('conversations/:id')
  @Permissions('ai.use')
  updateConversation(
    @Param('id') id: string,
    @Body() body: UpdateAiConversationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.ai.updateConversation(id, body, this.actor(req));
  }
  @Get('metrics/cost')
  @Permissions('ai.view_cost')
  getCostMetrics(@Req() req: AuthenticatedRequest) {
    return this.ai.getCostMetrics(this.actor(req));
  }
  @Get('diagnostics')
  @Permissions('ai.view_audit')
  getDiagnostics(@Req() req: AuthenticatedRequest) {
    return this.ai.executeTool('run_readonly_diagnostics', {}, this.actor(req), this.tools);
  }

  private actor(req: AuthenticatedRequest) {
    const actor = getActorContext(req);
    return {
      userId: actor.userId,
      role: actor.workspaceRole,
      permissions: actor.permissions,
      branchId: actor.branchId,
      authorizedBranchIds: actor.allowedBranchIds,
      workspaceId: actor.workspaceId,
      requestId: actor.requestId,
      sessionId: actor.sessionId,
    };
  }

  private parsePositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }
}
