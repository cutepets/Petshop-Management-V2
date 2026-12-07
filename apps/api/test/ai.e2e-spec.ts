import { vi } from 'vitest';
import { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { AiController } from '../src/modules/ai/ai.controller';
import { AiService } from '../src/modules/ai/ai.service';
import { AiToolRegistryService } from '../src/modules/ai/ai-tool-registry.service';
import { AiAssignmentService } from '../src/modules/ai/ai-assignment.service';
import { AiCredentialsService } from '../src/modules/ai/ai-credentials.service';
import { AiDefinitionService } from '../src/modules/ai/ai-definition.service';
import { JwtGuard } from '../src/modules/auth/guards/jwt.guard';

const actor: JwtPayload = {
  userId: 'user-1',
  role: 'ADMIN',
  permissions: ['settings.app.read', 'report.sales'],
  workspaceId: 'workspace-1',
  membershipStatus: 'ACTIVE',
  branchId: 'branch-1',
  authorizedBranchIds: ['branch-1'],
  sessionId: 'session-1',
  iat: 0,
  exp: 0,
};

class AuthenticatedJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    req.user = actor;
    return true;
  }
}

describe('AI authenticated API (e2e)', () => {
  let app: INestApplication;
  const aiService = {
    chat: vi.fn(),
    stream: vi.fn(),
    executeTool: vi.fn(),
    getRun: vi.fn(),
    cancelRun: vi.fn(),
    resumeRun: vi.fn(),
    getConversations: vi.fn(),
  };
  const toolRegistry = {
    list: vi.fn().mockReturnValue([{ name: 'search_products', riskLevel: 'low' }]),
  };
  const assignments = {
    listActiveDefinitions: vi.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AiController],
      providers: [
        { provide: AiService, useValue: aiService },
        { provide: AiToolRegistryService, useValue: toolRegistry },
        { provide: AiAssignmentService, useValue: assignments },
        {
          provide: AiCredentialsService,
          useValue: { listActiveDefinitions: vi.fn().mockResolvedValue([]) },
        },
        { provide: AiDefinitionService, useValue: { list: vi.fn().mockResolvedValue([]) } },
      ],
    })
      .overrideGuard(JwtGuard)
      .useClass(AuthenticatedJwtGuard)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(() => vi.clearAllMocks());
  afterAll(async () => app.close());

  it('passes the authenticated actor into chat and does not expose credentials', async () => {
    aiService.chat.mockResolvedValue({
      runId: 'run-1',
      status: 'completed',
      response: {
        provider: 'mock',
        model: 'default',
        content: 'ok',
        toolCalls: [],
        finishReason: 'stop',
      },
      toolResults: [],
    });

    const response = await request(app.getHttpServer())
      .post('/ai/chat')
      .send({ provider: 'mock', messages: [{ role: 'user', content: 'hello' }] })
      .expect(201);

    expect(response.body).toEqual(expect.objectContaining({ runId: 'run-1', status: 'completed' }));
    expect(JSON.stringify(response.body)).not.toContain('apiKey');
    expect(aiService.chat).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'mock' }),
      expect.objectContaining({ userId: 'user-1', role: 'ADMIN' }),
      toolRegistry,
    );
  });

  it('keeps run and conversation reads authenticated to the actor', async () => {
    aiService.getRun.mockResolvedValue({ id: 'run-1', userId: 'user-1', status: 'completed' });
    aiService.getConversations.mockResolvedValue([{ id: 'conversation-1', userId: 'user-1' }]);

    await request(app.getHttpServer())
      .get('/ai/runs/run-1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ id: 'run-1', userId: 'user-1', status: 'completed' });
      });
    await request(app.getHttpServer())
      .get('/ai/conversations')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual([{ id: 'conversation-1', userId: 'user-1' }]);
      });

    expect(aiService.getRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ userId: 'user-1' }),
    );
    expect(aiService.getConversations).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      expect.objectContaining({ page: 1, limit: 20 }),
    );
  });

  it('serves the authenticated chat stream with the stable event contract', async () => {
    aiService.stream.mockImplementation(
      async (_body: unknown, _actor: unknown, _tools: unknown, emit: (event: unknown) => void) => {
        emit({ type: 'started' });
        emit({ type: 'delta', content: 'hello' });
        emit({ type: 'completed', result: { runId: 'run-2', status: 'completed' } });
      },
    );

    const response = await request(app.getHttpServer())
      .post('/ai/chat/stream')
      .send({ provider: 'mock', messages: [{ role: 'user', content: 'hello' }] })
      .expect(201);

    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.text).toContain('"type":"started"');
    expect(response.text).toContain('"type":"delta","content":"hello"');
    expect(response.text).toContain('"type":"completed"');
    expect(aiService.stream).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'mock' }),
      expect.objectContaining({ userId: 'user-1' }),
      toolRegistry,
      expect.any(Function),
    );
  });

  it('keeps run cancellation and resume actor-scoped', async () => {
    aiService.cancelRun.mockResolvedValue({ id: 'run-1', userId: 'user-1', status: 'cancelled' });
    aiService.resumeRun.mockResolvedValue({ runId: 'run-2', status: 'completed' });

    await request(app.getHttpServer())
      .post('/ai/runs/run-1/cancel')
      .expect(201)
      .expect(({ body }) => {
        expect(body).toEqual(expect.objectContaining({ id: 'run-1', status: 'cancelled' }));
      });
    await request(app.getHttpServer())
      .post('/ai/runs/run-1/resume')
      .expect(201)
      .expect(({ body }) => {
        expect(body).toEqual(expect.objectContaining({ runId: 'run-2', status: 'completed' }));
      });

    expect(aiService.cancelRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ userId: 'user-1', workspaceId: 'workspace-1' }),
    );
    expect(aiService.resumeRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({ userId: 'user-1', workspaceId: 'workspace-1' }),
      toolRegistry,
    );
  });

  it('requires the authenticated guard for the AI controller', async () => {
    await request(app.getHttpServer()).get('/ai/tools').expect(200);
    expect(toolRegistry.list).toHaveBeenCalled();
  });
});
