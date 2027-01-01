/** The longest name that is taken, and the longest that is told. */
import { describe, expect, it } from 'vitest';
import { AiCallerSchema, CALLER_NAME_MAX, plainName } from '../caller-facts.js';

const taken = (person: string) =>
  AiCallerSchema.safeParse({
    role: 'member',
    leadsTeam: false,
    rediaccAi: true,
    names: { person, teams: [] },
  }).success;

describe('the length of a name', () => {
  it('is taken up to twice what is told, counted in code units', () => {
    expect(taken('a'.repeat(2 * CALLER_NAME_MAX))).toBe(true);
    expect(taken('a'.repeat(2 * CALLER_NAME_MAX + 1))).toBe(false);
    // Each of these letters counts as two units, so the longest name of them is just taken.
    expect(taken('\u{20BB7}'.repeat(CALLER_NAME_MAX))).toBe(true);
  });

  it('is cut to what is told, and never through the middle of a character', () => {
    expect(plainName('a'.repeat(100))).toBe('a'.repeat(CALLER_NAME_MAX));
    expect(plainName('\u{20BB7}'.repeat(100))).toBe('\u{20BB7}'.repeat(CALLER_NAME_MAX));
  });
});
