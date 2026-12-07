import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createConversionEntry } from './use-commerce-search';

test('conversion search entries keep product base unit separate from conversion unit', () => {
  const entry = createConversionEntry(
    {
      id: 'prod-1',
      name: 'Sữa tắm',
      sku: 'BASE-SKU',
      unit: 'cái',
      price: 10_000,
      variants: [],
    },
    {
      id: 'variant-box',
      sku: 'BOX-SKU',
      unitLabel: 'Thùng',
      conversions: JSON.stringify({ rate: 24, unit: 'Thùng' }),
      price: 120_000,
    },
  );

  assert.equal(entry.unit, 'Thùng');
  assert.equal(entry.baseUnit, 'cái');
  assert.equal(entry.productId, 'prod-1');
  assert.equal(entry.productVariantId, 'variant-box');
});
