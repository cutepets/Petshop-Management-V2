import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildPosProductCartItem,
  findReplaceableMainSpaCartItem,
} from './use-pos-cart';

test('keeps product base unit when adding a conversion search result to POS cart', () => {
  const cartItem = buildPosProductCartItem({
    id: 'product:prod-1:conv:variant-box',
    productId: 'prod-1',
    productVariantId: 'variant-box',
    productName: 'Sữa tắm',
    sku: 'BOX-SKU',
    price: 120_000,
    sellingPrice: 120_000,
    unit: 'Thùng',
    unitLabel: 'Thùng',
    baseUnit: 'cái',
    baseProductPrice: 10_000,
    variants: [
      {
        id: 'variant-box',
        unit: 'Thùng',
        unitLabel: 'Thùng',
        conversions: JSON.stringify({ rate: 24, unit: 'Thùng' }),
      },
    ],
  } as any);

  assert.equal(cartItem.unit, 'Thùng');
  assert.equal(cartItem.baseUnit, 'cái');
  assert.equal(cartItem.baseUnitPrice, 10_000);
  assert.equal(cartItem.productVariantId, 'variant-box');
})

test('adds product root unit as a base variant when catalog only has conversion variants', () => {
  const cartItem = buildPosProductCartItem({
    id: 'product:prod-2:conv:variant-box',
    productId: 'prod-2',
    productVariantId: 'variant-box',
    productName: 'Sữa tắm 530ml',
    sku: 'BOX-SKU',
    productSku: 'PIECE-SKU',
    price: 120_000,
    sellingPrice: 120_000,
    unit: 'Thùng',
    unitLabel: 'Thùng',
    baseUnit: 'cái',
    baseProductPrice: 10_000,
    variants: [
      {
        id: 'variant-box',
        unit: 'Thùng',
        unitLabel: 'Thùng',
        conversions: JSON.stringify({ rate: 24, unit: 'Thùng' }),
      },
    ],
  } as any);

  assert.equal(cartItem.variants?.[0]?.id, 'base');
  assert.equal(cartItem.variants?.[0]?.unit, 'cái');
  assert.equal(cartItem.variants?.[1]?.id, 'variant-box');
})

test('finds the existing main spa cart item for the same pet so selecting another main spa service can replace it', () => {
  const existingMainSpa = {
    id: 'grooming:spa-bath:pet-1',
    type: 'grooming',
    petId: 'pet-1',
    groomingDetails: {
      petId: 'pet-1',
      serviceRole: 'MAIN',
      packageCode: 'BATH',
    },
  };
  const extraSpa = {
    id: 'grooming:nail:pet-1:extra',
    type: 'grooming',
    petId: 'pet-1',
    groomingDetails: {
      petId: 'pet-1',
      serviceRole: 'EXTRA',
    },
  };
  const otherPetSpa = {
    id: 'grooming:spa-trim:pet-2',
    type: 'grooming',
    petId: 'pet-2',
    groomingDetails: {
      petId: 'pet-2',
      serviceRole: 'MAIN',
      packageCode: 'TRIM',
    },
  };

  const replacementTarget = findReplaceableMainSpaCartItem(
    [existingMainSpa, extraSpa, otherPetSpa],
    {
      id: 'spa-shave',
      name: 'Cao Long - Meo',
      suggestionKind: 'SPA',
      serviceRole: 'MAIN',
    },
    'pet-1',
  );

  assert.equal(replacementTarget?.id, existingMainSpa.id);
})
