// @ts-nocheck
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  formatHotelDepositMoneyInput,
  getHotelDepositValidationError,
  parseHotelDepositMoneyInput,
} from './hotel-service-confirm.utils.ts';

test('hotel deposit parser keeps zero when the cashier clears the input', () => {
  assert.equal(parseHotelDepositMoneyInput(''), 0);
  assert.equal(parseHotelDepositMoneyInput('0'), 0);
  assert.equal(parseHotelDepositMoneyInput('200.000đ'), 200_000);
});

test('hotel deposit formatter allows zero to remain visible for no-deposit cases', () => {
  assert.equal(formatHotelDepositMoneyInput(''), '0');
  assert.equal(formatHotelDepositMoneyInput('0'), '0');
  assert.equal(formatHotelDepositMoneyInput('200000'), '200.000');
});

test('hotel deposit validation allows zero without requiring a payment method', () => {
  assert.equal(
    getHotelDepositValidationError({
      checkedInAt: '2026-05-06T12:21',
      depositAmountInput: '0',
      paymentMethodId: '',
    }),
    null,
  );
});

test('hotel deposit validation still requires a payment method when there is an actual deposit', () => {
  assert.equal(
    getHotelDepositValidationError({
      checkedInAt: '2026-05-06T12:21',
      depositAmountInput: '200000',
      paymentMethodId: '',
    }),
    'Cần chọn hình thức cọc.',
  );
});
