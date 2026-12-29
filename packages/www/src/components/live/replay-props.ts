/**
 * Server side only (Astro frontmatter): the props of a run animation replay, from the shared package's synthetic
 * fixtures and the portal's console catalog. Never import this from an island: fixtures.ts globs every fixture
 * and reads the contract's zod schemas.
 */
import { fixtureEvents, listFixtures } from '@rediacc/account-ui/run-animations/fixtures';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import {
  inventRunData,
  pickScenario,
  type ReplayFamily,
  type RunData,
  stepNamesOf,
} from './family-replay-data';
import { pickStepLabels } from './replay-step-labels';

export interface ReplayRun {
  family: ReplayFamily;
  events: WireEvent[];
  stepLabels: Record<string, string>;
}

/**
 * One fixture scenario as a replay: the scenario asked for or the nearest one with events, the events with the
 * site's invented names (`data`, or a function of the scenario's events), and the catalog labels of its steps. Throws on an unknown fixture, so a renamed
 * fixture fails the build instead of drawing an empty stage.
 */
export function replayRun(
  family: ReplayFamily,
  fixture: string,
  scenario: string,
  consoleCatalog: Readonly<Record<string, unknown>>,
  data?: RunData | ((events: readonly WireEvent[]) => RunData)
): ReplayRun {
  const info = listFixtures().find((f) => f.family === family && f.fixture === fixture);
  if (!info) throw new Error(`No run animation fixture ${family}/${fixture}`);
  const picked = pickScenario(
    info.scenarios,
    scenario,
    (s) => fixtureEvents(family, fixture, s).length > 0
  );
  if (!picked) throw new Error(`Fixture ${family}/${fixture} has no scenario with events`);
  const raw = fixtureEvents(family, fixture, picked);
  const events = inventRunData(raw, typeof data === 'function' ? data(raw) : data);
  return { family, events, stepLabels: pickStepLabels(consoleCatalog, stepNamesOf(events)) };
}
