import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  formatAboutDate,
  getCurrentAboutVersion,
  getRecentChangelog,
  type ChangeLogEntry,
} from './tab-about.utils';

const changelog: ChangeLogEntry[] = [
  { version: '2.5.3+6f56572', date: '2026-05-02', changes: ['Current release'] },
  { version: '2.5.2+191488b', date: '2026-05-02', changes: ['Previous release'] },
];

test('prefers runtime metadata version when available', () => {
  assert.equal(getCurrentAboutVersion(changelog, '2.5.4+abc1234'), '2.5.4+abc1234');
  assert.equal(getCurrentAboutVersion(changelog, 'v2.5.4'), '2.5.4');
  assert.deepEqual(
    getRecentChangelog(changelog, '2.5.1').map((entry) => entry.version),
    ['2.5.3+6f56572', '2.5.2+191488b'],
  );
});

test('formats ISO build dates for Vietnamese display', () => {
  assert.equal(formatAboutDate('2026-05-01T16:15:57Z'), '01/05/2026, 23:15');
  assert.equal(formatAboutDate('2026-05-01'), '01/05/2026');
  assert.equal(formatAboutDate(null), '--');
});
