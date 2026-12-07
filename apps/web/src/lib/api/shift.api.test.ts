import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildShiftListRequestConfig } from './shift-request.utils';

test('builds shift list request config with optional branch scope', () => {
  assert.deepEqual(buildShiftListRequestConfig({ reviewStatus: 'ALL' }), {
    params: { reviewStatus: 'ALL' },
    headers: { 'X-Use-Branch-Scope': 'true' },
  });

  assert.deepEqual(
    buildShiftListRequestConfig({ reviewStatus: 'ALL' }, { omitBranchScope: true }),
    {
      params: { reviewStatus: 'ALL' },
    },
  );
});
