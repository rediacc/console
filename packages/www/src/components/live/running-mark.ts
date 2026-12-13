/**
 * While a run picture under a command row has not settled, the row's state pill reads "Running" instead of its
 * stored outcome (blind panel round 0: "Succeeded" showed while the picture still ran). The shared
 * ChatMessageList draws the pill from the stored reply and has no running state, so the picture marks its row
 * (`data-lv-running`, and the label in `--lv-running-label`) and live.css swaps the pill's text while the mark
 * is on.
 *
 * The mark follows the picture itself, not a timer of its own (round 3, item 3: a Running pill beside a
 * Succeeded line): it holds until the family draws its result line (`data-testid="run-result"`, shown once the
 * picture settles, the package's ResultPart and SETTLE_MS), and comes back when the picture goes back to a
 * running frame. A DOM observer sees the line in the same task that draws it, so both change on the same frame.
 */
import { type RefObject, useLayoutEffect } from 'react';

/** The command row a picture sits in (the shared list's `ai-command` item). */
const ROW = '[data-testid="ai-command"]';
/** The family's settled result line (the package's ResultPart). */
const RESULT = '[data-testid="run-result"]';

/** Marks the row while `enabled` and the picture under `ref` shows no result line yet. */
export function useRunningMark(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  label: string
): void {
  useLayoutEffect(() => {
    const picture = ref.current;
    const row = picture?.closest<HTMLElement>(ROW);
    if (!picture || !row) return;
    row.style.setProperty('--lv-running-label', JSON.stringify(label));
    const sync = () =>
      row.toggleAttribute('data-lv-running', enabled && !picture.querySelector(RESULT));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(picture, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      row.removeAttribute('data-lv-running');
    };
  }, [ref, enabled, label]);
}
