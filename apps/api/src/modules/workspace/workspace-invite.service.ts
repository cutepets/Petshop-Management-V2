import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseService } from '../../database/database.service.js';
import type {
  AcceptWorkspaceInviteDto,
  CreateWorkspaceInviteDto,
  WorkspaceInviteActor,
} from './workspace-invite.types.js';

const DEFAULT_EXPIRY_DAYS = 7;
const ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

@Injectable()
export class WorkspaceInviteService {
  constructor(private readonly db: DatabaseService) {}

  async create(actor: WorkspaceInviteActor, dto: CreateWorkspaceInviteDto) {
    await this.assertCanManage(actor);
    const email = dto.email.trim().toLowerCase();
    const expiresInDays = dto.expiresInDays ?? DEFAULT_EXPIRY_DAYS;
    const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000);

    const [workspace, membership, role] = await Promise.all([
      this.db.workspace.findUnique({
        where: { id: actor.workspaceId },
        select: { id: true, slug: true, name: true, status: true },
      }),
      (this.db as any).workspaceMembership.findFirst({
        where: { workspaceId: actor.workspaceId, userId: actor.userId, status: 'ACTIVE' },
        select: { userId: true },
      }),
      dto.roleId
        ? this.db.role.findUnique({ where: { id: dto.roleId }, select: { id: true } })
        : Promise.resolve(null),
    ]);

    if (!workspace) throw new NotFoundException('Workspace not found');
    if (workspace.status !== 'ACTIVE') throw new ConflictException('Workspace is not active');
    if (!membership)
      throw new ForbiddenException('Only an active workspace member can invite users');
    if (dto.roleId && !role) throw new NotFoundException('Workspace role not found');

    const existingUser = await this.db.user.findFirst({ where: { email }, select: { id: true } });
    if (existingUser) {
      const existingMembership = await (this.db as any).workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId: actor.workspaceId, userId: existingUser.id } },
        select: { status: true },
      });
      if (existingMembership?.status === 'ACTIVE')
        throw new ConflictException('User is already an active workspace member');
    }

    const token = randomBytes(32).toString('base64url');
    const invite = await (this.db as any).workspaceInvite.create({
      data: {
        workspaceId: actor.workspaceId,
        email,
        tokenHash: this.hashToken(token),
        roleId: dto.roleId ?? null,
        invitedByUserId: actor.userId,
        expiresAt,
      },
      select: { id: true, email: true, roleId: true, invitedAt: true, expiresAt: true },
    });

    return {
      success: true,
      data: {
        ...invite,
        token,
        workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
      },
    };
  }

  async list(actor: WorkspaceInviteActor) {
    await this.assertCanManage(actor);
    const invites = await (this.db as any).workspaceInvite.findMany({
      where: { workspaceId: actor.workspaceId },
      select: {
        id: true,
        email: true,
        roleId: true,
        invitedAt: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
      },
      orderBy: { invitedAt: 'desc' },
    });
    return { success: true, data: invites };
  }

  async revoke(actor: WorkspaceInviteActor, inviteId: string) {
    await this.assertCanManage(actor);
    const invite = await (this.db as any).workspaceInvite.findFirst({
      where: { id: inviteId, workspaceId: actor.workspaceId },
    });
    if (!invite) throw new NotFoundException('Workspace invite not found');
    if (invite.acceptedAt) throw new ConflictException('Accepted invite cannot be revoked');
    if (invite.revokedAt) return { success: true, data: { id: invite.id, alreadyRevoked: true } };

    const revoked = await (this.db as any).workspaceInvite.update({
      where: { id: invite.id },
      data: { revokedAt: new Date() },
      select: { id: true, revokedAt: true },
    });
    return { success: true, data: revoked };
  }

  async accept(userId: string, dto: AcceptWorkspaceInviteDto) {
    const tokenHash = this.hashToken(dto.token);
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user) throw new NotFoundException('User not found');

    return this.db.$transaction(async (tx) => {
      const invite = await (tx as any).workspaceInvite.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          workspaceId: true,
          email: true,
          roleId: true,
          invitedAt: true,
          expiresAt: true,
          acceptedAt: true,
          revokedAt: true,
          workspace: { select: { id: true, slug: true, name: true, status: true } },
        },
      });
      if (!invite) throw new NotFoundException('Workspace invite not found');
      if (invite.revokedAt) throw new ConflictException('Workspace invite has been revoked');
      if (invite.acceptedAt)
        throw new ConflictException('Workspace invite has already been accepted');
      if (invite.expiresAt <= new Date())
        throw new ConflictException('Workspace invite has expired');
      if (invite.workspace.status !== 'ACTIVE')
        throw new ConflictException('Workspace is not active');
      if (user.email?.trim().toLowerCase() !== invite.email)
        throw new ForbiddenException('Invite email does not match the signed-in user');

      const membership = await (tx as any).workspaceMembership.upsert({
        where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
        create: {
          workspaceId: invite.workspaceId,
          userId: user.id,
          roleId: invite.roleId,
          status: 'ACTIVE',
          isOwner: false,
          invitedAt: invite.invitedAt,
          joinedAt: new Date(),
        },
        update: {
          roleId: invite.roleId ?? undefined,
          status: 'ACTIVE',
          invitedAt: invite.invitedAt,
          joinedAt: new Date(),
        },
        select: {
          id: true,
          workspaceId: true,
          userId: true,
          roleId: true,
          status: true,
          joinedAt: true,
        },
      });

      await (tx as any).workspaceInvite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });
      await tx.activityLog.create({
        data: {
          userId: user.id,
          workspaceId: invite.workspaceId,
          action: 'WORKSPACE_INVITE_ACCEPTED',
          target: 'workspace_invite',
          targetId: invite.id,
          details: { workspaceId: invite.workspaceId },
        },
      });

      return { success: true, data: { workspace: invite.workspace, membership } };
    });
  }

  private async assertCanManage(actor: WorkspaceInviteActor) {
    const membership = await (this.db as any).workspaceMembership.findFirst({
      where: { workspaceId: actor.workspaceId, userId: actor.userId, status: 'ACTIVE' },
      select: { isOwner: true, role: { select: { code: true } } },
    });
    const role = membership?.role?.code ?? actor.workspaceRole;
    if (!membership || (!membership.isOwner && !ADMIN_ROLES.has(role))) {
      throw new ForbiddenException('Only the workspace owner or administrator can manage invites');
    }
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token.trim()).digest('hex');
  }
}
