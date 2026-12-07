import { getRolePermissions, hasAnyPermission, resolvePermissions } from '@petshop/auth';
import type { JwtPayload, StaffRole } from '@petshop/shared';

export type PermissionActor = {
  role?: JwtPayload['role'];
  permissions?: string[];
};

export function resolveActorPermissions(actor?: PermissionActor | null): string[] {
  if (!actor) return [];

  return resolvePermissions([
    ...(actor.permissions ?? []),
    ...getRolePermissions(actor.role as StaffRole),
  ]);
}

export function hasAnyActorPermission(
  actor: PermissionActor | undefined,
  requiredPermissions: string[],
): boolean {
  if (!actor || requiredPermissions.length === 0) return false;
  return hasAnyPermission(resolveActorPermissions(actor), requiredPermissions);
}
