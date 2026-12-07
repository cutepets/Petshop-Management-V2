import { UnauthorizedException } from '@nestjs/common';
import { createActorContext, getRequestId } from './actor-context.js';

describe('ActorContext', () => {
  it('normalizes the authenticated workspace and branch perimeter', () => {
    const actor = createActorContext({
      headers: { 'x-request-id': 'request-123' },
      user: {
        userId: 'user-1',
        role: 'STAFF',
        permissions: ['ai.use'],
        workspaceId: 'workspace-1',
        branchId: 'branch-1',
        authorizedBranchIds: ['branch-2'],
        sessionId: 'session-1',
      } as any,
    } as any);

    expect(actor).toEqual({
      userId: 'user-1',
      workspaceId: 'workspace-1',
      membershipStatus: 'ACTIVE',
      workspaceRole: 'STAFF',
      permissions: expect.arrayContaining(['ai.use']),
      allowedBranchIds: ['branch-2', 'branch-1'],
      branchId: 'branch-1',
      requestId: 'request-123',
      sessionId: 'session-1',
    });
  });

  it('requires an active workspace context', () => {
    expect(() =>
      createActorContext({ headers: {}, user: { userId: 'user-1' } as any } as any),
    ).toThrow(UnauthorizedException);
  });

  it('rejects unsafe caller supplied request ids and generates a correlation id', () => {
    const requestId = getRequestId({ headers: { 'x-request-id': 'contains spaces' } } as any);

    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
