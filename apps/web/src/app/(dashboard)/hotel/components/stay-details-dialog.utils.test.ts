import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildHotelStayCancelNotes,
  canCancelHotelStayInDialog,
  // @ts-expect-error Node's strip-types runner needs the explicit .ts extension for this local test.
} from './stay-details-dialog.utils.ts';

test('allows cancelling an active hotel stay with update permission', () => {
  assert.equal(canCancelHotelStayInDialog({ status: 'CHECKED_IN', canUpdate: true }), true);
});

test('hides cancel action for completed hotel stays', () => {
  assert.equal(canCancelHotelStayInDialog({ status: 'CHECKED_OUT', canUpdate: true }), false);
});

test('prefixes hotel cancellation reason before existing notes', () => {
  assert.equal(
    buildHotelStayCancelNotes('Khách đổi lich', 'Cho ăn hạt mềm'),
    'Lý do hủy: Khách đổi lich\n\nCho an hạt mềm',
  );
});
