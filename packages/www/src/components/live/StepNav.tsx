/**
 * The step control under a live picture (operator feedback, round 2): the numbered caption line ("2 of 5 · Fork
 * shares the same disk blocks"), a dot per step that jumps to that step's picture, previous and next buttons and
 * a pause or play toggle. Every control is a real button with a label; the arrow keys move along the dots (one
 * tab stop, roving focus). A step pauses autoplay (use-autoplay.ts).
 *
 * `prefix` leads the line before the step count in a player of several chats: "Chat 1 of 3 · Step 2 of 7 · ..."
 * (F5 review, item 2: "Chat 1 of 3" above seven dots read as seven chats; the dots are the shown chat's steps). One
 * chat reads "Step 2 of 7 · ...". `line` replaces the step count and the caption (the hero's unlock, or the intro
 * line before a chat's first caption). `tag` adds a small note to the line, for example visual.nav.rdcTag. `lead` takes the
 * whole line for a chat's intent (IntentCloud.tsx): "Result · <result>" in its last 3 s, "Why · <worry>" where the
 * cloud has no room; label and text are separate strings, so a right-to-left page orders them itself. Under
 * prefers-reduced-motion nothing plays, so the toggle is left out; the steps still work.
 *
 * `ring` draws the scene progress ring around the toggle (scene-progress.ts): a thin circle that fills over the
 * current scene and is full when it ends. One segment per state of the timeline, from `from` to `to` over `ms`, a
 * Web Animation paused while the timer is (`running` false). Decorative: no number, hidden from assistive
 * technology, and hidden under reduced motion by the stylesheet as well.
 */
import { type KeyboardEvent, useLayoutEffect, useRef } from 'react';
import { fill, progressOf, type StepCaptions } from './step-captions';

/** One segment of the scene ring (scene-progress.ts SceneSegment), keyed per timeline state. */
export interface StepRing {
  key: number;
  from: number;
  to: number;
  ms: number;
  running: boolean;
}

export interface StepNavProps {
  captions: StepCaptions;
  /** The step shown; -1 for none (the dots stay, none is current). */
  index: number;
  /** Autoplay runs (the toggle shows Pause). */
  playing: boolean;
  /** Leave the toggle out (reduced motion). */
  noToggle?: boolean;
  prefix?: string;
  line?: string;
  tag?: string;
  lead?: { label: string; text: string };
  /** The scene progress ring around the toggle; none without it. */
  ring?: StepRing;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
}

const ICON = {
  prev: 'm15 18-6-6 6-6',
  next: 'm9 18 6-6-6-6',
  pause: 'M8 5v14M16 5v14',
  play: 'm7 4 12 8-12 8z',
};

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The ring's dash offset for a share of the scene (the circle's path length is 100). */
export const ringOffset = (share: number): number => 100 - 100 * Math.min(1, Math.max(0, share));

/**
 * The scene ring: a track and an arc that fills from `from` to `to` over `ms` (a Web Animation, restarted per
 * segment by its key), paused while `running` is false and resumed from the same point.
 */
function SceneRing({ ring }: { ring: StepRing }) {
  const arc = useRef<SVGCircleElement>(null);
  const animation = useRef<Animation | undefined>(undefined);
  const { key, from, to, ms, running } = ring;
  const runningRef = useRef(running);
  useLayoutEffect(() => {
    runningRef.current = running;
    if (running) animation.current?.play();
    else animation.current?.pause();
  }, [running]);
  useLayoutEffect(() => {
    const el = arc.current;
    if (!el || typeof el.animate !== 'function') return;
    const fill = el.animate(
      [{ strokeDashoffset: ringOffset(from) }, { strokeDashoffset: ringOffset(to) }],
      { id: `scene-ring-${key}`, duration: Math.max(0, ms), easing: 'linear', fill: 'both' }
    );
    if (!runningRef.current) fill.pause();
    animation.current = fill;
    return () => {
      fill.cancel();
      if (animation.current === fill) animation.current = undefined;
    };
  }, [key, from, to, ms]);
  return (
    <svg className="lv-ring" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle className="lv-ring__track" cx="16" cy="16" r="14" pathLength={100} />
      <circle
        ref={arc}
        className="lv-ring__arc"
        cx="16"
        cy="16"
        r="14"
        pathLength={100}
        strokeDashoffset={ringOffset(to)}
        data-running={running ? 'true' : 'false'}
      />
    </svg>
  );
}

export function StepNav({
  captions,
  index,
  playing,
  noToggle = false,
  prefix,
  line,
  tag,
  lead,
  ring,
  onSelect,
  onPrev,
  onNext,
  onToggle,
}: StepNavProps) {
  const dots = useRef<HTMLDivElement>(null);
  const { nav, items } = captions;
  const { count, text } = progressOf(captions, index);
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: items.length - 1 - index }[
      event.key
    ];
    if (move === undefined) return;
    event.preventDefault();
    const next = Math.min(items.length - 1, Math.max(0, Math.max(0, index) + move));
    onSelect(next);
    dots.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  return (
    <div className="lv-nav" data-step-nav data-step={index}>
      <div className="lv-nav__controls">
        <button
          type="button"
          className="lv-nav__button"
          aria-label={nav.previous}
          onClick={onPrev}
          data-track="demo_control"
          data-track-action="previous"
          data-step-prev
        >
          <Icon d={ICON.prev} />
        </button>
        <div
          ref={dots}
          className="lv-caption__dots"
          role="group"
          aria-label={nav.steps}
          onKeyDown={onKey}
        >
          {items.map((item, i) => (
            <button
              key={item}
              type="button"
              className="lv-caption__dot"
              data-on={i <= index ? 'true' : 'false'}
              aria-label={fill(nav.step, { current: i + 1, text: item })}
              aria-current={i === index ? 'step' : undefined}
              tabIndex={i === Math.max(0, index) ? 0 : -1}
              onClick={() => onSelect(i)}
              data-track="demo_control"
              data-track-action="step"
            />
          ))}
        </div>
        <button
          type="button"
          className="lv-nav__button"
          aria-label={nav.next}
          onClick={onNext}
          data-track="demo_control"
          data-track-action="next"
          data-step-next
        >
          <Icon d={ICON.next} />
        </button>
        {!noToggle && (
          <button
            type="button"
            className="lv-nav__button lv-nav__button--toggle"
            aria-label={playing ? nav.pause : nav.play}
            onClick={onToggle}
            data-track="demo_control"
            data-track-action="toggle"
          >
            {ring && <SceneRing ring={ring} />}
            <Icon d={playing ? ICON.pause : ICON.play} />
          </button>
        )}
      </div>
      <p className="lv-caption" aria-live="off" data-lead={lead ? 'true' : undefined}>
        {lead ? (
          <>
            <span className="lv-caption__count">{lead.label}</span>
            <span className="lv-caption__sep">·</span>
            <span className="lv-caption__text">{lead.text}</span>
          </>
        ) : (
          <StepLine prefix={prefix} line={line} count={count} text={text} tag={tag} />
        )}
      </p>
    </div>
  );
}

/** The caption line's usual words: the chat count, the step count and the caption (or the `line`), the tag. */
function StepLine({
  prefix,
  line,
  count,
  text,
  tag,
}: {
  prefix: string | undefined;
  line: string | undefined;
  count: string;
  text: string;
  tag: string | undefined;
}) {
  return (
    <>
      {prefix && (
        <>
          <span className="lv-caption__count">{prefix}</span>
          <span className="lv-caption__sep">·</span>
        </>
      )}
      {line === undefined && (
        <>
          <span className="lv-caption__count">{count}</span>
          <span className="lv-caption__sep">·</span>
        </>
      )}
      <span className="lv-caption__text">{line ?? text}</span>
      {tag && <span className="lv-caption__tag">{tag}</span>}
    </>
  );
}
