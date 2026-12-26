import { AI_ASK_FORM_TOOL } from '@rediacc/shared/ai/form';
import type { PortalPlace } from '@rediacc/shared/ai/portal-places';
import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { docName, type Found, type SearchKind } from '@rediacc/shared/mcp/knowledge/search';
import { permitRows } from '../../../config/command-reversibility.js';

/** The most characters one search answer takes in the model's context, by kind (about four to a token). */
export const ANSWER_MAX_CHARS: Record<SearchKind, number> = {
  any: 2000,
  commands: 1600,
  docs: 3800,
};

/** The longest docs excerpt of a mixed answer; a docs search shows a chunk whole. */
const EXCERPT_MAX_CHARS = 420;
const PURPOSE_MAX_CHARS = 160;
const ALSO_MAX_CHARS = 90;

export const NO_MATCH = 'No match. Search takes a few English words.';
const SECRET_NOTE =
  'Takes a secret. The person types it in the terminal: leave its <placeholder> in the line and never ask for it here.';
const WEAK_MATCH = 'Weak match: check that a hit really fits before using it.';

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

type Shown = Record<string, string>;

/** The commands without a tool that an ask_form card may carry (form-tool.ts). */
const FORM_COMMANDS: ReadonlySet<string> = new Set(permitRows());

/** A command as the model reads it: `run` it with its tool, put it on a `form`, or give the person its `line`.
 * `tool` is always there: without it the model looks for a tool named like the command. */
function commandShown({ path, purpose, signature, run }: Found['commands'][number]): Shown {
  const form = `rdc ${path} ${signature}`.trim();
  const cmd = clip(form, PURPOSE_MAX_CHARS);
  const does = clip(purpose, PURPOSE_MAX_CHARS);
  if (run.kind === 'tool') return { cmd, does, how: 'run', tool: run.tool };
  if (run.kind !== 'handoff') return { cmd, does, how: 'terminal', tool: 'none' };
  if (FORM_COMMANDS.has(path))
    return { cmd, does, how: 'form', tool: AI_ASK_FORM_TOOL, pathKey: path };
  // The whole form is said once: an example that is only that form adds nothing to it.
  const note: Shown = run.secret ? { note: SECRET_NOTE } : {};
  return form === run.line
    ? { does, how: 'handoff', tool: 'none', line: run.line, ...note }
    : { cmd, does, how: 'handoff', tool: 'none', line: run.line, ...note };
}

/** How the chat points at a page of the portal; the page draws the link as a button. */
const PLACE_NOTE =
  'portal: pages of the web portal. To point at one, copy its link into your answer as it is.';

/** The parts of an answer, each in order of use. */
interface Parts {
  commands: Shown[];
  also: string[];
  docs: Shown[];
  portal: string[];
  note?: string;
}

function written({ commands, also, docs, portal, note }: Parts): string {
  return JSON.stringify({
    ...(portal.length > 0 ? { portal } : {}),
    ...(commands.length > 0 ? { commands } : {}),
    ...(also.length > 0 ? { also } : {}),
    ...(docs.length > 0 ? { docs } : {}),
    ...(note ? { note } : {}),
  });
}

/** Drops the least useful part: a further command, then the last page, then the last command; never the best hit. */
function dropLast({ commands, also, docs }: Parts): boolean {
  if (also.length > 0) return also.pop() !== undefined;
  if (docs.length > (commands.length > 0 ? 0 : 1)) return docs.pop() !== undefined;
  return commands.length > 1 && commands.pop() !== undefined;
}

function noteOf(weak: boolean, hasPlaces: boolean): { note?: string } {
  if (hasPlaces) return { note: PLACE_NOTE };
  return weak ? { note: WEAK_MATCH } : {};
}

/** What `search` answers the model, as one JSON text within the cap of its kind. */
export function searchAnswer(
  found: Found,
  kind: SearchKind,
  places: readonly PortalPlace[] = []
): string {
  if (found.commands.length + found.docs.length + places.length === 0)
    return JSON.stringify({ note: NO_MATCH });
  const parts: Parts = {
    commands: found.commands.map(commandShown),
    also: found.also.map((c) => clip(`${c.path}: ${c.purpose}`, ALSO_MAX_CHARS)),
    docs: found.docs.map((d) => ({
      title: docName(d),
      url: `${WK_SITE_ORIGIN}${d.url}`,
      text: kind === 'docs' ? d.text : clip(d.text, EXCERPT_MAX_CHARS),
    })),
    portal: places.map(({ name, path }) => `[${name}](${path})`),
    ...noteOf(found.weak && places.length === 0, places.length > 0),
  };
  while (written(parts).length > ANSWER_MAX_CHARS[kind] && dropLast(parts));
  return written(parts);
}
