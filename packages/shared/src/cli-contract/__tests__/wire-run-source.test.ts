/**
 * Source-shape control for wire-run.ts: wire.ts re-exports
 * wire-run.ts, so a value import back would be an import cycle.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('wire-run.ts', () => {
  it('imports nothing from wire.js (no wire <-> wire-run cycle)', () => {
    expect(read('../wire-run.ts')).not.toMatch(/from\s+'\.\/wire\.js'/);
  });
});
