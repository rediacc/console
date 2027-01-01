/**
 * A run animation family under a sample chat's first command row: plays its fixture once at the run card's own
 * size, then holds the end frame. Paused while the chat is off screen; under prefers-reduced-motion it shows the
 * end frame at once.
 *
 * Until the picture draws its settled result line, the row's own state pill reads "Running" instead of its
 * stored outcome (running-mark.ts).
 */
import { initialTimeline, reduceTimeline } from '@rediacc/account-ui/run-animations/run-timeline';
import { useFixtureReplay } from '@rediacc/account-ui/run-animations/useFixtureReplay';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { useContext, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FamilyFrame } from './FamilyFrame';
import type { ReplayFamily } from './family-replay-data';
import { FreshRows } from './fresh-rows';
import { useRunningMark } from './running-mark';

/** One chat's run, resolved by the page (player-chats.ts, chat-stage-data.ts chatRunsOf). */
export interface ChatRun {
  family: ReplayFamily;
  events: readonly WireEvent[];
  stepMs: number;
  stepLabels: Record<string, string>;
  /** The tool call id of the command row it plays under (picture-run.ts); the chat's first row without one. */
  at?: string;
}

/**
 * A picture under a row the frame drew something after (fresh-rows.ts) mounts anew on the run's end frame, which the
 * family draws settled at once, so no "Running" shows above a sentence that already tells the result.
 */
export function ChatRunReplay({ run, playing }: { run: ChatRun; playing: boolean }) {
  const fresh = useContext(FreshRows);
  const settled = fresh !== undefined && run.at !== undefined && !fresh.has(run.at);
  return (
    <RunPicture key={settled ? 'end' : 'play'} run={run} playing={playing} settled={settled} />
  );
}

function RunPicture({
  run,
  playing,
  settled,
}: {
  run: ChatRun;
  playing: boolean;
  settled: boolean;
}) {
  const replay = useFixtureReplay({
    events: run.events,
    stepMs: run.stepMs,
    loop: false,
    playing: playing && !settled,
  });
  const end = useMemo(
    () => run.events.reduce(reduceTimeline, initialTimeline()).frame,
    [run.events]
  );
  const frame = settled ? end : replay;
  const reduced = useReducedMotion();
  const { t } = useTranslation('aiTimeline');
  const ref = useRef<HTMLDivElement>(null);
  useRunningMark(ref, !reduced, t('commandRunning'));

  return (
    <div ref={ref} className="lv-run" data-run-picture>
      <FamilyFrame
        family={run.family}
        frame={frame}
        stepLabels={run.stepLabels}
        className="lv-run__figure"
      />
    </div>
  );
}
