import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENGLISH_TEXT, markEnglish } from '../english-lines';

/** The page as far as the marks read it: what each selector finds. */
const page = (found: Record<string, object[]>) =>
  ({ querySelectorAll: (selector: string) => found[selector] ?? [] }) as unknown as ParentNode;
const text = (value?: string) => {
  const attributes = new Map<string, string>();
  return {
    attributes,
    ...(value === undefined ? {} : { value }),
    setAttribute: (name: string, to: string) => void attributes.set(name, to),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
};

describe('the sample chats are English on every page', () => {
  it('marks what is said as English from left to right, so that its full stop stays at the end', () => {
    const said = text();
    markEnglish(page({ [ENGLISH_TEXT]: [said] }));
    expect(Object.fromEntries(said.attributes)).toEqual({ lang: 'en', dir: 'ltr' });
  });

  it('marks the text being typed, and leaves the empty box to the words of the page', () => {
    const box = text('Back up');
    const found = page({ textarea: [box] });
    markEnglish(found);
    expect(Object.fromEntries(box.attributes)).toEqual({ lang: 'en', dir: 'ltr' });
    box.value = '';
    markEnglish(found);
    expect(box.attributes.size).toBe(0);
  });

  it('is done for every chat, at each step', () => {
    const shell = readFileSync(new URL('../chat-shell.tsx', import.meta.url), 'utf8');
    expect(shell).toMatch(/useLayoutEffect\(\(\) => markEnglish\(/);
  });
});
