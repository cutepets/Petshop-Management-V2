import assert from 'node:assert/strict'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { OrderRightPanel } from './order-right-panel'

(globalThis as typeof globalThis & { React?: typeof React }).React = React

test('renders Vietnamese labels and highlighted discount amount while editing', () => {
  const markup = renderToStaticMarkup(
    <OrderRightPanel
      mode="create"
      subtotal={120_000}
      discount={12_000}
      shippingFee={0}
      vatPercent={0}
      vatAmount={0}
      total={108_000}
      isEditing
      isDiscountEditorOpen={false}
      onOpenDiscountEditor={() => undefined}
      onCloseDiscountEditor={() => undefined}
      onDiscountChange={() => undefined}
      onShippingFeeChange={() => undefined}
      paymentStatus="UNPAID"
      amountPaid={0}
      remainingAmount={108_000}
      notes=""
      onNotesChange={() => undefined}
      timeline={[]}
      itemsCount={1}
      payments={[]}
      paymentIntents={[]}
      heldOverpayment={0}
    />,
  )

  assert.match(markup, /Tổng tiền hàng/)
  assert.match(markup, /Chiết khấu/)
  assert.match(markup, /Phí ship/)
  assert.match(markup, />10%</)
  assert.match(markup, />12\.000.*₫</)
  assert.match(markup, /bg-amber-100/)
  assert.match(markup, /text-rose-600/)
})

test('shows original prepayment payment method instead of voucher-like receipt code in detail summary', () => {
  const markup = renderToStaticMarkup(
    <OrderRightPanel
      mode="detail"
      subtotal={490_000}
      discount={0}
      shippingFee={0}
      vatPercent={0}
      vatAmount={0}
      total={490_000}
      isEditing={false}
      isDiscountEditorOpen={false}
      onOpenDiscountEditor={() => undefined}
      onCloseDiscountEditor={() => undefined}
      onDiscountChange={() => undefined}
      onShippingFeeChange={() => undefined}
      paymentStatus="PARTIAL"
      amountPaid={400_000}
      remainingAmount={90_000}
      notes=""
      onNotesChange={() => undefined}
      timeline={[]}
      itemsCount={2}
      orderStatus="PROCESSING"
      payments={[
        {
          id: 'payment-1',
          method: 'PREPAYMENT',
          amount: 400_000,
          paymentAccountLabel: 'HC260506007',
          servicePrepaymentId: 'prepay-1',
        },
      ]}
      paymentIntents={[]}
      servicePrepayments={[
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
      ]}
      heldOverpayment={0}
    />,
  )

  assert.match(markup, /Tiền Mặt/)
  assert.doesNotMatch(markup, /HC260506007<\/span>\s*<span[^>]*>400\.000.*â‚«<\/span>/)
})
