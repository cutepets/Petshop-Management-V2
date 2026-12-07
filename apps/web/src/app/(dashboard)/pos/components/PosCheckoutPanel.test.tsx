import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { PosCheckoutPanel } from './PosCheckoutPanel';

(globalThis as typeof globalThis & { React?: typeof React }).React = React;

test('renders highlighted discount percent and amount in POS checkout panel', () => {
  const markup = renderToStaticMarkup(
    <PosCheckoutPanel
      activeTab={
        {
          cart: [
            {
              id: 'line-1',
              type: 'product',
              description: 'Hat',
              quantity: 1,
              unitPrice: 120_000,
              discountItem: 0,
            },
          ],
          promotionPreview: null,
          promotionDiscountTotal: 0,
          promotionVoucherCode: 'SAVE10',
          customerPoints: 0,
        } as any
      }
      cartCount={1}
      cartTotal={108_000}
      manualDiscountTotal={12_000}
      paymentMethods={[]}
      visiblePaymentMethods={[]}
      allowMultiPayment={false}
      tabPayments={[]}
      isMultiPaymentSummary={false}
      currentSinglePaymentMethod={null}
      currentSinglePaymentType="CASH"
      customerMoneyInput=""
      setCustomerMoneyInput={() => undefined}
      isPaymentMenuOpen={false}
      setIsPaymentMenuOpen={() => undefined}
      paymentMenuRef={{ current: null }}
      guestMoney={0}
      returnMoney={0}
      multiPaymentTotal={0}
      quickCashSuggestions={[]}
      isQrIntentPending={false}
      isDiscountEditorOpen={false}
      onOpenDiscountEditor={() => undefined}
      onCloseDiscountEditor={() => undefined}
      onDiscountChange={() => undefined}
      onSelectSinglePaymentMethod={() => undefined}
      onOpenMultiPayment={() => undefined}
      onOpenBooking={() => undefined}
      onPrimaryAction={() => undefined}
      primaryActionLabel="Thanh toán"
    />,
  );

  assert.match(markup, /Chi[^<]*khấu đơn/);
  assert.match(markup, />10%</);
  assert.match(markup, />12\.000</);
  assert.match(markup, /bg-amber-100/);
  assert.match(markup, /text-rose-600/);
  assert.doesNotMatch(markup, /\(F6\)/);
  assert.doesNotMatch(markup, /Voucher/);
});
