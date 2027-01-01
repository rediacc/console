/**
 * Named targets (GR4 of PLAN-sma-guardrails, Design 4): a caution, destructive or grand call runs
 * only on a target the user named in this conversation or a call of this turn created. Otherwise,
 * and when the user's words match several resources, the call does not run: the executor itself
 * builds a question card listing the candidates from the config (`GuardStop.candidates`), which the
 * pipeline hands to the chat host to stream after the refusal, and the model writes none of it. The
 * card's answer is a user-authored answer, so the target picked on it counts as named.
 *
 *   - Named means a whole reference token (`name`, `name:tag`, `name@machine`) compared after the
 *     ref parser's normalisation, never a substring: "database" does not name the repo `db`. A bare
 *     `shop` names the family's grand, as the ref grammar says; a fork is named only by its `:tag`.
 *   - Only user-authored words count: the texts the user typed or pasted and the answers chosen on
 *     question cards (`AiConversationFacts`, which the chat host fills from what it heard, never from
 *     the model or from tool output).
 *   - For a backup, which changes nothing in what it reads, a named machine names every repository on it
 *     (operator ruling of 2026-12-24): "back up all repos on prod-1" asked once for each. The words around
 *     the name are not read, so it works in every language; the approval card comes as before.
 *   - A name no config holds needs no naming when the command creates a repo (`createsGrand`, such as
 *     `backup restore --as <new>`): nobody could have named it. Any other command on such a name still
 *     does, since `backup repair` and its like reach the backups of a repo the config lost.
 *   - The same holds for a command that makes a machine, a cluster or a datastore (`MAKES_RESOURCE`): which existing one is
 *     meant is no question for a new one. A name that the config holds is asked for as always.
 *   - A form that the user sent says what they mean: a target they typed or changed there is named like an answer on a
 *     card, and one that the assistant had filled in is named for the commands of that form alone. The host tells it from
 *     the submit it received (`AiConversationFacts.submittedFor`), never from the model.
 *   - A ref a dispatched call of this turn created (the turn ledger, ledger.ts) counts as named, so
 *     work on a fork the conversation made draws no question.
 *
 * The hosted MCP route has no user turns (a null `turnId`): the calling agent is the principal, and
 * the guard does not apply there (Design 2). Reads and `safe` calls (a fork, which only reads the
 * repo it names) pass.
 */

import { type AiQuestion, AiQuestionsSchema } from '@rediacc/shared/ai/question';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { grandTagsOf, resolveRepoKey } from '../../config/config-resources-resolve.js';
import { flattenRepositories } from '../../config/flat-repositories.js';
import { deleteWithCopiesStop } from './delete-with-copies.js';
import { MAKES_RESOURCE, normalisedRef, turnLedgerOf } from './ledger.js';
import type { GuardCall, GuardModule, GuardStop } from './pipeline.js';
import { wordsOf } from './said-words.js';

/** The code of a call whose target the user has not named; nothing ran. */
export const AI_TARGET_NOT_NAMED = 'AI_TARGET_NOT_NAMED';

/** The code of a call whose target the user's words leave ambiguous; nothing ran. */
export const AI_TARGET_AMBIGUOUS = 'AI_TARGET_AMBIGUOUS';

/** The most candidates one answer lists. */
export const CANDIDATES_MAX = 20;

const byCodeUnit = (a: string, b: string): number => Number(a > b) - Number(a < b);

/** The whole words of a text that can be a reference: letters, digits, `-`, `:`, `@` and `.`. */
function tokensOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9:@._-]+/)
    .map((token) => token.replace(/^[.:@-]+|[.:@-]+$/g, ''))
    .filter((token) => token !== '');
}

/** The repos of the config by their key (`family:tag`), with the display ref of each. */
function reposOf(config: GuardCall['config']) {
  const families = config.resources?.repositories;
  const flat = flattenRepositories(families, undefined);
  const grandTags = grandTagsOf(families);
  const display = (key: string): string => {
    const [family = key, tag] = key.split(':');
    return tag !== undefined && grandTags[family] === tag ? family : key;
  };
  const keyOf = (ref: string): string | undefined => resolveRepoKey(flat, ref, grandTags);
  return { keys: Object.keys(flat), display, keyOf };
}

/** What the user's words name: repo keys (or normalised refs the config lacks) and plain names. */
function namedBy(words: readonly string[], keyOf: (ref: string) => string | undefined) {
  const repos = new Set<string>();
  const names = new Set<string>();
  for (const token of words.flatMap(tokensOf)) {
    let parsed: ReturnType<typeof parseRef>;
    try {
      parsed = parseRef(token);
    } catch {
      continue;
    }
    const ref = parsed.tag === undefined ? parsed.name : `${parsed.name}:${parsed.tag}`;
    repos.add(keyOf(ref) ?? ref);
    names.add(parsed.name);
    if (parsed.place !== undefined) names.add(parsed.place);
  }
  return { repos, names };
}

/** Whether the user's own words or card answers name `name`, a machine or another resource that is no repo. */
export function isNamedIn(facts: GuardCall['facts'], name: string): boolean {
  const words = [...facts.userTexts.map(wordsOf), ...facts.answers];
  return namedBy(words, () => undefined).names.has(name);
}

/** The apps of the config that the user's last message names and that none of `used` means, as they are shown. */
export function namedButUnused(
  facts: GuardCall['facts'],
  config: GuardCall['config'],
  used: readonly string[]
): string[] {
  const { keys, display, keyOf } = reposOf(config);
  const last = facts.userTexts.slice(-1).map(wordsOf);
  const taken = namedBy(used, keyOf).repos;
  return [...namedBy(last, keyOf).repos]
    .filter((key) => keys.includes(key) && !taken.has(key))
    .map(display);
}

/** The most options one question card offers (the card schema's bound). */
const CARD_OPTIONS_MAX = 4;

/** The longest question text a card carries (the card schema's bound). */
const CARD_QUESTION_MAX = 500;

/** The label of the option that picks none of the candidates. */
const NONE_OF_THESE = 'None of these';

const pluralOf = (kind: string): string =>
  kind.endsWith('y') ? `${kind.slice(0, -1)}ies` : `${kind}s`;

/** The candidates a stop lists: the ones matching a user word, else every one, bounded. */
function shownOf(all: readonly string[], matching: readonly string[]) {
  const pool = matching.length > 0 ? matching : all;
  return { shown: pool.slice(0, CANDIDATES_MAX), more: Math.max(0, pool.length - CANDIDATES_MAX) };
}

function candidateList(shown: readonly string[], more: number): string {
  if (shown.length === 0) return 'This config holds none.';
  return `The candidates in this config: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

/**
 * The question card of a stop: which resource is meant, the whole bounded list of candidates in the
 * question, and as options the resource the call was on when it is a candidate, then the others in
 * order, and always a way to pick none. A card that left out the resource it asks about would send a
 * quick click to another one. Null when the card would not pass the card schema.
 */
function questionsOf(
  stop: { target: string; kind: string; pathKey: string; ambiguous: boolean; loses: boolean },
  /** Every candidate, the ones past the list's bound included, so the resource asked about is never lost. */
  pool: readonly string[],
  shown: readonly string[],
  more: number
): AiQuestion[] | null {
  const { target, kind, pathKey, ambiguous } = stop;
  const asked = `The assistant asked to run "rdc ${pathKey}" on ${target}`;
  const why = ambiguous
    ? `${asked}, and the words so far match several ${pluralOf(kind)}.`
    : `${asked}, and it is not clear that this one is meant.`;
  const listed = candidateList(shown, more).replace('The candidates in this config', 'Candidates');
  const question = `${why} Which ${kind} is meant? ${listed}`.slice(0, CARD_QUESTION_MAX);
  const ordered = pool.includes(target) ? [target, ...pool.filter((n) => n !== target)] : pool;
  const first = ordered.slice(0, CARD_OPTIONS_MAX - 1);
  // Before a loss an original is never the first button: a fork shows its tag, an original does not.
  const isCopy = (name: string) => name.includes(':');
  const safe =
    stop.loses && kind === 'repository'
      ? [...first.filter(isCopy), ...first.filter((name) => !isCopy(name))]
      : first;
  const labels = [...safe, NONE_OF_THESE];
  const questions = [
    {
      header: `Which ${kind}`,
      question,
      options: labels.map((label) => ({ label })),
    },
  ];
  return AiQuestionsSchema.safeParse(questions).success ? questions : null;
}

function stopFor(
  call: GuardCall,
  target: string,
  kind: string,
  all: readonly string[],
  matching: readonly string[]
): GuardStop {
  const ambiguous = matching.length > 1;
  const why = ambiguous
    ? `The user's words match several ${pluralOf(kind)} and do not name ${target}`
    : `The user has not named the ${kind} ${target} in this conversation`;
  const { shown, more } = shownOf(all, matching);
  const questions = questionsOf(
    {
      target,
      kind,
      pathKey: call.command.pathKey,
      ambiguous,
      loses: call.entry.severity === 'destructive',
    },
    matching.length > 0 ? matching : all,
    shown,
    more
  );
  const asks =
    questions && call.facts.questions
      ? `The executor asked the user on a question card which ${kind} is meant: end the turn and wait for the answer.`
      : `Ask the user which ${kind} they mean.`;
  return {
    verdict: 'refused',
    code: ambiguous ? AI_TARGET_AMBIGUOUS : AI_TARGET_NOT_NAMED,
    reason: `${why}, so the call did not run. ${asks} ${candidateList(shown, more)}`,
    ...(questions ? { candidates: { names: shown, questions } } : {}),
  };
}

/** The commands that only read the repositories they name, so the machine's name is enough for them. */
const BACKUPS: ReadonlySet<string> = new Set(['backup run', 'backup snapshot']);

/** The machine the config places a repository on. */
function homeOf(config: GuardCall['config'], key: string): string | undefined {
  const record = flattenRepositories(config.resources?.repositories, undefined)[key];
  if (!record) return undefined;
  const { datastores = {} } = config.resources ?? {};
  return machineOfPlacement(record.placement, datastores).machine ?? undefined;
}

/** Whether a backup of a repository is covered by the name of the machine it is on. */
function isNamedForBackup(call: GuardCall, key: string, names: ReadonlySet<string>): boolean {
  const home = BACKUPS.has(call.entry.pathKey) ? homeOf(call.config, key) : undefined;
  return home !== undefined && names.has(home);
}

function repoStop(call: GuardCall, name: string, words: readonly string[]): GuardStop | null {
  const { keys, display, keyOf } = reposOf(call.config);
  const known = keyOf(name);
  if (known === undefined && call.entry.createsGrand) return null;
  const key = known ?? normalisedRef(name) ?? name;
  const named = namedBy(words, keyOf);
  if (named.repos.has(key) || isNamedForBackup(call, key, named.names)) return null;
  const created = turnLedgerOf(call)?.created ?? new Set<string>();
  for (const ref of created) if ((keyOf(ref) ?? ref) === key) return null;
  const matching = keys
    .filter((k) => named.names.has(k.split(':')[0] ?? k))
    .map(display)
    .sort(byCodeUnit);
  return stopFor(call, display(key), 'repository', keys.map(display).sort(byCodeUnit), matching);
}

/** The machine or the cluster/datastore subject a call changes when it names no repo. */
function otherTargetOf(call: GuardCall): { name: string; kind: string; all: string[] } | null {
  const { target, entry, config } = call;
  if (target.subject !== undefined) {
    const all = [
      ...Object.keys(config.resources?.clusters ?? {}),
      ...Object.keys(config.resources?.datastores ?? {}),
    ].sort(byCodeUnit);
    return {
      name: target.subject,
      kind: entry.domain === 'cluster' ? 'cluster' : 'datastore',
      all,
    };
  }
  const machine =
    target.machine ?? (entry.domain === 'machine' ? call.command.positionals.name : undefined);
  if (typeof machine !== 'string' || machine === '') return null;
  return {
    name: machine,
    kind: 'machine',
    all: Object.keys(config.resources?.machines ?? {}).sort(byCodeUnit),
  };
}

function provenanceCheck(call: GuardCall): GuardStop | null {
  const { facts } = call;
  if (facts.turnId === null || call.risk === 'safe') return null;
  const words = [
    ...facts.userTexts.map(wordsOf),
    ...facts.answers,
    ...(facts.submittedFor?.(call.toolCallId) ?? []),
  ];
  const repo = call.target.repo?.name;
  if (repo !== undefined) return repoStop(call, repo, words);
  const other = otherTargetOf(call);
  if (other === null) return null;
  if (MAKES_RESOURCE.has(call.entry.pathKey) && !other.all.includes(other.name)) return null;
  const named = namedBy(words, () => undefined);
  if (named.names.has(other.name)) return null;
  const created = turnLedgerOf(call)?.created ?? new Set<string>();
  if (created.has(other.name)) return null;
  return stopFor(call, other.name, other.kind, other.all, []);
}

/** The `named-targets` slot (Design 1): chat only, before policy. */
export const provenanceGuard: GuardModule = {
  slot: 'named-targets',
  // A named original still has its copies to answer for before it is deleted.
  check: (call) => provenanceCheck(call) ?? deleteWithCopiesStop(call),
};
