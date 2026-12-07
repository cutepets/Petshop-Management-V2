import assert from 'node:assert/strict';
import { test } from 'vitest';
import { formatQuantity, getDisplayBranchStocks } from './inventory-conversion-stock';

test('formats quantities and computes conversion branch stock display', () => {
  assert.deepEqual([7, 7.3, 7.333333, 0.416666].map(formatQuantity), ['7', '7,3', '7,33', '0,42']);

  const rows = getDisplayBranchStocks(
    {
      name: 'Pate',
      unit: 'gói',
      minStock: 5,
      branchStocks: [],
      variants: [
        {
          id: 'base',
          sku: 'BASE',
          unit: 'gói',
          minStock: 5,
          branchStocks: [{ branchId: 'branch-1', stock: 88, reservedStock: 12, minStock: 5 }],
        },
        {
          id: 'box',
          sku: 'BOX',
          unit: 'thùng',
          minStock: 0.5,
          conversions: JSON.stringify({ rate: 12, unit: 'thùng', sourceSku: 'BASE' }),
          branchStocks: [],
        },
      ],
    },
    'box',
  );

  assert.equal(rows[0]?.stock, 88 / 12);
  assert.equal(rows[0]?.reservedStock, 12 / 12);
  assert.equal(rows[0]?.minStock, 0.5);
});
