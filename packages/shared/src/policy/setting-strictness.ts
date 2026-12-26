/**
 * How two values of one security setting compare: the ways in which a setting may be stricter, the comparison under each of
 * them, and the refusal of a value that does not have the shape. The settings themselves are in security-levels.ts.
 */

/**
 * Which way is stricter.
 *
 * - `lower-stricter`: a number; `null` means off or unbounded and is the loosest (a session idle
 *   limit that is off), while `0` is the smallest number and so the strictest (unattended off).
 * - `higher-stricter`: a number; `null` is the loosest.
 * - `true-stricter`: a boolean.
 * - `superset-stricter`: a list of strings; more members is stricter, order is ignored.
 * - `{ order }`: one member of `order`, strongest first (step-up methods).
 * - `off-or-lower-cap`: `{ enabled, maxMinutes }`; off is the strictest whatever the cap, and two
 *   enabled values compare by cap, where a null cap is unbounded.
 */
export type SettingDirection =
  | 'lower-stricter'
  | 'higher-stricter'
  | 'true-stricter'
  | 'superset-stricter'
  | 'off-or-lower-cap'
  | { readonly order: readonly string[] };

export type SecurityLevelErrorCode = 'UNKNOWN_LEVEL' | 'UNKNOWN_SETTING' | 'INVALID_VALUE';

/** A refusal of a caller's input: an unknown level or key, or a value of the wrong shape. */
export class SecurityLevelError extends Error {
  readonly code: SecurityLevelErrorCode;
  constructor(code: SecurityLevelErrorCode, message: string) {
    super(message);
    this.name = 'SecurityLevelError';
    this.code = code;
  }
}

/** The refusal of a value of the wrong shape for `direction`. */
export function invalidSettingValue(
  direction: SettingDirection,
  value: unknown
): SecurityLevelError {
  const name = typeof direction === 'string' ? direction : `order ${direction.order.join('>')}`;
  return new SecurityLevelError('INVALID_VALUE', `${JSON.stringify(value)} is not a ${name} value`);
}

/** A number, or null for off/unbounded, read as +Infinity (the loosest for lower-stricter). */
function boundOrInfinity(direction: SettingDirection, value: unknown): number {
  if (value === null) return Number.POSITIVE_INFINITY;
  if (typeof value === 'number' && !Number.isNaN(value)) return value;
  throw invalidSettingValue(direction, value);
}

function stringList(direction: SettingDirection, value: unknown): Set<string> {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    throw invalidSettingValue(direction, value);
  }
  return new Set(value as string[]);
}

function capSwitch(direction: SettingDirection, value: unknown): { enabled: boolean; cap: number } {
  if (typeof value !== 'object' || value === null) throw invalidSettingValue(direction, value);
  const { enabled, maxMinutes } = value as { enabled?: unknown; maxMinutes?: unknown };
  if (typeof enabled !== 'boolean') throw invalidSettingValue(direction, value);
  if (maxMinutes !== null && (typeof maxMinutes !== 'number' || Number.isNaN(maxMinutes))) {
    throw invalidSettingValue(direction, value);
  }
  return { enabled, cap: maxMinutes ?? Number.POSITIVE_INFINITY };
}

type NamedDirection = Exclude<SettingDirection, { readonly order: readonly string[] }>;

function orderStricter(order: readonly string[], a: unknown, b: unknown): boolean {
  const ia = typeof a === 'string' ? order.indexOf(a) : -1;
  const ib = typeof b === 'string' ? order.indexOf(b) : -1;
  if (ia < 0) throw invalidSettingValue({ order }, a);
  if (ib < 0) throw invalidSettingValue({ order }, b);
  return ia <= ib;
}

function boolean(direction: SettingDirection, value: unknown): boolean {
  if (typeof value !== 'boolean') throw invalidSettingValue(direction, value);
  return value;
}

function boundOrMinusInfinity(direction: SettingDirection, value: unknown): number {
  return value === null ? Number.NEGATIVE_INFINITY : boundOrInfinity(direction, value);
}

const NAMED_STRICTER: Record<NamedDirection, (a: unknown, b: unknown) => boolean> = {
  'lower-stricter': (a, b) =>
    boundOrInfinity('lower-stricter', a) <= boundOrInfinity('lower-stricter', b),
  'higher-stricter': (a, b) =>
    boundOrMinusInfinity('higher-stricter', a) >= boundOrMinusInfinity('higher-stricter', b),
  'true-stricter': (a, b) => {
    const ba = boolean('true-stricter', a);
    const bb = boolean('true-stricter', b);
    return ba || !bb;
  },
  'superset-stricter': (a, b) => {
    const sa = stringList('superset-stricter', a);
    return [...stringList('superset-stricter', b)].every((v) => sa.has(v));
  },
  'off-or-lower-cap': (a, b) => {
    const ca = capSwitch('off-or-lower-cap', a);
    const cb = capSwitch('off-or-lower-cap', b);
    if (!ca.enabled) return true;
    return cb.enabled && ca.cap <= cb.cap;
  },
};

/** True when `a` is at least as strict as `b` under `direction`. Throws INVALID_VALUE on a mis-shaped value. */
export function stricterOrEqual(direction: SettingDirection, a: unknown, b: unknown): boolean {
  if (typeof direction === 'object') return orderStricter(direction.order, a, b);
  return NAMED_STRICTER[direction](a, b);
}
