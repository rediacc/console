/**
 * The consent window (components/ConsentBanner.astro) and everything that depends on it: none of the tools
 * in config/consent-tools.json loads before a yes, only the allowed categories run, and a withdrawal removes what they stored.
 *
 * The tag manager is Cloudflare Zaraz, loaded by hand (its "Auto-inject script" is off) with its own page view off,
 * so its tools hear of a page only through `track('Pageview')` below, after the visitor's choice was handed over.
 * A dashboard without consent management, or with purposes of other names, therefore runs nothing.
 *
 * What the window does is in consent-window.ts, fetched only when it has to be shown.
 */
import {
  type Categories,
  CONSENT_COOKIE,
  CONSENT_DAYS,
  CONSENT_PATH,
  consentCookie,
  decide,
  isToolCookie,
  isToolFreeAddress,
  parseAnswer,
  refusalSignal,
} from '../utils/consent';
import { partnerCodeFromSearch } from '../utils/partner-ref';
import type { ConsentWindow } from './consent-window';

const TAG_MANAGER = '/cdn-cgi/zaraz/i.js';
/** Dispatched on `document` by the page that sent a quote request. */
export const QUOTE_EVENT = 'rediacc:quote-request';

interface ZarazConsent {
  APIReady?: boolean;
  purposes?: Record<string, { name?: unknown }>;
  set: (choice: Record<string, boolean>) => void;
  setAll: (value: boolean) => void;
}
interface Zaraz {
  consent?: ZarazConsent;
  set: (key: string, value: unknown, options?: { scope: 'page' }) => void;
  track: (event: string) => void;
}
const zaraz = () => (window as unknown as { zaraz?: Zaraz }).zaraz;

const anyOf = (c: Categories) => c.statistics || c.advertising;

function cookies(): Map<string, string> {
  return new Map(
    document.cookie
      .split(';')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => {
        const at = pair.indexOf('=');
        return [pair.slice(0, at), pair.slice(at + 1)] as const;
      })
  );
}

const secure = location.protocol === 'https:' ? '; Secure' : '';

function removeCookie(name: string): void {
  const parent = location.hostname.replace(/^www\./, '');
  for (const domain of ['', `; Domain=${location.hostname}`, `; Domain=${parent}`]) {
    document.cookie = `${name}=; Path=/${domain}; Max-Age=0; SameSite=Lax${secure}`;
  }
}

function clearStorage(area: () => Storage): void {
  try {
    const store = area();
    const ofTools = Object.keys(store).filter((key) => /^_?zaraz|^cfzs?_/i.test(key));
    for (const key of ofTools) store.removeItem(key);
  } catch {
    // Storage can be blocked; then the tools could not use it either.
  }
}

/** Remove what the tools stored and a script can reach; the Worker removes the rest. */
function removeToolEntries(): void {
  for (const name of [...cookies().keys()].filter(isToolCookie)) removeCookie(name);
  clearStorage(() => localStorage);
  clearStorage(() => sessionStorage);
}

/** The Worker's half. A failure changes nothing: the page has already set and removed what it can. */
async function tellWorker(init: RequestInit): Promise<void> {
  try {
    await fetch(CONSENT_PATH, { ...init, keepalive: true, signal: AbortSignal.timeout(3000) });
  } catch {
    // Offline, or a host without the Worker.
  }
}

/** Zaraz names a purpose with one string, or with one per language. */
function namesOf(name: unknown): string[] {
  const values = typeof name === 'object' && name !== null ? Object.values(name) : [name];
  return values.filter((v) => typeof v === 'string').map((v) => v.trim().toLowerCase());
}

function handOver(choice: Categories): void {
  const manager = zaraz();
  const consent = manager?.consent;
  if (!manager || !consent) return;
  const grants: Record<string, boolean> = {};
  for (const [id, purpose] of Object.entries(consent.purposes ?? {})) {
    const names = namesOf(purpose.name);
    grants[id] =
      (choice.statistics && names.includes('statistics')) ||
      (choice.advertising && names.includes('advertising'));
  }
  if (!Object.values(grants).some(Boolean)) return;
  consent.set(grants);
  // Google Consent Mode v2, for this page only: nothing of it is stored on the device.
  const google = (statistics: boolean, advertising: boolean) => ({
    analytics_storage: statistics ? 'granted' : 'denied',
    ad_storage: advertising ? 'granted' : 'denied',
    ad_user_data: advertising ? 'granted' : 'denied',
    ad_personalization: advertising ? 'granted' : 'denied',
  });
  manager.set('google_consent_default', google(false, false), { scope: 'page' });
  manager.set('google_consent_update', google(choice.statistics, choice.advertising), {
    scope: 'page',
  });
  manager.track('Pageview');
  reportEvents(manager);
}

/** The three events, each a bare name: no form field, no address and no code goes with them. */
function reportEvents(manager: Zaraz): void {
  if (partnerCodeFromSearch(location.search)) manager.track('partner_link');
  document.addEventListener(QUOTE_EVENT, () => manager.track('quote_request'));
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest?.<HTMLElement>('a[href^="/account/"]');
      if (!link || /(?:login|dashboard)$/.test(link.dataset.trackLabel ?? '')) return;
      manager.track('signup_click');
    },
    true
  );
}

let running = false;

function loadTagManager(choice: Categories): void {
  const hand = () => handOver(choice);
  const script = document.createElement('script');
  script.src = TAG_MANAGER;
  script.referrerPolicy = 'origin';
  script.onload = () => {
    if (zaraz()?.consent?.APIReady) hand();
    else document.addEventListener('zarazConsentAPIReady', hand, { once: true });
  };
  document.head.append(script);
}

/** After the page has loaded, so a tool never competes with the page itself. */
function start(choice: Categories): void {
  running = true;
  if (document.readyState === 'complete') loadTagManager(choice);
  else window.addEventListener('load', () => loadTagManager(choice), { once: true });
}

/** Keep the answer. `true` when a tool may have run before, so the page has to be loaded afresh. */
async function keep(value: string, choice: Categories, hadConsent: boolean): Promise<boolean> {
  document.cookie = `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${CONSENT_DAYS * 86_400}; SameSite=Lax${secure}`;
  const clean = choice.statistics && choice.advertising ? () => undefined : removeToolEntries;
  const mayHaveRun = running || hadConsent;
  if (mayHaveRun) zaraz()?.consent?.setAll(false);
  clean();
  await tellWorker({ method: 'POST', body: value });
  clean();
  return mayHaveRun;
}

/** An old yes that ran out or was taken back by the browser's signal leaves nothing behind. */
function forgetPast(stored: string | null): void {
  const past = parseAnswer(stored);
  const leftovers = [...cookies().keys()].some(isToolCookie);
  if (!leftovers && !(past && anyOf(past))) return;
  removeToolEntries();
  removeCookie(CONSENT_COOKIE);
  void tellWorker({ method: 'DELETE' });
}

function setUp(root: HTMLElement): void {
  const { tools = '', lang = 'en' } = root.dataset;
  const version = Number(root.dataset.version);
  const signal = refusalSignal(navigator);
  const toolFree = isToolFreeAddress(new URL(location.href));
  const stored = cookies().get(CONSENT_COOKIE) ?? null;
  let current = decide({ value: stored, version, tools, signal, now: new Date() });
  const run = (choice: Categories) => {
    if (anyOf(choice) && !toolFree) start(choice);
  };
  const answer = async (choice: Categories) => {
    const hadConsent = anyOf(current);
    current = { ask: false, ...choice };
    const value = consentCookie({ version, tools, lang, ...choice, signal, now: new Date() });
    // A fresh page is the only way to end what a tool already runs.
    if (await keep(value, choice, hadConsent)) location.reload();
    else run(choice);
  };

  let loading: Promise<ConsentWindow> | undefined;
  const load = () =>
    (loading ??= import('./consent-window').then(({ consentWindow }) =>
      consentWindow(root, { current: () => current, answer, signal })
    ));
  /** Without its file there is no window and so no yes, and the next press asks for it again. */
  const forget = () => {
    loading = undefined;
  };
  const open = (from: HTMLElement | null) => load().then((dialog) => dialog.open(from), forget);
  document.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.<HTMLElement>('[data-consent-open]');
    if (link) void open(link);
  });
  // The pointer or the focus on a button that opens it: the window is there before the press.
  const reach = () => void load().catch(forget);
  for (const button of document.querySelectorAll('[data-consent-open]')) {
    button.addEventListener('pointerenter', reach);
    button.addEventListener('focus', reach);
  }
  document.documentElement.dataset.consentReady = '';

  if (!anyOf(current)) forgetPast(stored);
  run(current);
  if (current.ask && !toolFree) void open(null);
}

const root = document.getElementById('consent');
// The same pages are served on portal and preview hosts and in frames, where no tool runs and nothing is asked.
if (root && location.hostname === root.dataset.host && window.top === window) setUp(root);
