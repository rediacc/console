/**
 * Suggested next steps of an AI chat reply (operator order 2026-11-30), and the names of the
 * chat's tools as the page shows them.
 *
 * The model offers a next command through its `suggest` UI tool, naming the registry tool and the
 * input it would call it with. The executor checks each one against the CLI contract and streams
 * the valid ones as a `suggest` event: the exact command (`pathKey`, `params`, `positionals`, the
 * same triple an approval binds) and its CLI line. The page renders each as a Run button and an
 * "Open in console" link, and the executor's recorder stores them with the reply so a reopened
 * conversation shows the same actions.
 *
 * The chat's tools are generated one to one from the contract: a command's tool id is its path
 * with underscores (`repo up` -> `repo_up`, the derivation of commands/mcp/tool-factory.ts), and
 * the registry adds the few views below, which a drift test holds to the registry. The helper
 * tools run no command, so the page never shows them as one.
 */

import { z } from 'zod';
import { AI_ASK_FORM_TOOL } from './form.js';
import { AI_ASK_USER_TOOL } from './question.js';

/** The UI tool that shows the intended steps. */
export const AI_PLAN_TOOL = 'plan';
/** The UI tool that shows a structured answer. */
export const AI_PRESENT_TOOL = 'present';
/** The UI tool that offers next commands as actions. */
export const AI_SUGGEST_TOOL = 'suggest';
/** The tool that reads a stored command result by its handle. */
export const AI_RESULT_QUERY_TOOL = 'result_query';

/** The tool that looks up commands and docs by words. */
export const AI_SEARCH_TOOL = 'search';

/** The tools that run no CLI command: never shown to the user as a command. */
export const AI_HELPER_TOOL_NAMES: ReadonlySet<string> = new Set([
  AI_ASK_USER_TOOL,
  AI_ASK_FORM_TOOL,
  AI_PLAN_TOOL,
  AI_PRESENT_TOOL,
  AI_SUGGEST_TOOL,
  AI_RESULT_QUERY_TOOL,
  AI_SEARCH_TOOL,
]);

/** The most next steps one reply offers. */
export const AI_SUGGESTIONS_MAX = 4;

/** The longest button label the model may give a suggestion, in characters. */
export const AI_SUGGESTION_LABEL_MAX = 80;

/** The most arguments one side (options or positionals) of a suggested command names. */
export const AI_SUGGESTION_ARGS_MAX = 32;

/** The longest argument name of a suggested command, in characters. */
const ARG_NAME_MAX = 64;

/**
 * The most UTF-8 bytes one suggestion takes as JSON. Four of them (32 KiB) stay well inside the
 * sealed message limit (`AI_MESSAGE_MAX_BYTES`, 64 KiB less the seal), with the reply's text and
 * runs beside them; each field's own bound alone would let one suggestion exceed it.
 */
export const AI_SUGGESTION_MAX_BYTES = 8 * 1024;

/** One argument value of a suggested command: what a form control or a variadic field holds. */
const SuggestionValueSchema = z.union([
  z.string().max(1000),
  z.number(),
  z.boolean(),
  z.array(z.string().max(1000)).max(50),
]);

/** The arguments of one side of a suggested command: bounded in count and name length. */
const SuggestionArgsSchema = z
  .record(z.string().min(1).max(ARG_NAME_MAX), SuggestionValueSchema)
  .refine((args) => Object.keys(args).length <= AI_SUGGESTION_ARGS_MAX, {
    message: `a suggested command names at most ${AI_SUGGESTION_ARGS_MAX} arguments per side`,
  });

const jsonEncoder = new TextEncoder();

/** One suggested command: the exact command a click asks the assistant to run, and its CLI line. */
export const AiSuggestionSchema = z
  .strictObject({
    pathKey: z.string().min(1).max(256),
    params: SuggestionArgsSchema,
    positionals: SuggestionArgsSchema,
    /** The command in CLI form (`rdc repo up mail:testa`). */
    commandLine: z.string().min(1).max(4000),
    /**
     * A short button label the model wrote (`Start mail:testa`). The page shows the command line
     * beside it, and falls back to the contract's summary when the label names another target.
     */
    label: z.string().min(1).max(AI_SUGGESTION_LABEL_MAX).optional(),
  })
  .refine(
    (suggestion) =>
      jsonEncoder.encode(JSON.stringify(suggestion)).byteLength <= AI_SUGGESTION_MAX_BYTES,
    { message: `a suggestion takes at most ${AI_SUGGESTION_MAX_BYTES} bytes as JSON` }
  );

type AiSuggestion = z.infer<typeof AiSuggestionSchema>;

export type { AiSuggestion };

/** The next steps of one reply. */
export const AiSuggestionsSchema = z.array(AiSuggestionSchema).min(1).max(AI_SUGGESTIONS_MAX);

/** The tool id of a contract command: its path with underscores. */
export function contractToolName(pathKey: string): string {
  return pathKey.replaceAll(' ', '_');
}

/**
 * The registry tools whose id is not their command's path: a fixed section view of
 * `machine status`, and the waiting read of `job status`. A drift test holds this table to the
 * registry (every proxy tool is its command's path or a row here) and to the views' own switches.
 */
export const AI_TOOL_VIEWS: Readonly<
  Record<string, { pathKey: string; switches: Readonly<Record<string, true>> }>
> = {
  machine_containers: { pathKey: 'machine status', switches: { containers: true } },
  machine_services: { pathKey: 'machine status', switches: { services: true } },
  machine_repos: { pathKey: 'machine status', switches: { repositories: true } },
  job_wait: { pathKey: 'job status', switches: {} },
};

/** POSIX-quote a token only when it needs it, so the line stays readable. */
function shellQuote(token: string): string {
  if (/^[A-Za-z0-9._/:@%+=,-]+$/.test(token)) return token;
  return `'${token.replaceAll("'", `'\\''`)}'`;
}

/** The quoted words of one argument value; none for an unset one (false, empty, absent). */
function valueWords(value: unknown): string[] {
  if (value === undefined || value === null || value === '' || value === false) return [];
  if (Array.isArray(value)) return value.map((item) => shellQuote(String(item)));
  return [shellQuote(String(value))];
}

/** The CLI form of a command: the path, the positionals in order, then each option as `--name value`. */
export function cliLineOf(command: {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
}): string {
  const words = ['rdc', command.pathKey];
  for (const value of Object.values(command.positionals)) words.push(...valueWords(value));
  for (const [name, value] of Object.entries(command.params)) {
    if (value === true) words.push(`--${name}`);
    else if (valueWords(value).length > 0) words.push(`--${name}`, ...valueWords(value));
  }
  return words.join(' ');
}

/**
 * The CLI spelling of a tool id (`repo_up` -> `rdc repo up`), from the contract's command paths;
 * undefined for a helper tool and for an id no command or view has.
 */
export function cliSpellingOfTool(name: string, pathKeys: ReadonlySet<string>): string | undefined {
  if (AI_HELPER_TOOL_NAMES.has(name)) return undefined;
  const view = AI_TOOL_VIEWS[name];
  if (view) return cliLineOf({ pathKey: view.pathKey, params: view.switches, positionals: {} });
  const pathKey = name.replaceAll('_', ' ');
  return pathKeys.has(pathKey) ? `rdc ${pathKey}` : undefined;
}

/** A word that may be a tool id: lowercase segments joined by underscores. */
const TOOL_ID = /\b[a-z][a-z0-9-]*(?:_[a-z0-9-]+)+\b/g;

/**
 * A reply with every tool id that slipped into it written in CLI form: inside an inline code span
 * the id becomes the bare spelling, elsewhere a code span of it. Fenced code blocks are left as
 * written. Only an id that is a contract command or a registry view is rewritten.
 */
export function rewriteToolIds(text: string, pathKeys: ReadonlySet<string>): string {
  // Split into fenced blocks (kept), inline code spans and prose, in order.
  const parts = text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/);
  return parts
    .map((part, index) => {
      if (index % 2 === 0) {
        return part.replace(TOOL_ID, (word) => {
          const spelled = cliSpellingOfTool(word, pathKeys);
          return spelled ? `\`${spelled}\`` : word;
        });
      }
      if (part.startsWith('```')) return part;
      return part.replace(TOOL_ID, (word) => cliSpellingOfTool(word, pathKeys) ?? word);
    })
    .join('');
}
