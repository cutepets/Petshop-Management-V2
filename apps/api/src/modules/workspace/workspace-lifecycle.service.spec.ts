import { vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';

const workspace = {
  id: 'workspace-a',
  slug: 'workspace-a',
  name: 'Workspace A',
  status: 'ACTIVE',
  plan: 'STARTER',
  createdAt: new Date('2026-09-20T00:00:00.000Z'),
};

function createDatabaseMock() {
  const count = vi.fn().mockResolvedValue(0);
  const db: any = {
    workspace: { findUnique: vi.fn().mockResolvedValue(workspace), update: vi.fn() },
    workspaceMembership: {
      findFirst: vi.fn().mockResolvedValue({ isOwner: true, role: { code: 'ADMIN' } }),
      count,
    },
    refreshToken: { count, deleteMany: vi.fn() },
    activityLog: { count, create: vi.fn() },
    $transaction: vi.fn(async (callback: (tx: any) => Promise<unknown>) => callback(db)),
  };

  for (const delegate of [
    'branch',
    'customer',
    'pet',
    'product',
    'service',
    'supplier',
    'order',
    'groomingSession',
    'hotelStay',
    'stockReceipt',
    'transaction',
    'storedAsset',
    'aiConversation',
    'aiRun',
  ]) {
    db[delegate] = { count };
  }

  return db;
}

const actor = {
  userId: 'user-a',
  workspaceId: 'workspace-a',
  workspaceRole: 'ADMIN',
};

describe('WorkspaceLifecycleService', () => {
  it('returns a read-only tenant deletion preview by default', async () => {
    const db = createDatabaseMock();
    const service = new WorkspaceLifecycleService(db);

    const result = await service.requestDeletion(actor, {});

    expect(result.success).toBe(true);
    expect(result.data.dryRun).toBe(true);
    expect(db.workspace.update).not.toHaveBeenCalled();
    expect(db.refreshToken.deleteMany).not.toHaveBeenCalled();
    expect(db.activityLog.create).not.toHaveBeenCalled();
  });

  it('requires the workspace slug before scheduling deletion', async () => {
    const db = createDatabaseMock();
    const service = new WorkspaceLifecycleService(db);

    await expect(
      service.requestDeletion(actor, { dryRun: false, confirmation: 'wrong-slug' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.workspace.update).not.toHaveBeenCalled();
  });

  it('schedules deletion atomically and records an audit event', async () => {
    const db = createDatabaseMock();
    const service = new WorkspaceLifecycleService(db);

    const result = await service.requestDeletion(actor, {
      dryRun: false,
      confirmation: workspace.slug,
    });

    expect(result.data.dryRun).toBe(false);
    expect(result.data.workspace.status).toBe('DELETION_PENDING');
    expect(db.workspace.update).toHaveBeenCalledWith({
      where: { id: actor.workspaceId },
      data: { status: 'DELETION_PENDING' },
    });
    expect(db.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: { workspaceId: actor.workspaceId },
    });
    expect(db.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'WORKSPACE_DELETION_REQUESTED',
          workspaceId: actor.workspaceId,
        }),
      }),
    );
  });

  it('rejects deletion requests from non-admin members', async () => {
    const db = createDatabaseMock();
    db.workspaceMembership.findFirst.mockResolvedValue({ isOwner: false, role: { code: 'STAFF' } });
    const service = new WorkspaceLifecycleService(db);

    await expect(
      service.requestDeletion(actor, { dryRun: false, confirmation: workspace.slug }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.workspace.update).not.toHaveBeenCalled();
  });
});
