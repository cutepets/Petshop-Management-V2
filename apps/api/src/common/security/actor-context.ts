import { UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { ActorContext, JwtPayload } from '@petshop/shared';
import { resolveActorPermissions } from './permission-policy.util.js';

export type RequestWithActor = Request & {
  user?: JwtPayload;
  actor?: ActorContext;
  requestId?: string;
};

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function getRequestId(req: Pick<RequestWithActor, 'requestId' | 'headers'>): string {
  if (req.requestId && REQUEST_ID_PATTERN.test(req.requestId)) return req.requestId;

  const raw = req.headers['x-request-id'];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate === 'string' && REQUEST_ID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }

  return randomUUID();
}

export function createActorContext(req: RequestWithActor): ActorContext {
  const user = req.user;
  const workspaceId = user?.workspaceId?.trim();
  if (!user?.userId || !workspaceId) {
    throw new UnauthorizedException('Workspace context is required for this request');
  }

  const allowedBranchIds = [
    ...new Set([...(user.authorizedBranchIds ?? []), ...(user.branchId ? [user.branchId] : [])]),
  ];

  return {
    userId: user.userId,
    workspaceId,
    membershipStatus: user.membershipStatus ?? 'ACTIVE',
    workspaceRole: user.role,
    permissions: resolveActorPermissions(user),
    allowedBranchIds,
    branchId: user.branchId ?? null,
    requestId: getRequestId(req),
    sessionId: user.sessionId ?? null,
  };
}

export function getActorContext(req: RequestWithActor): ActorContext {
  if (req.actor) return req.actor;
  const actor = createActorContext(req);
  req.actor = actor;
  req.requestId = actor.requestId;
  return actor;
}
