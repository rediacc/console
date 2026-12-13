/**
 * Where a live chat's message list scrolls, inside its frame only (never the page). It follows the newest
 * message like the portal does, with one exception: while the newest card's picture still runs, the latest
 * question stays in view at the top (operator feedback, round 2: the question scrolled out while its picture
 * played); once it settles, the answer under it scrolls fully into view above the bar (round 3, item 8). A picture grows after the frame is drawn, so the list follows its own size too (round 0, fix 14).
 */
import { type RefObject, useEffect } from 'react';

/** The scroll offset: the bottom, but never past the latest question while the newest card's picture runs. */
export function scrollTargetOf(el: HTMLElement): number {
  const bottom = el.scrollHeight - el.clientHeight;
  const cards = el.querySelectorAll('[data-testid="ai-run-card"]');
  const newest = cards[cards.length - 1];
  if (!newest?.querySelector('[data-lv-running]')) return bottom;
  const questions = el.querySelectorAll<HTMLElement>('[data-role="user"]');
  const question = questions[questions.length - 1];
  if (!question) return bottom;
  const top = question.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
  return Math.max(0, Math.min(bottom, top - 8));
}

export function useFollowNewest(
  scrollRef: RefObject<HTMLDivElement | null>,
  frameKey: unknown,
  reduced: boolean
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every new frame, by design
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !reduced) el.scrollTop = scrollTargetOf(el);
  }, [frameKey, reduced]);

  useEffect(() => {
    const el = scrollRef.current;
    const list = el?.firstElementChild;
    if (!el || !list || reduced || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      el.scrollTop = scrollTargetOf(el);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [reduced, scrollRef]);
}
