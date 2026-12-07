// @ts-nocheck
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getPosViewportZoomStyle } from './pos-viewport-zoom.ts';

test('scales the POS viewport while keeping the rendered size matched to the screen', () => {
  assert.deepEqual(getPosViewportZoomStyle(75), {
    transform: 'scale(0.75)',
    transformOrigin: 'top left',
    width: '133.333333%',
    height: '133.333333vh',
  });

  assert.deepEqual(getPosViewportZoomStyle(125), {
    transform: 'scale(1.25)',
    transformOrigin: 'top left',
    width: '80%',
    height: '80vh',
  });
});

test('clamps POS viewport zoom to the configured range', () => {
  assert.equal(getPosViewportZoomStyle(50).transform, 'scale(0.75)');
  assert.equal(getPosViewportZoomStyle(200).transform, 'scale(1.5)');
});
