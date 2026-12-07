import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  calculateDiscountPercent,
  clampDiscountAmount,
  discountAmountFromPercent,
} from './discount.utils';

test('calculates order discount percent from amount and base total', () => {
  assert.equal(calculateDiscountPercent(12_000, 120_000), 10);
  assert.equal(calculateDiscountPercent(0, 120_000), 0);
});

test('converts percent back to amount and clamps to base total', () => {
  assert.equal(discountAmountFromPercent(10, 120_000), 12_000);
  assert.equal(clampDiscountAmount(250_000, 120_000), 120_000);
});
