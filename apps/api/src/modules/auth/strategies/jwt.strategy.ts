import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import type { JwtPayload } from '@petshop/shared';
import { DatabaseService } from '../../../database/database.service.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly db: DatabaseService) {
    const jwtSecret = process.env['JWT_SECRET'];
    if (!jwtSecret) {
      throw new Error('Missing required environment variable: JWT_SECRET');
    }

    const cookieExtractor = (req: Request) => {
      const rawCookie = req?.headers?.cookie;
      if (!rawCookie) return null;

      const token = rawCookie
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith('access_token='));

      return token ? decodeURIComponent(token.slice('access_token='.length)) : null;
    };

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        cookieExtractor,
      ]),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    if (!payload.userId) {
      throw new UnauthorizedException('Token không hợp lệ');
    }
    const membershipModel = (this.db as any).workspaceMembership;
    const membership = membershipModel
      ? await membershipModel.findFirst({
          where: {
            userId: payload.userId,
            status: 'ACTIVE',
            ...(payload.workspaceId ? { workspaceId: payload.workspaceId } : {}),
          },
          orderBy: [{ isOwner: 'desc' }, { createdAt: 'asc' }],
          select: {
            workspaceId: true,
            status: true,
            role: { select: { code: true, permissions: true } },
            workspace: {
              select: {
                status: true,
                branches: {
                  where: { isActive: true },
                  select: { id: true },
                },
              },
            },
          },
        })
      : null;

    if (membershipModel && !membership) {
      throw new UnauthorizedException('Tài khoản chưa được cấp quyền trong workspace này');
    }

    const user = await this.db.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        branchId: true,
        authorizedBranches: { select: { id: true } },
        role: { select: { code: true, permissions: true } },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Token không hợp lệ');
    }

    const userBranchIds = Array.from(
      new Set([
        ...(user.branchId ? [user.branchId] : []),
        ...user.authorizedBranches.map((branch) => branch.id),
      ]),
    );
    const role = membership?.role?.code ?? user.role?.code ?? payload.role;
    const rolePermissions = Array.isArray(membership?.role?.permissions)
      ? membership.role.permissions.filter(
          (permission: unknown): permission is string => typeof permission === 'string',
        )
      : Array.isArray(user.role?.permissions)
        ? user.role.permissions.filter(
            (permission): permission is string => typeof permission === 'string',
          )
        : undefined;
    const hasGlobalAccess =
      role === 'SUPER_ADMIN' || role === 'ADMIN' || rolePermissions?.includes('FULL_BRANCH_ACCESS');
    const workspaceBranchIds =
      membership?.workspace?.branches.map((branch: { id: string }) => branch.id) ?? [];
    const authorizedBranchIds = membership
      ? hasGlobalAccess
        ? workspaceBranchIds
        : workspaceBranchIds.filter((branchId: string) => userBranchIds.includes(branchId))
      : userBranchIds;
    const activeBranchId = authorizedBranchIds.includes(user.branchId ?? '')
      ? user.branchId
      : (authorizedBranchIds[0] ?? null);

    return {
      ...payload,
      workspaceId: membership?.workspaceId ?? payload.workspaceId ?? null,
      workspaceStatus: membership?.workspace?.status ?? null,
      membershipStatus: membership?.status ?? null,
      role,
      permissions: rolePermissions,
      branchId: activeBranchId,
      authorizedBranchIds,
    };
  }
}
