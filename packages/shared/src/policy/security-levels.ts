/**
 * The org security-level registry (PLAN-org-security-levels D1): one entry per security setting an
 * org owner or admin controls, with its class, scope, storage, how a preset treats it, which way is
 * stricter, its value at each level, and the SOC 2 and ISO 27001 controls it serves. Today the
 * `check:ci-security-levels` gate is its one reader; the account Worker and the portal read it as
 * the D4-D10 boxes land, and each enforcement site then reads its floor through `tightenOnly`, so
 * "per-person and per-team values may only tighten" is one function rather than one rule per route.
 *
 * Standard is today's admitted range: an org that never touched a knob meets Standard. Hardened and
 * Strict are floors a preset writes; tightening past a level keeps its label, loosening below the
 * applied level's floor reads `custom` (Open ruling 6).
 *
 * Entries land with their storage: a box that adds a security column registers it in the same
 * commit (the org_security_settings knobs of D4-D7, the approval window of R4, team isolation, and
 * renet enforcement once its plan stores an org value).
 */

import { STEP_UP_METHODS } from '../auth/step-up.js';
import type { PolicyRuleKey } from './schema.js';

/** The three presets, loosest first. */
export const SECURITY_LEVELS = ['standard', 'hardened', 'strict'] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

/** A computed or stamped posture: a preset, or `custom` once any floor of the applied one is unmet. */
export type PostureLabel = SecurityLevel | 'custom';
const CUSTOM_LABEL: PostureLabel = 'custom';

/** SOC 2 Trust Services Criteria the registry may cite (closed; checked against legal-soc2.md by X3). */
export const SOC2_CONTROLS = [
  'CC6.1',
  'CC6.2',
  'CC6.3',
  'CC6.6',
  'CC6.7',
  'CC7.2',
  'CC7.3',
  'CC8.1',
] as const;
export type Soc2Control = (typeof SOC2_CONTROLS)[number];

/** ISO/IEC 27001:2022 Annex A controls the registry may cite (closed; checked against legal-iso27001.md by X3). */
export const ISO27001_CONTROLS = [
  'A.5.15',
  'A.5.16',
  'A.5.17',
  'A.5.18',
  'A.5.24',
  'A.8.2',
  'A.8.5',
  'A.8.15',
  'A.8.16',
] as const;
export type Iso27001Control = (typeof ISO27001_CONTROLS)[number];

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

/**
 * Where a setting lives. A column setting names its table and every column its value spans (the
 * dangerous-allow switch and its cap are one setting over two columns). A sealed-policy setting
 * names its policy rule key, and the plaintext mirror the Worker reads once one exists (P3).
 */
export type SettingStorage =
  | { readonly table: string; readonly columns: readonly [string, ...string[]] }
  | {
      readonly policyKey: PolicyRuleKey;
      readonly mirror?: { readonly table: string; readonly column: string };
    };

/** How a preset treats the setting (D1). */
export type SettingApply =
  | { readonly mode: 'preset' }
  | { readonly mode: 'recommend'; readonly reason: string }
  | { readonly mode: 'excluded'; readonly reason: string }
  | { readonly mode: 'ceremony'; readonly fixLink: string };

export interface SecuritySetting {
  readonly key: string;
  readonly class:
    | 'identity'
    | 'session'
    | 'token'
    | 'membership'
    | 'notice'
    | 'config'
    | 'console'
    | 'repository';
  readonly scope: 'org' | 'store' | 'org-policy';
  readonly storage: SettingStorage;
  readonly apply: SettingApply;
  readonly direction: SettingDirection;
  /** Preset and recommend entries only: the floor at each level. */
  readonly levels?: {
    readonly standard: unknown;
    readonly hardened: unknown;
    readonly strict: unknown;
  };
  /** Who may only tighten below the org floor. */
  readonly tightenBy?: 'member' | 'team' | 'none';
  /** Checklist score weight. */
  readonly weight?: number;
  readonly controls: {
    readonly soc2: readonly Soc2Control[];
    readonly iso27001: readonly Iso27001Control[];
  };
}

/**
 * How a paid organization on the same account server may take a repository bound to this org
 * (PLAN-free-tier-org-binding ruling R15), strongest first: owner or support approval only, or
 * proof of possession followed by a 30-day or a 7-day window in which the owner and the security
 * contact are mailed and can reject.
 */
export const REPOSITORY_TAKEOVER_POLICIES = [
  'approval-only',
  'possession-30d',
  'possession-7d',
] as const;
export type RepositoryTakeoverPolicy = (typeof REPOSITORY_TAKEOVER_POLICIES)[number];

export const SECURITY_SETTINGS = [
  {
    // D4: every member must hold TOTP or a bound passkey (Open ruling 1), after the grace below.
    key: 'identity.twoFactorRequired',
    class: 'identity',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['two_factor_required'] },
    apply: { mode: 'preset' },
    direction: 'true-stricter',
    levels: { standard: false, hardened: true, strict: true },
    tightenBy: 'none',
    weight: 15,
    controls: { soc2: ['CC6.1', 'CC6.2'], iso27001: ['A.5.17', 'A.8.5'] },
  },
  {
    // D4: the enrolment grace in days. Standard is the loosest the server admits (30); the column
    // defaults to 14, which already meets Hardened.
    key: 'identity.twoFactorGraceDays',
    class: 'identity',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['two_factor_grace_days'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 30, hardened: 14, strict: 7 },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.1'], iso27001: ['A.8.5'] },
  },
  {
    // D5: minutes without a person present before a portal session ends; null (off) is the
    // loosest, so Standard is unbounded and the column defaults to null.
    key: 'session.idleMinutes',
    class: 'session',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['session_idle_minutes'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: null, hardened: 720, strict: 60 },
    tightenBy: 'none',
    weight: 10,
    controls: { soc2: ['CC6.1'], iso27001: ['A.8.5'] },
  },
  {
    // D5: hours after sign-in at which a portal session ends; null (off) is the loosest.
    key: 'session.absoluteHours',
    class: 'session',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['session_absolute_hours'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: null, hardened: 168, strict: 24 },
    tightenBy: 'none',
    weight: 10,
    controls: { soc2: ['CC6.1'], iso27001: ['A.8.5'] },
  },
  {
    // D6: the longest an API token may live, in days; 365 is the system maximum and Standard.
    key: 'token.apiMaxDays',
    class: 'token',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['api_token_max_days'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 365, hardened: 90, strict: 30 },
    tightenBy: 'none',
    weight: 10,
    controls: { soc2: ['CC6.1', 'CC6.2'], iso27001: ['A.5.17', 'A.8.5'] },
  },
  {
    // D6: a token with no expiry is refused while on; Standard allows one.
    key: 'token.apiExpiryRequired',
    class: 'token',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['api_token_expiry_required'] },
    apply: { mode: 'preset' },
    direction: 'true-stricter',
    levels: { standard: false, hardened: true, strict: true },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.1', 'CC6.2'], iso27001: ['A.5.18'] },
  },
  {
    // D6: the longest an agent grant may live, in days (enforced by box K2).
    key: 'token.agentGrantMaxDays',
    class: 'token',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['agent_grant_max_days'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 30, hardened: 7, strict: 1 },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.1', 'CC6.3'], iso27001: ['A.5.18', 'A.8.2'] },
  },
  {
    // D6: the longest an unattended window may run, in hours; 0 is off, the smallest and strictest
    // (enforced by box K3).
    key: 'console.unattendedMaxHours',
    class: 'console',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['unattended_max_hours'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 24, hardened: 12, strict: 8 },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.3', 'CC8.1'], iso27001: ['A.8.2'] },
  },
  {
    // D7: the optional security mails the org makes mandatory (a user's opt-out is overridden). The column is null (none) by default; a superset of keys is stricter. Hardened and Strict per Open ruling 7.
    key: 'notice.mandatorySecurityMails',
    class: 'notice',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['mandatory_security_mails'] },
    apply: { mode: 'preset' },
    direction: 'superset-stricter',
    levels: {
      standard: [],
      hardened: ['newDeviceLogin', 'failedLoginLockout'],
      strict: [
        'newDeviceLogin',
        'failedLoginLockout',
        'deviceCodeApproved',
        'apiTokenCreated',
        'sessionRevoked',
      ],
    },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC7.2'], iso27001: ['A.8.15'] },
  },
  {
    // D7: the email domains an invitation may go to (null is any, `*.example.com` admits subdomains). The values are org-specific, so no preset moves it and it carries no levels; the checklist recommends setting it.
    key: 'membership.inviteDomains',
    class: 'membership',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['invite_domains'] },
    apply: { mode: 'excluded', reason: 'org-specific values; the checklist recommends setting it' },
    direction: 'true-stricter',
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.2'], iso27001: ['A.5.16'] },
  },
  {
    // FB9 (ruling R15): the path by which a paid org takes a repository bound to this org; Standard
    // is proof of possession and a 7-day reject window, Strict admits only owner or support approval.
    key: 'repository.takeover',
    class: 'repository',
    scope: 'org',
    storage: { table: 'org_security_settings', columns: ['repository_takeover'] },
    apply: { mode: 'preset' },
    direction: { order: REPOSITORY_TAKEOVER_POLICIES },
    levels: { standard: 'possession-7d', hardened: 'possession-30d', strict: 'approval-only' },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.2', 'CC6.3'], iso27001: ['A.5.15', 'A.5.18'] },
  },
  {
    key: 'config.maxIdleLockMinutes',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['max_idle_lock_minutes'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 240, hardened: 60, strict: 15 },
    tightenBy: 'member',
    weight: 10,
    controls: { soc2: ['CC6.1'], iso27001: ['A.8.5'] },
  },
  {
    // PLAN-cli-approval-tap D5: the longest a passkey tap may keep a window open for window-eligible
    // gated commands; 0 forces a tap per command. The column defaults to 15 (migration 0231).
    key: 'config.approvalWindowMaxMinutes',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['approval_window_max_minutes'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 15, hardened: 5, strict: 0 },
    tightenBy: 'member',
    weight: 10,
    controls: { soc2: ['CC6.1', 'CC6.3'], iso27001: ['A.8.2', 'A.8.5'] },
  },
  {
    // Standard is the system maximum (enabled, 480 minutes), the loosest the server admits; the
    // column defaults to off, which meets every level. A null cap on an enabled row is unbounded.
    key: 'config.dangerousAllow',
    class: 'config',
    scope: 'store',
    storage: {
      table: 'config_stores',
      columns: ['dangerous_allow_enabled', 'dangerous_allow_max_minutes'],
    },
    apply: { mode: 'preset' },
    direction: 'off-or-lower-cap',
    levels: {
      standard: { enabled: true, maxMinutes: 480 },
      hardened: { enabled: true, maxMinutes: 60 },
      strict: { enabled: false, maxMinutes: null },
    },
    tightenBy: 'none',
    weight: 10,
    controls: { soc2: ['CC6.3', 'CC8.1'], iso27001: ['A.8.2'] },
  },
  {
    key: 'config.reinviteAfterKeyChange',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['reinvite_after_key_change'] },
    apply: { mode: 'preset' },
    direction: 'true-stricter',
    levels: { standard: false, hardened: false, strict: true },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.2', 'CC6.3'], iso27001: ['A.5.18'] },
  },
  {
    // Null on the org row means the weakest method; the loader reads it as 'password'.
    key: 'config.stepupMinimum',
    class: 'config',
    scope: 'org-policy',
    storage: { table: 'config_policies', columns: ['stepup_minimum'] },
    apply: { mode: 'preset' },
    direction: { order: STEP_UP_METHODS },
    levels: { standard: 'password', hardened: 'totp', strict: 'passkey' },
    tightenBy: 'none',
    weight: 10,
    controls: { soc2: ['CC6.1'], iso27001: ['A.5.17', 'A.8.5'] },
  },
  {
    // Sealed, so client-applied (D8); the plaintext mirror is what the Worker and the posture read.
    key: 'console.aiModesDisabled',
    class: 'console',
    scope: 'org-policy',
    storage: {
      policyKey: 'aiModesDisabled',
      mirror: { table: 'config_policies', column: 'ai_modes_disabled' },
    },
    apply: { mode: 'preset' },
    direction: 'superset-stricter',
    levels: { standard: [], hardened: ['skip'], strict: ['auto', 'skip'] },
    tightenBy: 'team',
    weight: 5,
    controls: { soc2: ['CC6.3', 'CC8.1'], iso27001: ['A.8.2'] },
  },
  {
    key: 'config.sshPassHorizonDays',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['ssh_pass_horizon_days'] },
    apply: { mode: 'preset' },
    direction: 'lower-stricter',
    levels: { standard: 7, hardened: 3, strict: 1 },
    tightenBy: 'none',
    weight: 5,
    controls: { soc2: ['CC6.1', 'CC6.2'], iso27001: ['A.5.18', 'A.8.5'] },
  },
  {
    key: 'config.requirePasskey',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['require_passkey'] },
    apply: { mode: 'ceremony', fixLink: '/account/config-storage/members' },
    direction: 'true-stricter',
    weight: 10,
    controls: { soc2: ['CC6.1'], iso27001: ['A.8.5'] },
  },
  {
    key: 'config.requireSeparateApprovalKey',
    class: 'config',
    scope: 'store',
    storage: { table: 'config_stores', columns: ['require_separate_approval_key'] },
    apply: { mode: 'ceremony', fixLink: '/account/settings/vault' },
    direction: 'true-stricter',
    weight: 10,
    controls: { soc2: ['CC6.1', 'CC6.3'], iso27001: ['A.8.2'] },
  },
  {
    // PLAN-config-modes D7: one config store per team, reached only through the owner's ceremony, so no preset writes it. Only `on` is isolation.
    key: 'config.teamIsolation',
    class: 'config',
    scope: 'org',
    storage: { table: 'config_org_settings', columns: ['team_isolation'] },
    apply: { mode: 'ceremony', fixLink: '/account/config-storage/isolation' },
    direction: { order: ['on', 'reverting', 'migrating', 'off'] },
    weight: 10,
    controls: { soc2: ['CC6.1', 'CC6.3'], iso27001: ['A.5.15'] },
  },
  {
    key: 'notice.securityContact',
    class: 'notice',
    scope: 'org',
    storage: { table: 'organizations', columns: ['security_contact_email'] },
    apply: { mode: 'ceremony', fixLink: '/account/settings/members' },
    direction: 'true-stricter',
    weight: 5,
    controls: { soc2: ['CC7.3'], iso27001: ['A.5.24'] },
  },
] as const satisfies readonly SecuritySetting[];

export type SecuritySettingKey = (typeof SECURITY_SETTINGS)[number]['key'];

/** The registry entry for `key`, or undefined for a key the registry does not hold. */
export function getSecuritySetting(key: string): SecuritySetting | undefined {
  return (SECURITY_SETTINGS as readonly SecuritySetting[]).find((s) => s.key === key);
}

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

export function isSecurityLevel(value: unknown): value is SecurityLevel {
  return typeof value === 'string' && (SECURITY_LEVELS as readonly string[]).includes(value);
}

function invalid(direction: SettingDirection, value: unknown): SecurityLevelError {
  const name = typeof direction === 'string' ? direction : `order ${direction.order.join('>')}`;
  return new SecurityLevelError('INVALID_VALUE', `${JSON.stringify(value)} is not a ${name} value`);
}

/** A number, or null for off/unbounded, read as +Infinity (the loosest for lower-stricter). */
function boundOrInfinity(direction: SettingDirection, value: unknown): number {
  if (value === null) return Number.POSITIVE_INFINITY;
  if (typeof value === 'number' && !Number.isNaN(value)) return value;
  throw invalid(direction, value);
}

function stringList(direction: SettingDirection, value: unknown): Set<string> {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    throw invalid(direction, value);
  }
  return new Set(value as string[]);
}

function capSwitch(direction: SettingDirection, value: unknown): { enabled: boolean; cap: number } {
  if (typeof value !== 'object' || value === null) throw invalid(direction, value);
  const { enabled, maxMinutes } = value as { enabled?: unknown; maxMinutes?: unknown };
  if (typeof enabled !== 'boolean') throw invalid(direction, value);
  if (maxMinutes !== null && (typeof maxMinutes !== 'number' || Number.isNaN(maxMinutes))) {
    throw invalid(direction, value);
  }
  return { enabled, cap: maxMinutes ?? Number.POSITIVE_INFINITY };
}

type NamedDirection = Exclude<SettingDirection, { readonly order: readonly string[] }>;

function orderStricter(order: readonly string[], a: unknown, b: unknown): boolean {
  const ia = typeof a === 'string' ? order.indexOf(a) : -1;
  const ib = typeof b === 'string' ? order.indexOf(b) : -1;
  if (ia < 0) throw invalid({ order }, a);
  if (ib < 0) throw invalid({ order }, b);
  return ia <= ib;
}

function boolean(direction: SettingDirection, value: unknown): boolean {
  if (typeof value !== 'boolean') throw invalid(direction, value);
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

export type TightenResult =
  | { ok: true; value: unknown }
  | { ok: false; code: 'FLOOR_LOOSER'; key: string; floor: unknown; requested: unknown };

/**
 * The value a per-person or per-team request may take under the org floor: the request when it is
 * at least as strict as the floor, else a FLOOR_LOOSER refusal naming both.
 */
export function tightenOnly(
  setting: SecuritySetting,
  orgFloor: unknown,
  requested: unknown
): TightenResult {
  if (stricterOrEqual(setting.direction, requested, orgFloor))
    return { ok: true, value: requested };
  return { ok: false, code: 'FLOOR_LOOSER', key: setting.key, floor: orgFloor, requested };
}

/** An org's current values, keyed by registry key; an absent key is not applicable to the org. */
export interface SecurityValues extends Partial<Record<SecuritySettingKey, unknown>> {}

/** The takeover path an org's setting admits: possession with a reject window, or approval only. */
export type RepositoryTakeover =
  | { policy: 'possession-7d' | 'possession-30d'; path: 'possession'; windowDays: 7 | 30 }
  | { policy: 'approval-only'; path: 'approval'; windowDays: null };

const TAKEOVER_PATHS: Record<RepositoryTakeoverPolicy, RepositoryTakeover> = {
  'possession-7d': { policy: 'possession-7d', path: 'possession', windowDays: 7 },
  'possession-30d': { policy: 'possession-30d', path: 'possession', windowDays: 30 },
  'approval-only': { policy: 'approval-only', path: 'approval', windowDays: null },
};

/**
 * The takeover path and reject window of the org whose values these are (ruling R15). An absent
 * or null value is an org that never touched the knob and reads Standard; any other value outside
 * REPOSITORY_TAKEOVER_POLICIES throws INVALID_VALUE.
 */
export function resolveRepositoryTakeover(values: SecurityValues): RepositoryTakeover {
  const raw = values['repository.takeover'];
  const policy = raw ?? 'possession-7d';
  if (typeof policy === 'string' && Object.hasOwn(TAKEOVER_PATHS, policy)) {
    return { ...TAKEOVER_PATHS[policy as RepositoryTakeoverPolicy] };
  }
  throw invalid({ order: REPOSITORY_TAKEOVER_POLICIES }, raw);
}

function presetEntries(values: SecurityValues): SecuritySetting[] {
  for (const key of Object.keys(values)) {
    if (!getSecuritySetting(key)) {
      throw new SecurityLevelError(
        'UNKNOWN_SETTING',
        `${key} is not a registered security setting`
      );
    }
  }
  return (SECURITY_SETTINGS as readonly SecuritySetting[]).filter(
    (s) => s.apply.mode === 'preset' && s.levels !== undefined && s.key in values
  );
}

function meetsLevel(
  entries: SecuritySetting[],
  values: SecurityValues,
  level: SecurityLevel
): boolean {
  return entries.every((s) =>
    stricterOrEqual(s.direction, values[s.key as SecuritySettingKey], s.levels?.[level])
  );
}

/** The highest level every floor of which `entries` meet, walking up from Standard. */
function highestMet(entries: SecuritySetting[], values: SecurityValues): SecurityLevel | null {
  // Nothing judged is no evidence of any floor: it meets the baseline only, never Strict.
  if (entries.length === 0) return 'standard';
  let meets: SecurityLevel | null = null;
  for (const level of SECURITY_LEVELS) {
    if (!meetsLevel(entries, values, level)) break;
    meets = level;
  }
  return meets;
}

export interface Posture {
  /** The applied level while every floor of it is met, else `custom`. */
  label: PostureLabel;
  /** The highest level every applicable floor of which is met; null when even Standard is not. */
  meets: SecurityLevel | null;
}

/**
 * The posture of an org (D8). `appliedLevel` is the stamped `posture_level`; null before the stamp,
 * when the label is whatever the values meet. With no applicable preset entry, `meets` is
 * `standard` (no floor is evidenced) and an applied stamp is kept, since none of its floors is
 * unmet. Throws UNKNOWN_LEVEL and UNKNOWN_SETTING.
 */
export function computePosture(values: SecurityValues, appliedLevel: PostureLabel | null): Posture {
  if (appliedLevel !== null && appliedLevel !== 'custom' && !isSecurityLevel(appliedLevel)) {
    throw new SecurityLevelError(
      'UNKNOWN_LEVEL',
      `${String(appliedLevel)} is not a security level`
    );
  }
  const entries = presetEntries(values);
  const meets = highestMet(entries, values);
  if (appliedLevel === null) return { label: meets ?? CUSTOM_LABEL, meets };
  if (appliedLevel === 'custom') return { label: 'custom', meets };
  return { label: meetsLevel(entries, values, appliedLevel) ? appliedLevel : 'custom', meets };
}

export interface LevelChange {
  key: SecuritySettingKey;
  from: unknown;
  to: unknown;
  /** `loosen` when the new value is less strict than the old; governance holds these (D10). */
  direction: 'tighten' | 'loosen';
}

export interface LevelPlan {
  target: SecurityLevel;
  changes: LevelChange[];
}

/**
 * The changes that move an org to `target` (D8): each applicable preset entry whose value differs
 * from the target's is set to it, in both directions, each change marked tighten or loosen.
 * Ceremonies, excluded entries and entries absent from `values` are never planned. The ONE function
 * both preview and apply call. Throws UNKNOWN_LEVEL (custom is not a target) and UNKNOWN_SETTING.
 */
export function planLevel(values: SecurityValues, target: SecurityLevel): LevelPlan {
  if (!isSecurityLevel(target)) {
    throw new SecurityLevelError('UNKNOWN_LEVEL', `${String(target)} is not a security level`);
  }
  const changes: LevelChange[] = [];
  for (const s of presetEntries(values)) {
    const key = s.key as SecuritySettingKey;
    const from = values[key];
    const to = s.levels?.[target];
    const tighter = stricterOrEqual(s.direction, to, from);
    const looser = stricterOrEqual(s.direction, from, to);
    // Equally strict both ways is the same effective value (an equal set, two switched-off caps).
    if (tighter && looser) continue;
    changes.push({ key, from, to, direction: tighter ? 'tighten' : 'loosen' });
  }
  return { target, changes };
}
