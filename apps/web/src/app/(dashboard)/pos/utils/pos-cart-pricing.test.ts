// @ts-nocheck
import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  calculatePosLineTotal,
  clampPosOrderDiscount,
  clampPosUnitDiscount,
  isTempPosCartItem,
} from './pos-cart-pricing.ts';

test('clamps per-unit discount so line total never becomes negative', () => {
  assert.equal(clampPosUnitDiscount(200_000, 100_000), 100_000);
  assert.equal(calculatePosLineTotal(100_000, 1, 200_000), 0);
  assert.equal(calculatePosLineTotal(100_000, 3, 150_000), 0);
});

test('clamps order discount to subtotal plus shipping fee', () => {
  assert.equal(clampPosOrderDiscount(250_000, 180_000, 20_000), 200_000);
  assert.equal(clampPosOrderDiscount(-50_000, 180_000, 20_000), 0);
});

test('recognizes temp cart items from either temp flag shape', () => {
  assert.equal(isTempPosCartItem({ isTemp: true, type: 'product' }), true);
  assert.equal(isTempPosCartItem({ isTempItem: true, type: 'product' }), true);
  assert.equal(
    isTempPosCartItem({ type: 'product', productId: undefined, productVariantId: undefined }),
    true,
  );
  assert.equal(isTempPosCartItem({ type: 'product', productId: 'prod-1' }), false);
});
