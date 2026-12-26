/**
 * A run picture at rest: one family of the shared run animations drawn at its final frame, with the run's steps
 * in plain words beside it, as the home player's large picture ends (TabChatDemo.tsx TabPicture). Rendered on the
 * server only (RunStill.astro, no client directive): it ships no JavaScript, and the families' motion is static
 * because the run has ended (FamilyFrame.tsx).
 */
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { initialTimeline, reduceTimeline } from '@rediacc/account-ui/run-animations/run-timeline';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { FamilyFrame } from './FamilyFrame';
import type { ReplayFamily } from './family-replay-data';

export interface RunStillProps {
  lang: string;
  /** The console strings the family reads. */
  resources: UiResources;
  family: ReplayFamily;
  events: readonly WireEvent[];
  /** Plain labels of the steps the picture names, by step name; also the list beside the picture. */
  stepLabels: Readonly<Record<string, string>>;
  /** The steps listed beside the picture, in order. */
  shownSteps: readonly string[];
}

export default function RunStill({
  lang,
  resources,
  family,
  events,
  stepLabels,
  shownSteps,
}: RunStillProps) {
  const frame = events.reduce(reduceTimeline, initialTimeline()).frame;
  const listed = frame.steps.filter((s) => shownSteps.includes(s.id));
  return (
    <UiRoot>
      <UiI18nProvider lang={lang} resources={resources}>
        <div className="lv-tabpic lv-still">
          <div className="lv-tabpic__art">
            <FamilyFrame
              family={family}
              frame={frame}
              stepLabels={stepLabels}
              className="lv-replay__figure"
            />
          </div>
          {listed.length > 0 && (
            <ol className="lv-replay__steps lv-tabpic__steps" aria-hidden="true">
              {listed.map((s) => (
                <li key={s.id} className="lv-replay__step" data-state={s.state}>
                  {stepLabels[s.id] ?? s.id}
                </li>
              ))}
            </ol>
          )}
        </div>
      </UiI18nProvider>
    </UiRoot>
  );
}
