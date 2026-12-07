import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  },
});

test('preserves conversion metadata for cart variants when persisting POS tabs', async () => {
  const { usePosStore } = await import('./pos.store');

  usePosStore.setState({
    tabs: [
      {
        id: 'tab-1',
        title: 'Đơn 1',
        customerName: 'Khách lẻ',
        cart: [
          {
            id: 'line-1',
            type: 'product',
            description: 'Sữa tắm',
            quantity: 1,
            unitPrice: 120_000,
            productVariantId: 'variant-conversion',
            unit: 'Thùng',
            baseUnit: 'cái',
            variants: [
              {
                id: 'variant-base',
                unit: 'cái',
              },
              {
                id: 'variant-conversion',
                unit: 'Thùng',
                conversions: JSON.stringify({ rate: 24 }),
              },
            ],
          },
        ],
        payments: [],
        manualDiscountTotal: 0,
        roundingDiscountTotal: 0,
        promotionDiscountTotal: 0,
        promotionPreview: null,
        promotionVoucherCode: '',
        discountTotal: 0,
        shippingFee: 0,
        notes: '',
        activePetIds: [],
      } as any,
    ],
    activeTabId: 'tab-1',
  } as any);

  const partialize = usePosStore.persist.getOptions().partialize;
  assert.ok(partialize);

  const persistedState = partialize?.(usePosStore.getState() as any) as any;
  const persistedVariant = persistedState.tabs[0].cart[0].variants[1];

  assert.equal(persistedVariant.conversions, JSON.stringify({ rate: 24 }));
});

test('keeps base unit when updating the active unit label', async () => {
  const { usePosStore } = await import('./pos.store');

  usePosStore.setState({
    tabs: [
      {
        id: 'tab-unit',
        title: 'Don 1',
        customerName: 'Khách lẻ',
        cart: [
          {
            id: 'line-unit',
            type: 'product',
            description: 'Milk',
            quantity: 1,
            unitPrice: 120_000,
            unit: 'Box',
            baseUnit: 'Piece',
          },
        ],
        payments: [],
        manualDiscountTotal: 0,
        roundingDiscountTotal: 0,
        promotionDiscountTotal: 0,
        promotionPreview: null,
        promotionVoucherCode: '',
        discountTotal: 0,
        shippingFee: 0,
        notes: '',
        activePetIds: [],
      } as any,
    ],
    activeTabId: 'tab-unit',
  } as any);

  usePosStore.getState().updateItemUnit('line-unit', 'Box');

  const item = usePosStore.getState().tabs[0].cart[0] as any;
  assert.equal(item.unit, 'Box');
  assert.equal(item.baseUnit, 'Piece');
});

test('clamps negative customer points in POS state', async () => {
  const { usePosStore } = await import('./pos.store');

  usePosStore.setState({
    tabs: [
      {
        id: 'tab-points',
        title: 'Don 1',
        customerName: 'Customer A',
        customerPoints: 0,
        cart: [],
        payments: [],
        manualDiscountTotal: 0,
        roundingDiscountTotal: 0,
        promotionDiscountTotal: 0,
        promotionPreview: null,
        promotionVoucherCode: '',
        discountTotal: 0,
        shippingFee: 0,
        notes: '',
        activePetIds: [],
      } as any,
    ],
    activeTabId: 'tab-points',
  } as any);

  usePosStore.getState().setCustomerPoints(-235);

  assert.equal(usePosStore.getState().tabs[0].customerPoints, 0);
});

test('repairs stale conversion base unit from the matching true variant when switching units', async () => {
  const { usePosStore } = await import('./pos.store');

  usePosStore.setState({
    tabs: [
      {
        id: 'tab-variant',
        title: 'Don 1',
        customerName: 'Khách lẻ',
        customerPricing: null,
        cart: [
          {
            id: 'line-variant',
            type: 'product',
            productId: 'prod-1',
            productVariantId: 'variant-box',
            description: 'Milk 530ml',
            sku: 'BOX-SKU',
            quantity: 1,
            unitPrice: 120_000,
            unit: 'Box',
            unitLabel: 'Box',
            baseUnit: 'Box',
            baseUnitPrice: 10_000,
            variants: [
              {
                id: 'variant-piece',
                variantLabel: '530ml',
                unit: 'Piece',
                sku: 'PIECE-SKU',
                sellingPrice: 10_000,
              },
              {
                id: 'variant-box',
                variantLabel: '530ml',
                unit: 'Box',
                unitLabel: 'Box',
                sku: 'BOX-SKU',
                sellingPrice: 120_000,
                conversions: JSON.stringify({ rate: 24, unit: 'Box' }),
              },
            ],
          },
        ],
        payments: [],
        manualDiscountTotal: 0,
        roundingDiscountTotal: 0,
        promotionDiscountTotal: 0,
        promotionPreview: null,
        promotionVoucherCode: '',
        discountTotal: 0,
        shippingFee: 0,
        notes: '',
        activePetIds: [],
      } as any,
    ],
    activeTabId: 'tab-variant',
  } as any);

  usePosStore.getState().updateItemVariant('line-variant', 'variant-box');

  const item = usePosStore.getState().tabs[0].cart[0] as any;
  assert.equal(item.unit, 'Box');
  assert.equal(item.baseUnit, 'Piece');
  assert.equal(item.baseSku, 'PIECE-SKU');
});
