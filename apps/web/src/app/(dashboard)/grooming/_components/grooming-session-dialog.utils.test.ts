import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's strip-types runner needs the explicit .ts extension for this local test.
import { canCancelGroomingSessionInDialog } from './grooming-session-dialog.utils.ts';

test('allows cancelling an active grooming session with update permission', () => {
  assert.equal(
    canCancelGroomingSessionInDialog({
      isEditing: true,
      status: 'IN_PROGRESS',
      permissions: ['grooming.update'],
    }),
    true,
  );
});

test('hides cancel action for an already cancelled grooming session', () => {
  assert.equal(
    canCancelGroomingSessionInDialog({
      isEditing: true,
      status: 'CANCELLED',
      permissions: ['grooming.update', 'grooming.cancel'],
    }),
    false,
  );
});
