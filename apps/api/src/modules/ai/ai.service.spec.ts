import type { AiProvider, AiRequest, AiResponse } from '@petshop/shared';
import { AiService } from './ai.service';
import { AiProviderService } from './ai-provider.service';
import { AiProviderError } from './ai.errors';
import { MockAiProvider } from './providers/mock.provider';

const request: AiRequest = { model: 'test-model', messages: [{ role: 'user', content: 'hello' }] };
const actor = {
  userId: 'user-1',
  role: 'STAFF',
  permissions: [],
  branchId: null,
  authorizedBranchIds: [],
} as any;

function buildTraceDb() {
  return {
    aiRun: {
      create: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
    },
    aiToolTrace: {
      create: jest.fn().mockResolvedValue(undefined),
    },
    activityLog: {
      create: jest.fn().mockResolvedValue(undefined),
    },
  };
}

function buildRegistry() {
  return {
    execute: jest.fn().mockResolvedValue({
      status: 'ok',
      summary: 'Tool completed',
      findings: [],
      evidence: [],
      recommendedActions: [],
    }),
    list: jest.fn().mockReturnValue([]),
  } as any;
}

describe('AiService', () => {
  it('runs against a provider without knowing its implementation', async () => {
    const providers = new AiProviderService([new MockAiProvider()]);
    const response = await new AiService(providers).run('mock', request);
    expect(response).toMatchObject({ provider: 'mock', model: 'test-model', toolCalls: [] });
  });

  it('maps provider failures to the shared error contract', async () => {
    const failingProvider: AiProvider = {
      id: 'failing',
      displayName: 'Failing provider',
      invoke: async () => {
        throw new AiProviderError('RATE_LIMIT', 'Too many requests');
      },
      validateConnection: async () => undefined,
    };
    const providers = new AiProviderService([failingProvider]);
    await expect(new AiService(providers).run('failing', request)).rejects.toMatchObject({
      code: 'RATE_LIMIT',
    });
  });

  it('rejects malformed provider responses', async () => {
    const malformedProvider: AiProvider = {
      id: 'malformed',
      displayName: 'Malformed provider',
      invoke: async () => ({}) as AiResponse,
      validateConnection: async () => undefined,
    };
    const providers = new AiProviderService([malformedProvider]);
    await expect(new AiService(providers).run('malformed', request)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('links chat tool traces to the parent AI run', async () => {
    const requests: AiRequest[] = [];
    const provider: AiProvider = {
      id: 'tools',
      displayName: 'Tool provider',
      invoke: async (currentRequest) => {
        requests.push(currentRequest);
        if (requests.length === 1)
          return {
            provider: 'tools',
            model: 'tool-model',
            content: '',
            toolCalls: [
              { callId: 'call-1', toolName: 'search_customers', arguments: { search: 'Lan' } },
            ],
            finishReason: 'tool_call',
          };
        return {
          provider: 'tools',
          model: 'tool-model',
          content: 'Đã tìm thấy khách hàng Lan.',
          toolCalls: [],
          finishReason: 'stop',
        };
      },
      validateConnection: async () => undefined,
    };
    const db = buildTraceDb();
    const result = await new AiService(new AiProviderService([provider]), db as any).chat(
      { provider: 'tools', messages: request.messages },
      actor,
      buildRegistry(),
    );

    expect(db.aiRun.create).toHaveBeenCalledTimes(1);
    expect(db.aiToolTrace.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ runId: result.runId, toolName: 'search_customers' }),
    });
    expect(result.response.content).toBe('Đã tìm thấy khách hàng Lan.');
    expect(requests).toHaveLength(2);
    expect(requests[1]?.tools).toBeUndefined();
    expect(requests[1]?.messages.at(-1)?.content).toContain('KẾT QUẢ CÔNG CỤ');
    expect(db.aiRun.update).toHaveBeenCalledWith({
      where: { id: result.runId },
      data: expect.objectContaining({ status: 'completed' }),
    });
  });

  it('creates an AI run for direct tool execution before writing its trace', async () => {
    const db = buildTraceDb();
    const result = await new AiService(
      new AiProviderService([new MockAiProvider()]),
      db as any,
    ).executeTool('search_customers', {}, actor, buildRegistry());

    expect(db.aiRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ id: result.runId, status: 'running' }),
    });
    expect(db.aiToolTrace.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ runId: result.runId }),
    });
    expect(db.aiRun.update).toHaveBeenCalledWith({
      where: { id: result.runId },
      data: expect.objectContaining({ status: 'completed' }),
    });
  });

  it('falls back to the next assigned definition only for provider failures', async () => {
    const first: AiProvider = {
      id: 'first',
      displayName: 'First provider',
      invoke: async () => {
        throw new AiProviderError('RATE_LIMIT', 'First provider is rate limited');
      },
      validateConnection: async () => undefined,
    };
    const second: AiProvider = {
      id: 'second',
      displayName: 'Second provider',
      invoke: async () => ({
        provider: 'second',
        model: 'second-model',
        content: 'fallback answer',
        toolCalls: [],
        finishReason: 'stop',
      }),
      validateConnection: async () => undefined,
    };
    const assignments = {
      listActiveDefinitions: jest.fn().mockResolvedValue([
        {
          id: 'assignment-1',
          priority: 1,
          definition: {
            id: 'definition-1',
            provider: 'first',
            model: 'first-model',
            systemPrompt: 'First',
            allowedToolNames: [],
            maxConversationMessages: 20,
            maxInputChars: 1000,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
            createdBy: null,
            updatedBy: null,
          },
        },
        {
          id: 'assignment-2',
          priority: 2,
          definition: {
            id: 'definition-2',
            provider: 'second',
            model: 'second-model',
            systemPrompt: 'Second',
            allowedToolNames: [],
            maxConversationMessages: 20,
            maxInputChars: 1000,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
            createdBy: null,
            updatedBy: null,
          },
        },
      ]),
    };
    const db = buildTraceDb();

    const result = (await new AiService(
      new AiProviderService([first, second]),
      db as any,
      undefined,
      assignments as any,
    ).chat({ messages: request.messages }, actor, buildRegistry())) as any;

    expect(result.selectedDefinitionId).toBe('definition-2');
    expect(result.response.content).toBe('fallback answer');
    expect(result.attempts).toEqual([
      {
        definitionId: 'definition-1',
        priority: 1,
        status: 'failed',
        error: 'First provider is rate limited',
      },
    ]);
  });

  it('uses globally prioritized credentials and their model before legacy account assignments', async () => {
    const provider: AiProvider = {
      id: 'first',
      displayName: 'First provider',
      invoke: async (input) => ({
        provider: 'first',
        model: input.model,
        content: 'configured answer',
        toolCalls: [],
        finishReason: 'stop',
      }),
      validateConnection: async () => undefined,
    };
    const credentials = {
      listActiveDefinitions: jest.fn().mockResolvedValue([
        {
          id: 'credential-1',
          priority: 1,
          credential: { provider: 'first', model: 'configured-model' },
          definition: {
            id: 'definition-1',
            provider: 'mock',
            model: 'legacy-model',
            systemPrompt: 'Configured',
            allowedToolNames: [],
            maxConversationMessages: 20,
            maxInputChars: 1000,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
          },
        },
      ]),
    };
    const resolver = {
      resolveForDefinition: jest.fn().mockResolvedValue({
        provider: 'first',
        scope: 'USER',
        credentials: { apiKey: 'secret', model: 'configured-model' },
      }),
    };

    const result = (await new AiService(
      new AiProviderService([provider]),
      buildTraceDb() as any,
      credentials as any,
      undefined,
      resolver as any,
    ).chat(
      { provider: 'mock', model: 'request-model', messages: request.messages },
      actor,
      buildRegistry(),
    )) as any;

    expect(result.response).toMatchObject({
      provider: 'first',
      model: 'configured-model',
      content: 'configured answer',
    });
    expect(credentials.listActiveDefinitions).toHaveBeenCalled();
  });

  it('rejects a selected definition tool that is outside its allowlist', async () => {
    const provider: AiProvider = {
      id: 'policy',
      displayName: 'Policy provider',
      invoke: async () => ({
        provider: 'policy',
        model: 'policy-model',
        content: '',
        toolCalls: [{ callId: 'call-1', toolName: 'get_finance_summary', arguments: {} }],
        finishReason: 'tool_call',
      }),
      validateConnection: async () => undefined,
    };
    const assignments = {
      listActiveDefinitions: jest.fn().mockResolvedValue([
        {
          id: 'assignment-1',
          priority: 1,
          definition: {
            id: 'definition-1',
            provider: 'policy',
            model: 'policy-model',
            systemPrompt: 'Policy',
            allowedToolNames: ['search_products'],
            maxConversationMessages: 20,
            maxInputChars: 1000,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
          },
        },
      ]),
    };
    const db = buildTraceDb();

    await expect(
      new AiService(
        new AiProviderService([provider]),
        db as any,
        undefined,
        assignments as any,
      ).chat({ messages: request.messages }, actor, buildRegistry()),
    ).rejects.toThrow('AI tool is not allowed');
    expect(db.aiRun.update).toHaveBeenCalledWith({
      where: expect.anything(),
      data: expect.objectContaining({ status: 'failed' }),
    });
  });

  it('rejects input before calling a provider when the definition limit is exceeded', async () => {
    const provider: AiProvider = {
      id: 'limited',
      displayName: 'Limited provider',
      invoke: jest.fn(),
      validateConnection: async () => undefined,
    };
    const assignments = {
      listActiveDefinitions: jest.fn().mockResolvedValue([
        {
          id: 'assignment-1',
          priority: 1,
          definition: {
            id: 'definition-1',
            provider: 'limited',
            model: 'limited-model',
            systemPrompt: 'Limit',
            allowedToolNames: [],
            maxConversationMessages: 1,
            maxInputChars: 10,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
          },
        },
      ]),
    };

    await expect(
      new AiService(
        new AiProviderService([provider]),
        buildTraceDb() as any,
        undefined,
        assignments as any,
      ).chat(
        { messages: [{ role: 'user', content: 'message is too long' }] },
        actor,
        buildRegistry(),
      ),
    ).rejects.toThrow('AI input character limit exceeded');
    expect(provider.invoke).not.toHaveBeenCalled();
  });

  it('persists a conversation, usage metrics and configured cost estimate', async () => {
    process.env['AI_MOCK_INPUT_USD_PER_1K'] = '0.01';
    process.env['AI_MOCK_OUTPUT_USD_PER_1K'] = '0.02';
    const db = {
      ...buildTraceDb(),
      aiConversation: {
        create: jest.fn().mockResolvedValue({ id: 'conversation-1' }),
        findFirst: jest.fn(),
      },
      aiConversationMessage: {
        count: jest.fn().mockResolvedValue(0),
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      aiRun: {
        create: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        aggregate: jest.fn().mockResolvedValue({
          _count: { _all: 1 },
          _sum: { inputTokens: 100, outputTokens: 50, totalTokens: 150, estimatedCostUsd: 0.002 },
        }),
      },
    };
    const provider: AiProvider = {
      id: 'mock',
      displayName: 'Metrics provider',
      invoke: async () => ({
        provider: 'mock',
        model: 'metrics-model',
        content: 'persisted answer',
        toolCalls: [],
        finishReason: 'stop',
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
      }),
      validateConnection: async () => undefined,
    };

    const result = (await new AiService(new AiProviderService([provider]), db as any).chat(
      { provider: 'mock', messages: [{ role: 'user', content: 'hello' }] },
      actor,
      buildRegistry(),
    )) as any;

    expect(result.conversationId).toBe('conversation-1');
    expect(db.aiConversationMessage.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ role: 'user', content: 'hello', sequence: 0 }),
        expect.objectContaining({ role: 'assistant', content: 'persisted answer', sequence: 1 }),
      ]),
    });
    expect(db.aiRun.update).toHaveBeenCalledWith({
      where: { id: result.runId },
      data: expect.objectContaining({
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
        estimatedCostUsd: 0.002,
      }),
    });
    await expect(
      new AiService(new AiProviderService([provider]), db as any).getCostMetrics(actor),
    ).resolves.toMatchObject({ runCount: 1, totalTokens: 150, estimatedCostUsd: 0.002 });
    delete process.env['AI_MOCK_INPUT_USD_PER_1K'];
    delete process.env['AI_MOCK_OUTPUT_USD_PER_1K'];
  });

  it('emits a sanitized SSE event sequence around a completed chat', async () => {
    const events: unknown[] = [];
    const result = await new AiService(new AiProviderService([new MockAiProvider()])).stream(
      { provider: 'mock', messages: request.messages },
      actor,
      buildRegistry(),
      (event) => events.push(event),
    );

    expect(result.response.content).toContain('hello');
    expect(events.map((event: any) => event.type)).toEqual(['started', 'delta', 'completed']);
    expect((events[0] as any).runId).toEqual(expect.any(String));
    expect(JSON.stringify(events)).not.toContain('apiKey');
  });

  it('cancels only an active run in the actor workspace', async () => {
    const db = {
      aiRun: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'run-1',
            userId: 'user-1',
            workspaceId: 'workspace-1',
            status: 'running',
          })
          .mockResolvedValueOnce({
            id: 'run-1',
            userId: 'user-1',
            workspaceId: 'workspace-1',
            status: 'cancelled',
          }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      activityLog: { create: jest.fn().mockResolvedValue(undefined) },
    };

    const result = await new AiService(
      new AiProviderService([new MockAiProvider()]),
      db as any,
    ).cancelRun('run-1', { ...actor, workspaceId: 'workspace-1' });

    expect(result.status).toBe('cancelled');
    expect(db.aiRun.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'run-1',
          workspaceId: 'workspace-1',
          status: { in: ['queued', 'running'] },
        }),
        data: expect.objectContaining({ status: 'cancelled' }),
      }),
    );
  });

  it('resumes a failed run from its persisted, actor-scoped request', async () => {
    const db = {
      aiRun: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'run-1',
          userId: 'user-1',
          workspaceId: 'workspace-1',
          status: 'failed',
          request: { provider: 'mock', messages: [{ role: 'user', content: 'resume me' }] },
        }),
      },
    };

    const result = await new AiService(
      new AiProviderService([new MockAiProvider()]),
      db as any,
    ).resumeRun('run-1', { ...actor, workspaceId: 'workspace-1' }, buildRegistry());

    expect(result.status).toBe('completed');
    expect(result.response.content).toContain('resume me');
  });

  it('redacts bearer tokens before persisting an AI run request', async () => {
    const db = buildTraceDb();
    await new AiService(new AiProviderService([new MockAiProvider()]), db as any).chat(
      { provider: 'mock', messages: [{ role: 'user', content: 'Bearer very-secret-token-value' }] },
      actor,
      buildRegistry(),
    );

    expect(JSON.stringify(db.aiRun.create.mock.calls[0]?.[0]?.data.request)).toContain(
      '[REDACTED]',
    );
    expect(JSON.stringify(db.aiRun.create.mock.calls[0]?.[0]?.data.request)).not.toContain(
      'very-secret-token-value',
    );
  });

  it('enforces the workspace definition request quota before provider invocation', async () => {
    const provider: AiProvider = {
      id: 'quota',
      displayName: 'Quota provider',
      invoke: jest.fn(),
      validateConnection: async () => undefined,
    };
    const db = {
      ...buildTraceDb(),
      aiRun: {
        create: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(1),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalTokens: 0 } }),
      },
    };
    const assignments = {
      listActiveDefinitions: jest.fn().mockResolvedValue([
        {
          id: 'assignment-1',
          priority: 1,
          definition: {
            id: 'definition-1',
            provider: 'quota',
            model: 'quota-model',
            systemPrompt: 'Quota',
            allowedToolNames: [],
            requestsPerMinute: 1,
            dailyTokenLimit: 1000,
            maxConversationMessages: 20,
            maxInputChars: 1000,
            maxOutputTokens: 100,
            timeoutMs: 1000,
            maxToolCalls: 2,
          },
        },
      ]),
    };

    await expect(
      new AiService(
        new AiProviderService([provider]),
        db as any,
        undefined,
        assignments as any,
      ).chat(
        { messages: request.messages },
        { ...actor, workspaceId: 'workspace-1' },
        buildRegistry(),
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(provider.invoke).not.toHaveBeenCalled();
  });

  it('enforces the default workspace quota when no definition is assigned', async () => {
    const provider: AiProvider = {
      id: 'direct-quota',
      displayName: 'Direct quota provider',
      invoke: jest.fn(),
      validateConnection: async () => undefined,
    };
    const db = {
      ...buildTraceDb(),
      aiRun: {
        create: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(30),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalTokens: 0 } }),
      },
    };

    await expect(
      new AiService(new AiProviderService([provider]), db as any).chat(
        { provider: 'direct-quota', messages: request.messages },
        { ...actor, workspaceId: 'workspace-1' },
        buildRegistry(),
      ),
    ).rejects.toMatchObject({ status: 429 });
    expect(db.aiRun.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ workspaceId: 'workspace-1', definitionId: null }),
      }),
    );
    expect(provider.invoke).not.toHaveBeenCalled();
  });

  it('enforces the daily workspace cost quota before provider invocation', async () => {
    const previousLimit = process.env['AI_DAILY_COST_LIMIT_USD'];
    process.env['AI_DAILY_COST_LIMIT_USD'] = '5';
    const provider: AiProvider = {
      id: 'cost-quota',
      displayName: 'Cost quota provider',
      invoke: jest.fn(),
      validateConnection: async () => undefined,
    };
    const db = {
      ...buildTraceDb(),
      aiRun: {
        create: jest.fn().mockResolvedValue(undefined),
        update: jest.fn().mockResolvedValue(undefined),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalTokens: 0, estimatedCostUsd: 5 } }),
      },
    };

    try {
      await expect(
        new AiService(new AiProviderService([provider]), db as any).chat(
          { provider: 'cost-quota', messages: request.messages },
          { ...actor, workspaceId: 'workspace-1' },
          buildRegistry(),
        ),
      ).rejects.toMatchObject({ status: 429 });
    } finally {
      if (previousLimit === undefined) delete process.env['AI_DAILY_COST_LIMIT_USD'];
      else process.env['AI_DAILY_COST_LIMIT_USD'] = previousLimit;
    }
    expect(provider.invoke).not.toHaveBeenCalled();
  });

  it('rejects an AI run from another workspace', async () => {
    const db = { aiRun: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(
      new AiService(new AiProviderService([new MockAiProvider()]), db as any).getRun('run-other', {
        ...actor,
        workspaceId: 'workspace-a',
      }),
    ).rejects.toThrow('AI run not found');
    expect(db.aiRun.findFirst).toHaveBeenCalledWith({
      where: { id: 'run-other', userId: 'user-1', workspaceId: 'workspace-a' },
    });
  });
});
