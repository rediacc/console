/**
 * A run animation family replaying a synthetic fixture on a loop, sized for a ProductStage body: the portal
 * draws these small inside a run card, the stage scales the same picture up (stage.css `.lv-replay`) and puts the
 * command it stands for above and a caption below.
 *
 * The page resolves everything on the server (FamilyReplayStage.astro): the events (with invented names), the
 * catalog labels of the fixture's steps and the few console strings the family reads. The island only replays.
 *
 * The replay runs only while the stage is on screen and the tab is shown (a closed SystemTabs panel counts as
 * off screen); under prefers-reduced-motion it shows the final frame and schedules nothing. Each pass plays once
 * and holds its end frame for `holdMs` before the next: the hook's own loop holds four steps, too short to read
 * the end pose of a fast-paced long fixture.
 *
 * Below 400px the families drop their picture (the portal's narrow layout, theme.ts NARROW_LAYOUT_QUERY), so the
 * stage then also lists the run's steps (stage.css shows `.lv-replay__steps` only there).
 */
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { useFixtureReplay } from '@rediacc/account-ui/run-animations/useFixtureReplay';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FamilyFrame, isEnded, useStepLabeler } from './FamilyFrame';
import type { ReplayFamily } from './family-replay-data';
import { useOnScreen } from './use-on-screen';

export interface FamilyReplayProps {
  lang: string;
  family: ReplayFamily;
  events: readonly WireEvent[];
  /** Milliseconds between two events. */
  stepMs: number;
  /** Milliseconds the end frame holds before the next pass. */
  holdMs?: number;
  /** Catalog labels of the fixture's steps, by step name. */
  stepLabels: Record<string, string>;
  /** The console strings the family reads (`{ console: {...} }`), never the whole namespace. */
  resources: UiResources;
  /** The command the run stands for, drawn above the picture. */
  command?: string;
  /** One line under the picture, for example "An illustration of a run; names and timings are made up." */
  caption: string;
}

export default function FamilyReplay({
  lang,
  family,
  events,
  stepMs,
  holdMs = 3500,
  stepLabels,
  resources,
  command,
  caption,
}: FamilyReplayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(rootRef);
  const reduced = useReducedMotion();
  const [pass, setPass] = useState(0);
  // A new array per pass restarts the hook's replay from the first event.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `pass` is the restart signal
  const passEvents = useMemo(() => [...events], [events, pass]);
  const frame = useFixtureReplay({ events: passEvents, stepMs, loop: false, playing: onScreen });
  const ended = isEnded(frame);
  const label = useStepLabeler(stepLabels);
  useEffect(() => {
    if (reduced || !ended || !onScreen) return;
    const timer = window.setTimeout(() => setPass((n) => n + 1), holdMs);
    return () => window.clearTimeout(timer);
  }, [reduced, ended, onScreen, holdMs]);
  return (
    <UiRoot className="lv-replay">
      <UiI18nProvider lang={lang} resources={resources}>
        <div ref={rootRef} className="lv-replay__inner" data-family-replay={family}>
          {command && (
            <p className="lv-replay__command">
              <code>{command}</code>
            </p>
          )}
          <div className="lv-replay__art">
            <FamilyFrame
              family={family}
              frame={frame}
              stepLabels={stepLabels}
              className="lv-replay__figure"
            />
          </div>
          {frame.steps.length > 0 && (
            <ol className="lv-replay__steps" aria-hidden="true">
              {frame.steps.map((step) => (
                <li key={step.id} className="lv-replay__step" data-state={step.state}>
                  {label(step.id)}
                </li>
              ))}
            </ol>
          )}
          <p className="lv-replay__caption">{caption}</p>
        </div>
      </UiI18nProvider>
    </UiRoot>
  );
}
