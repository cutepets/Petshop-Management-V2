import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buildGroomingSessionsRequestConfig } from './grooming-request.utils';

test('builds grooming sessions request config with optional branch scope', () => {
  assert.deepEqual(buildGroomingSessionsRequestConfig({ status: 'BOOKED' as any }), {
    params: { status: 'BOOKED' },
    headers: { 'X-Use-Branch-Scope': 'true' },
  });

  assert.deepEqual(
    buildGroomingSessionsRequestConfig({ omitBranchId: true, status: 'BOOKED' as any }),
    {
      params: { status: 'BOOKED' },
    },
  );
});
