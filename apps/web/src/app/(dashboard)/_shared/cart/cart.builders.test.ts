import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildProductCartItem } from './cart.builders'

test('buildProductCartItem keeps product base unit when selected entry is a conversion unit', () => {
  const item = buildProductCartItem({
    id: 'prod-1',
    productId: 'prod-1',
    productVariantId: 'variant-box',
    productName: 'Sua tam',
    sku: 'BOX-1',
    unit: 'Thung',
    unitLabel: 'Thung',
    baseUnit: 'cai',
    sellingPrice: 120_000,
    baseProductPrice: 10_000,
    variants: [
      {
        id: 'variant-box',
        unit: 'Thung',
        unitLabel: 'Thung',
        conversions: JSON.stringify({ rate: 24 }),
      },
    ],
  })

  assert.equal(item.unit, 'Thung')
  assert.equal(item.unitLabel, 'Thung')
  assert.equal(item.baseUnit, 'cai')
})
