/**
 * The visitor's answer to the consent window: its form in the cookie, how long it counts, and where tools never run.
 * No import, so the page script and the www Worker (workers/www/src/consent.ts) share it.
 *
 * The cookie is the record of the answer: `<text version>-<tools asked about>.<day>.<language>.s<0|1>a<0|1>.g<0|1>`
 * (statistics, advertising, browser signal at that moment). It holds no identifier and no time of day, which together
 * with the rest could single a visitor out.
 */

export const CONSENT_COOKIE = 'rediacc_consent';
export const CONSENT_DAYS = 180;
export const CONSENT_PATH = '/api/consent';

export interface Categories {
  statistics: boolean;
  advertising: boolean;
}

export interface Answer extends Categories {
  version: number;
  tools: string;
  day: Date;
  /** The browser sent a refusal signal when the visitor answered. */
  signal: boolean;
}

/** The form of the cookie; the language question reads it too, before the first paint (utils/language-question.ts). */
export const ANSWER_FORM =
  /^(\d{1,4})-([a-z]{1,26})\.(\d{4})(\d\d)(\d\d)\.[a-z]{2}(?:-[A-Z][a-z]{3})?\.s([01])a([01])\.g([01])$/;
const DAY_MS = 86_400_000;

export function consentCookie(input: {
  /** Version of the question (config/consent-tools.json). */
  version: number;
  tools: string;
  lang: string;
  statistics: boolean;
  advertising: boolean;
  signal: boolean;
  now: Date;
}): string {
  const day = input.now.toISOString().slice(0, 10).replaceAll('-', '');
  const bit = (value: boolean) => (value ? 1 : 0);
  return `${input.version}-${input.tools}.${day}.${input.lang}.s${bit(input.statistics)}a${bit(input.advertising)}.g${bit(input.signal)}`;
}

export function parseAnswer(value: string | null): Answer | null {
  const m = ANSWER_FORM.exec(value ?? '');
  if (!m) return null;
  const day = new Date(`${m[3]}-${m[4]}-${m[5]}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return null;
  return {
    version: Number(m[1]),
    tools: m[2],
    day,
    statistics: m[6] === '1',
    advertising: m[7] === '1',
    signal: m[8] === '1',
  };
}

export interface Decision extends Categories {
  /** Show the window. */
  ask: boolean;
}

/** What this page may run, and whether it has to ask. */
export function decide(input: {
  value: string | null;
  version: number;
  /** The tools of this build. */
  tools: string;
  signal: boolean;
  now: Date;
}): Decision {
  const refused = { ask: false, statistics: false, advertising: false };
  const answer = parseAnswer(input.value);
  const counts =
    answer !== null &&
    answer.version === input.version &&
    input.now.getTime() - answer.day.getTime() < CONSENT_DAYS * DAY_MS &&
    [...input.tools].every((code) => answer.tools.includes(code));
  if (!counts) return input.signal ? refused : { ...refused, ask: true };
  // A signal switched on after the yes takes it back; a yes given while it was on is the visitor's own later word.
  if (input.signal && !answer.signal) return refused;
  return { ask: false, statistics: answer.statistics, advertising: answer.advertising };
}

/** Global Privacy Control or Do Not Track. */
export function refusalSignal(nav: {
  globalPrivacyControl?: boolean;
  doNotTrack?: string | null;
}): boolean {
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1';
}

/** Pages on which no tool runs and the window does not open by itself, after the language prefix. */
const TOOL_FREE_PAGES = new Set([
  'account',
  'terms-of-service',
  'privacy-policy',
  'cookie-policy',
  'telemetry-policy',
  'acceptable-use-policy',
  'data-processing-agreement',
  'service-level-agreement',
  'enterprise-license',
  'refund-policy',
  'legal-information',
  // Forms with which somebody ends a contract.
  'cancel-contract',
  'withdraw-contract',
  'cancel-contract',
  'withdraw-contract',
  // Says whether somebody confirmed or ended a subscription.
  'newsletter',
]);

/** Parameters that carry personal data or a secret: a tool would send the whole address to its provider. */
export const PRIVATE_PARAMETER = /(?:^|[?&#])(?:token|email|code|key|session|state)=/i;

export function isToolFreeAddress(url: URL): boolean {
  const segments = url.pathname.split('/').filter(Boolean);
  if (/^[a-z]{2}(?:-[A-Z][a-z]{3})?$/.test(segments[0] ?? '')) segments.shift();
  if (TOOL_FREE_PAGES.has(segments[0] ?? '')) return true;
  // The CLI reference opens pages inside a frame.
  if (url.searchParams.get('embed') === 'cli-ref') return true;
  return PRIVATE_PARAMETER.test(url.search) || PRIVATE_PARAMETER.test(url.hash);
}

/** The cookies of the tag manager and the tools on our own domain. */
const TOOL_COOKIE =
  /^(?:cfzs?_.*|cf_consent|zaraz-consent|_gcl_.*|_ga|_ga_.*|_gid|_fbp|_fbc|li_fat_id)$/;

export function isToolCookie(name: string): boolean {
  return TOOL_COOKIE.test(name);
}
