/**
 * A run animation family under a sample chat's first command row: plays its fixture once at the run card's own
 * size, then holds the end frame. Paused while the chat is off screen; under prefers-reduced-motion it shows the
 * end frame at once.
 *
 * Until the picture draws its settled result line, the row's own state pill reads "Running" instead of its
 * stored outcome (running-mark.ts).
 */
import { useFixtureReplay } from '@rediacc/account-ui/run-animations/useFixtureReplay';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FamilyFrame } from './FamilyFrame';
import type { ReplayFamily } from './family-replay-data';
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

export function ChatRunReplay({ run, playing }: { run: ChatRun; playing: boolean }) {
  const frame = useFixtureReplay({ events: run.events, stepMs: run.stepMs, loop: false, playing });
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
