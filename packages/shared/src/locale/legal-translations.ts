/**
 * Whether a translation of a legal text still says what the original says, for a program that shows it.
 *
 * `npm run legal:translations` writes the state (`legal-translations.generated.json`) from its register, and
 * check:ci-legal-translations keeps the file equal to it. A program never trusts the file alone where it carries the texts:
 * the digest covers the original and the translation, so a word that changed in either of them makes the translation stale
 * even when nobody ran the tool.
 */

/**
 * What the state says about one translation. A digest, for a program that carries both texts; '' is stale. `true` or
 * `false`, where it does not. A list: the marks (`paragraphMark`) of the paragraphs that are stale, for a text that an
 * operator puts in by hand.
 */
export interface LegalTranslationState {
  readonly [text: string]: {
    readonly title: string;
    readonly languages: Readonly<Record<string, string | boolean | readonly string[]>>;
  };
}

/** The order of the keys is no part of a text. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).sort(([a], [b]) => Number(a > b) - Number(a < b));
  return Object.fromEntries(entries.map(([key, inner]) => [key, sorted(inner)]));
}
/** What the digest is taken over. */
export const pairText = (original: unknown, translation: unknown): string =>
  JSON.stringify([sorted(original), sorted(translation)]);
export const DIGEST_LENGTH = 32;
export const MARK_LENGTH = 12;

async function sha256(text: string, length: number): Promise<string> {
  const hash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  );
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}

/** For a program that carries both texts. A text or a language that the state does not name is not in force. */
export async function translationInForce(
  state: LegalTranslationState,
  text: string,
  language: string,
  original: unknown,
  translation: unknown
): Promise<boolean> {
  const said = state[text]?.languages[language];
  if (typeof said !== 'string' || said === '') return said === true;
  return said === (await sha256(pairText(original, translation), DIGEST_LENGTH));
}

/** The word of the file alone, for a text that the program does not carry. */
export function statedInForce(
  state: LegalTranslationState,
  text: string,
  language: string
): boolean {
  const said = state[text]?.languages[language];
  return Array.isArray(said) ? said.length === 0 : !!said;
}

export interface StaleTranslations {
  text: string;
  title: string;
  languages: string[];
}
/** The translations that the file calls stale, for the list of the operator. */
export const staleTranslations = (state: LegalTranslationState): StaleTranslations[] =>
  Object.entries(state).flatMap(([text, { title, languages }]) => {
    const stale = Object.keys(languages).filter(
      (language) => !statedInForce(state, text, language)
    );
    return stale.length > 0 ? [{ text, title, languages: stale }] : [];
  });

/** Headings, paragraphs, list items and table rows of a restricted HTML text; a list inside an item stands alone. */
export const HTML_BLOCK = /<(h[1-6]|p|li|tr)>([\s\S]*?)(?=<\/\1>|<(?:ul|ol)>)/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
/** The words of a paragraph without its tags, however its source is written. */
export const plainWords = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, name: string) => ENTITIES[name] ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** The paragraphs of a text put in by hand whose translation the register calls stale, as their words. */
export async function staleParagraphs(
  state: LegalTranslationState,
  text: string,
  language: string,
  html: string
): Promise<string[]> {
  const marks = state[text]?.languages[language];
  if (!Array.isArray(marks) || marks.length === 0) return [];
  const words = [...html.matchAll(HTML_BLOCK)].map((block) => plainWords(block[2] ?? ''));
  const found = await Promise.all(words.map((word) => sha256(word, MARK_LENGTH)));
  return words.filter((_, i) => marks.includes(found[i]));
}
