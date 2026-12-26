/**
 * The settings of the portal the chat may PROPOSE to change: a fixed list, each with the values it can take. The model
 * writes one address, `/account/change/<setting>/<value>`; the page draws a card with the old and the new value for an
 * address that this list knows, and for no other. Nothing changes before the person clicks, and the page makes the change
 * itself, as the signed-in person, the way its own settings page does (operator ruling of 2026-12-26).
 *
 * Two kinds stand here. The person's own harmless settings, changed with a click and undone with another. And settings of
 * the organization that can only get STRICTER this way (`tightens`), each time with a passkey: the values are such that
 * none of them loosens, and the page compares with what stands before it offers one. Loosening, money, members, roles, the
 * vault and every password stay out: for those the chat opens the place (./portal-places.ts).
 */
import { SUPPORTED_LANGUAGES } from '../i18n/types.js';

export interface PortalChange {
  id: string;
  /** What it is, in English, for the model. */
  name: string;
  /** What people call it, in English: the search is asked in English words. */
  words: string;
  values: readonly string[];
  /** The setting of policy/security-levels.ts that it makes stricter; absent for the person's own. */
  tightens?: string;
}

export const PORTAL_CHANGES = [
  {
    id: 'language',
    name: 'language of the portal',
    words:
      'set change switch the portal language to English German Turkish French Spanish, translate the portal',
    values: SUPPORTED_LANGUAGES,
  },
  {
    id: 'look',
    name: 'look of the portal',
    words: 'dark mode, light mode, theme, look of the portal, too bright',
    values: ['light', 'dark', 'system'],
  },
  {
    id: 'popups',
    name: 'pop-up notices in the portal',
    words:
      'popups pop-up notices in the portal, turn switch pop-ups on off, stop the messages in the corner',
    values: ['on', 'off'],
  },
  {
    id: 'require-two-factor',
    name: 'two-factor rule for everybody',
    words:
      'require turn on two-factor authentication 2fa for everybody everyone all members of the organization company',
    values: ['on'],
    tightens: 'identity.twoFactorRequired',
  },
  {
    id: 'idle-limit',
    name: 'idle time after which everybody is signed out, in minutes',
    words:
      'shorten session time idle limit for everybody everyone all members, sign out sooner after minutes hour',
    values: ['15', '30', '60', '120', '240', '480'],
    tightens: 'session.idleMinutes',
  },
] as const satisfies readonly PortalChange[];

export type PortalChangeId = (typeof PORTAL_CHANGES)[number]['id'];

const PREFIX = '/account/change/';

/** The change an address proposes, or undefined for a setting or a value that is not on the list. */
export function portalChangeOf(path: string): { id: PortalChangeId; value: string } | undefined {
  if (!path.startsWith(PREFIX)) return undefined;
  const [id, value, ...more] = path.slice(PREFIX.length).split('/');
  const change = PORTAL_CHANGES.find((entry) => entry.id === id);
  if (!change || value === undefined || more.length > 0) return undefined;
  const values: readonly string[] = change.values;
  // A language code may be written in small letters alone.
  const known = values.find((entry) => entry.toLowerCase() === value.toLowerCase());
  return known === undefined ? undefined : { id: change.id, value: known };
}

/** How the model writes a change of this setting, and the values it can choose from. */
export function changeForm({ id, name, values }: PortalChange): string {
  const shown = id === 'language' ? 'a code such as de, tr, fr or zh' : values.join(' or ');
  return `[Change the ${name}](${PREFIX}${id}/<value>), where <value> is ${shown}`;
}
