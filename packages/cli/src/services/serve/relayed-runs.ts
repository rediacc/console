/**
 * The memory of the runs that came with a pass: one sending of a command runs once. A repeat of it (a dropped connection, two
 * sends at the same time) gets what the first one got, from its first line on, and never starts anything.
 *
 * A run is known by its person, organization, digest and request id, and by the pass with its secret. A request id alone is not enough:
 * its sender chooses it, and members read it in the activity list. The entry is made before the approval is redeemed and holds what came of
 * it, a refusal too. It stays as long as the run lasts and for the life of a receipt after that, so that a later repeat
 * finds the approval used up at the account server.
 */

import { createHash } from 'node:crypto';
import type { StreamLine } from '@rediacc/shared/cli-contract/wire';
import { APPROVAL_ATTESTATION_TTL_MS } from '@rediacc/shared/config-crypto';
import type { RelayedRun } from './relayed-pass.js';

/** How much of a run's output is kept for a repeat. Above it only the lines that carry the outcome are. */
const KEPT_CHARS = 4_000_000;

type Refusal = { status: number; body: unknown };

/** The lines of one run, for everybody who follows it. */
export class RunLines {
  private readonly kept: string[] = [];
  private chars = 0;
  private state: 'running' | 'ended' = 'running';
  private readonly followers = new Set<(line: string | null) => void>();

  /** A heartbeat says nothing to a repeat, and the lines of the outcome it always gets. */
  push(line: string, kind: StreamLine['kind']): void {
    const isOutcome = kind === 'result' || kind === 'job';
    const fits = kind !== 'heartbeat' && this.chars + line.length <= KEPT_CHARS;
    if (isOutcome || fits) {
      this.kept.push(line);
      this.chars += line.length;
    }
    for (const tell of this.followers) tell(line);
  }

  end(): void {
    this.state = 'ended';
    for (const tell of this.followers) tell(null);
    this.followers.clear();
  }

  /** Hands every line over in order, the ones so far and the ones to come, until the run ends or `write` fails. */
  async follow(write: (line: string) => Promise<unknown>): Promise<void> {
    const waiting: (string | null)[] = [...this.kept, ...(this.state === 'ended' ? [null] : [])];
    let wake = (): void => undefined;
    const tell = (line: string | null): void => {
      waiting.push(line);
      wake();
    };
    if (this.state === 'running') this.followers.add(tell);
    try {
      for (;;) {
        while (waiting.length === 0) {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
        const line = waiting.shift();
        if (line == null) return;
        await write(line);
      }
    } finally {
      this.followers.delete(tell);
    }
  }
}

type Outcome = Refusal | RunLines;

/** One sending of a command, as its first arrival holds it. */
export class RelayedSending {
  readonly outcome: Promise<Outcome>;
  private settle!: (outcome: Outcome) => void;
  /** How long a refusal stays known: not at all until the approval goes to the account server. */
  private keptMs = 0;
  isStarted = false;

  constructor(
    readonly run: RelayedRun,
    private readonly forget: (afterMs: number) => void
  ) {
    this.outcome = new Promise((resolve) => {
      this.settle = resolve;
    });
  }

  /** The approval goes to the account server now; from here on this sending is never tried again. */
  redeeming(): void {
    this.keptMs = APPROVAL_ATTESTATION_TTL_MS;
  }

  /** The run was refused. One whose approval was not touched may be sent again at once. */
  refused(refusal: Refusal): void {
    this.settle(refusal);
    this.forget(this.keptMs);
  }

  /** The run starts; its lines are the outcome. `ended` has to be called when it is over. */
  started(): { lines: RunLines; ended: () => void } {
    const lines = new RunLines();
    this.isStarted = true;
    this.settle(lines);
    return {
      lines,
      ended: () => {
        lines.end();
        this.forget(APPROVAL_ATTESTATION_TTL_MS);
      },
    };
  }
}

export class RelayedRuns {
  private readonly runs = new Map<string, RelayedSending>();

  /** The sending of this run: made here for its first arrival (`isFirst`), the one that is known for a repeat. */
  arrive(run: RelayedRun): { sending: RelayedSending; isFirst: boolean } {
    const { principal, digest, runRequestId, pass } = run;
    const secret = createHash('sha256').update(pass.pollSecret).digest('hex');
    const key = JSON.stringify([
      principal.userId,
      principal.orgId,
      digest,
      runRequestId,
      pass.requestId,
      secret,
    ]);
    const known = this.runs.get(key);
    if (known) return { sending: known, isFirst: false };
    const sending = new RelayedSending(run, (afterMs) => {
      if (afterMs === 0) this.runs.delete(key);
      else setTimeout(() => this.runs.delete(key), afterMs).unref();
    });
    this.runs.set(key, sending);
    return { sending, isFirst: true };
  }
}
