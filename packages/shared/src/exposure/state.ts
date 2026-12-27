/**
 * What of an app can be reached, and why: one row per address, the same in the engine's answer, in rdc, on the portal and for an AI (agent/plans/PLAN-apps-on-the-internet.md, Design 1 and 2).
 *
 * A state, source or kind this version does not know reads as closed, with `unread` naming the field, so a page can say "not known here" in place of a wrong word.
 */
import { z } from 'zod';

/** From strict to open. */
export const EXPOSURE_STATES = ['closed', 'private', 'login', 'public'] as const;
export type ExposureState = (typeof EXPOSURE_STATES)[number];

export const EXPOSURE_SOURCES = [
  'app',
  'default',
  'limit',
  'person',
  'automatic',
  'install',
] as const;
export type ExposureSource = (typeof EXPOSURE_SOURCES)[number];

export const EXPOSURE_KINDS = ['http', 'tcp', 'udp', 'editor'] as const;
export type ExposureKind = (typeof EXPOSURE_KINDS)[number];

const text = z.string().min(1);

const written = z.object({
  machine: text,
  /** `name` or `name:tag`. */
  repository: text,
  guid: text,
  /** The original, on a copy only. */
  copyOf: text.optional(),
  /** A host name, or a port with its protocol. */
  address: text,
  kind: z.string(),
  state: z.string(),
  source: z.string(),
  by: text.optional(),
  since: text.optional(),
  until: text.optional(),
  /** Paths that stay open in front of a login. */
  stillPublic: z.array(text).optional(),
  advisories: z.object({ open: z.number().int().min(0), worst: text.optional() }).optional(),
});

type Written = z.infer<typeof written>;

export interface ExposureRow extends Omit<Written, 'kind' | 'state' | 'source'> {
  kind: ExposureKind | 'unknown';
  state: ExposureState;
  source: ExposureSource | 'unknown';
  /** The fields this version could not read. The address counts as closed. */
  unread?: ('kind' | 'state' | 'source')[];
}

const isOneOf = <T extends string>(known: readonly T[], value: string): value is T =>
  (known as readonly string[]).includes(value);

/** A login exists for web addresses only. */
export const admitsLogin = (kind: ExposureRow['kind']): boolean =>
  kind === 'http' || kind === 'editor';

/** Reads one row. A row without its names is an error; a port with a login is a state that cannot be. */
export function parseExposureRow(value: unknown): ExposureRow {
  const { kind, state, source, ...row } = written.parse(value);
  const readKind = isOneOf(EXPOSURE_KINDS, kind) ? kind : 'unknown';
  const readSource = isOneOf(EXPOSURE_SOURCES, source) ? source : 'unknown';
  const isStateRead =
    isOneOf(EXPOSURE_STATES, state) && !(state === 'login' && !admitsLogin(readKind));
  const unread = [
    ...(readKind === 'unknown' ? (['kind'] as const) : []),
    ...(isStateRead ? [] : (['state'] as const)),
    ...(readSource === 'unknown' ? (['source'] as const) : []),
  ];
  return {
    ...row,
    kind: readKind,
    state: isStateRead && unread.length === 0 ? (state as ExposureState) : 'closed',
    source: readSource,
    ...(unread.length > 0 ? { unread } : {}),
  };
}

/** Above zero when `a` is more open than `b`. */
export const compareOpenness = (a: ExposureState, b: ExposureState): number =>
  EXPOSURE_STATES.indexOf(a) - EXPOSURE_STATES.indexOf(b);

/** Whether a change needs a person with a passkey. */
export const isMoreOpen = (from: ExposureState, to: ExposureState): boolean =>
  compareOpenness(to, from) > 0;
