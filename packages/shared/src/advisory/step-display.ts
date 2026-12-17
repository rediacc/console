/**
 * The display class of a step slot (PLAN-cli-approval-tap AP17, display ruling ASKED:2026-12-17T06:54Z): which
 * values an action request carries readable so the approve page can draw them, and which travel only as a keyed
 * value hash.
 *
 * The default is hashed. A slot is readable when its contract row opts in (`display: 'readable'`), or when it
 * names a bound resource (a machine, a repo, a team) or a closed value (a boolean switch, an enum of `choices`).
 * A file path, a free-form name and every sensitive row stay hashed: a sensitive row is never readable, whatever
 * else it declares. The requester, the account server, the executor and the approve page all read this one
 * predicate, so a readable slot commits the same way on every side.
 */
import type { ContractCommand, ContractOption, ContractPositional } from '../cli-contract/types.js';
import type { SlotReadable } from './step-digest.js';

export type SlotDisplay = 'readable' | 'hashed';

/** Option names that bind a resource the approver must see. */
const RESOURCE_OPTION_NAMES: ReadonlySet<string> = new Set(['machine', 'repo', 'team']);
/** Resource kinds an option may name and still be readable. */
const RESOURCE_KINDS: ReadonlySet<string> = new Set(['machine', 'repo']);
/** Positional kinds that bind a resource the approver must see. */
const RESOURCE_POSITIONAL_KINDS: ReadonlySet<string> = new Set(['repo-ref', 'machine']);

/** The explicit opt-in of a contract row, read structurally (the generated rows may not carry it yet). */
function optsIn(row: { display?: unknown }): boolean {
  return row.display === 'readable';
}

function optionDisplay(option: ContractOption): SlotDisplay {
  if (option.sensitive === true) return 'hashed';
  if (optsIn(option as { display?: unknown })) return 'readable';
  if (!option.valueTaking) return 'readable';
  if (option.choices !== undefined && option.choices.length > 0) return 'readable';
  if (RESOURCE_OPTION_NAMES.has(option.long)) return 'readable';
  const kinds = option.kinds ?? [];
  if (kinds.length > 0 && kinds.every((kind) => RESOURCE_KINDS.has(kind))) return 'readable';
  return 'hashed';
}

function positionalDisplay(positional: ContractPositional): SlotDisplay {
  if (positional.sensitive === true) return 'hashed';
  if (optsIn(positional as { display?: unknown })) return 'readable';
  return RESOURCE_POSITIONAL_KINDS.has(positional.kind) ? 'readable' : 'hashed';
}

/** The display class of one slot of a command; an unknown command or slot is hashed (fail closed). */
export function slotDisplay(
  entry: Pick<ContractCommand, 'options' | 'positionals'> | undefined,
  where: 'params' | 'positionals',
  key: string
): SlotDisplay {
  if (!entry) return 'hashed';
  if (where === 'params') {
    const option = entry.options.find((o) => o.long === key);
    return option ? optionDisplay(option) : 'hashed';
  }
  const positional = entry.positionals.find((p) => p.name === key);
  return positional ? positionalDisplay(positional) : 'hashed';
}

/** The {@link SlotReadable} predicate of a command, for `hashStep` and `keyedStepDigest`. */
export function contractSlotReadable(
  entry: Pick<ContractCommand, 'options' | 'positionals'> | undefined
): SlotReadable {
  return (where, key) => slotDisplay(entry, where, key) === 'readable';
}
