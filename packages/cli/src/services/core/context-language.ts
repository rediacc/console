/**
 * The language of the consent texts: the few texts by which a person agrees to something. Every other text of rdc is
 * English. The languages offered are the ones the consent texts are written in.
 */

import { CLI_CONSENT_TEXTS } from '@rediacc/shared/legal';
import { type CommandRequestContext, currentRequestContext } from './request-context.js';

export type ConsentLanguage = keyof typeof CLI_CONSENT_TEXTS;

const ENGLISH: ConsentLanguage = 'en';

/** `de` of `de-AT`, `de_DE.UTF-8` or `de@euro`, when the consent texts are written in it. */
function knownLanguage(value: string | undefined): ConsentLanguage | undefined {
  const base = (value ?? '').split(/[-_.@]/)[0].toLowerCase();
  // hasOwn, not `in`: 'constructor' names no language.
  return Object.hasOwn(CLI_CONSENT_TEXTS, base) ? (base as ConsentLanguage) : undefined;
}

export function normalizeLanguage(lang: string): ConsentLanguage {
  return knownLanguage(lang) ?? ENGLISH;
}

/** The system language in the order POSIX reads it; an empty variable counts as unset. */
export function detectSystemLanguage(env: NodeJS.ProcessEnv = process.env): ConsentLanguage {
  return normalizeLanguage([env.LC_ALL, env.LC_MESSAGES, env.LANG].find(Boolean) ?? '');
}

export function isLanguageSupported(lang: string): boolean {
  return knownLanguage(lang) !== undefined;
}

export function getSupportedLanguages(): string[] {
  return Object.keys(CLI_CONSENT_TEXTS);
}

/**
 * The one order the consent language is chosen in: `--lang`, REDIACC_LANG, the saved setting, the system language.
 * The first one that is given decides; a value the texts are not written in means English and is never an error.
 */
export function chooseConsentLanguage(
  given: { flag?: string; saved?: string },
  env: NodeJS.ProcessEnv = process.env
): ConsentLanguage {
  const chosen = [given.flag, env.REDIACC_LANG, given.saved].find(Boolean);
  return chosen === undefined ? detectSystemLanguage(env) : normalizeLanguage(chosen);
}

let processLanguage: ConsentLanguage | undefined;
const requestLanguages = new WeakMap<CommandRequestContext, ConsentLanguage>();

/**
 * Set the consent language of this run. It also travels as RDC_CONSENT_LANG, the way `--accept-terms` travels as
 * RDC_ACCEPT_TERMS: the licence pre-flight of `repo create` runs in the executor daemon, which sees only the
 * environment it was spawned under, and a client with another RDC_* value reaches a daemon of its own. A command
 * dispatched for one executor request sets the language of that request alone.
 */
export function setConsentLanguage(language: ConsentLanguage): void {
  const request = currentRequestContext();
  if (request) {
    requestLanguages.set(request, language);
    return;
  }
  processLanguage = language;
  process.env.RDC_CONSENT_LANG = language;
}

/** The language a client handed to the daemon it spawned; undefined when there is none. Only the daemon asks. */
export function handedOverConsentLanguage(
  env: NodeJS.ProcessEnv = process.env
): ConsentLanguage | undefined {
  return knownLanguage(env.RDC_CONSENT_LANG);
}

/** The consent language in force: of this request, else of this process. */
export function consentLanguage(): ConsentLanguage {
  const request = currentRequestContext();
  return (request && requestLanguages.get(request)) ?? processLanguage ?? chooseConsentLanguage({});
}

/** Test seam: forget the language of the process and what it hands over. */
export function resetConsentLanguageForTests(): void {
  processLanguage = undefined;
  delete process.env.RDC_CONSENT_LANG;
}
