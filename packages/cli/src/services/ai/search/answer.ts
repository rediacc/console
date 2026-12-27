import { AI_ASK_FORM_TOOL } from '@rediacc/shared/ai/form';
import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import {
  docName,
  type Found,
  type PageText,
  type SearchKind,
} from '@rediacc/shared/mcp/knowledge/search';
import { permitRows } from '../../../config/command-reversibility.js';
import { NO_PORTAL, type PortalHits } from './places.js';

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

/** How the chat points at a page of the portal, and proposes a change of a setting; the page draws both. */
const PLACE_NOTE =
  'portal: pages of the web portal. To point at one, copy its link into your answer as it is.';
const CHANGE_NOTE =
  'change: when the person wants this set, write that link with the value; the page asks them to click. Say that you propose it, not that it is done.';

/** Said beside the texts: a small model follows it there, and forgets the same words of the system prompt. */
const DOCS_NOTE =
  'docs: explain only from these texts and end with the url of the page you used. If they answer it only in part or not, read the best page on (kind page) or search once with other words; only then say that the docs do not say.';

/** Beside the apps, so that the same words need no room in the system prompt. */
const APP_NOTE =
  'app: ready-made apps that can be installed here. If the person wants such an app, or what it does, offer it by its name: call blueprint_show with the name before the colon. Otherwise leave it out.';

/** The parts of an answer, each in order of use. */
interface Parts {
  commands: Shown[];
  also: string[];
  docs: Shown[];
  portal: string[];
  change: string[];
  app: string[];
  note?: string;
}

function written({ commands, also, docs, portal, change, app, note }: Parts): string {
  return JSON.stringify({
    ...(change.length > 0 ? { change } : {}),
    ...(app.length > 0 ? { app } : {}),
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

function noteOf(
  weak: boolean,
  { places, changes }: PortalHits,
  hasApps: boolean,
  hasDocs: boolean
): { note?: string } {
  const notes = [
    ...(changes.length > 0 ? [CHANGE_NOTE] : []),
    ...(hasApps ? [APP_NOTE] : []),
    ...(places.length > 0 ? [PLACE_NOTE] : []),
    ...(hasDocs ? [DOCS_NOTE] : []),
    ...(weak ? [WEAK_MATCH] : []),
  ];
  return notes.length > 0 ? { note: notes.join(' ') } : {};
}

/** What `search` answers the model, as one JSON text within the cap of its kind. */
export function searchAnswer(
  found: Found,
  kind: SearchKind,
  hits: PortalHits = NO_PORTAL,
  apps: string[] = []
): string {
  const listed = [found.commands, found.docs, hits.places, hits.changes, apps];
  if (listed.every(({ length }) => length === 0)) return JSON.stringify({ note: NO_MATCH });
  const parts: Parts = {
    commands: found.commands.map(commandShown),
    also: found.also.map((c) => clip(`${c.path}: ${c.purpose}`, ALSO_MAX_CHARS)),
    docs: found.docs.map((d) => ({
      title: docName(d),
      url: `${WK_SITE_ORIGIN}${d.url}`,
      text: kind === 'docs' ? d.text : clip(d.text, EXCERPT_MAX_CHARS),
    })),
    portal: hits.places,
    change: hits.changes,
    app: apps,
    ...noteOf(found.weak, hits, apps.length > 0, found.docs.length > 0),
  };
  while (written(parts).length > ANSWER_MAX_CHARS[kind] && dropLast(parts));
  return written(parts);
}

export const NO_PAGE = 'No such docs page. Search first, then read the url of a hit.';

/** What `search` answers for a page to read; `next` is the query that reads on. */
export function pageAnswer(page: PageText | undefined): string {
  if (page === undefined) return JSON.stringify({ note: NO_PAGE });
  const { title, url, text, next } = page;
  return JSON.stringify({
    title,
    url: `${WK_SITE_ORIGIN}${url}`,
    text,
    ...(next ? { next } : {}),
    note: DOCS_NOTE,
  });
}
