/**
 * The settings of the portal the chat may PROPOSE to change: a fixed list, each with the values it can take. The model
 * writes one address, `/account/change/<setting>/<value>`; the page draws a card with the old and the new value for an
 * address that this list knows, and for no other. Nothing changes before the person clicks, and the page makes the change
 * itself, as the signed-in person, the way its own settings page does (operator ruling of 2026-12-26).
 *
 * This first list holds the person's own settings alone. None of them is about safety, money, members or roles: for those
 * the chat opens the place (./portal-places.ts).
 */
import { SUPPORTED_LANGUAGES } from '../i18n/types.js';

export interface PortalChange {
  id: string;
  /** What it is, in English, for the model. */
  name: string;
  /** What people call it, in English: the search is asked in English words. */
  words: string;
  values: readonly string[];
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

/** How the model writes a change of this setting: the values it can choose from, at most eight named. */
export function changeForm({ id, name, values }: PortalChange): string {
  const shown = id === 'language' ? 'a code such as de, tr, fr or zh' : values.join(' or ');
  return `[Change the ${name}](${PREFIX}${id}/<value>), where <value> is ${shown}`;
}
