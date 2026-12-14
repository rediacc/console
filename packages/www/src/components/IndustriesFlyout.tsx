import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { INDUSTRIES_SEGMENT, liveSectors } from '../config/sectors';

/**
 * The "Industries" entry of the "Built for you" menu (PersonaMegaMenu.tsx) and its small side menu with the sector
 * pages and the overview (operator decision N2). It lives INSIDE the menu's popover, so the popover keeps owning
 * light-dismiss, top-layer stacking and focus return; this component only adds the side menu's own behaviour:
 *
 * - Keyboard (a capture listener, so it runs before the menu's roving handler): on the entry, the forward arrow
 *   (Right, Left in RTL) opens the side menu on its first item; inside it, Up/Down/Home/End move, the back arrow
 *   returns to the entry, and Escape closes the side menu FIRST. Escape's keydown is cancelled so the popover's
 *   own close request does not fire; a second Escape closes the menu.
 * - Hover intent: the pointer resting on the entry opens it after HOVER_OPEN_MS; leaving the entry and its side
 *   menu closes a hover-opened side menu after HOVER_CLOSE_MS, and coming back in time cancels that. A click on a
 *   side menu the hover already opened keeps it open (the hover-then-click bug PersonaMegaMenu.tsx records: a
 *   hover-open whose own click shut it again), and a clicked-open side menu stays until dismissed.
 * - A press anywhere outside the entry and its side menu closes the side menu; closing the menu closes it too.
 *
 * Only the sectors a build may show (sectors.ts `liveSectors`). The menu mounts this only when INDUSTRIES_LIVE, so
 * while no sector is published the bundle carries none of it.
 */

const SECTORS = /* @__PURE__ */ liveSectors();
const HOVER_OPEN_MS = 120;
const HOVER_CLOSE_MS = 300;

interface IndustriesFlyoutProps {
  lang: string;
  /** Whether the "Built for you" menu is open; the side menu closes with it. */
  menuOpen: boolean;
  t: (key: string) => string;
  /** Hands the entry to the menu's roving focus, as the last item after the role cards. */
  entryRef: (el: HTMLButtonElement | null) => void;
  /** A sector link was followed: the menu closes. */
  onNavigate: () => void;
}

const isRtl = () => document.documentElement.dir === 'rtl';

/** What a key does to the side menu: open it, close it, focus one of its items, or nothing (null: the menu's). */
export type KeyAction =
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'focus'; index: number }
  | null;

/** Where focus is when a key lands: on the entry, or on the side menu's item `index` (-1: neither). */
export interface KeyContext {
  open: boolean;
  onEntry: boolean;
  index: number;
  count: number;
  rtl: boolean;
}

/** A key with the side menu closed: only the forward arrow on the entry opens it. */
function closedKeyAction(key: string, { onEntry, rtl }: KeyContext): KeyAction {
  return onEntry && key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? { kind: 'open' } : null;
}

/** A key with the side menu open, focus on one of its items. */
function itemKeyAction(key: string, { index, count, rtl }: KeyContext): KeyAction {
  const moves: Record<string, number> = {
    ArrowDown: (index + 1) % count,
    ArrowUp: (index - 1 + count) % count,
    Home: 0,
    End: count - 1,
    // Nothing further in: stay, rather than let the menu's roving handler take the key.
    [rtl ? 'ArrowLeft' : 'ArrowRight']: index,
  };
  if (key === (rtl ? 'ArrowRight' : 'ArrowLeft')) return { kind: 'close' };
  return Object.hasOwn(moves, key) ? { kind: 'focus', index: moves[key] ?? 0 } : null;
}

/** The side menu's keyboard (see the note at the top); exported for its tests. */
export function keyAction(key: string, context: KeyContext): KeyAction {
  if (!context.open) return closedKeyAction(key, context);
  // Escape closes the side menu first, wherever focus is in the menu.
  if (key === 'Escape') return { kind: 'close' };
  if (context.onEntry) {
    return key === (context.rtl ? 'ArrowLeft' : 'ArrowRight') ? { kind: 'focus', index: 0 } : null;
  }
  return context.index < 0 ? null : itemKeyAction(key, context);
}

const IndustriesFlyout: React.FC<IndustriesFlyoutProps> = ({
  lang,
  menuOpen,
  t,
  entryRef,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const entry = useRef<HTMLButtonElement | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const timer = useRef(0);
  const byHover = useRef(false);

  const clearTimer = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
  }, []);
  const show = useCallback(
    (focusFirst: boolean, hover: boolean) => {
      clearTimer();
      byHover.current = hover;
      setOpen(true);
      // The side menu is `hidden` until this render lands, so focus waits a frame.
      if (focusFirst) requestAnimationFrame(() => itemRefs.current[0]?.focus());
    },
    [clearTimer]
  );
  const hide = useCallback(
    (focusEntry: boolean) => {
      clearTimer();
      byHover.current = false;
      setOpen(false);
      if (focusEntry) entry.current?.focus();
    },
    [clearTimer]
  );

  useEffect(() => {
    if (!menuOpen) hide(false);
  }, [menuOpen, hide]);
  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const list = itemRefs.current.filter((el): el is HTMLAnchorElement => el !== null);
      const active = document.activeElement;
      const action = keyAction(event.key, {
        open,
        onEntry: active === entry.current,
        index: list.indexOf(active as HTMLAnchorElement),
        count: list.length,
        rtl: isRtl(),
      });
      if (!action) return;
      // Cancelled and stopped: the menu's roving handler does not see it, and an Escape does not reach the
      // popover's close request, so it closes the side menu only.
      event.preventDefault();
      event.stopPropagation();
      if (action.kind === 'open') show(true, false);
      else if (action.kind === 'close') hide(true);
      else list[action.index]?.focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [menuOpen, open, show, hide]);

  useEffect(() => {
    if (!open) return;
    const onPress = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) hide(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [open, hide]);

  const onEntryClick = (event: React.MouseEvent) => {
    // A keyboard press (Enter or Space) clicks with detail 0, and lands on the first item.
    const keyboard = event.detail === 0;
    if (open && byHover.current && !keyboard) {
      clearTimer();
      byHover.current = false;
      return;
    }
    if (open) hide(keyboard);
    else show(keyboard, false);
  };
  const onEntryEnter = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse' || open) return;
    clearTimer();
    timer.current = window.setTimeout(() => show(false, true), HOVER_OPEN_MS);
  };
  const onWrapperEnter = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse' && open) clearTimer();
  };
  const onWrapperLeave = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimer();
    if (open && byHover.current)
      timer.current = window.setTimeout(() => hide(false), HOVER_CLOSE_MS);
  };

  return (
    <div className="persona-industries">
      <div
        ref={wrapper}
        className="persona-industries-anchor"
        onPointerEnter={onWrapperEnter}
        onPointerLeave={onWrapperLeave}
      >
        <button
          ref={(el) => {
            entry.current = el;
            entryRef(el);
          }}
          type="button"
          role="menuitem"
          className="persona-industries-trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="persona-industries-menu"
          onClick={onEntryClick}
          onPointerEnter={onEntryEnter}
          data-track="cta_click"
          data-track-label="industries-trigger"
        >
          {t('navigation.industries.label')}
          <svg
            className="persona-industries-chevron"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <polyline points="9 6 15 12 9 18" />
          </svg>
        </button>
        <div
          id="persona-industries-menu"
          className="persona-industries-menu"
          role="menu"
          aria-label={t('navigation.industries.label')}
          hidden={!open}
        >
          {[
            ...SECTORS.map(({ slug, key }) => ({
              href: `/${lang}/${INDUSTRIES_SEGMENT}/${slug}`,
              label: t(`navigation.industries.sectors.${key}`),
              dest: slug,
              overview: false,
            })),
            {
              href: `/${lang}/${INDUSTRIES_SEGMENT}`,
              label: t('navigation.industries.overview'),
              dest: INDUSTRIES_SEGMENT,
              overview: true,
            },
          ].map((item, idx) => (
            <a
              key={item.href}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              href={item.href}
              role="menuitem"
              className={`persona-industries-item${item.overview ? ' persona-industries-overview' : ''}`}
              onClick={onNavigate}
              data-track="cta_click"
              data-track-label="industries-item"
              data-track-dest={item.dest}
            >
              {item.label}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
};

export default IndustriesFlyout;
