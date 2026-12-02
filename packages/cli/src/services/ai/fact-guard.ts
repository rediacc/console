/**
 * The unverified-facts guard (operator report 2026-11-30): a deterministic check, after a turn,
 * of a reply that states facts about the user's machines or repositories while nothing in the
 * conversation came from a command.
 *
 * The system prompt already says facts come only from tool results. This guard is the part that
 * does not depend on the model obeying it. It fires only when all three hold: the turn called no
 * command, the conversation holds no earlier command result (no run record in the history and no
 * stored result in the ledger), and the reply names resource facts, meaning a count of resources
 * ("17 repositories") or a configured machine or repository name together with a status word
 * anywhere in the reply ("mail is running", and also "mail is the repo. It is running fine"). A
 * conversational answer ("a fork shares its parent's data") names neither, so it passes untouched.
 *
 * Firing does not re-prompt: the reply has already streamed to the page, and a second answer under
 * it would read as two replies. The turn ends with a warning card instead, and the stored reply
 * carries `unverified`, so the notice is still there after a reload.
 */

/** The id of the warning card a guarded reply ends with. */
export const UNVERIFIED_CARD_ID = 'unverified-facts';
export const UNVERIFIED_TITLE = 'Not verified by a command';
export const UNVERIFIED_TEXT =
  'This reply states facts about machines or repositories, but no command in this conversation produced them. Ask the assistant to run the command before relying on them.';

const RESOURCE_NOUN =
  '(?:machines?|servers?|hosts?|repos?|repositories|containers?|datastores?|backups?|snapshots?|forks?|services?|volumes?|clusters?)';

/** A number, at most two words, and a resource noun: "17 repositories", "43 running containers". */
const COUNT = new RegExp(String.raw`\b\d+\s+(?:[A-Za-z-]+\s+){0,2}${RESOURCE_NOUN}\b`, 'i');

const STATUS =
  /\b(?:running|stopped|healthy|unhealthy|up|down|failed|exited|mounted|unmounted|offline|online|degraded)\b/i;

/** Names shorter than this are too likely to be ordinary words. */
const MIN_NAME_LENGTH = 3;

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** Whether `text` names `name` as a whole word. */
function mentions(text: string, name: string): boolean {
  return new RegExp(String.raw`(?:^|[^A-Za-z0-9_-])${escape(name)}(?![A-Za-z0-9_-])`, 'i').test(
    text
  );
}

/**
 * Whether a reply states resource facts: a count of resources, or one of the configured machine or
 * repository `names` together with a status word.
 */
export function statesResourceFacts(text: string, names: readonly string[]): boolean {
  if (COUNT.test(text)) return true;
  if (!STATUS.test(text)) return false;
  return names.some((name) => name.length >= MIN_NAME_LENGTH && mentions(text, name));
}

/** What the guard reads of one turn. */
export interface FactGuardInput {
  /** The reply's final text. */
  text: string;
  /** Whether the turn called any command tool (a UI tool such as plan or present is not one). */
  calledTool: boolean;
  /** Whether the conversation already held a command result before the turn. */
  priorEvidence: boolean;
  /** The configured machine and repository names. */
  names: readonly string[];
}

/** Whether a reply must carry the "not verified by a command" notice. */
export function unverifiedReply(input: FactGuardInput): boolean {
  if (input.calledTool || input.priorEvidence) return false;
  return statesResourceFacts(input.text, input.names);
}
