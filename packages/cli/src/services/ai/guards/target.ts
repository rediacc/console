/**
 * The `target` slot of the guard pipeline (GR3 of PLAN-sma-security-first, Design 3 of
 * PLAN-sma-guardrails, finding H1 in the private program record): a state-changing call whose
 * repository, artifact or machine field does not parse and resolve to exactly one config entry is
 * refused here, before `decide()`, so no approval card, grant or run ever carries it. The check
 * itself is config-refs.ts `unresolvedTargetProblem`; reads pass untouched and keep the checks
 * `prepareCall` and `decide` already make.
 */

import { isStateChanging, unresolvedTargetProblem } from '../config-refs.js';
import { cliInContainerStop } from './cli-in-container.js';
import { stoppedDeleteHold } from './delete-with-copies.js';
import type { GuardModule } from './pipeline.js';
import {
  deleteBeforeRestoreStop,
  noteRestoreWish,
  restoreInputStop,
  restoreRan,
} from './restore-input.js';

/** The code of a state-changing call refused because its target does not resolve to one config entry. */
export const TARGET_UNRESOLVED = 'TARGET_UNRESOLVED';

/** Not frozen: the pipeline's tests spy on every slot's `check`, as on the pass-throughs. */
export const targetGuard: GuardModule = {
  slot: 'target',
  check(call) {
    const inContainer = cliInContainerStop(call);
    if (inContainer) return inContainer;
    noteRestoreWish(call);
    if (!isStateChanging(call.entry)) return null;
    // A restore is read whole first: its one refusal says all that has to change.
    const restore =
      deleteBeforeRestoreStop(call) ?? stoppedDeleteHold(call) ?? restoreInputStop(call);
    if (restore) return restore;
    const { params, positionals } = call.command;
    const listed = call.namesHidden !== true;
    const problem = unresolvedTargetProblem(call.entry, params, positionals, call.config, listed);
    if (problem === undefined) return null;
    return { verdict: 'refused', code: TARGET_UNRESOLVED, reason: problem };
  },
  shape(call, result) {
    if (result.status === 'ok') restoreRan(call);
    return result;
  },
};
