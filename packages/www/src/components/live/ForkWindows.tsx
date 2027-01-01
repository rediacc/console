/**
 * Two small browser windows that tell what a fork's address means (operator vote, 2026-12-13: the URL morph, then
 * the fork diverging with the safety beat inside it). Left: the live system on its address, taking orders on its
 * own. Right: its fork, whose address gains the `-fork-{tag}` segment in the fork tone with the padlock shown at
 * once; the same page loads, then only the copy is upgraded, takes a test order, and has its email and card
 * charge blocked, while the left window keeps taking orders. The pure parts: fork-windows.ts.
 *
 * Reusable: the home Fork tab drives `step` from its chat (TabChatDemo.tsx); another page can drive it from its
 * own control. Renders inside a `.rdui` root (the fork tone `--run-fork` and the portal's
 * surfaces). An illustration: the windows are one `role="img"` with a summary label, the note under them is text.
 * Motion (the address morph, the page load, the live system's orders) runs only while `playing`; otherwise, and
 * under prefers-reduced-motion, each step shows its settled picture.
 */
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { RADIUS } from '@rediacc/account-ui/visual-kit/tokens';
import { type ReactNode, useEffect, useState } from 'react';
import {
  FORK_MORPH_TIMING,
  type ForkAddress,
  type ForkWindowsLabels,
  forkAddressOf,
  HOME_FORK_ADDRESS,
  LAST_FORK_STEP,
  ORDER_TICK_MS,
  ORDERS_SYSTEM,
  ordersOf,
} from './fork-windows';

export interface ForkWindowsProps {
  /** The story's step, 0 to 3 (fork-windows.ts FORK_STEPS). */
  step: number;
  /** Motion runs: on screen and autoplaying. Off, every part holds its settled state. */
  playing: boolean;
  labels: ForkWindowsLabels;
  /** The original's address parts and the fork's tag; the home's invented orders system by default. */
  address?: ForkAddress;
  /** Formats the order counts. */
  lang?: string;
  className?: string;
}

/** The address morph inside step 0: how many inserted characters show, and whether the page has loaded. */
function useMorph(step: number, animate: boolean, length: number) {
  const settled = !animate || step > 0;
  const [chars, setChars] = useState(settled ? length : 0);
  const [loaded, setLoaded] = useState(settled);
  useEffect(() => {
    if (settled) {
      setChars(length);
      setLoaded(true);
      return;
    }
    if (chars < length) {
      const delay = chars === 0 ? FORK_MORPH_TIMING.startMs : FORK_MORPH_TIMING.perCharMs;
      const timer = window.setTimeout(() => setChars((c) => c + 1), delay);
      return () => window.clearTimeout(timer);
    }
    if (!loaded) {
      const timer = window.setTimeout(() => setLoaded(true), FORK_MORPH_TIMING.loadMs);
      return () => window.clearTimeout(timer);
    }
  }, [settled, chars, loaded, length]);
  return { chars, loaded };
}

/** The live system's own orders: one more every ORDER_TICK_MS while the story plays. */
function useTicks(animate: boolean) {
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    if (!animate) return;
    const timer = window.setInterval(() => setTicks((n) => n + 1), ORDER_TICK_MS);
    return () => window.clearInterval(timer);
  }, [animate]);
  return ticks;
}

function Padlock() {
  return (
    <svg className="lv-fw__lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx={RADIUS.cell} />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" />
    </svg>
  );
}

function Chrome({ children }: { children: ReactNode }) {
  return (
    <div className="lv-fw__chrome">
      <span className="lv-fw__dots">
        <i />
        <i />
        <i />
      </span>
      <div className="lv-fw__bar">
        <Padlock />
        <span className="lv-fw__url">{children}</span>
      </div>
    </div>
  );
}

/** The system's header: name, live dot, an optional tag and the version badge. */
function SystemHead({
  labels,
  version,
  flipped,
  children,
}: {
  labels: ForkWindowsLabels;
  version: string;
  flipped?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="lv-fw__head">
      <span className="lv-fw__logo" />
      <span className="lv-fw__shop">{labels.shop}</span>
      <span className="lv-fw__live">{labels.live}</span>
      {children}
      <span className="lv-fw__version" data-flipped={flipped ? 'true' : undefined}>
        v{version}
      </span>
    </div>
  );
}

const SHARED_BLOCKS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9'] as const;

/** The storage under both windows: the original's shared blocks and the fork's one own block (round 3, item 6). */
function BlockStrip() {
  return (
    <div className="lv-fw__blocks" aria-hidden="true">
      {SHARED_BLOCKS.map((id) => (
        <span key={id} className="lv-fw__block" />
      ))}
      <span className="lv-fw__block" data-tone="fork" />
    </div>
  );
}

export function ForkWindows({
  step,
  playing,
  labels,
  address = HOME_FORK_ADDRESS,
  lang = 'en',
  className,
}: ForkWindowsProps) {
  const reduced = useReducedMotion();
  const animate = playing && !reduced;
  const at = Math.min(Math.max(0, step), LAST_FORK_STEP);
  const url = forkAddressOf(address);
  const { chars, loaded } = useMorph(at, animate, url.inserted.length);
  const ticks = useTicks(animate);
  const orders = ordersOf(at, ticks);
  const count = new Intl.NumberFormat(lang);
  const morphed = chars >= url.inserted.length;

  return (
    <div className={['lv-fw', className].filter(Boolean).join(' ')} data-fork-step={at}>
      <div className="lv-fw__pair" role="img" aria-label={labels.alt}>
        <div className="lv-fw__win" data-side="original" aria-hidden="true">
          <Chrome>{url.original}</Chrome>
          <div className="lv-fw__page">
            <SystemHead labels={labels} version={ORDERS_SYSTEM.version} />
            <div className="lv-fw__row">
              <div className="lv-fw__orders">
                <span className="lv-fw__label">{labels.orders}</span>
                <span className="lv-fw__count" key={orders.original}>
                  {count.format(orders.original)}
                </span>
                <span className="lv-fw__label">{labels.stillTaking}</span>
              </div>
              <span className="lv-fw__tag" data-tone="original" data-shown={at >= 1}>
                {labels.unchanged}
              </span>
            </div>
          </div>
        </div>

        <div className="lv-fw__win" data-side="fork" aria-hidden="true">
          <Chrome>
            {url.head}
            <mark className="lv-fw__ins" data-done={morphed ? 'true' : undefined}>
              {url.inserted.slice(0, chars)}
            </mark>
            {url.tail}
          </Chrome>
          <div className="lv-fw__page" data-loaded={loaded ? 'true' : 'false'}>
            <SystemHead
              labels={labels}
              version={at >= 1 ? ORDERS_SYSTEM.upgraded : ORDERS_SYSTEM.version}
              flipped={at >= 1}
            >
              <span className="lv-fw__tag" data-tone="fork" data-shown={at >= 1}>
                {labels.upgraded}
              </span>
            </SystemHead>
            <div className="lv-fw__row">
              <div className="lv-fw__orders">
                <span className="lv-fw__label">{labels.orders}</span>
                <span className="lv-fw__total">
                  <span className="lv-fw__count">
                    {labels.atFork.replaceAll('{{count}}', count.format(orders.atFork))}
                  </span>
                  <span className="lv-fw__tag" data-tone="fork" data-shown={orders.test}>
                    {labels.plusTest}
                  </span>
                </span>
              </div>
              <span className="lv-fw__chip" data-shown={morphed}>
                {labels.copied}
              </span>
            </div>
            <div className="lv-fw__events">
              <span className="lv-fw__tries" data-shown={at >= 3}>
                <span className="lv-fw__try">{labels.email}</span>
                <span className="lv-fw__try">{labels.charge}</span>
              </span>
              <span className="lv-fw__blocked" data-shown={at >= 3}>
                {labels.blocked}
              </span>
            </div>
            <span className="lv-fw__skeleton" />
          </div>
        </div>
      </div>
      <BlockStrip />
      <p className="lv-fw__note">{labels.note}</p>
    </div>
  );
}
