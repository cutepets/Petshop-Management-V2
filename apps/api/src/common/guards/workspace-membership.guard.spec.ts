import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { WorkspaceMembershipGuard } from './workspace-membership.guard.js';

function mockContext(user: Record<string, unknown>, headers: Record<string, string> = {}) {
  const request = { user, headers };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const baseUser = {
  userId: 'user-1',
  role: 'STAFF',
  permissions: ['ai.use'],
  workspaceId: 'workspace-1',
  branchId: 'branch-1',
  authorizedBranchIds: ['branch-1'],
  membershipStatus: 'ACTIVE',
  workspaceStatus: 'ACTIVE',
  sessionId: 'session-1',
};

describe('WorkspaceMembershipGuard', () => {
  it('attaches the actor context for an active membership', () => {
    const request = { user: baseUser, headers: {} } as any;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;

    expect(new WorkspaceMembershipGuard().canActivate(context)).toBe(true);
    expect(request.actor).toEqual(
      expect.objectContaining({
        workspaceId: 'workspace-1',
        allowedBranchIds: ['branch-1'],
        sessionId: 'session-1',
      }),
    );
  });

  it('rejects a branch selected outside the actor perimeter', () => {
    expect(() =>
      new WorkspaceMembershipGuard().canActivate(
        mockContext(baseUser, { 'x-branch-id': 'branch-2' }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects requests without workspace membership context', () => {
    expect(() =>
      new WorkspaceMembershipGuard().canActivate(mockContext({ userId: 'user-1', role: 'STAFF' })),
    ).toThrow(UnauthorizedException);
  });

  it('rejects non-active membership', () => {
    expect(() =>
      new WorkspaceMembershipGuard().canActivate(
        mockContext({ ...baseUser, membershipStatus: 'SUSPENDED' }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('rejects a workspace pending deletion', () => {
    expect(() =>
      new WorkspaceMembershipGuard().canActivate(
        mockContext({ ...baseUser, workspaceStatus: 'DELETION_PENDING' }),
      ),
    ).toThrow(UnauthorizedException);
  });
});
