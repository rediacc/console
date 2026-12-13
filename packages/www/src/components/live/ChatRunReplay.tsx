/**
 * A run animation family under a sample chat's first command row: plays its fixture once at the run card's own
 * size, then holds the end frame (the row reports a finished run). Paused while the chat is off screen; under
 * prefers-reduced-motion it shows the end frame at once.
 */
import { useFixtureReplay } from '@rediacc/account-ui/run-animations/useFixtureReplay';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { FamilyFrame } from './FamilyFrame';
import type { ReplayFamily } from './family-replay-data';

/** One chat's run, resolved by the page (LiveChatStage.astro). */
export interface ChatRun {
  family: ReplayFamily;
  events: readonly WireEvent[];
  stepMs: number;
  stepLabels: Record<string, string>;
}

export function ChatRunReplay({ run, playing }: { run: ChatRun; playing: boolean }) {
  const frame = useFixtureReplay({ events: run.events, stepMs: run.stepMs, loop: false, playing });
  return (
    <div className="lv-run">
      <FamilyFrame
        family={run.family}
        frame={frame}
        stepLabels={run.stepLabels}
        className="lv-run__figure"
      />
    </div>
  );
}
