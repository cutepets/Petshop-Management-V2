import { assertBranchAccess } from '../utils/branch-scope.util.js';
import type { ActorContext } from '@petshop/shared';

export function assertRequestedBranchAccess(
  actor: ActorContext,
  requestedBranchId?: string | null,
) {
  if (!requestedBranchId?.trim()) return;

  assertBranchAccess(requestedBranchId.trim(), {
    userId: actor.userId,
    role: actor.workspaceRole,
    permissions: actor.permissions,
    branchId: actor.branchId,
    authorizedBranchIds: actor.allowedBranchIds,
    workspaceId: actor.workspaceId,
  });
}
