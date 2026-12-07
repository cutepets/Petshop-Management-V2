import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's strip-types runner needs the explicit .ts extension for this local test.
import { getHotelStayDisplayDays, getHotelStayPaymentStatus } from './stay-list.utils.ts';

test('uses linked order payment status when stay payment status is stale', () => {
  assert.equal(
    getHotelStayPaymentStatus({
      paymentStatus: 'UNPAID',
      order: {
        paymentStatus: 'PAID',
      },
    }),
    'PAID',
  );
});

test('falls back to stay payment status when linked order payment status is absent', () => {
  assert.equal(
    getHotelStayPaymentStatus({
      paymentStatus: 'PARTIAL',
      order: null,
    }),
    'PARTIAL',
  );
});

test('calculates displayed stay days with the same charging units as detail dialog', () => {
  assert.equal(
    getHotelStayDisplayDays({
      status: 'CHECKED_OUT',
      checkIn: '2026-04-24T03:33:00.000Z',
      checkedInAt: '2026-04-24T03:33:00.000Z',
      checkOutActual: '2026-05-03T06:07:00.000Z',
      checkOut: null,
      estimatedCheckOut: '2026-05-04T03:33:00.000Z',
    }),
    10,
  );
});
