import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { TempCartRow } from './PosCartTempRow';

(globalThis as typeof globalThis & { React?: typeof React }).React = React;

test('renders temp row with centered unit, no currency suffix, and blank zero discount', () => {
  const markup = renderToStaticMarkup(
    <TempCartRow
      item={
        {
          id: 'temp-1',
          type: 'product',
          isTemp: true,
          description: 'Nháp',
          quantity: 1,
          unitPrice: 43_534,
          discountItem: 0,
          unit: 'cái',
        } as any
      }
      idx={0}
      selectedRowIndex={-1}
      store={{
        updateItemDescription: () => undefined,
        updateItemUnit: () => undefined,
        updateItemPrice: () => undefined,
        updateDiscountItem: () => undefined,
      }}
      callbacks={undefined}
      removeItem={() => undefined}
    />,
  );

  assert.match(markup, /justify-center pt-1\.5/);
  assert.doesNotMatch(markup, />đ</);
  assert.doesNotMatch(markup, /—/);
});
