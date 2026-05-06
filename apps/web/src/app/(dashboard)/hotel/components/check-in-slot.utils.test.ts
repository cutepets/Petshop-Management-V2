import assert from 'node:assert/strict'
import { test } from 'node:test'

// @ts-expect-error Node's strip-types runner needs the explicit .ts extension for this local test.
import { findFirstEmptyHotelSlot } from './check-in-slot.utils.ts'

test('finds the first empty hotel slot from occupied stays', () => {
  assert.equal(
    findFirstEmptyHotelSlot([
      { slotIndex: 0 },
      { slotIndex: 1 },
      { slotIndex: 3 },
    ] as any),
    2,
  )
})

test('returns null when all visible slots are occupied', () => {
  assert.equal(
    findFirstEmptyHotelSlot(
      Array.from({ length: 24 }, (_, slotIndex) => ({ slotIndex })) as any,
      24,
    ),
    null,
  )
})
