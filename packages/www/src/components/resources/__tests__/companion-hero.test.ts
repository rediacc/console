import { describe, expect, it } from 'vitest';
import { companionSentence } from '../companion-hero';

/** A resource brief lists its category's solution pages; the sentence under each comes from the page's hero. */
describe('companionSentence', () => {
  it('prefers the hero line a redesigned page carries', () => {
    expect(companionSentence({ title: 'T', line: 'Line.', subtitle: 'Old.' })).toBe('Line.');
  });

  it('falls back to the older subtitle when a page has no line', () => {
    expect(companionSentence({ title: 'T', subtitle: 'Old.' })).toBe('Old.');
  });

  it('is empty, never undefined, when a page has neither', () => {
    expect(companionSentence({ title: 'T' })).toBe('');
  });
});
