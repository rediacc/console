/** `repo deleted list` as a table: at 80 columns the time until which an app can come back stands there whole. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deletedTable } from '../repo-deleted.js';

const entry = {
  machine: 'hostinger',
  guid: '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  name: 'nextcloud-family',
  size: 53_687_091_200,
  earliestEnd: '2027-01-04T01:21:34Z',
  until: '2027-01-04T01:21:34Z',
  problem: null,
  problemText: null,
  inConfig: true,
};
const columns = process.stdout.columns;

beforeEach(() => void (process.stdout.columns = 80));
afterEach(() => {
  process.stdout.columns = columns;
  vi.restoreAllMocks();
});

it.each([
  ['with no problem', {}],
  [
    'with a problem',
    { problem: 'not_set_aside', problemText: 'the old disk could not be set aside' },
  ],
  ['of another config', { inConfig: false }],
  [
    'with long names',
    { machine: 'production-frankfurt-1', name: 'nextcloud-family-photo-archive' },
  ],
])('has the end whole and the GUID short, %s', (_, more) => {
  const said = deletedTable([{ ...entry, ...more } as never]);
  expect(said).toContain('2027-01-04 01:21 UTC');
  expect(said).toContain('0b1e2c3d');
  expect(said).not.toContain('0b1e2c3d-');
  expect(Math.max(...said.split('\n').map((line) => line.length))).toBeLessThanOrEqual(80);
});
