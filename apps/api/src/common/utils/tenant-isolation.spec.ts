import { vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { AuthService } from '../../modules/auth/auth.service';
import {
  assertBranchAccess,
  getScopedBranchIds,
  resolveWritableBranchId,
} from './branch-scope.util';

describe('workspace tenant isolation', () => {
  const workspaceUser = {
    userId: 'user-a',
    workspaceId: 'workspace-a',
    role: 'ADMIN',
    permissions: ['FULL_BRANCH_ACCESS'],
    branchId: 'branch-a1',
    authorizedBranchIds: ['branch-a1', 'branch-a2'],
  };

  it('limits global branch access to the active workspace claims', () => {
    expect(getScopedBranchIds(workspaceUser)).toEqual(['branch-a1', 'branch-a2']);
    expect(getScopedBranchIds(workspaceUser, 'branch-a2')).toEqual(['branch-a2']);
    expect(() => getScopedBranchIds(workspaceUser, 'branch-b1')).toThrow(ForbiddenException);
    expect(() => assertBranchAccess('branch-b1', workspaceUser)).toThrow(ForbiddenException);
    expect(resolveWritableBranchId(workspaceUser)).toBe('branch-a1');
    expect(() => resolveWritableBranchId(workspaceUser, 'branch-b1')).toThrow(ForbiddenException);
  });

  it('puts workspace scope into newly issued sessions and filters admin branches', async () => {
    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-a',
          username: 'admin-a',
          fullName: 'Admin A',
          branchId: 'branch-a1',
          defaultBranchId: 'branch-a1',
          posPreferences: null,
          avatar: null,
          googleId: null,
          googleEmail: null,
          status: 'WORKING',
          branch: { id: 'branch-a1', name: 'A1', address: null, isActive: true },
          authorizedBranches: [
            { id: 'branch-a1', name: 'A1', address: null, isActive: true },
            { id: 'branch-b1', name: 'B1', address: null, isActive: true },
          ],
          role: { code: 'ADMIN', permissions: ['FULL_BRANCH_ACCESS'] },
        }),
      },
      workspaceMembership: {
        findFirst: vi.fn().mockResolvedValue({
          workspaceId: 'workspace-a',
          isOwner: true,
          role: { code: 'ADMIN', permissions: ['FULL_BRANCH_ACCESS'] },
          workspace: {
            id: 'workspace-a',
            slug: 'workspace-a',
            name: 'Workspace A',
            status: 'ACTIVE',
            plan: 'STARTER',
            timezone: 'Asia/Ho_Chi_Minh',
            locale: 'vi-VN',
            branches: [{ id: 'branch-a1', name: 'A1', address: null, isActive: true }],
          },
        }),
      },
      refreshToken: { create: vi.fn() },
    } as any;
    const jwt = {
      sign: vi.fn().mockReturnValueOnce('access').mockReturnValueOnce('refresh'),
      decode: vi.fn().mockReturnValue({ exp: 1_900_000_000 }),
    } as any;
    process.env['JWT_REFRESH_SECRET'] = 'test-refresh-secret';

    const result = await new AuthService(db, jwt).createSessionForUserId('user-a');

    expect(result.user.workspaceId).toBe('workspace-a');
    expect(result.user.authorizedBranches.map((branch) => branch.id)).toEqual(['branch-a1']);
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-a',
        workspaceId: 'workspace-a',
        authorizedBranchIds: ['branch-a1'],
      }),
    );
  });
});
