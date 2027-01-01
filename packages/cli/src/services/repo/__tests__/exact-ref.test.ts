/** The two commands that refuse a bare name are spelled in one module, so that every printed one has a name that rdc takes. */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deleteCommand, keyRef, promoteCommand } from '../exact-ref.js';

const SRC = join(import.meta.dirname, '../../..');
const OWN = 'services/repo/exact-ref.ts';
/** A name put into the text of the command, in code or in a catalog of the CLI. One with its tag written out is exact. */
const SPELLED = /rdc repo (?:delete|promote)(?: (?:\$\{|\{\{\w+\}\}(?!:)|['"`] ?\+)|['"`] ?[,+])/;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((one) => {
    if (one.isDirectory()) return one.name === '__tests__' ? [] : files(join(dir, one.name));
    return /\.(?:ts|json)$/.test(one.name) ? [join(dir, one.name)] : [];
  });

describe('a printed delete or promote', () => {
  it('is spelled nowhere else', () => {
    const all = files(SRC);
    const spelling = all
      .filter((file) => SPELLED.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file));
    expect(all.length).toBeGreaterThan(500);
    // The module itself is found, so the search does find one.
    expect(spelling).toEqual([OWN]);
  });

  it('has the tag, but for a GUID', () => {
    const guid = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    expect(deleteCommand(keyRef('shop'), 'm1', '--now')).toBe(
      'rdc repo delete shop:latest@m1 --now'
    );
    expect(deleteCommand(keyRef(guid), 'm1')).toBe(`rdc repo delete ${guid}@m1`);
    expect(promoteCommand(keyRef('shop:test'))).toBe('rdc repo promote shop:test');
  });
});
