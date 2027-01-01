/**
 * The limits an organization sets on what of its apps can be reached (agent/plans/PLAN-apps-on-the-internet.md, Design 7): their form in the settings of a signed organization policy, and the judgement of a value an app asks for.
 *
 * A key that is absent sets no limit. A key whose value this version does not know reads as the strictest value: a limit nobody understands is still a limit.
 */
import {
  EXPOSURE_COPIES_START,
  type ExposureCopiesStart,
  type TightenResult,
} from '../policy/security-levels.js';
import { compareOpenness, EXPOSURE_STATES, type ExposureState, type ReadState } from './state.js';

export interface ExposureLimits {
  /** The most open start of a copy; `original` is no limit. */
  copiesStart: ExposureCopiesStart;
  /** Every app closes by itself on a critical hole, and none may switch that off. */
  autoClose: boolean;
  /** The most open state of an app; `public` is no limit, and 5.0.0 offers no other. */
  appState: ExposureState;
}

export const NO_EXPOSURE_LIMITS: ExposureLimits = {
  copiesStart: 'original',
  autoClose: false,
  appState: 'public',
};

/** The settings of a signed policy that carry the limits, under their registry keys. */
export const exposurePolicySettings = (limits: ExposureLimits) => ({
  'exposure.copiesStart': limits.copiesStart,
  'exposure.autoClose': limits.autoClose,
  'exposure.appState': limits.appState,
});

/** One member of a list that starts with its strictest. */
function readMember<T extends string>(known: readonly [T, ...T[]], value: unknown): T {
  return known.find((one) => one === value) ?? known[0];
}

export function readExposureLimits(settings: Readonly<Record<string, unknown>>): ExposureLimits {
  const read = <T>(key: string, none: T, parse: (value: unknown) => T): T =>
    Object.hasOwn(settings, key) ? parse(settings[key]) : none;
  return {
    copiesStart: read('exposure.copiesStart', NO_EXPOSURE_LIMITS.copiesStart, (value) =>
      readMember(EXPOSURE_COPIES_START, value)
    ),
    autoClose: read('exposure.autoClose', NO_EXPOSURE_LIMITS.autoClose, (value) => value !== false),
    appState: read('exposure.appState', NO_EXPOSURE_LIMITS.appState, (value) =>
      readMember(EXPOSURE_STATES, value)
    ),
  };
}

const refusal = (limits: ExposureLimits, requested: unknown) => ({
  ok: false as const,
  code: 'FLOOR_LOOSER' as const,
  key: 'exposure.copiesStart',
  floor: limits.copiesStart,
  requested,
});

/** Whether an address of a copy may have `requested`, at its start and at every later opening. */
export function judgeCopyState(limits: ExposureLimits, requested: ExposureState): TightenResult {
  const mostOpen = limits.copiesStart === 'original' ? 'public' : limits.copiesStart;
  if (compareOpenness(requested, mostOpen) <= 0) return { ok: true, value: requested };
  return refusal(limits, requested);
}

/**
 * Whether an app may have `requested` under "copies start as". `original` stands for the state the original has now, so it is judged again whenever a copy starts, and its refusal also names that state.
 */
export function judgeCopiesStart(
  limits: ExposureLimits,
  requested: ExposureCopiesStart,
  original: ReadState
): TightenResult & { state?: ReadState } {
  if (requested !== 'original') return judgeCopyState(limits, requested);
  // What could not be read may be open.
  const state = original === 'unknown' ? 'public' : original;
  if (judgeCopyState(limits, state).ok) return { ok: true, value: requested };
  return { ...refusal(limits, requested), state: original };
}
