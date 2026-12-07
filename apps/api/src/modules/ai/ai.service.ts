import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  isAiRequest,
  isAiResponse,
  type AiProviderCredentials,
  type AiRequest,
  type AiResponse,
  type AiStreamEvent,
} from '@petshop/shared';
import { AiProviderService } from './ai-provider.service';
import {
  AiProviderError,
  AiRunCancelledError,
  isAiRunCancelledError,
  normalizeAiError,
} from './ai.errors';
import type { AiActor, AiToolContext } from './ai-tools.types.js';
import type { AiToolRegistryService } from './ai-tool-registry.service.js';
import { AiAssignmentService } from './ai-assignment.service.js';
import { AiCredentialResolverService } from './ai-credential-resolver.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { randomUUID } from 'node:crypto';
import { AiCredentialsService } from './ai-credentials.service.js';
import { getAuditContext } from '../../common/security/audit-context.js';
import type { UpdateAiConversationDto } from './ai-conversations.types.js';
import { redactAiText, redactAiValue } from './ai-redaction.util.js';

const DEFAULT_AI_REQUESTS_PER_MINUTE = 30;
const DEFAULT_AI_DAILY_TOKEN_LIMIT = 100_000;
const DEFAULT_AI_DAILY_COST_LIMIT_USD = 25;

@Injectable()
export class AiService {
  constructor(
    private readonly providerService: AiProviderService,
    private readonly db?: DatabaseService,
    @Optional() private readonly credentials?: AiCredentialsService,
    @Optional() @Inject(AiAssignmentService) private readonly assignments?: AiAssignmentService,
    @Optional()
    @Inject(AiCredentialResolverService)
    private readonly credentialResolver?: AiCredentialResolverService,
  ) {}

  async run(
    providerId: string,
    request: AiRequest,
    credentials?: AiProviderCredentials,
  ): Promise<AiResponse> {
    if (!isAiRequest(request))
      throw new AiProviderError('INVALID_RESPONSE', 'Invalid AI request contract');

    try {
      const response = await this.providerService.invoke(providerId, request, credentials);
      if (!isAiResponse(response))
        throw new AiProviderError('INVALID_RESPONSE', 'AI provider returned an invalid response');
      return response;
    } catch (error) {
      throw normalizeAiError(error);
    }
  }

  async executeTool(
    name: string,
    input: Record<string, unknown>,
    actor: AiActor,
    registry: AiToolRegistryService,
    runId?: string,
  ) {
    const requestId = actor.requestId ?? randomUUID();
    const traceRunId = runId ?? requestId;
    const ownsRun = runId === undefined;
    const startedAt = Date.now();
    if (ownsRun) await this.createRun(actor, traceRunId, { toolName: name, input });

    try {
      const output = await registry.execute(name, input, { actor, requestId });
      await this.recordTool(actor, traceRunId, name, input, output, Date.now() - startedAt);
      if (ownsRun)
        await this.finishRun(traceRunId, {
          status: 'completed',
          response: { toolName: name, output },
        });
      return { requestId, runId: traceRunId, toolName: name, ...output };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI tool failed';
      await this.recordTool(
        actor,
        traceRunId,
        name,
        input,
        { status: 'error', summary: message, findings: [], evidence: [], recommendedActions: [] },
        Date.now() - startedAt,
      );
      if (ownsRun) await this.finishRun(traceRunId, { status: 'failed', error: message });
      throw error;
    }
  }

  async chat(
    body: {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    actor: AiActor,
    registry: AiToolRegistryService,
    runId?: string,
  ) {
    if (!Array.isArray(body.messages) || body.messages.length === 0)
      throw new AiProviderError('INVALID_RESPONSE', 'messages must contain at least one message');
    const conversationId = await this.ensureConversation(actor, body.conversationId, body.messages);
    const request = conversationId ? { ...body, conversationId } : body;
    const credentialActor = {
      userId: actor.userId,
      workspaceId: actor.workspaceId,
      role: actor.role,
      permissions: actor.permissions,
    };
    const assigned = this.credentials
      ? await this.credentials.listActiveDefinitions(credentialActor)
      : [];
    const legacyAssigned =
      assigned.length === 0 && this.assignments
        ? await this.assignments.listActiveDefinitions(actor)
        : [];
    if (
      request.definitionId &&
      this.credentials &&
      !assigned.some((item) => item.definition?.id === request.definitionId)
    ) {
      const definition = await this.credentials.getDefinition(
        request.definitionId,
        credentialActor,
      );
      if (!definition) throw new NotFoundException('AI definition not found');
      return this.chatWithDefinitions(
        request,
        actor,
        registry,
        [{ id: `definition-${definition.id}`, priority: 1, definition }],
        runId,
      );
    }
    if (assigned.length > 0)
      return this.chatWithDefinitions(request, actor, registry, assigned, runId);
    if (legacyAssigned.length > 0)
      return this.chatWithDefinitions(request, actor, registry, legacyAssigned, runId);
    return this.chatWithProvider(request, actor, registry, runId);
  }

  async stream(
    body: {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    actor: AiActor,
    registry: AiToolRegistryService,
    emit: (event: AiStreamEvent) => void,
  ) {
    const runId = randomUUID();
    emit({ type: 'started', runId });
    try {
      const result = await this.chat(body, actor, registry, runId);
      await this.assertRunActive(actor, runId);
      if (result.response.content) emit({ type: 'delta', content: result.response.content });
      emit({ type: 'completed', result });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI run failed';
      emit({ type: 'error', message });
      throw error;
    }
  }

  private async chatWithDefinitions(
    body: {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    actor: AiActor,
    registry: AiToolRegistryService,
    assigned: any[],
    requestedRunId?: string,
  ) {
    const candidates = body.definitionId
      ? assigned.filter((item) => item.definition.id === body.definitionId)
      : assigned;
    if (candidates.length === 0) throw new NotFoundException('AI definition is not configured');
    const runId = requestedRunId ?? randomUUID();
    await this.createRun(actor, runId, {
      ...body,
      assignedDefinitionIds: assigned.map((item) => item.definition.id),
    });
    const attempts: Array<{
      definitionId: string;
      priority: number;
      status: 'failed';
      error: string;
    }> = [];
    for (const [index, assignment] of candidates.entries()) {
      try {
        const result = await this.chatWithDefinition(
          body,
          actor,
          registry,
          assignment.definition,
          runId,
        );
        const completed = {
          runId,
          conversationId: body.conversationId,
          status: 'completed' as const,
          selectedDefinitionId: assignment.definition.id,
          credentialScope: result.credentialScope,
          attempts,
          response: result.response,
          toolResults: result.toolResults,
        };
        await this.finishRun(runId, { status: completed.status, response: completed });
        await this.persistConversation(
          actor,
          body.conversationId,
          body.messages ?? [],
          result.response.content,
          runId,
        );
        return completed;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'AI run failed';
        attempts.push({
          definitionId: assignment.definition.id,
          priority: assignment.priority,
          status: 'failed',
          error: message,
        });
        if (isAiRunCancelledError(error)) {
          await this.finishRun(runId, { status: 'cancelled', error: message });
          throw error;
        }
        if (!this.isFallbackError(error) || index === candidates.length - 1) {
          await this.finishRun(runId, { status: 'failed', error: message, response: { attempts } });
          throw error;
        }
      }
    }
    throw new AiProviderError('PROVIDER_ERROR', 'No assigned AI provider was available');
  }

  private async chatWithDefinition(
    body: {
      provider?: string;
      model?: string;
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
      messages?: any[];
    },
    actor: AiActor,
    registry: AiToolRegistryService,
    definition: any,
    runId: string,
  ) {
    const messages = body.messages ?? [];
    await this.assertQuota(actor, definition);
    const allowedToolNames = Array.isArray(definition.allowedToolNames)
      ? definition.allowedToolNames.filter(
          (name: unknown): name is string => typeof name === 'string',
        )
      : [];
    if (messages.length > definition.maxConversationMessages)
      throw new BadRequestException('AI conversation message limit exceeded');
    if (JSON.stringify(messages).length > definition.maxInputChars)
      throw new BadRequestException('AI input character limit exceeded');
    const resolvedCredential = this.credentialResolver
      ? await this.credentialResolver.resolveForDefinition(definition.id, actor, body.provider)
      : undefined;
    const provider = resolvedCredential?.provider ?? body.provider ?? definition.provider;
    const credentials =
      resolvedCredential?.credentials ??
      (await this.credentials?.getActiveCredentials(actor.userId, provider));
    await this.assertRunActive(actor, runId);
    const tools = registry.list(actor, allowedToolNames);
    const model = credentials?.model || body.model || definition.model || 'default';
    const requestMessages = [{ role: 'system', content: definition.systemPrompt }, ...messages];
    let response = await this.run(
      provider,
      {
        model,
        messages: requestMessages,
        tools,
        maxTokens: definition.maxOutputTokens,
        timeoutMs: definition.timeoutMs,
      },
      credentials,
    );
    await this.assertRunActive(actor, runId);
    const toolCalls = body.toolCalls ?? response.toolCalls;
    if (toolCalls.length > definition.maxToolCalls)
      throw new BadRequestException('AI tool call limit exceeded');
    const toolResults = [];
    for (const call of toolCalls) {
      await this.assertRunActive(actor, runId);
      if (!allowedToolNames.includes(call.toolName))
        throw new BadRequestException(`AI tool is not allowed by definition: ${call.toolName}`);
      toolResults.push(
        await this.executeTool(call.toolName, call.arguments ?? {}, actor, registry, runId),
      );
    }
    if (toolResults.length > 0) {
      const toolContext = toolResults.map(
        ({ requestId: _requestId, runId: _toolRunId, ...result }) => result,
      );
      response = await this.run(
        provider,
        {
          model,
          messages: [
            ...requestMessages,
            {
              role: 'user',
              content: [
                'Answer the final user question using the tool results below.',
                'Do not call more tools. Be direct and cite the available evidence.',
                `TOOL RESULTS:\n${JSON.stringify(toolContext)}`,
              ].join('\n\n'),
            },
          ],
          maxTokens: definition.maxOutputTokens,
          timeoutMs: definition.timeoutMs,
        },
        credentials,
      );
    }
    return { response, toolResults, credentialScope: resolvedCredential?.scope };
  }

  private isFallbackError(error: unknown): error is AiProviderError {
    return (
      error instanceof AiProviderError &&
      ['TIMEOUT', 'AUTHENTICATION', 'RATE_LIMIT', 'PROVIDER_ERROR'].includes(error.code)
    );
  }

  private async chatWithProvider(
    body: {
      provider?: string;
      model?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    },
    actor: AiActor,
    registry: AiToolRegistryService,
    requestedRunId?: string,
  ) {
    const runId = requestedRunId ?? randomUUID();
    const messages = body.messages ?? [];
    await this.assertQuota(actor, {
      requestsPerMinute: DEFAULT_AI_REQUESTS_PER_MINUTE,
      dailyTokenLimit: DEFAULT_AI_DAILY_TOKEN_LIMIT,
    });
    await this.createRun(actor, runId, body);
    try {
      const provider = body.provider ?? 'mock';
      const credentials = await this.credentials?.getActiveCredentials(actor.userId, provider);
      // BoxAI's Responses gateway accepts plain chat requests but currently
      // returns an HTML 502 when the full internal tool schema is included.
      // Keep tool execution available server-side and omit the schema for
      // this gateway until its tool contract is supported.
      const tools = credentials?.baseUrl?.includes('you-box.com')
        ? undefined
        : registry.list(actor);
      const model = body.model?.trim() || credentials?.model || 'default';
      let response = await this.run(
        provider,
        { model, messages, ...(tools ? { tools } : {}) },
        credentials,
      );
      await this.assertRunActive(actor, runId);
      const toolResults = [];
      for (const call of body.toolCalls ?? response.toolCalls) {
        await this.assertRunActive(actor, runId);
        toolResults.push(
          await this.executeTool(call.toolName, call.arguments ?? {}, actor, registry, runId),
        );
      }
      if (toolResults.length > 0) {
        const toolContext = toolResults.map(
          ({ requestId: _requestId, runId: _toolRunId, ...result }) => result,
        );
        response = await this.run(
          provider,
          {
            model,
            messages: [
              ...messages,
              {
                role: 'user',
                content: [
                  'Hãy trả lời câu hỏi cuối cùng dựa trên kết quả công cụ dưới đây.',
                  'Không gọi thêm công cụ. Trả lời trực tiếp, rõ ràng bằng ngôn ngữ của người dùng.',
                  `KẾT QUẢ CÔNG CỤ:\n${JSON.stringify(toolContext)}`,
                ].join('\n\n'),
              },
            ],
          },
          credentials,
        );
        await this.assertRunActive(actor, runId);
      }
      const completed = {
        runId,
        conversationId: body.conversationId,
        status: 'completed' as const,
        response,
        toolResults,
      };
      await this.finishRun(runId, { status: completed.status, response: completed });
      await this.persistConversation(actor, body.conversationId, messages, response.content, runId);
      return completed;
    } catch (error) {
      await this.finishRun(runId, {
        status: isAiRunCancelledError(error) ? 'cancelled' : 'failed',
        error: error instanceof Error ? error.message : 'AI run failed',
      });
      if (isAiRunCancelledError(error)) throw error;
      throw normalizeAiError(error);
    }
  }

  async getRun(id: string, actor: AiActor) {
    const run = await (this.db as any)?.aiRun?.findFirst({
      where: {
        id,
        userId: actor.userId,
        ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
      },
    });
    if (!run) throw new NotFoundException('AI run not found');
    return run;
  }

  async cancelRun(id: string, actor: AiActor) {
    const run = await this.getRun(id, actor);
    if (!['queued', 'running'].includes(run.status)) return run;
    const store = (this.db as any)?.aiRun;
    if (store && typeof store.updateMany === 'function') {
      await store.updateMany({
        where: {
          id,
          userId: actor.userId,
          ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
          status: { in: ['queued', 'running'] },
        },
        data: { status: 'cancelled', error: 'AI run cancelled', completedAt: new Date() },
      });
    }
    await this.db?.activityLog?.create?.({
      data: {
        ...getAuditContext(actor),
        action: 'AI_RUN_CANCELLED',
        target: 'ai_run',
        targetId: id,
      },
    });
    return this.getRun(id, actor);
  }

  async resumeRun(id: string, actor: AiActor, registry: AiToolRegistryService) {
    const run = await this.getRun(id, actor);
    if (!['failed', 'cancelled'].includes(run.status))
      throw new BadRequestException('Only failed or cancelled AI runs can be resumed');
    const request = run.request as {
      provider?: string;
      model?: string;
      definitionId?: string;
      conversationId?: string;
      messages?: any[];
      toolCalls?: Array<{ toolName: string; arguments?: Record<string, unknown>; callId?: string }>;
    } | null;
    if (!request || !Array.isArray(request.messages) || request.messages.length === 0)
      throw new BadRequestException('AI run cannot be resumed because its request is unavailable');
    return this.chat(request, actor, registry);
  }

  async getConversations(
    actor: AiActor,
    options: { page?: number; limit?: number; includeArchived?: boolean } = {},
  ) {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));
    const where = {
      userId: actor.userId,
      ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
      ...(!options.includeArchived ? { archivedAt: null } : {}),
    };
    const store = (this.db as any)?.aiConversation;
    if (!store) return { data: [], page, limit, hasMore: false };
    const [data, total] = await Promise.all([
      store.findMany({
        where,
        include: { messages: { orderBy: { sequence: 'asc' }, take: 50 } },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      typeof store.count === 'function' ? store.count({ where }) : Promise.resolve(0),
    ]);
    return { data, page, limit, hasMore: page * limit < total };
  }

  async getConversation(id: string, actor: AiActor) {
    const conversation = await (this.db as any)?.aiConversation?.findFirst({
      where: {
        id,
        userId: actor.userId,
        ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
      },
      include: { messages: { orderBy: { sequence: 'asc' }, take: 200 } },
    });
    if (!conversation) throw new NotFoundException('AI conversation not found');
    return conversation;
  }

  async updateConversation(id: string, input: UpdateAiConversationDto, actor: AiActor) {
    await this.getConversation(id, actor);
    const data: Record<string, unknown> = {};
    if (input.title !== undefined) data.title = input.title.trim();
    if (input.archived !== undefined) data.archivedAt = input.archived ? new Date() : null;
    if (Object.keys(data).length === 0)
      throw new BadRequestException('Conversation update is empty');
    return (this.db as any).aiConversation.update({ where: { id }, data });
  }

  getCostMetrics(actor: AiActor) {
    return (
      (this.db as any)?.aiRun
        ?.aggregate({
          where: actor.workspaceId ? { workspaceId: actor.workspaceId } : { userId: actor.userId },
          _count: { _all: true },
          _sum: {
            inputTokens: true,
            outputTokens: true,
            totalTokens: true,
            estimatedCostUsd: true,
          },
        })
        .then((summary: any) => ({
          runCount: summary?._count?._all ?? 0,
          inputTokens: summary?._sum?.inputTokens ?? 0,
          outputTokens: summary?._sum?.outputTokens ?? 0,
          totalTokens: summary?._sum?.totalTokens ?? 0,
          estimatedCostUsd: summary?._sum?.estimatedCostUsd ?? 0,
          currency: 'USD',
        })) ??
      Promise.resolve({
        runCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        currency: 'USD',
      })
    );
  }

  private async assertQuota(actor: AiActor, definition: any) {
    const aiRun = (this.db as any)?.aiRun;
    const workspaceId = actor.workspaceId;
    if (!aiRun || !workspaceId || !definition) return;
    const definitionScope = definition.id
      ? { definitionId: definition.id }
      : { definitionId: null };

    const requestsPerMinute = Number(definition.requestsPerMinute);
    if (
      Number.isFinite(requestsPerMinute) &&
      requestsPerMinute > 0 &&
      typeof aiRun.count === 'function'
    ) {
      const recentRequests = await aiRun.count({
        where: {
          workspaceId,
          ...definitionScope,
          createdAt: { gte: new Date(Date.now() - 60_000) },
        },
      });
      if (recentRequests >= requestsPerMinute) {
        throw new HttpException(
          'AI request rate limit exceeded for this workspace definition',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const dailyTokenLimit = Number(definition.dailyTokenLimit);
    if (
      Number.isFinite(dailyTokenLimit) &&
      dailyTokenLimit > 0 &&
      typeof aiRun.aggregate === 'function'
    ) {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const usage = await aiRun.aggregate({
        where: { workspaceId, ...definitionScope, createdAt: { gte: startOfDay } },
        _sum: { totalTokens: true },
      });
      if (Number(usage?._sum?.totalTokens ?? 0) >= dailyTokenLimit) {
        throw new HttpException(
          'AI daily token limit exceeded for this workspace definition',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const configuredCostLimit = Number(process.env['AI_DAILY_COST_LIMIT_USD']);
    const dailyCostLimitUsd =
      Number.isFinite(configuredCostLimit) && configuredCostLimit > 0
        ? configuredCostLimit
        : DEFAULT_AI_DAILY_COST_LIMIT_USD;
    if (typeof aiRun.aggregate === 'function') {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const usage = await aiRun.aggregate({
        where: { workspaceId, ...definitionScope, createdAt: { gte: startOfDay } },
        _sum: { estimatedCostUsd: true },
      });
      if (Number(usage?._sum?.estimatedCostUsd ?? 0) >= dailyCostLimitUsd) {
        throw new HttpException(
          'AI daily cost limit exceeded for this workspace',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private async createRun(actor: AiActor, id: string, body: any) {
    const store = (this.db as any)?.aiRun;
    if (!store || typeof store.create !== 'function') return;
    await store.create({
      data: {
        id,
        userId: actor.userId,
        workspaceId: actor.workspaceId ?? null,
        status: 'running',
        request: redactAiValue(body) as any,
        ...(body?.conversationId ? { conversationId: body.conversationId } : {}),
      },
    });
  }

  private async finishRun(id: string, data: Record<string, unknown>) {
    const current = await (this.db as any)?.aiRun?.findFirst?.({
      where: { id },
      select: { status: true },
    });
    if (current?.status === 'cancelled' && data.status !== 'cancelled') return;
    const response = data.response as any;
    const providerResponse = response?.response ?? response;
    const usage = providerResponse?.usage;
    const provider = providerResponse?.provider;
    const model = providerResponse?.model;
    const estimatedCostUsd = this.estimateCost(provider, usage);
    const store = (this.db as any)?.aiRun;
    if (!store || typeof store.update !== 'function') return;
    await store.update({
      where: { id },
      data: {
        ...(redactAiValue(data) as Record<string, unknown>),
        ...(response?.selectedDefinitionId ? { definitionId: response.selectedDefinitionId } : {}),
        ...(provider ? { provider } : {}),
        ...(model ? { model } : {}),
        ...(response?.credentialScope ? { credentialScope: response.credentialScope } : {}),
        ...(usage
          ? {
              inputTokens: usage.inputTokens ?? 0,
              outputTokens: usage.outputTokens ?? 0,
              totalTokens: usage.totalTokens ?? 0,
            }
          : {}),
        ...(estimatedCostUsd !== undefined ? { estimatedCostUsd } : {}),
        completedAt: new Date(),
      },
    });
  }

  private async assertRunActive(actor: AiActor, runId: string) {
    const store = (this.db as any)?.aiRun;
    if (!store || typeof store.findFirst !== 'function') return;
    const run = await store.findFirst({
      where: {
        id: runId,
        userId: actor.userId,
        ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
      },
      select: { status: true },
    });
    if (run?.status === 'cancelled') throw new AiRunCancelledError();
  }

  private async ensureConversation(
    actor: AiActor,
    requestedId: string | undefined,
    messages: any[],
  ) {
    const store = (this.db as any)?.aiConversation;
    if (!store) return requestedId;
    if (requestedId) {
      const existing = await store.findFirst({
        where: {
          id: requestedId,
          userId: actor.userId,
          archivedAt: null,
          ...(actor.workspaceId ? { workspaceId: actor.workspaceId } : {}),
        },
      });
      if (!existing) throw new NotFoundException('AI conversation not found');
      return existing.id;
    }
    const firstUser = [...messages].reverse().find((message) => message?.role === 'user');
    const title =
      typeof firstUser?.content === 'string'
        ? firstUser.content.trim().slice(0, 120)
        : 'AI conversation';
    const conversation = await store.create({
      data: {
        userId: actor.userId,
        workspaceId: actor.workspaceId ?? null,
        title: title || 'AI conversation',
      },
    });
    return conversation.id;
  }

  private async persistConversation(
    actor: AiActor,
    conversationId: string | undefined,
    messages: any[],
    assistantContent: string,
    runId: string,
  ) {
    if (!conversationId) return;
    const store = (this.db as any)?.aiConversationMessage;
    if (!store) return;
    const lastUser = [...messages].reverse().find((message) => message?.role === 'user');
    const count =
      typeof store.count === 'function' ? await store.count({ where: { conversationId } }) : 0;
    const data = [
      ...(typeof lastUser?.content === 'string'
        ? [
            {
              conversationId,
              runId,
              sequence: count,
              role: 'user',
              content: redactAiText(lastUser.content),
            },
          ]
        : []),
      ...(assistantContent
        ? [
            {
              conversationId,
              runId,
              sequence: count + 1,
              role: 'assistant',
              content: redactAiText(assistantContent),
            },
          ]
        : []),
    ];
    if (data.length > 0) {
      await store.createMany({ data });
      const conversationStore = (this.db as any)?.aiConversation;
      if (conversationStore && typeof conversationStore.update === 'function') {
        await conversationStore.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });
      }
    }
  }

  private estimateCost(provider: unknown, usage: any): number | undefined {
    if (typeof provider !== 'string' || !usage) return undefined;
    const key = provider.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    const inputRate = Number(process.env[`AI_${key}_INPUT_USD_PER_1K`]);
    const outputRate = Number(process.env[`AI_${key}_OUTPUT_USD_PER_1K`]);
    if (!Number.isFinite(inputRate) || !Number.isFinite(outputRate)) return undefined;
    return Number(
      (
        ((usage.inputTokens ?? 0) / 1000) * inputRate +
        ((usage.outputTokens ?? 0) / 1000) * outputRate
      ).toFixed(8),
    );
  }

  private async recordTool(
    actor: AiActor,
    runId: string,
    name: string,
    input: unknown,
    output: unknown,
    durationMs: number,
  ) {
    const traceStore = (this.db as any)?.aiToolTrace;
    if (traceStore && typeof traceStore.create === 'function') {
      await traceStore.create({
        data: {
          runId,
          userId: actor.userId,
          workspaceId: actor.workspaceId ?? null,
          toolName: name,
          input: redactAiValue(input) as any,
          output: redactAiValue(output) as any,
          durationMs,
        },
      });
    }
    const action =
      name === 'resolve_sync_conflict' || name === 'rollback_mutation'
        ? 'AI_MUTATION_EXECUTED'
        : 'AI_READONLY_TOOL_EXECUTED';
    await (this.db as any)?.activityLog?.create({
      data: {
        ...getAuditContext(actor),
        action,
        target: 'ai_tool',
        targetId: name,
        details: { runId, durationMs },
      },
    });
  }
}
