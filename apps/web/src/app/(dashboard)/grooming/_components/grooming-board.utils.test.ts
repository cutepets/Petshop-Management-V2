import assert from 'node:assert/strict';
import { test } from 'node:test';

// @ts-expect-error Node's strip-types runner needs the explicit .ts extension for this local test.
import { shouldShowGroomingKanbanColumn } from './grooming-board.utils.ts';

test('hides the cancelled grooming column when it has no visible sessions', () => {
  assert.equal(shouldShowGroomingKanbanColumn('CANCELLED', 0, false), false);
});

test('shows the cancelled grooming column when it has visible sessions', () => {
  assert.equal(shouldShowGroomingKanbanColumn('CANCELLED', 1, false), true);
});

test('keeps the cancelled grooming column visible while loading', () => {
  assert.equal(shouldShowGroomingKanbanColumn('CANCELLED', 0, true), true);
});
