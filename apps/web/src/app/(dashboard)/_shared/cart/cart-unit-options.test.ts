import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildCartConversionUnitOptions, resolveCartBaseUnitLabel } from './cart-unit-options';

test('resolveCartBaseUnitLabel prefers base variant unit over overwritten conversion unit', () => {
  const label = resolveCartBaseUnitLabel({
    item: {
      id: 'line-1',
      description: 'Sua tam',
      unit: 'Thung',
      unitLabel: 'Thung',
      baseUnit: 'Thung',
      variants: [
        { id: 'base', unit: 'cai' },
        { id: 'box', unit: 'Thung', unitLabel: 'Thung', conversions: { rate: 24 } },
      ],
    } as any,
    currentTrueVariant: { id: 'box', unit: 'Thung' },
    fallbackLabel: 'Thung',
    isCurrentConversion: true,
  });

  assert.equal(label, 'cai');
});

test('buildCartConversionUnitOptions dedupes equivalent conversion units', () => {
  const options = buildCartConversionUnitOptions({
    productName: 'Sua tam',
    selectedVariantId: 'box-2',
    variants: [
      { id: 'box-1', unit: 'Thung', unitLabel: 'Thung', conversions: JSON.stringify({ rate: 24 }) },
      { id: 'box-2', unit: 'Thung', unitLabel: 'Thung', conversions: JSON.stringify({ rate: 24 }) },
    ],
  });

  assert.deepEqual(options, [{ id: 'box-2', label: 'Thung', variantId: 'box-2' }]);
});
