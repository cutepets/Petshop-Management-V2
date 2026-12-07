import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeMoneyAmount, moneyAmountToInputString } from './payment-modal.utils';

test('normalizes floating cart totals before converting them into payment input strings', () => {
  assert.equal(normalizeMoneyAmount(620000.0000000001), 620000);
  assert.equal(moneyAmountToInputString(620000.0000000001), '620000');
});
