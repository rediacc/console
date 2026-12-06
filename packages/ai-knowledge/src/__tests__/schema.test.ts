import { describe, expect, it } from 'vitest';
import { cardSchema, cardFileSchema } from '../schema.js';

const questions = ['one?', 'two?', 'three?', 'four?', 'five?'];

function valid(): Record<string, unknown> {
  return {
    purpose: 'Copy a repo to another place (fork)',
    for: ['copy a repo'],
    notFor: [{ use: 'repo push', when: 'the copy must live on another machine' }],
    questions: [...questions],
    heldOut: [0],
    aiDescription: 'Copies a repo to a new name on the same machine.',
    cliOnly: null,
    sources: [{ file: 'packages/cli/src/commands/repo.ts', symbol: 'fork' }],
    review: { by: 'writer', at: '2026-12-06', sourceHash: 'abc123' },
  };
}

describe('cardSchema', () => {
  it('accepts a complete card', () => {
    expect(cardSchema.safeParse(valid()).success).toBe(true);
  });

  it('refuses a card with no purpose', () => {
    const card = valid();
    delete card.purpose;
    expect(cardSchema.safeParse(card).success).toBe(false);
  });

  it('refuses nine questions and four questions', () => {
    expect(
      cardSchema.safeParse({ ...valid(), questions: Array.from({ length: 9 }, (_, i) => `q${i}?`) })
        .success
    ).toBe(false);
    expect(cardSchema.safeParse({ ...valid(), questions: questions.slice(0, 4) }).success).toBe(
      false
    );
  });

  it('refuses an em dash in any text field', () => {
    expect(cardSchema.safeParse({ ...valid(), purpose: 'Copy — a repo' }).success).toBe(false);
    expect(
      cardSchema.safeParse({ ...valid(), aiDescription: 'Copies — a repo.' }).success
    ).toBe(false);
    expect(
      cardSchema.safeParse({ ...valid(), questions: [...questions.slice(0, 4), 'a — b?'] })
        .success
    ).toBe(false);
  });

  it('refuses a notFor entry without use', () => {
    expect(
      cardSchema.safeParse({ ...valid(), notFor: [{ when: 'the copy must move machines' }] })
        .success
    ).toBe(false);
  });

  it('refuses a held-out index outside the questions', () => {
    expect(cardSchema.safeParse({ ...valid(), heldOut: [5] }).success).toBe(false);
  });

  it('refuses an unknown field', () => {
    expect(cardSchema.safeParse({ ...valid(), extra: 1 }).success).toBe(false);
  });

  it('accepts a cliOnly card and refuses a cliOnly without a line', () => {
    expect(
      cardSchema.safeParse({ ...valid(), cliOnly: { reason: 'needs a TTY', line: 'rdc term x' } })
        .success
    ).toBe(true);
    expect(cardSchema.safeParse({ ...valid(), cliOnly: { reason: 'needs a TTY' } }).success).toBe(
      false
    );
  });
});

describe('cardFileSchema', () => {
  it('accepts an empty domain file', () => {
    expect(cardFileSchema.safeParse({}).success).toBe(true);
  });
});
