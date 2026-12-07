import type { JwtPayload } from '@petshop/shared';
import { getScopedBranchIds, resolveWritableBranchId } from '../utils/branch-scope.util.js';

export type TenantActor = Pick<
  JwtPayload,
  'userId' | 'role' | 'permissions' | 'workspaceId' | 'branchId' | 'authorizedBranchIds'
>;

export type WorkspaceActor = Pick<JwtPayload, 'workspaceId'>;

export function workspaceScope(actor?: WorkspaceActor | null) {
  return actor?.workspaceId ? { workspaceId: actor.workspaceId } : {};
}

export function branchScope(actor?: TenantActor | null, requestedBranchId?: string | null) {
  const branchIds = getScopedBranchIds(actor ?? undefined, requestedBranchId);
  if (!branchIds) return {};

  return {
    branchId: { in: branchIds },
    ...(actor?.workspaceId ? { branch: { workspaceId: actor.workspaceId } } : {}),
  };
}

export function resolveTenantBranch(actor: TenantActor, requestedBranchId?: string | null) {
  return resolveWritableBranchId(actor, requestedBranchId);
}
