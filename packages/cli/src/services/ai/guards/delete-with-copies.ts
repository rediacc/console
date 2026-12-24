/**
 * The stop of a delete that takes an original and its copies with it. The command
 * refuses only the bare name of an original with copies, as ambiguous, and deletes it by its full name. A small
 * model worked down through the copies and then the original; in every recorded run nobody had asked for
 * that. So the attempt is stopped before it runs, and in that family nothing more is deleted until the person
 * writes again. A click on a card is no new word: the card may be the model's own idea. No word of the person
 * is read, so it works in every language.
 *
 * A host without a conversation has no next words to wait for, so this stop does not hold there. The hosted MCP
 * route is that host: it refuses every loss of an original (mcp-irreversible.ts). A form carries no deletion at
 * all (form-tool.ts).
 */

import { grandTagsOf } from '../../config/config-resources-resolve.js';
import { normalisedRef } from './ledger.js';
import type { GuardCall, GuardStop } from './pipeline.js';
import { talkOf } from './restore-input.js';

/** The code of a delete that would take an original together with its copies; nothing ran. */
export const DELETE_WITH_COPIES = 'DELETE_WITH_COPIES';

/** Per conversation and family: how many texts the person had written when the delete was stopped. */
const asked = new Map<string, number>();

/** The most stops remembered at once; the oldest is dropped first. */
const ASKED_MAX = 2048;

/** Forget every stop (tests). */
export function clearAskedDeletes(): void {
  asked.clear();
}

/** The copies the config holds of a family, as `name:tag`. */
function copiesOf(family: string, config: GuardCall['config']): string[] {
  const families = config.resources?.repositories;
  const tags = Object.keys(families?.[family]?.tags ?? {});
  const original = grandTagsOf(families)[family];
  return tags.filter((tag) => tag !== original).map((tag) => `${family}:${tag}`);
}

function stop(ref: string, family: string, copies: readonly string[]): GuardStop {
  const has = copies.length > 0 ? ` ${family} still has copies: ${copies.join(', ')}.` : '';
  return {
    verdict: 'refused',
    code: DELETE_WITH_COPIES,
    reason: `${ref} was not deleted, and nothing else was.${has} Do not delete the copies to get the original out of the way. If the user asked for copies only, leave the original alone. If they want the original gone together with its copies, name all of them and ask the user to write that they want it; a click on a card is not enough.`,
  };
}

/** The delete a call asks for, and what the conversation remembers of its family; null for any other call. */
function deleteOf(call: GuardCall) {
  if (call.entry.pathKey !== 'repo delete') return null;
  const { repo } = call.target;
  const ref = repo === undefined ? null : normalisedRef(repo.name);
  const talk = talkOf(call);
  if (ref === null || talk === null) return null;
  const family = ref.split(':')[0] ?? ref;
  return {
    ref,
    family,
    key: `${talk}\u0000${family}`,
    isCopy: repo?.state === 'fork',
  };
}

/** Holds every delete in a family that was stopped, until the person writes again (in the `target` slot). */
export function stoppedDeleteHold(call: GuardCall): GuardStop | null {
  const wish = deleteOf(call);
  if (wish === null || asked.get(wish.key) !== call.facts.userTexts.length) return null;
  return stop(wish.ref, wish.family, copiesOf(wish.family, call.config));
}

/**
 * Stops the first delete of an original that has copies. It comes after the check of the name (provenance.ts):
 * when the words match several repositories, the person is asked which one they mean, and that settles it. A
 * person who wrote again after a stop has decided, so the deletes go on to their approval cards.
 */
export function deleteWithCopiesStop(call: GuardCall): GuardStop | null {
  const wish = deleteOf(call);
  if (wish === null || wish.isCopy || asked.has(wish.key)) return null;
  const copies = copiesOf(wish.family, call.config);
  if (copies.length === 0) return null;
  asked.set(wish.key, call.facts.userTexts.length);
  for (const oldest of asked.keys()) {
    if (asked.size <= ASKED_MAX) break;
    asked.delete(oldest);
  }
  return stop(wish.ref, wish.family, copies);
}
