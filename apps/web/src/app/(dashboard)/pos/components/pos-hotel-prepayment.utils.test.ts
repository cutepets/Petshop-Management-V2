// @ts-nocheck
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildSuggestedHotelSlotAssignments,
  getSuggestedHotelPrepaymentAmount,
} from './pos-hotel-prepayment.utils.ts';

test('hotel prepayment suggestion is at least 200k', () => {
  assert.equal(
    getSuggestedHotelPrepaymentAmount({ cartTotalHotelLike: 60_000, hotelPetCount: 1 }),
    200_000,
  );
  assert.equal(
    getSuggestedHotelPrepaymentAmount({ cartTotalHotelLike: 60_000, hotelPetCount: 2 }),
    400_000,
  );
  assert.equal(
    getSuggestedHotelPrepaymentAmount({ cartTotalHotelLike: 520_000, hotelPetCount: 2 }),
    520_000,
  );
});

test('hotel create-service flow suggests distinct empty slots for multiple pets in one modal', () => {
  assert.deepEqual(
    buildSuggestedHotelSlotAssignments(
      [{ petId: 'pet-1' }, { petId: 'pet-2' }, { petId: 'pet-3' }],
      [{ slotIndex: 0 }, { slotIndex: 2 }],
      6,
    ),
    [
      { petId: 'pet-1', slotIndex: 1 },
      { petId: 'pet-2', slotIndex: 3 },
      { petId: 'pet-3', slotIndex: 4 },
    ],
  );
});
