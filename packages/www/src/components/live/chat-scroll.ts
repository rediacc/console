/**
 * Where a live chat's message list scrolls, inside its frame only (never the page). It follows the newest
 * message like the portal does (until the visitor scrolls the list: then their scroll wins), with one exception: while the newest card's picture still runs, the latest
 * question stays in view at the top (operator feedback, round 2: the question scrolled out while its picture
 * played); once it settles, the answer under it scrolls fully into view above the bar (round 3, item 8). A picture grows after the frame is drawn, so the list follows its own size too (round 0, fix 14).
 */
import { type RefObject, useCallback, useEffect, useRef } from 'react';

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

/** How close to the end of the list still counts as "at the end" (a sub-line rounding margin). */
const AT_END_PX = 24;

/** Where to put the list now: the scripted target until the visitor scrolls, then only the end, and only if
 *  they were already at it (a visitor reading an earlier answer is never pulled away). */
export function followTarget(el: HTMLElement, manual: boolean, atEnd: boolean): number | null {
  if (!manual) return scrollTargetOf(el);
  return atEnd ? el.scrollHeight - el.clientHeight : null;
}

/**
 * Follows the newest message, until the visitor scrolls the list themselves (wheel, touch, keys, the
 * scrollbar). From then on their scroll wins: the list only keeps sticking to the end when they left it at
 * the end, and never jumps back up to the question. Before this, the list snapped back to the question
 * every time the running picture grew, so a visitor who scrolled to the end was pulled up on every step.
 */
export function useFollowNewest(
  scrollRef: RefObject<HTMLDivElement | null>,
  frameKey: unknown,
  reduced: boolean
) {
  const manual = useRef(false);
  const atEnd = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const take = () => {
      manual.current = true;
    };
    const track = () => {
      atEnd.current = el.scrollHeight - el.clientHeight - el.scrollTop <= AT_END_PX;
    };
    el.addEventListener('wheel', take, { passive: true });
    el.addEventListener('touchstart', take, { passive: true });
    el.addEventListener('keydown', take);
    el.addEventListener('pointerdown', take);
    el.addEventListener('scroll', track, { passive: true });
    return () => {
      el.removeEventListener('wheel', take);
      el.removeEventListener('touchstart', take);
      el.removeEventListener('keydown', take);
      el.removeEventListener('pointerdown', take);
      el.removeEventListener('scroll', track);
    };
  }, [scrollRef]);

  // Reads refs only, so one identity serves every render and the effects below list it without re-running.
  const follow = useCallback((el: HTMLElement) => {
    const target = followTarget(el, manual.current, atEnd.current);
    if (target !== null) el.scrollTop = target;
  }, []);

  useEffect(() => {
    // Runs on every new frame, by design: the frame key is the trigger, so it is read here and listed below.
    void frameKey;
    const el = scrollRef.current;
    if (el && !reduced) follow(el);
  }, [frameKey, reduced, follow, scrollRef]);

  useEffect(() => {
    const el = scrollRef.current;
    const list = el?.firstElementChild;
    if (!el || !list || reduced || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => follow(el));
    observer.observe(list);
    return () => observer.disconnect();
  }, [reduced, scrollRef, follow]);
}
