import { describe, expect, it } from 'vitest';
import {
  type LegalTranslationState,
  staleParagraphs,
  staleTranslations,
  statedInForce,
  translationInForce,
} from '../legal-translations.js';

/** The digest of EN and DE, as `npm run legal:translations` writes it. */
const DIGEST = 'aa61f1a6e1fc62872aea6276ec1eb171';
const STATE: LegalTranslationState = {
  terms: { title: 'Terms', languages: { de: DIGEST, fr: '', it: true } },
  page: { title: 'The page', languages: { de: true, fr: false } },
  contract: { title: 'The contract', languages: { de: ['eae3bafe4204'], fr: [] } },
};
const EN = { a: 'One.', b: ['x'] };
const DE = { b: ['x'], a: 'Eins.' };

describe('a translation of a legal text', () => {
  it('is in force while neither of both texts changed, in any order of the keys', async () => {
    expect(await translationInForce(STATE, 'terms', 'de', EN, DE)).toBe(true);
    expect(await translationInForce(STATE, 'terms', 'de', { ...EN, a: 'Two.' }, DE)).toBe(false);
    expect(await translationInForce(STATE, 'terms', 'de', EN, { ...DE, a: 'Zwei.' })).toBe(false);
  });

  it('is not in force where the state calls it stale or does not name it', async () => {
    expect(await translationInForce(STATE, 'terms', 'fr', EN, DE)).toBe(false);
    expect(await translationInForce(STATE, 'terms', 'es', EN, DE)).toBe(false);
    expect(await translationInForce(STATE, 'other', 'de', EN, DE)).toBe(false);
    expect(statedInForce(STATE, 'page', 'de')).toBe(true);
    expect(statedInForce(STATE, 'page', 'fr')).toBe(false);
    expect(statedInForce(STATE, 'contract', 'de')).toBe(false);
    expect(statedInForce(STATE, 'contract', 'fr')).toBe(true);
  });

  it('stands on the list of the operator with its languages', () => {
    expect(staleTranslations(STATE)).toEqual([
      { text: 'terms', title: 'Terms', languages: ['fr'] },
      { text: 'page', title: 'The page', languages: ['fr'] },
      { text: 'contract', title: 'The contract', languages: ['de'] },
    ]);
  });

  it('names a stale paragraph, however its source is written', async () => {
    const html =
      '<h2>1. Titel</h2>\n<p>1.1  Wir &amp; <strong>Sie</strong>.</p><ul><li>Eins</li></ul>';
    expect(await staleParagraphs(STATE, 'contract', 'de', html)).toEqual(['1.1 Wir & Sie .']);
    expect(await staleParagraphs(STATE, 'contract', 'fr', html)).toEqual([]);
  });
});
