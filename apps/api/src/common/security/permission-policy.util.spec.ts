import { hasAnyActorPermission, resolveActorPermissions } from './permission-policy.util';

describe('permission policy resolver', () => {
  it('combines role permissions with membership permissions', () => {
    const permissions = resolveActorPermissions({ role: 'ADMIN', permissions: [] });

    expect(permissions).toContain('ai.use');
    expect(permissions).toContain('ai.manage_credentials');
    expect(permissions).toContain('ai.run_mutation');
  });

  it('does not treat branch access as a blanket AI permission', () => {
    const actor = { role: 'CUSTOM', permissions: ['FULL_BRANCH_ACCESS'] };

    expect(hasAnyActorPermission(actor, ['ai.use'])).toBe(false);
    expect(hasAnyActorPermission(actor, ['ai.manage_credentials'])).toBe(false);
    expect(hasAnyActorPermission(actor, ['ai.view_cost'])).toBe(false);
  });

  it('allows an explicitly assigned AI permission', () => {
    expect(
      hasAnyActorPermission({ role: 'STAFF', permissions: ['ai.view_audit'] }, ['ai.view_audit']),
    ).toBe(true);
  });
});
