import { ForbiddenException } from '@nestjs/common';
import { branchScope, resolveTenantBranch, workspaceScope } from './tenant-scope.util.js';

describe('tenant scope utilities', () => {
  const actor = {
    userId: 'user-a',
    role: 'STAFF',
    permissions: [],
    workspaceId: 'workspace-a',
    branchId: 'branch-a1',
    authorizedBranchIds: ['branch-a1', 'branch-a2'],
  };

  it('builds workspace and authorized branch predicates', () => {
    expect(workspaceScope(actor)).toEqual({ workspaceId: 'workspace-a' });
    expect(branchScope(actor)).toEqual({
      branchId: { in: ['branch-a1', 'branch-a2'] },
      branch: { workspaceId: 'workspace-a' },
    });
  });

  it('rejects a branch outside the active workspace', () => {
    expect(() => branchScope(actor, 'branch-b1')).toThrow(ForbiddenException);
  });

  it('resolves the actor branch for writes', () => {
    expect(resolveTenantBranch(actor)).toBe('branch-a1');
    expect(() => resolveTenantBranch(actor, 'branch-b1')).toThrow(ForbiddenException);
  });
});
