/**
 * No animation overlay routes a secret value argument into the renderer's data (review d426b959.1): `--new` and
 * `--current` carry credentials, and a `data` binding of either would hand them to any renderer that reads the data.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = path.resolve(import.meta.dirname, '..', 'animations', 'overlay');
const SECRET_ARGS = /^-*(new|current)$/;

interface Binding {
  from?: string;
  path?: string;
}

/** The `data` bindings of one overlay that read a secret value argument. */
export function secretBindings(overlay: { data?: Record<string, Binding> }): string[] {
  return Object.entries(overlay.data ?? {})
    .filter(([, b]) => b.from === 'args' && SECRET_ARGS.test(b.path ?? ''))
    .map(([name]) => name);
}

describe('overlay data bindings', () => {
  it('flags a binding of --new (the control: the detector can fail)', () => {
    expect(secretBindings({ data: { v: { from: 'args', path: 'new' } } })).toEqual(['v']);
    expect(secretBindings({ data: { v: { from: 'args', path: '--current' } } })).toEqual(['v']);
    expect(secretBindings({ data: { v: { from: 'args', path: 'pointer' } } })).toEqual([]);
  });

  it('binds no secret value argument in any overlay file', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter(
      (f) => secretBindings(JSON.parse(readFileSync(path.join(DIR, f), 'utf-8'))).length > 0
    );
    expect(offenders).toEqual([]);
  });
});
