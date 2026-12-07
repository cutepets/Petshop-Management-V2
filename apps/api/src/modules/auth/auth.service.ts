import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { getRolePermissions, resolvePermissions } from '@petshop/auth';
import { DatabaseService } from '../../database/database.service.js';
import type {
  LoginResponse,
  AuthUser,
  BaseBranch,
  BaseWorkspace,
  JwtPayload,
} from '@petshop/shared';
import { LoginDto } from './dto/login.dto.js';
import { BootstrapService } from './bootstrap.service.js';

type BranchSummary = Pick<BaseBranch, 'id' | 'name' | 'address' | 'isActive'>;

type WorkspaceContext = {
  workspaceId: string;
  workspace: BaseWorkspace;
  isOwner: boolean;
  roleCode: string | null;
  rolePermissions: unknown;
  branches: BranchSummary[];
};

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly jwt: JwtService,
    private readonly bootstrapService?: BootstrapService,
  ) {}

  private getRefreshSecret(): string {
    const secret = process.env['JWT_REFRESH_SECRET'];
    if (!secret) {
      throw new Error('Missing required environment variable: JWT_REFRESH_SECRET');
    }
    return secret;
  }

  private mapAuthorizedBranches(user: {
    branch?: BranchSummary | null;
    authorizedBranches?: BranchSummary[];
  }) {
    return Array.from(
      new Map(
        [...(user.branch ? [user.branch] : []), ...(user.authorizedBranches || [])].map(
          (branch) => [branch.id, branch],
        ),
      ).values(),
    ).filter((branch) => branch.isActive);
  }

  private resolveRolePermissions(roleCode: string, rolePermissions: unknown): string[] {
    const storedPermissions = Array.isArray(rolePermissions) ? rolePermissions : [];
    return resolvePermissions([...storedPermissions, ...getRolePermissions(roleCode as any)]);
  }

  private hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private getRefreshTokenExpiry(token: string): Date {
    const decoded = this.jwt.decode(token);
    if (
      decoded &&
      typeof decoded === 'object' &&
      typeof (decoded as { exp?: unknown }).exp === 'number'
    ) {
      return new Date((decoded as { exp: number }).exp * 1000);
    }

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    return expiresAt;
  }

  private async resolveWorkspaceContext(
    userId: string,
    requestedWorkspaceId?: string | null,
  ): Promise<WorkspaceContext | null> {
    const membershipModel = (this.db as any).workspaceMembership;
    if (!membershipModel) return null;

    const membership = await membershipModel.findFirst({
      where: {
        userId,
        status: 'ACTIVE',
        ...(requestedWorkspaceId ? { workspaceId: requestedWorkspaceId } : {}),
      },
      orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
      select: {
        workspaceId: true,
        isOwner: true,
        role: { select: { code: true, permissions: true } },
        workspace: {
          select: {
            id: true,
            slug: true,
            name: true,
            status: true,
            plan: true,
            timezone: true,
            locale: true,
            branches: {
              where: { isActive: true },
              select: { id: true, name: true, address: true, isActive: true },
              orderBy: { name: 'asc' },
            },
          },
        },
      },
    });

    if (!membership) {
      throw new UnauthorizedException('Tài khoản chưa được cấp quyền trong workspace này');
    }

    return {
      workspaceId: membership.workspaceId,
      workspace: {
        id: membership.workspace.id,
        slug: membership.workspace.slug,
        name: membership.workspace.name,
        status: membership.workspace.status,
        plan: membership.workspace.plan,
        timezone: membership.workspace.timezone,
        locale: membership.workspace.locale,
      },
      isOwner: Boolean(membership.isOwner),
      roleCode: membership.role?.code ?? null,
      rolePermissions: membership.role?.permissions,
      branches: membership.workspace.branches,
    };
  }

  private async getAuthorizedBranches(
    user: {
      branchId: string | null;
      branch?: BranchSummary | null;
      authorizedBranches?: BranchSummary[];
    },
    context: WorkspaceContext | null,
    roleCode: string,
    permissions: string[],
  ): Promise<BranchSummary[]> {
    const userBranches = this.mapAuthorizedBranches(user);
    const hasGlobalAccess =
      permissions.includes('FULL_BRANCH_ACCESS') ||
      roleCode === 'SUPER_ADMIN' ||
      roleCode === 'ADMIN';

    if (context) {
      if (hasGlobalAccess) return context.branches;
      const allowedIds = new Set(userBranches.map((branch) => branch.id));
      return context.branches.filter((branch) => allowedIds.has(branch.id));
    }

    if (!hasGlobalAccess) return userBranches;

    if (!(this.db as any).branch) return userBranches;

    const allBranches = await this.db.branch.findMany({
      where: { isActive: true },
      select: { id: true, name: true, address: true, isActive: true },
    });
    return allBranches as BranchSummary[];
  }

  private async issueSessionForUser(
    user: {
      id: string;
      username: string;
      fullName: string;
      branchId: string | null;
      defaultBranchId?: string | null;
      posPreferences?: unknown;
      avatar: string | null;
      googleId?: string | null;
      googleEmail?: string | null;
      status?: string;
      branch?: { id: string; name: string; address: string | null; isActive: boolean } | null;
      authorizedBranches?: Array<{
        id: string;
        name: string;
        address: string | null;
        isActive: boolean;
      }>;
      role?: { code?: string | null; permissions?: unknown } | null;
    },
    requestedWorkspaceId?: string | null,
    sessionId?: string | null,
  ): Promise<LoginResponse> {
    if (user.status === 'LEAVING' || user.status === 'RESIGNED' || user.status === 'QUIT') {
      throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa');
    }

    const context = await this.resolveWorkspaceContext(user.id, requestedWorkspaceId);
    const combinedRole = context?.roleCode ?? user.role?.code ?? '';
    const combinedPermissions = this.resolveRolePermissions(
      combinedRole,
      context?.rolePermissions ?? user.role?.permissions,
    );
    const mappedAuthorizedBranches = await this.getAuthorizedBranches(
      user,
      context,
      combinedRole,
      combinedPermissions,
    );
    const activeBranchId = mappedAuthorizedBranches.some((branch) => branch.id === user.branchId)
      ? user.branchId
      : (mappedAuthorizedBranches[0]?.id ?? null);
    const defaultBranchId =
      user.defaultBranchId &&
      mappedAuthorizedBranches.some((branch) => branch.id === user.defaultBranchId)
        ? user.defaultBranchId
        : null;
    const activeSessionId = sessionId ?? randomUUID();

    const payload: Omit<JwtPayload, 'iat' | 'exp'> = {
      userId: user.id,
      role: combinedRole as JwtPayload['role'],
      workspaceId: context?.workspaceId ?? null,
      membershipStatus: context ? 'ACTIVE' : null,
      branchId: activeBranchId,
      authorizedBranchIds: mappedAuthorizedBranches.map((branch) => branch.id),
      sessionId: activeSessionId,
    };

    const accessToken = this.jwt.sign(payload as Record<string, any>);
    let refreshToken = '';
    let refreshTokenExpiresAt = new Date();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      refreshToken = this.jwt.sign({ ...payload, jti: randomUUID() } as Record<string, any>, {
        secret: this.getRefreshSecret(),
        expiresIn: (process.env['JWT_REFRESH_EXPIRES_IN'] ?? '7d') as any,
      });
      refreshTokenExpiresAt = this.getRefreshTokenExpiry(refreshToken);

      try {
        await this.db.refreshToken.create({
          data: {
            sessionId: activeSessionId,
            userId: user.id,
            workspaceId: context?.workspaceId ?? null,
            token: this.hashRefreshToken(refreshToken),
            expiresAt: refreshTokenExpiresAt,
          },
        });
        break;
      } catch (error) {
        const candidate = error as { code?: unknown; meta?: { target?: unknown } };
        const target = candidate.meta?.target;
        const isRefreshTokenConflict =
          candidate.code === 'P2002' &&
          (target === undefined ||
            target === 'token' ||
            (Array.isArray(target) && target.includes('token')));
        if (!isRefreshTokenConflict || attempt === 2) throw error;
      }
    }

    const authUser: AuthUser = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: combinedRole as AuthUser['role'],
      workspaceId: context?.workspaceId ?? null,
      workspace: context
        ? {
            ...context.workspace,
            role: combinedRole,
            isOwner: context.isOwner,
            branches: mappedAuthorizedBranches,
          }
        : null,
      branchId: activeBranchId,
      defaultBranchId,
      posPreferences: (user.posPreferences as any) ?? null,
      avatar: user.avatar ?? null,
      authorizedBranches: mappedAuthorizedBranches,
      permissions: combinedPermissions,
      googleLinked: Boolean(user.googleId),
      googleEmail: user.googleEmail ?? null,
    };

    return { accessToken, refreshToken, user: authUser };
  }

  async createSessionForUserId(
    userId: string,
    workspaceId?: string | null,
  ): Promise<LoginResponse> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        branchId: true,
        defaultBranchId: true,
        posPreferences: true,
        avatar: true,
        googleId: true,
        googleEmail: true,
        status: true,
        branch: { select: { id: true, name: true, address: true, isActive: true } },
        authorizedBranches: { select: { id: true, name: true, address: true, isActive: true } },
        role: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Không tìm thấy người dùng đăng nhập Google');
    }

    return this.issueSessionForUser(user as any, workspaceId);
  }

  async login(dto: LoginDto): Promise<LoginResponse> {
    await this.bootstrapService?.ensureDefaultSuperAdmin();

    const loginIdentifier = dto.username.trim();
    const user = await this.db.user.findFirst({
      where: {
        OR: [{ username: loginIdentifier }, { phone: loginIdentifier }],
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        branchId: true,
        defaultBranchId: true,
        posPreferences: true,
        avatar: true,
        googleId: true,
        googleEmail: true,
        passwordHash: true,
        status: true,
        branch: { select: { id: true, name: true, address: true, isActive: true } },
        authorizedBranches: { select: { id: true, name: true, address: true, isActive: true } },
        role: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng');
    }

    if (user.status === 'LEAVING' || user.status === 'RESIGNED' || user.status === 'QUIT') {
      throw new UnauthorizedException('Tài khoản đã bị vô hiệu hóa');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng');
    }

    return this.issueSessionForUser(user as any);
  }

  async refreshTokens(token: string): Promise<LoginResponse> {
    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(token, {
        secret: this.getRefreshSecret(),
      });
    } catch {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }

    const stored = await this.db.refreshToken.findFirst({
      where: {
        token: {
          in: [token, this.hashRefreshToken(token)],
        },
        expiresAt: { gte: new Date() },
        revokedAt: null,
      },
      include: {
        user: {
          include: {
            role: true,
            branch: { select: { id: true, name: true, address: true, isActive: true } },
            authorizedBranches: { select: { id: true, name: true, address: true, isActive: true } },
          },
        },
      },
    });

    if (!stored) {
      throw new UnauthorizedException('Refresh token đã hết hạn hoặc không tồn tại');
    }

    // Rotate — delete old, issue new (deleteMany avoids P2025 on race condition)
    if (
      (stored.userId && stored.userId !== payload.userId) ||
      (payload.sessionId && stored.sessionId !== payload.sessionId)
    ) {
      throw new UnauthorizedException('Refresh token does not belong to this session');
    }

    await this.db.refreshToken.deleteMany({ where: { id: stored.id } });

    return this.issueSessionForUser(
      stored.user as any,
      stored.workspaceId ?? payload.workspaceId,
      stored.sessionId ?? payload.sessionId,
    );
  }

  async logout(
    userId: string,
    token?: string | null,
    sessionId?: string | null,
    workspaceId?: string | null,
  ): Promise<void> {
    if (!token) {
      await this.db.refreshToken.deleteMany({
        where: {
          userId,
          ...(sessionId ? { sessionId } : {}),
          ...(workspaceId ? { workspaceId } : {}),
        },
      });
      return;
    }

    await this.db.refreshToken.deleteMany({
      where: {
        userId,
        ...(sessionId ? { sessionId } : {}),
        token: {
          in: [token, this.hashRefreshToken(token)],
        },
      },
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.db.refreshToken.deleteMany({ where: { userId, sessionId } });
  }

  async revokeWorkspaceSessions(userId: string, workspaceId: string): Promise<void> {
    await this.db.refreshToken.deleteMany({ where: { userId, workspaceId } });
  }

  async revokeUserSessions(userId: string): Promise<void> {
    await this.db.refreshToken.deleteMany({ where: { userId } });
  }

  async getMe(userId: string, workspaceId?: string | null): Promise<AuthUser> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        branchId: true,
        defaultBranchId: true,
        posPreferences: true,
        avatar: true,
        googleId: true,
        googleEmail: true,
        branch: { select: { id: true, name: true, address: true, isActive: true } },
        authorizedBranches: { select: { id: true, name: true, address: true, isActive: true } },
      },
    });

    if (!user) throw new NotFoundException('Không tìm thấy người dùng');

    const context = await this.resolveWorkspaceContext(userId, workspaceId);
    const combinedRole = context?.roleCode ?? (user as any).role?.code ?? '';
    const combinedPermissions = this.resolveRolePermissions(
      combinedRole,
      context?.rolePermissions ?? (user as any).role?.permissions,
    );
    const authorizedBranches = await this.getAuthorizedBranches(
      user as any,
      context,
      combinedRole,
      combinedPermissions,
    );
    const activeBranchId = authorizedBranches.some((branch) => branch.id === user.branchId)
      ? user.branchId
      : (authorizedBranches[0]?.id ?? null);
    const defaultBranchId =
      user.defaultBranchId &&
      authorizedBranches.some((branch) => branch.id === user.defaultBranchId)
        ? user.defaultBranchId
        : null;

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: combinedRole,
      permissions: combinedPermissions,
      workspaceId: context?.workspaceId ?? null,
      workspace: context
        ? {
            ...context.workspace,
            role: combinedRole,
            isOwner: context.isOwner,
            branches: authorizedBranches,
          }
        : null,
      branchId: activeBranchId,
      defaultBranchId,
      posPreferences: (user as any).posPreferences ?? null,
      avatar: user.avatar ?? null,
      googleLinked: Boolean((user as any).googleId),
      googleEmail: (user as any).googleEmail ?? null,
      authorizedBranches,
    };
  }

  async getWorkspaces(userId: string): Promise<BaseWorkspace[]> {
    const membershipModel = (this.db as any).workspaceMembership;
    if (!membershipModel) return [];

    const memberships = await membershipModel.findMany({
      where: { userId, status: 'ACTIVE' },
      orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
      select: {
        isOwner: true,
        role: { select: { code: true } },
        workspace: {
          select: {
            id: true,
            slug: true,
            name: true,
            status: true,
            plan: true,
            timezone: true,
            locale: true,
            branches: {
              where: { isActive: true },
              select: { id: true, name: true, address: true, isActive: true },
              orderBy: { name: 'asc' },
            },
          },
        },
      },
    });

    return memberships.map((membership: any) => ({
      id: membership.workspace.id,
      slug: membership.workspace.slug,
      name: membership.workspace.name,
      status: membership.workspace.status,
      plan: membership.workspace.plan,
      timezone: membership.workspace.timezone,
      locale: membership.workspace.locale,
      role: membership.role?.code ?? null,
      isOwner: Boolean(membership.isOwner),
      branches: membership.workspace.branches,
    }));
  }

  async updatePosPreferences(
    userId: string,
    preferences: Partial<Record<string, unknown>>,
  ): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { posPreferences: true },
    });
    const existing = (user?.posPreferences as Record<string, unknown>) ?? {};
    const merged = { ...existing, ...preferences };
    await this.db.user.update({
      where: { id: userId },
      data: { posPreferences: merged as any },
    });
  }

  async updateDefaultBranch(
    userId: string,
    workspaceId: string | null | undefined,
    branchId: string | null,
  ): Promise<void> {
    if (branchId && workspaceId) {
      const branch = await this.db.branch.findFirst({
        where: { id: branchId, workspaceId, isActive: true },
        select: { id: true },
      });
      if (!branch)
        throw new UnauthorizedException('Chi nhánh không thuộc workspace đang hoạt động');
    }

    await this.db.user.update({
      where: { id: userId },
      data: { defaultBranchId: branchId },
    });
  }
}
