/**
 * What of an app can be reached, and why: one row per address, the same in the engine's answer, in rdc, on the portal and for an AI (agent/plans/PLAN-apps-on-the-internet.md, Design 1 and 2).
 *
 * A state this version does not know reads as `unknown`, and so does a login on a port, which cannot be. Whoever reads the list is told that the address may be open: "closed" would be a false comfort. The engine itself treats what it cannot read as closed. `unread` names the fields that were not known.
 */
import { z } from 'zod';

/** From strict to open. */
export const EXPOSURE_STATES = ['closed', 'private', 'login', 'public'] as const;
export type ExposureState = (typeof EXPOSURE_STATES)[number];
/** The state of an address as it was read. */
export type ReadState = ExposureState | 'unknown';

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
  state: ReadState;
  source: ExposureSource | 'unknown';
  /** The fields this version could not read. */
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
    state: isStateRead ? state : 'unknown',
    source: readSource,
    ...(unread.length > 0 ? { unread } : {}),
  };
}

/** What could not be read may be open, so it counts like `public`. */
const rank = (state: ReadState): number =>
  EXPOSURE_STATES.indexOf(state === 'unknown' ? 'public' : state);

/** Above zero when `a` is more open than `b`. */
export const compareOpenness = (a: ReadState, b: ReadState): number => rank(a) - rank(b);

/** Whether a change needs a person with a passkey. Nobody can ask for `unknown`, so only a known state is a goal. */
export const isMoreOpen = (from: ReadState, to: ExposureState): boolean =>
  compareOpenness(to, from) > 0;
