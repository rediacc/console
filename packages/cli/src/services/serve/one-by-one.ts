/**
 * The order of what a model calls in one step. Its calls run side by side; the ones that change something take their turn
 * here, since all commands of a turn write to one config and each has to begin on what the one before it left. A change
 * also waits for good behind one of another kind that did not run: a delete that was asked for after a backup must not
 * be offered while the backup was refused, failed, or still asks the person (2026-12-28).
 */
import type { AiToolResult } from '../ai/tools.js';

/** The code of a change that was asked for behind one that has not run. */
export const AI_EARLIER_FIRST = 'AI_EARLIER_FIRST';

/** Why the one before it did not run, in the words the model reads. */
const NOT_RUN: Partial<Record<AiToolResult['status'], string>> = {
  refused: 'was refused',
  failed: 'failed',
  approval_required: 'still waits for the user',
  running: 'is still running',
};

/** One change of a step: its command, and the step it belongs to. */
interface Change {
  /** The messages the model answered with this step; all calls of one step carry the same. */
  step: object;
  pathKey: string;
}

export class OneByOne {
  private last: Promise<unknown> = Promise.resolve();
  /** The first change of a step that did not run. */
  private readonly unfinished = new WeakMap<object, { pathKey: string; why: string }>();

  /** Runs `work` once everything handed over before it has ended; a work whose turn comes after `signal` never starts. */
  run<T extends AiToolResult>(
    { step, pathKey }: Change,
    work: () => Promise<T>,
    signal?: AbortSignal
  ): Promise<T | AiToolResult> {
    const mine = this.last.then(async () => {
      signal?.throwIfAborted();
      const before = this.unfinished.get(step);
      // Several of one kind are one decision, such as the delete of three copies: the page shows them together.
      if (before && before.pathKey !== pathKey) return earlierFirst(before);
      // Until it has answered nobody knows how it ended, and a throw or a stop leaves it at that.
      if (!before) this.unfinished.set(step, { pathKey, why: 'ended without an answer' });
      const result = await work();
      if (before) return result;
      const why = NOT_RUN[result.status];
      if (why) this.unfinished.set(step, { pathKey, why });
      else this.unfinished.delete(step);
      return result;
    });
    this.last = mine.catch(() => undefined);
    return mine;
  }
}

const earlierFirst = ({ pathKey, why }: { pathKey: string; why: string }): AiToolResult => ({
  status: 'refused',
  code: AI_EARLIER_FIRST,
  reason: `Nothing ran. "rdc ${pathKey}" was called before this and ${why}, and this may depend on it. See to that one first, and call this again once it has run.`,
});
