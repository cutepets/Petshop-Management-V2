import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { PosCartRow } from './PosCartRow';

(globalThis as typeof globalThis & { React?: typeof React }).React = React;

const callbacks = {
  onRemoveItem: () => undefined,
  onUpdateItemVariant: () => undefined,
  onUpdateItemNotes: () => undefined,
  onUpdateQuantity: () => undefined,
  onUpdateDiscountItem: () => undefined,
};

test('renders unit and unit price for POS desktop product rows', () => {
  const markup = renderToStaticMarkup(
    <PosCartRow
      item={
        {
          id: 'line-1',
          type: 'product',
          productId: 'prod-1',
          description: 'test',
          sku: 'SKU-1',
          quantity: 1,
          unitPrice: 10_000,
          discountItem: 0,
          unit: 'cái',
        } as any
      }
      idx={0}
      activeBranches={[]}
      selectedRowIndex={-1}
      noteEditingId={null}
      setNoteEditingId={() => undefined}
      discountEditingId={null}
      setDiscountEditingId={() => undefined}
      store={null}
      callbacks={callbacks as any}
    />,
  );

  assert.match(markup, /grid-cols-\[40px_32px_minmax\(0,1fr\)_90px_100px_110px_110px_120px\]/);
  assert.match(markup, /cái/i);

  const formattedPriceMatches = markup.match(/10\.000/g) ?? [];
  assert.ok(formattedPriceMatches.length >= 2);
});

test('keeps the base unit visible when the current POS item is using a conversion unit', () => {
  const markup = renderToStaticMarkup(
    <PosCartRow
      item={
        {
          id: 'line-2',
          type: 'product',
          productId: 'prod-2',
          productVariantId: 'variant-conversion',
          description: 'Sữa tắm',
          sku: 'SKU-2',
          quantity: 1,
          unitPrice: 120_000,
          discountItem: 0,
          unit: 'Thùng',
          unitLabel: 'Thùng',
          baseUnit: 'cái',
          variants: [
            {
              id: 'variant-base',
              variantLabel: '530ml',
              unit: 'cái',
            },
            {
              id: 'variant-conversion',
              variantLabel: '530ml',
              unit: 'Thùng',
              unitLabel: 'Thùng',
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
      store={null}
      callbacks={callbacks as any}
    />,
  );

  assert.match(markup, /<option value="base">cái<\/option>/i);
  assert.match(markup, /<option value="variant-conversion" selected="">Thùng<\/option>/i);
});

test('uses the true variant unit for the base option when persisted baseUnit is already a conversion unit', () => {
  const markup = renderToStaticMarkup(
    <PosCartRow
      item={
        {
          id: 'line-3',
          type: 'product',
          productId: 'prod-3',
          productVariantId: 'variant-conversion',
          description: 'Sữa tắm',
          sku: 'SKU-3',
          quantity: 1,
          unitPrice: 120_000,
          discountItem: 0,
          unit: 'Thùng',
          unitLabel: 'Thùng',
          baseUnit: 'Thùng',
          variants: [
            {
              id: 'variant-base',
              variantLabel: '530ml',
              unit: 'cái',
            },
            {
              id: 'variant-conversion',
              variantLabel: '530ml',
              unit: 'Thùng',
              unitLabel: 'Thùng',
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
      store={null}
      callbacks={callbacks as any}
    />,
  );

  assert.match(markup, /<option value="base">cái<\/option>/i);
  assert.match(markup, /<option value="variant-conversion" selected="">Thùng<\/option>/i);
});
test('uses product base unit for the base option when cart unit fields were overwritten by conversion unit', () => {
  const markup = renderToStaticMarkup(
    <PosCartRow
      item={
        {
          id: 'line-4',
          type: 'product',
          productId: 'prod-4',
          productVariantId: 'variant-conversion',
          description: 'Sua tam',
          sku: 'SKU-4',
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
      store={null}
      callbacks={callbacks as any}
    />,
  );

  assert.equal(markup.match(/<option value="base">cai<\/option>/gi)?.length, 2);
  assert.doesNotMatch(markup, /<option value="base">Thung<\/option>/i);
});
