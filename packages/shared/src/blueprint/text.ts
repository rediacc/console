/**
 * Texts of a blueprint with placeholders: `{{password:db}}`, `{{ask:site_title}}`, `{{given:metrics_days}}`, `{{address:host}}` and `{{address:url}}`.
 *
 * A text is split once, when the manifest is read. The composer gets the parts, so a value that is filled in later is never searched for placeholders again.
 */

import { z } from 'zod';

export type TextPart =
  | { kind: 'text'; text: string }
  /** A password made on the machine; `id` names it. */
  | { kind: 'password'; id: string }
  /** What the person answered to the question `id`. */
  | { kind: 'ask'; id: string }
  /** A value the installer works out itself, such as how many days data is kept. */
  | { kind: 'given'; id: string }
  /** The public address of the app; a setting that holds it is left out while there is none. */
  | { kind: 'address'; id: 'host' | 'url' };

export type BlueprintText = TextPart[];

const PLACEHOLDER = /\{\{(?:(password|ask|given):([a-z][a-z0-9_]{0,29})|(address):(host|url))\}\}/;

/** Control characters and the line breaks that YAML or a shell reads as one. */
export const CONTROL_CHARACTERS = /[\p{Cc}\u2028\u2029\ufeff]/u;

function splitText(text: string): BlueprintText {
  const parts: BlueprintText = [];
  let rest = text;
  for (let hit = PLACEHOLDER.exec(rest); hit; hit = PLACEHOLDER.exec(rest)) {
    if (hit.index > 0) parts.push({ kind: 'text', text: rest.slice(0, hit.index) });
    parts.push({ kind: hit[1] ?? hit[3], id: hit[2] ?? hit[4] } as TextPart);
    rest = rest.slice(hit.index + hit[0].length);
  }
  if (rest !== '' || parts.length === 0) parts.push({ kind: 'text', text: rest });
  return parts;
}

const hasUnknownPlaceholder = (parts: BlueprintText): boolean =>
  parts.some((part) => part.kind === 'text' && part.text.includes('{{'));

export const blueprintTextSchema = z
  .string()
  .max(2000, 'A text has at most 2000 characters.')
  .refine(
    (text) => !CONTROL_CHARACTERS.test(text),
    'A text is one line without control characters.'
  )
  .transform(splitText)
  .refine((parts) => !hasUnknownPlaceholder(parts), 'A text holds an unknown placeholder.');
