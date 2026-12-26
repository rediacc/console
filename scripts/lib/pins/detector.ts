/**
 * The server detector follows renet's Go module graph.
 *
 * private/account commits `detect.wasm` and `detect-wasm.json`, built from private/renet by
 * `./build.sh detect_wasm`, and `detect-wasm.json` records the digest of the files that build
 * reads, private/renet's go.mod and go.sum among them (`./build.sh detect_wasm_inputs`).
 * check:ci-detect-wasm rebuilds from the gitlink and is red when the committed copy differs. So
 * any pin bump that writes renet's go.mod or go.sum stales the committed detector: on
 * 2026-12-15 the go-mod bump d44b9b777e left it stale and the gate's test red on the tip (the
 * same break was fixed by hand once before, private/account 23142ba8).
 *
 * The rule is one place, whichever driver wrote the file: a transaction whose plan writes or
 * steps declare private/renet go.mod or go.sum gets the rebuild as its last step, declaring
 * the two outputs, and check:ci-detect-wasm joins its gate run. A plan that already runs the
 * rebuild (toolchain:go's registry `derive`) is not given a second one. Pure.
 */
import { keyOf, type PinPlan, type PlanStep } from './driver.js';
import type { RepoPath } from './registry.js';

export const DETECTOR_GATE = 'check:ci-detect-wasm';

/** The renet files the detector digest reads that a pin bump can write. */
export const DETECTOR_INPUTS: readonly RepoPath[] = [
  { repo: 'private/renet', file: 'go.mod' },
  { repo: 'private/renet', file: 'go.sum' },
];

export const DETECTOR_OUTPUTS: readonly RepoPath[] = [
  { repo: 'private/account', file: 'src/services/forensics-detect/wasm/detect.wasm' },
  { repo: 'private/account', file: 'src/services/forensics-detect/wasm/detect-wasm.json' },
];

export const DETECTOR_STEP: PlanStep = {
  label: 'rebuild the server detector: renet go.mod or go.sum moved (check:ci-detect-wasm)',
  run: './build.sh detect_wasm ../account/src/services/forensics-detect/wasm',
  cwd: 'private/renet',
  writes: DETECTOR_OUTPUTS.map((p) => ({ ...p })),
};

/** The steps to append after `steps`: the detector rebuild when the run writes a detector input and no step already rebuilds it; otherwise none. */
export function detectorFollowers(
  plans: readonly Pick<PinPlan, 'writes'>[],
  steps: readonly PlanStep[]
): PlanStep[] {
  const inputs = new Set(DETECTOR_INPUTS.map(keyOf));
  const written = [...plans.flatMap((p) => p.writes), ...steps.flatMap((s) => s.writes)];
  if (!written.some((w) => inputs.has(keyOf(w)))) return [];
  const outputs = DETECTOR_OUTPUTS.map(keyOf);
  const rebuilt = steps.some((s) => outputs.every((o) => s.writes.some((w) => keyOf(w) === o)));
  return rebuilt ? [] : [{ ...DETECTOR_STEP, writes: DETECTOR_STEP.writes.map((w) => ({ ...w })) }];
}

/** The gate ids with check:ci-detect-wasm added when the followers rebuild the detector. */
export function detectorGates(ids: readonly string[], followers: readonly PlanStep[]): string[] {
  return followers.length > 0 && !ids.includes(DETECTOR_GATE) ? [...ids, DETECTOR_GATE] : [...ids];
}
