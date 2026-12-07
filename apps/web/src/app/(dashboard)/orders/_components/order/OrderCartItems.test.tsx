import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { OrderCartRow } from './OrderCartItems';

(globalThis as typeof globalThis & { React?: typeof React }).React = React;

const callbacks = {
  onRemoveItem: () => undefined,
  onUpdateItemVariant: () => undefined,
  onUpdateItemNotes: () => undefined,
  onUpdateQuantity: () => undefined,
  onUpdateDiscountItem: () => undefined,
};

test('order unit dropdown shows product base unit before conversion unit', () => {
  const queryClient = new QueryClient();
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <OrderCartRow
        item={
          {
            id: 'line-1',
            type: 'product',
            productId: 'prod-1',
            productVariantId: 'variant-conversion',
            description: 'Sua tam',
            sku: 'SKU-1',
            quantity: 1,
            unitPrice: 120_000,
            discountItem: 0,
            unit: 'Thung',
            unitLabel: 'Thung',
            baseUnit: 'cai',
            variants: [
              {
                id: 'variant-conversion',
                variantLabel: '530ml',
                unit: 'Thung',
                unitLabel: 'Thung',
                conversions: JSON.stringify({ rate: 24 }),
              },
            ],
          } as any
        }
        idx={0}
        activeBranches={[]}
        selectedRowIndex={-1}
        noteEditingId={null}
        setNoteEditingId={() => undefined}
        discountEditingId={null}
        setDiscountEditingId={() => undefined}
        callbacks={callbacks as any}
      />
    </QueryClientProvider>,
  );

  assert.equal(markup.match(/<option value="base">cai<\/option>/gi)?.length, 2);
  assert.doesNotMatch(markup, /<option value="base">Thung<\/option>/i);
});

test('order cart shows combo components under the combo name', () => {
  const queryClient = new QueryClient();
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <OrderCartRow
        item={
          {
            id: 'combo-line-1',
            type: 'combo',
            comboId: 'combo-1',
            description: 'Combo: Pate wanpy',
            quantity: 1,
            unitPrice: 100_000,
            discountItem: 0,
            unit: 'Combo',
            components: [
              { id: 'component-1', quantity: 2, product: { name: 'Pate wanpy', unit: 'hop' } },
              {
                id: 'component-2',
                quantity: 1,
                productVariant: { name: 'Snack ca', unitLabel: 'goi' },
              },
            ],
          } as any
        }
        idx={0}
        activeBranches={[]}
        selectedRowIndex={-1}
        noteEditingId={null}
        setNoteEditingId={() => undefined}
        discountEditingId={null}
        setDiscountEditingId={() => undefined}
        callbacks={callbacks as any}
      />
    </QueryClientProvider>,
  );

  assert.doesNotMatch(markup, /Combo gồm/);
  assert.match(markup, /Pate wanpy/);
  assert.match(markup, /Snack ca/);
});

test('order cart locks editing controls outside edit mode', () => {
  const queryClient = new QueryClient();
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <OrderCartRow
        item={
          {
            id: 'read-only-line',
            type: 'product',
            description: 'Sua tam',
            quantity: 1,
            unitPrice: 120_000,
            discountItem: 0,
            unit: 'Cai',
          } as any
        }
        idx={0}
        isEditing={false}
        activeBranches={[]}
        selectedRowIndex={-1}
        noteEditingId={null}
        setNoteEditingId={() => undefined}
        discountEditingId={null}
        setDiscountEditingId={() => undefined}
        callbacks={callbacks as any}
      />
    </QueryClientProvider>,
  );

  assert.doesNotMatch(markup, /title="Xóa"/);
  assert.equal(markup.match(/disabled=""/g)?.length, 6);
});
