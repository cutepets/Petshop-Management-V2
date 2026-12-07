import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildDisplayTimeline } from './order-timeline.utils';

test('renders refund expense payment method with Vietnamese label in order timeline', () => {
  const timeline = buildDisplayTimeline(
    'detail',
    {
      id: 'order-1',
      status: 'FULLY_REFUNDED',
      updatedAt: '2026-05-07T05:39:00.000Z',
      transactions: [
        {
          id: 'tx-refund-1',
          type: 'EXPENSE',
          source: 'ORDER_ADJUSTMENT',
          amount: 20_000,
          voucherNumber: 'PC2605070001',
          paymentMethod: 'CASH',
          paymentAccountLabel: null,
          description: 'Hoan tien doi/tra hang DH2605070005',
          createdAt: '2026-05-07T05:39:00.000Z',
        },
      ],
    },
    [
      {
        id: 'timeline-refund',
        action: 'REFUNDED',
        createdAt: '2026-05-07T05:39:00.000Z',
        note: '',
        metadata: {},
      },
    ],
  );

  assert.equal(timeline[0]?.note, 'PC2605070001 • Tiền mặt • 20.000 đ');
});
