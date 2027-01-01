/**
 * The result envelope (GR5 of PLAN-sma-guardrails, Design 7, finding I5): a state-changing command
 * that prints nothing under `-o json` (`repo up`, `down`, `delete`, `migrate`, `machine add`,
 * `setup`) used to hand the model an empty result, so a small model read the silence as failure and
 * ran the call again. The envelope is built from what the executor knows (the command, the resolved
 * target, the exit code), never from the model's input, and stands in for the empty output.
 *
 * `recoveryPoint` and `wayBack` stay null until the recovery-point guard (GR12) fills them.
 */

import type { DecisionTarget } from '@rediacc/shared/policy';

/** What one finished command reports when it printed nothing. */
export interface ResultEnvelope {
  /** The command's path, as `rdc <path>`. */
  command: string;
  /** The resolved target: the repo (with its state), the machine, or the datastore or cluster name. */
  target: { repo?: string; repoState?: string; machine?: string; subject?: string };
  outcome: 'ok' | 'warnings' | 'failed';
  exitCode: number;
  errorCode?: string;
  /** The recovery point taken before the call, with its age and `keptUntil`; null until GR12. */
  recoveryPoint: { ref: string; ageSeconds: number; keptUntil: string } | null;
  /** The ready call that takes the change back; null when none is known. */
  wayBack: string | null;
  /** One line a model reads: the command ended and printed nothing, so do not repeat it. */
  note: string;
}

export interface EnvelopeInput {
  /** The contract path key, such as `repo up`. */
  pathKey: string;
  target?: DecisionTarget;
  status: 'ok' | 'warnings' | 'failed';
  exitCode: number;
  errorCode?: string;
}

/** The target fields the envelope names, only the ones the resolution found. */
function targetOf(target: DecisionTarget | undefined): ResultEnvelope['target'] {
  if (!target) return {};
  return {
    ...(target.repo ? { repo: target.repo.name, repoState: target.repo.state } : {}),
    ...(target.machine ? { machine: target.machine } : {}),
    ...(target.subject ? { subject: target.subject } : {}),
  };
}

/** Build the envelope of one finished command. */
export function buildEnvelope(input: EnvelopeInput): ResultEnvelope {
  const ended =
    input.status === 'failed'
      ? `failed with exit code ${input.exitCode}`
      : `ended ${input.status} with exit code ${input.exitCode}`;
  return {
    command: `rdc ${input.pathKey}`,
    target: targetOf(input.target),
    outcome: input.status,
    exitCode: input.exitCode,
    ...(input.errorCode ? { errorCode: input.errorCode } : {}),
    recoveryPoint: null,
    wayBack: null,
    note: `The command ${ended} and printed nothing. Read the outcome here; running it again will not print more.`,
  };
}

/** The text that stands in for an empty output. */
export function envelopeText(envelope: ResultEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}
