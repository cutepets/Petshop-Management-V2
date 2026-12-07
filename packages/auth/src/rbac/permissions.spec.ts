import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSION_CODES,
  getSelectedReadScope,
  supportsReadScopeGroup,
} from './permission-catalog';
import { getRolePermissions, resolvePermissions } from './permissions';

describe('permission catalog expansion', () => {
  it('expands assigned order read into base read and user scope', () => {
    const permissions = resolvePermissions(['order.read.assigned']);

    expect(permissions).toContain('order.read');
    expect(permissions).toContain('order.read.scope.user');
    expect(getSelectedReadScope(permissions, 'order')).toBe('user');
  });

  it('expands all order read into base read and all scope', () => {
    const permissions = resolvePermissions(['order.read.all']);

    expect(permissions).toContain('order.read');
    expect(permissions).toContain('order.read.scope.all');
    expect(getSelectedReadScope(permissions, 'order')).toBe('all');
  });

  it('gives super admin every catalog permission', () => {
    const superAdminPermissions = resolvePermissions(getRolePermissions('SUPER_ADMIN'));

    for (const permission of ALL_PERMISSION_CODES) {
      expect(superAdminPermissions).toContain(permission);
    }
  });

  it('identifies groups that use read scopes', () => {
    expect(supportsReadScopeGroup('service')).toBe(true);
    expect(supportsReadScopeGroup('promotions')).toBe(true);
    expect(supportsReadScopeGroup('dashboard')).toBe(false);
  });

  it('includes promotion management permissions', () => {
    const superAdminPermissions = resolvePermissions(getRolePermissions('SUPER_ADMIN'));

    expect(ALL_PERMISSION_CODES).toEqual(
      expect.arrayContaining([
        'promotions.read',
        'promotions.manage',
        'promotions.activate',
        'promotions.voucher.manage',
        'promotions.report.read',
      ]),
    );
    expect(superAdminPermissions).toEqual(
      expect.arrayContaining([
        'promotions.read',
        'promotions.manage',
        'promotions.activate',
        'promotions.voucher.manage',
        'promotions.report.read',
      ]),
    );
  });
});
