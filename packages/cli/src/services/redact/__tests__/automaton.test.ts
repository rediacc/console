import { describe, expect, it } from 'vitest';
import { Automaton } from '../automaton.js';

/** A repeatable source of numbers in [0, 1). */
function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/** Every place of every pattern, the plain way. */
function plain(patterns: readonly string[], text: string): string[] {
  return patterns
    .flatMap((pattern, index) => {
      const found: string[] = [];
      for (let at = text.indexOf(pattern); at !== -1; at = text.indexOf(pattern, at + 1)) {
        found.push(`${at}-${at + pattern.length} ${index}`);
      }
      return found;
    })
    .sort((a, b) => a.localeCompare(b));
}

const scanned = (patterns: readonly string[], text: string): string[] =>
  new Automaton(patterns)
    .scan(text)
    .map((m) => `${m.start}-${m.end} ${m.pattern}`)
    .sort((a, b) => a.localeCompare(b));

const KEY_HEAD = '-----BEGIN PRIVATE KEY-----\n';

describe('the search for known values', () => {
  it('finds each pattern at each of its places, as a plain search does', () => {
    const next = numbers(29);
    // Two letters only, so that patterns begin alike, overlap and lie inside each other.
    const word = (length: number) =>
      Array.from({ length }, () => (next() < 0.5 ? 'a' : 'b')).join('');
    for (let round = 0; round < 60; round++) {
      const patterns = [
        ...new Set(Array.from({ length: 12 }, () => word(1 + Math.floor(next() * 40)))),
      ];
      const text = [
        word(80),
        patterns[0],
        word(9),
        patterns[3] ?? '',
        patterns[5] ?? '',
        word(40),
      ].join('');
      expect(scanned(patterns, text)).toEqual(plain(patterns, text));
    }
  });

  it('tells apart long values that begin alike, and one that is cut short', () => {
    const keys = ['one', 'two', 'three'].map((name) => `${KEY_HEAD}${name.repeat(300)}`);
    const text = `x ${keys[1]} y ${keys[2]} z ${keys[0].slice(0, -1)}!`;
    expect(scanned(keys, text)).toEqual(plain(keys, text));
    expect(scanned(keys, text)).toHaveLength(2);
  });

  it('grows with the number of the values, not with their length', () => {
    const next = numbers(7);
    const long = (length: number) =>
      Array.from({ length }, () => String.fromCharCode(97 + Math.floor(next() * 26))).join('');
    const values = Array.from({ length: 50 }, () => long(4000));
    expect(new Automaton(values).size).toBeLessThan(50 * 40);
  });
});
