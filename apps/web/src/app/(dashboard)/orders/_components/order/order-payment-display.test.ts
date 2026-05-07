import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  buildOrderPaymentBadges,
  resolveOrderPaymentDisplay,
} from './order-payment-display'

test('resolves prepayment display from source transaction instead of voucher code', () => {
  const display = resolveOrderPaymentDisplay(
    {
      method: 'PREPAYMENT',
      paymentAccountLabel: 'HC260506007',
      servicePrepaymentId: 'prepay-1',
    },
    [
      {
        id: 'prepay-1',
        code: 'HC260506007',
        transactions: [
          {
            paymentMethod: 'CASH',
            paymentAccountLabel: 'Tiền Mặt',
          },
        ],
      },
    ],
  )

  assert.equal(display.label, 'Tiền Mặt')
  assert.equal(display.method, 'CASH')
})

test('shows exchange credit as exchange instead of source order payment method text', () => {
  const display = resolveOrderPaymentDisplay({
    method: 'ORDER_CREDIT',
    amount: 85_000,
    paymentAccountLabel: 'Đổi hàng từ DH260506011',
  })

  assert.equal(display.label, 'Đổi hàng')
  assert.equal(display.method, 'ORDER_CREDIT')
})

test('builds order payment badges without showing voucher code for prepayment rows', () => {
  const badges = buildOrderPaymentBadges({
    payments: [
      {
        method: 'PREPAYMENT',
        amount: 400_000,
        paymentAccountLabel: 'HC260506007',
        servicePrepaymentId: 'prepay-1',
      },
      {
        method: 'CASH',
        amount: 90_000,
      },
    ],
    servicePrepayments: [
      {
        id: 'prepay-1',
        code: 'HC260506007',
        transactions: [
          {
            paymentMethod: 'CASH',
            paymentAccountLabel: 'Tiền Mặt',
          },
        ],
      },
    ],
  })

  assert.deepEqual(
    badges,
    [{ label: 'Tiền Mặt', method: 'CASH' }],
  )
})
