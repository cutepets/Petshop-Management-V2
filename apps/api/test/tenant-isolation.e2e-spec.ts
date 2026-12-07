import { vi } from 'vitest';
import { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { PromotionsController } from '../src/modules/promotions/promotions.controller.js';
import { PromotionsService } from '../src/modules/promotions/promotions.service.js';
import { PromotionApplicationService } from '../src/modules/promotions/promotion-application.service.js';
import { JwtGuard } from '../src/modules/auth/guards/jwt.guard.js';

const actors: Record<string, JwtPayload> = {
  a: {
    userId: 'user-a',
    role: 'ADMIN',
    permissions: ['promotions.read', 'promotions.manage', 'promotions.report.read'],
    workspaceId: 'workspace-a',
    membershipStatus: 'ACTIVE',
    branchId: 'branch-a',
    authorizedBranchIds: ['branch-a'],
    sessionId: 'session-a',
    iat: 0,
    exp: 0,
  },
  b: {
    userId: 'user-b',
    role: 'ADMIN',
    permissions: ['promotions.read', 'promotions.manage', 'promotions.report.read'],
    workspaceId: 'workspace-b',
    membershipStatus: 'ACTIVE',
    branchId: 'branch-b',
    authorizedBranchIds: ['branch-b'],
    sessionId: 'session-b',
    iat: 0,
    exp: 0,
  },
};

class WorkspaceTestJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    req.user = actors[req.header('x-test-user') ?? 'a'] ?? actors.a;
    return true;
  }
}

describe('Tenant isolation HTTP contract (e2e)', () => {
  let app: INestApplication;
  const db = {
    promotion: {
      findMany: vi.fn(({ where }: { where: { workspaceId?: string } }) =>
        Promise.resolve([{ id: `${where.workspaceId}-promotion`, workspaceId: where.workspaceId }]),
      ),
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          where.id === 'promotion-a' ? { id: 'promotion-a', workspaceId: 'workspace-a' } : null,
        ),
      ),
      findFirst: vi.fn(({ where }: { where: { id: string; workspaceId?: string } }) =>
        Promise.resolve(
          where.id === 'promotion-a' && where.workspaceId === 'workspace-a'
            ? { id: 'promotion-a' }
            : null,
        ),
      ),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ id: 'promotion-b', ...data }),
      ),
      update: vi.fn(),
    },
    promotionSchedule: {
      createMany: vi.fn(),
    },
  };

  beforeAll(async () => {
    const promotionsService = new PromotionsService(db as any, {} as PromotionApplicationService);
    const moduleRef = await Test.createTestingModule({
      controllers: [PromotionsController],
      providers: [{ provide: PromotionsService, useValue: promotionsService }],
    })
      .overrideGuard(JwtGuard)
      .useClass(WorkspaceTestJwtGuard)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(() => vi.clearAllMocks());
  afterAll(async () => app.close());

  it('keeps list and create operations in the authenticated workspace', async () => {
    await request(app.getHttpServer())
      .get('/promotions')
      .set('x-test-user', 'a')
      .expect(200)
      .expect(({ body }) => {
        expect(body.data).toEqual([{ id: 'workspace-a-promotion', workspaceId: 'workspace-a' }]);
      });

    await request(app.getHttpServer())
      .post('/promotions')
      .set('x-test-user', 'b')
      .send({ code: 'SUMMER', name: 'Summer', type: 'PERCENTAGE', reward: { percent: 10 } })
      .expect(201);

    expect(db.promotion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        workspaceId: 'workspace-b',
        code: 'SUMMER',
        createdBy: 'user-b',
      }),
    });
  });

  it('does not allow workspace B to read or update workspace A by id', async () => {
    await request(app.getHttpServer())
      .get('/promotions/promotion-a')
      .set('x-test-user', 'b')
      .expect(404);

    await request(app.getHttpServer())
      .patch('/promotions/promotion-a')
      .set('x-test-user', 'b')
      .send({ name: 'cross-tenant update' })
      .expect(404);

    expect(db.promotion.update).not.toHaveBeenCalled();
  });
});
