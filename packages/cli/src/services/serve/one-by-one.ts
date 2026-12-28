/**
 * Runs work one after the other, in the order it was handed over. A model can call several tools in one step, and they run
 * side by side; the ones that change something take their turn here, since all commands of a turn write to one config and
 * each has to begin on what the one before it left.
 */
export class OneByOne {
  private last: Promise<unknown> = Promise.resolve();

  /** Runs `work` once everything handed over before it has ended, well or not; a work whose turn comes after `signal` never starts. */
  run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const mine = this.last.then(() => {
      signal?.throwIfAborted();
      return work();
    });
    this.last = mine.catch(() => undefined);
    return mine;
  }
}
