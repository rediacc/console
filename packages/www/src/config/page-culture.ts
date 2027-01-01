/**
 * What a reader expects first differs from language to language (operator, 2026-12-28). The facts are the same
 * everywhere; these lists only move or calm a block on the company and design partner pages.
 */
import type { Language } from '../i18n/types';

const holds = (list: readonly string[], value: string): boolean => list.includes(value);

/** The table of company facts stands right after "What we do", before how we work and before a person. */
const FACTS_FIRST = ['de', 'et', 'fi', 'ja', 'zh'] as const satisfies readonly Language[];
/** A large sentence is set like any other heading. */
const CALM_HEADINGS = ['da', 'de', 'et', 'fi', 'ja'] as const satisfies readonly Language[];
/** What both sides give stands before the price. */
const TERMS_FIRST = ['ja'] as const satisfies readonly Language[];

export const factsFirst = (lang: Language): boolean => holds(FACTS_FIRST, lang);
export const calmHeadings = (lang: Language): boolean => holds(CALM_HEADINGS, lang);
export const termsFirst = (lang: Language): boolean => holds(TERMS_FIRST, lang);
