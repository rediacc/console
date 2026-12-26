/**
 * The overlay lookup the run index asks for (PLAN-run-animations D2): a command's step keys, relayed as
 * `run_planned` when renet sends none, and the `run_data` keys it may report. The overlays are the
 * hand-written JSON files of the shared package; a missing or unreadable directory yields no hints and
 * the run goes on unplanned.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { RunDataPolicy } from '@rediacc/shared/cli-contract/wire';
import { createRunIndex, type RunIndex, type RunIndexOptions } from './run-index.js';

export type OverlayHints = {
  planned?: readonly string[];
  dataPolicy?: RunDataPolicy;
};

interface OverlayShape {
  command?: unknown;
  steps?: unknown;
  data?: unknown;
}

/** The step keys the overlay's steps emit, each once, in first-seen order. */
function plannedKeys(steps: unknown): string[] {
  const planned: string[] = [];
  if (!Array.isArray(steps)) return planned;
  for (const step of steps as ({ emits?: unknown } | null)[]) {
    if (!Array.isArray(step?.emits)) continue;
    for (const key of step.emits) {
      if (typeof key === 'string' && !planned.includes(key)) planned.push(key);
    }
  }
  return planned;
}

/** The `data` keys the overlay reads from an event. */
function eventKeys(data: unknown): string[] {
  if (data === null || typeof data !== 'object') return [];
  return Object.entries(data)
    .filter(([, source]) => (source as { from?: unknown } | null)?.from === 'event')
    .map(([key]) => key);
}

/** The hints of one parsed overlay, or undefined when it names no step and no event data. */
function hintsOf(overlay: OverlayShape): OverlayHints | undefined {
  const planned = plannedKeys(overlay.steps);
  const allow = eventKeys(overlay.data);
  if (planned.length === 0 && allow.length === 0) return undefined;
  return {
    ...(planned.length > 0 ? { planned } : {}),
    // An overlay that declares no event data keeps `run_data` off for the command.
    dataPolicy: { allow },
  };
}

/** A lookup over already parsed overlays, keyed by the contract `pathKey`. */
export function overlayLookup(
  overlays: readonly unknown[]
): (pathKey: string) => OverlayHints | undefined {
  const table = new Map<string, OverlayHints>();
  for (const overlay of overlays) {
    const shape = overlay as OverlayShape | null;
    if (typeof shape?.command !== 'string') continue;
    const hints = hintsOf(shape);
    if (hints) table.set(shape.command, hints);
  }
  return (pathKey) => table.get(pathKey);
}

/** The overlays shipped in the shared package's build; empty when the directory cannot be read. */
export function readSharedOverlays(): unknown[] {
  try {
    // The package's entry is its built `dist/index.js`; the overlays are built beside it.
    const built = dirname(createRequire(import.meta.url).resolve('@rediacc/shared'));
    const dir = join(built, 'cli-contract', 'animations', 'overlay');
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown);
  } catch {
    return [];
  }
}

/** The lookup `createRunIndex` takes as `overlayFor`, over the shared package's overlays. */
export function sharedOverlayFor(): (pathKey: string) => OverlayHints | undefined {
  return overlayLookup(readSharedOverlays());
}

/**
 * The run index `rdc serve` runs with: the overlay's step keys stand in for a `run_planned` renet did
 * not send, and its event data keys bound `run_data`.
 */
export function createServeRunIndex(
  options: Omit<RunIndexOptions, 'overlayFor'> & {
    overlayFor?: RunIndexOptions['overlayFor'];
  }
): RunIndex {
  return createRunIndex({ overlayFor: sharedOverlayFor(), ...options });
}
