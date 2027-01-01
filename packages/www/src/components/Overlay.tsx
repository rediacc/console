import React, { useCallback, useEffect, useRef } from 'react';

// Shared with the video theater, which is a plain script and cannot import this component. See utils/overlay-lock.ts for why they live there rather than here.
import { FOCUSABLE, lockScroll } from '../utils/overlay-lock';

/**
 * The one overlay.
 *
 * Before 2026-08-18 there were six, with no shared code between them:
 * `handleFocusTrap` was byte-identical in ContactModal, LeadMagnetModal and
 * RegionPickerModal, SearchModal reimplemented the same logic inline,
 * NewsletterReturnPopup had no focus trap at all, and
 * `document.body.style.overflow = 'hidden'` was written five times. Their
 * backdrops sat at four different opacities and their panels at four
 * different radii.
 *
 * Everything a dialog owes the user lives here: backdrop, panel, Escape,
 * focus trap, focus restore, scroll lock and the ARIA contract. A consumer
 * supplies content and nothing else.
 */

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the dialog. */
  label: string;
  /** Visible heading. Omit when the content supplies its own. */
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Accessible name for the close button. Omit to render no close button. */
  closeLabel?: string;
  align?: 'top' | 'center';
  width?: 'default' | 'wide';
  /** Focused on open. Falls back to the first focusable element in the panel. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  panelClassName?: string;
  /** data-track-label for the close button, so analytics keeps its names. */
  closeTrackLabel?: string;
  /** Called instead of onClose when the backdrop is clicked. */
  onBackdropClose?: () => void;
  /**
   * Open but stepped aside: hidden (backdrop and panel), no scroll lock, no focus trap, no Escape, focus back on
   * the element that opened it, while the content stays mounted. For a video playing in picture-in-picture
   * (utils/picture-in-picture.ts), whose <video> must stay in the DOM to keep playing. Turning it off again locks,
   * traps and moves focus into the panel as an opening does.
   */
  suspended?: boolean;
  children: React.ReactNode;
}

/** Keep Tab and Shift+Tab inside `panel` by wrapping at its first and last focusable element. */
function trapTab(e: KeyboardEvent, panel: HTMLElement): void {
  const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export interface EngageOptions {
  panel: () => HTMLElement | null;
  /** Where focus goes on engaging; falls back to the panel's first focusable element. */
  initialFocus?: () => HTMLElement | null | undefined;
  /** Escape. */
  dismiss: () => void;
  /** Where focus returns on disengaging (the element that opened the overlay). */
  restoreFocus: () => HTMLElement | null;
}

/**
 * What an open, unsuspended overlay holds on the page: the scroll lock, the focus move into the panel, Escape and
 * the focus trap. Returns the release, which also returns focus to the opener. Engaged on opening and on leaving
 * a suspension, released on closing and on entering one.
 */
export function engageOverlay({
  panel,
  initialFocus,
  dismiss,
  restoreFocus,
}: EngageOptions): () => void {
  const releaseScroll = lockScroll();

  const raf = requestAnimationFrame(() => {
    const target = initialFocus?.() ?? panel()?.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      dismiss();
      return;
    }
    const el = panel();
    if (e.key !== 'Tab' || !el) return;
    trapTab(e, el);
  };

  document.addEventListener('keydown', onKeyDown);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKeyDown);
    releaseScroll();
    restoreFocus()?.focus();
  };
}

type OverlayHeaderProps = Pick<
  OverlayProps,
  'title' | 'description' | 'closeLabel' | 'closeTrackLabel' | 'onClose'
>;

const OverlayHeader: React.FC<OverlayHeaderProps> = ({
  title,
  description,
  closeLabel,
  closeTrackLabel,
  onClose,
}) => {
  // Truthiness, not nullishness: an empty title must not open the header.
  if (!title && !closeLabel) return null;
  return (
    <div className="overlay-header">
      <div>
        {title && <h2 className="overlay-title">{title}</h2>}
        {description && <p className="overlay-description">{description}</p>}
      </div>
      {closeLabel && (
        <button
          type="button"
          className="btn--icon overlay-close"
          onClick={onClose}
          aria-label={closeLabel}
          data-track="cta_click"
          data-track-label={closeTrackLabel}
        >
          <svg
            className="icon"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M5 5l10 10M15 5L5 15" />
          </svg>
        </button>
      )}
    </div>
  );
};

const Overlay: React.FC<OverlayProps> = ({
  open,
  onClose,
  label,
  title,
  description,
  closeLabel,
  align = 'top',
  width = 'default',
  initialFocusRef,
  panelClassName,
  closeTrackLabel,
  onBackdropClose,
  suspended = false,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const dismiss = useCallback(() => {
    (onBackdropClose ?? onClose)();
  }, [onBackdropClose, onClose]);

  // Once per opening, not per engagement: leaving a suspension must not make the opener whatever had focus then.
  useEffect(() => {
    if (open) previousFocusRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  useEffect(() => {
    if (!open || suspended) return;
    return engageOverlay({
      panel: () => panelRef.current,
      initialFocus: () => initialFocusRef?.current,
      dismiss,
      restoreFocus: () => previousFocusRef.current,
    });
  }, [open, suspended, dismiss, initialFocusRef]);

  if (!open) return null;

  return (
    <div
      className={`overlay-backdrop${align === 'center' ? ' overlay-backdrop--center' : ''}`}
      // Suspended: `hidden` (display:none, main.css) takes the panel out of view and out of the tab order, and
      // aria-hidden says so explicitly to assistive technology.
      hidden={suspended || undefined}
      aria-hidden={suspended || undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        ref={panelRef}
        className={`overlay-panel${width === 'wide' ? ' overlay-panel--wide' : ''}${
          panelClassName ? ` ${panelClassName}` : ''
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <OverlayHeader
          title={title}
          description={description}
          closeLabel={closeLabel}
          closeTrackLabel={closeTrackLabel}
          onClose={onClose}
        />
        {children}
      </div>
    </div>
  );
};

export default Overlay;
