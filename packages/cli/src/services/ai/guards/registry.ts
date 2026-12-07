/**
 * The guard registry (GR1 of PLAN-sma-security-first): the one shared, ordered file between that
 * plan, PLAN-sma-guardrails and PLAN-sma-secrets. `GUARD_SLOTS` is Design 1's order; each box that
 * builds a guard replaces its slot's pass-through import below with its own module, so later boxes
 * edit disjoint files and this one line.
 *
 * `decide` (policy, the fix hold and a policy confirmation's grant) and `mode-hold` (the chat
 * mode's hold and its grant) are core steps tools.ts implements in their place.
 */

import { mcpIrreversibleGuard } from './mcp-irreversible.js';
import type { GuardModule } from './pipeline.js';
import { classHoldSlot } from './slots/class-hold.js';
import { namedTargetsSlot } from './slots/named-targets.js';
import { offsiteCopySlot } from './slots/offsite-copy.js';
import { placeholderSlot } from './slots/placeholder.js';
import { recoveryPointSlot } from './slots/recovery-point.js';
import { repeatSlot } from './slots/repeat.js';
import { resultEnvelopeSlot } from './slots/result-envelope.js';
import { shellSlot } from './slots/shell.js';
import { stateDigestSlot } from './slots/state-digest.js';
import { turnBudgetSlot } from './slots/turn-budget.js';
import { targetGuard } from './target.js';

/** Design 1's order, after validation and target resolution from the config. */
export const GUARD_SLOTS = [
  /** Fail-closed target resolution (GR3). */
  'target',
  /** Named targets, chat only (GR4). */
  'named-targets',
  /** The repeat guard (GR6). */
  'repeat',
  /** decide(), the fix hold and a policy confirmation's grant (tools.ts). */
  'decide',
  /** The hosted MCP route's refusal of an X-class call on a target that is not a fork, until AP6 (GR2). */
  'mcp-irreversible',
  /** Holds by reversibility class (GR9). */
  'class-hold',
  /** The recovery point of a U call on an original repo (GR12). */
  'recovery-point',
  /** The off-machine copy of an X call that removes a machine (GR26). */
  'offsite-copy',
  /** The shell guard (GR16). */
  'shell',
  /** Secret placeholders (PLAN-sma-secrets SC5). */
  'placeholder',
  /** The turn budget (GR6). */
  'turn-budget',
  /** The chat mode's hold and its grant (tools.ts). */
  'mode-hold',
  /** The state digest at execution (GR25). */
  'state-digest',
  /** The result envelope (GR5), a `shape` on the run's result. */
  'result-envelope',
] as const;

export type GuardSlot = (typeof GUARD_SLOTS)[number];

/** The slots tools.ts implements in place, because they consume grants and read the mode. */
export const CORE_GUARD_SLOTS = ['decide', 'mode-hold'] as const;

export type CoreGuardSlot = (typeof CORE_GUARD_SLOTS)[number];

/**
 * One module per pluggable slot; a pass-through (guards/slots/) until its box lands. The
 * `satisfies` makes a slot without a module, or a module for a core step, a compile error.
 */
export const GUARD_MODULES = Object.freeze({
  target: targetGuard,
  'named-targets': namedTargetsSlot,
  repeat: repeatSlot,
  'mcp-irreversible': mcpIrreversibleGuard,
  'class-hold': classHoldSlot,
  'recovery-point': recoveryPointSlot,
  'offsite-copy': offsiteCopySlot,
  shell: shellSlot,
  placeholder: placeholderSlot,
  'turn-budget': turnBudgetSlot,
  'state-digest': stateDigestSlot,
  'result-envelope': resultEnvelopeSlot,
} satisfies Readonly<Record<Exclude<GuardSlot, CoreGuardSlot>, GuardModule>>);

/** A slot a guard module fills (every slot but the core steps). */
export type PluggableGuardSlot = keyof typeof GUARD_MODULES;
