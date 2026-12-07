import type { ActorContext } from '@petshop/shared';

type AuditActor = {
  userId: string;
  workspaceId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  sessionId?: string | null;
};

export function getAuditContext(actor: AuditActor) {
  return {
    userId: actor.userId,
    workspaceId: actor.workspaceId ?? null,
    branchId: actor.branchId ?? null,
    requestId: actor.requestId ?? null,
    sessionId: actor.sessionId ?? null,
  };
}
