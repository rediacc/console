import { expect, it } from 'vitest';
import { ownArgs } from '../own-args.js';

it('rdc reads its own arguments up to the two dashes', () => {
  expect(ownArgs(['node', 'rdc', '--debug', 'repo', '--', '--warmup'])).toEqual([
    'node',
    'rdc',
    '--debug',
    'repo',
  ]);
  expect(ownArgs(['node', 'rdc', '--warmup'])).toContain('--warmup');
});
