import assert from 'node:assert/strict'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { OrderCartRow } from './OrderCartItems'

(globalThis as typeof globalThis & { React?: typeof React }).React = React

const callbacks = {
  onRemoveItem: () => undefined,
  onUpdateItemVariant: () => undefined,
  onUpdateItemNotes: () => undefined,
  onUpdateQuantity: () => undefined,
  onUpdateDiscountItem: () => undefined,
}

test('order unit dropdown shows product base unit before conversion unit', () => {
  const queryClient = new QueryClient()
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <OrderCartRow
        item={{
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
        } as any}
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
  )

  assert.equal(markup.match(/<option value="base">cai<\/option>/gi)?.length, 2)
  assert.doesNotMatch(markup, /<option value="base">Thung<\/option>/i)
})
