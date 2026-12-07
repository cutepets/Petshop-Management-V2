import { ConflictException, ForbiddenException } from '@nestjs/common';
import { WorkspaceInviteService } from './workspace-invite.service.js';

const actor = { userId: 'owner-1', workspaceId: 'workspace-a', workspaceRole: 'ADMIN' };

function buildDb() {
  const invite: any = {
    id: 'invite-1',
    workspaceId: 'workspace-a',
    email: 'member@example.com',
    roleId: 'role-staff',
    invitedAt: new Date(Date.now() - 86_400_000),
    expiresAt: new Date(Date.now() + 7 * 86_400_000),
    acceptedAt: null,
    revokedAt: null,
    workspace: { id: 'workspace-a', slug: 'workspace-a', name: 'Workspace A', status: 'ACTIVE' },
  };

  const tx = {
    workspaceInvite: {
      findUnique: jest.fn().mockResolvedValue(invite),
      update: jest.fn().mockResolvedValue({ ...invite, acceptedAt: new Date() }),
    },
    workspaceMembership: {
      upsert: jest.fn().mockResolvedValue({
        id: 'membership-1',
        workspaceId: 'workspace-a',
        userId: 'member-1',
        status: 'ACTIVE',
      }),
    },
    activityLog: { create: jest.fn().mockResolvedValue({ id: 'activity-1' }) },
  };

  const db: any = {
    workspace: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'workspace-a',
        slug: 'workspace-a',
        name: 'Workspace A',
        status: 'ACTIVE',
      }),
    },
    workspaceMembership: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ isOwner: true, role: { code: 'ADMIN' }, userId: actor.userId }),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    role: { findUnique: jest.fn().mockResolvedValue({ id: 'role-staff' }) },
    user: {
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue({ id: 'member-1', email: 'member@example.com' }),
    },
    workspaceInvite: {
      create: jest.fn(async ({ data }: any) => ({
        id: 'invite-1',
        email: data.email,
        roleId: data.roleId,
        invitedAt: data.invitedAt ?? new Date(),
        expiresAt: data.expiresAt,
      })),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(invite),
      update: jest.fn().mockResolvedValue({ id: invite.id, revokedAt: new Date() }),
    },
    $transaction: jest.fn(async (callback: any) => callback(tx)),
  };

  return { db, invite, tx };
}

describe('WorkspaceInviteService', () => {
  it('creates a one-time invite and never persists the raw token', async () => {
    const { db } = buildDb();
    const result = await new WorkspaceInviteService(db).create(actor, {
      email: 'Member@Example.com',
      roleId: 'role-staff',
    });

    expect(result.data.token).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(db.workspaceInvite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          workspaceId: 'workspace-a',
          email: 'member@example.com',
          roleId: 'role-staff',
          tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        }),
      }),
    );
    expect(db.workspaceInvite.create.mock.calls[0][0].data.tokenHash).not.toBe(result.data.token);
  });

  it('accepts an invite once and activates a membership in the invited workspace', async () => {
    const { db, tx } = buildDb();
    const service = new WorkspaceInviteService(db);
    const created = await service.create(actor, { email: 'member@example.com' });
    const result = await service.accept('member-1', { token: created.data.token });

    expect(result.data.membership.status).toBe('ACTIVE');
    expect(tx.workspaceMembership.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { workspaceId_userId: { workspaceId: 'workspace-a', userId: 'member-1' } },
        create: expect.objectContaining({
          workspaceId: 'workspace-a',
          userId: 'member-1',
          status: 'ACTIVE',
        }),
      }),
    );
    expect(tx.workspaceInvite.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'invite-1' },
        data: { acceptedAt: expect.any(Date) },
      }),
    );
  });

  it('rejects an invite when the signed-in email does not match', async () => {
    const { db } = buildDb();
    db.user.findUnique.mockResolvedValue({ id: 'member-1', email: 'other@example.com' });
    const service = new WorkspaceInviteService(db);
    const created = await service.create(actor, { email: 'member@example.com' });

    await expect(service.accept('member-1', { token: created.data.token })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects a previously accepted invite', async () => {
    const { db, invite } = buildDb();
    invite.acceptedAt = new Date();
    const service = new WorkspaceInviteService(db);
    const created = await service.create(actor, { email: 'member@example.com' });

    await expect(service.accept('member-1', { token: created.data.token })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
