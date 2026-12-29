/**
 * check:ci-security-levels: the org security-level registry (packages/shared/src/policy/security-levels.ts)
 * and the account schema agree, and the registry is internally sound (PLAN-org-security-levels D2).
 *
 * WHY. Every org security knob lives on its own table and route. The registry is the one place that
 * says which way each knob is stricter and what each preset writes, and posture, presets, drift and the
 * compliance export all read it. A security column added without a registry entry is a knob no preset
 * moves and no checklist sees; an entry whose column was renamed reads nothing; a preset that loosens on
 * the way up is a "Hardened" that is weaker than Standard. Each of those is silent at runtime.
 *
 * THE CHECKS, in report order:
 *   coverage   every column of each watched table is a registry `storage` column (or mirror) or a
 *              NOT_SECURITY_COLUMNS line with its reason; every POLICY_RULE_KEYS entry is a registry
 *              `policyKey` or a POLICY_KEYS_OUTSIDE_LEVELS line with its reason; every storage table is
 *              watched; no column or key is claimed twice.
 *   stale      a registry storage, mirror, NOT_SECURITY_COLUMNS line or POLICY_KEYS_OUTSIDE_LEVELS line
 *              naming a table, column or policy key that does not exist.
 *   monotonic  every preset and recommend entry carries levels, and each has Hardened at least as
 *              strict as Standard and Strict at least as strict as Hardened.
 *   ceremony   a key in CEREMONY_KEYS is registered as `ceremony`; no ceremony or excluded entry carries
 *              levels; every `ceremony` entry is listed in CEREMONY_KEYS (the gate's independent witness).
 *   defaults   each preset or recommend entry's column default is AT LEAST AS STRICT as its Standard
 *              level (see DEFAULTS below).
 *   controls   every preset and recommend entry cites at least one SOC 2 and one ISO 27001 control.
 *
 * DEFAULTS: AT LEAST AS STRICT, NOT EQUAL. D2 asks that Standard EQUAL the column default, while D1
 * defines Standard as "today's admitted range" and puts the dangerous-allow Standard at "permitted, cap
 * 480" over a column that defaults to off. The landed registry test (R2) reads the off default as
 * meeting every level. Equality would therefore be red on the tree for a reason that is not a defect,
 * so the check is `stricterOrEqual(direction, default, standard)`: a default LOOSER than Standard fails
 * (an org that never touched the knob would not meet Standard), and a default STRICTER than Standard
 * passes but is PRINTED on every run, so the difference stays visible rather than absorbed.
 *
 * A null column default reads as the direction's loosest value: unbounded for the numeric directions,
 * the last member of an `order` (the registry's stepupMinimum note: null is the weakest method), the
 * empty list for a superset. A NOT NULL column with no default, or an SQL or function default, cannot be
 * compared and fails. A sealed-policy entry with no plaintext mirror has no column default; it is
 * printed as not compared.
 *
 * CONTROL FIRST. Every run merges the four planted defects of
 * packages/shared/src/policy/__fixtures__/security-levels-control.ts into the REAL registry and the
 * REAL schema and judges that world before the real one. Each plant must fire exactly its own finding
 * and the plants together nothing else, else the gate exits 1 naming the check that could not fire.
 * `SECURITY_LEVELS_CONTROL_DROP=<check>[,<check>]` withholds a plant while still expecting its finding;
 * it exists so the gate's own test can watch that refusal happen, and it can only make the gate red.
 *
 * Run: npx tsx scripts/gates/check-security-levels.ts [--selftest]
 *
 * ---- gate ----
 * step: Org security levels match the account schema
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a security column with no registry entry is a knob no preset moves and no checklist sees, and a preset that
 *      loosens on the way up is a Hardened weaker than Standard; both are silent at runtime (PLAN-org-security-levels D2)
 * ---- end gate ----
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { parseSync } from 'oxc-parser';
import {
  SECURITY_LEVELS_CONTROL_CHECKS,
  SECURITY_LEVELS_CONTROL_PLANTS,
  type SecurityLevelsControlPlant,
} from '../../packages/shared/src/policy/__fixtures__/security-levels-control.js';
import { POLICY_RULE_KEYS } from '../../packages/shared/src/policy/schema.js';
import {
  ISO27001_CONTROLS,
  SOC2_CONTROLS,
} from '../../packages/shared/src/policy/security-controls.js';
import {
  SECURITY_SETTINGS,
  type SecuritySetting,
} from '../../packages/shared/src/policy/security-levels.js';
import {
  type SettingDirection,
  stricterOrEqual,
} from '../../packages/shared/src/policy/setting-strictness.js';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, refuse, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';

const REGISTRY_REL = 'packages/shared/src/policy/security-levels.ts';
const GATE_REL = 'scripts/gates/check-security-levels.ts';

/** The account schema modules the watched tables are read from, relative to private/account. */
export const SCHEMA_FILES = ['src/db/schema.ts', 'src/db/config-schema.ts'] as const;

export interface WatchedTable {
  readonly table: string;
  /** Set while the table has not landed: its absence is printed, never a finding. */
  readonly pending?: string;
}

/** The tables whose every column is a security setting or says why not (D2 step 2). */
export const WATCHED_TABLES: readonly WatchedTable[] = [
  { table: 'config_stores' },
  { table: 'config_policies' },
  { table: 'organizations' },
  { table: 'org_security_settings' },
  { table: 'config_org_settings' },
];

/** Columns of watched tables that are not security settings, keyed `table.column`, each with its reason. */
export const NOT_SECURITY_COLUMNS: Readonly<Record<string, string>> = {
  'config_stores.id': 'row identity',
  'config_stores.org_id': 'row identity: the owning org',
  'config_stores.team_id':
    'row scope: the team a store belongs to; the setting itself is config_org_settings.team_isolation, registered as config.teamIsolation',
  'config_stores.sdk_master': 'key material, never an org-set value',
  'config_stores.server_secret': 'key material, never an org-set value',
  'config_stores.sdk_window_seconds':
    'a fixed SDK derivation parameter with no org-facing writer; not a knob an owner sets',
  'config_stores.encrypted_org_passphrase': 'key material, never an org-set value',
  'config_stores.server_recoverable_org_passphrase': 'key material, never an org-set value',
  'config_stores.cek_generation': 'a rotation counter moved by key rotation, not a setting',
  'config_stores.created_at': 'row bookkeeping',
  'config_stores.updated_at': 'row bookkeeping',
  'config_policies.id': 'row identity',
  'config_policies.config_store_id': 'row identity: the owning store',
  'config_policies.config_id': 'row identity: the governed config entry',
  'config_policies.team_id': 'row identity: null on the org row, the team otherwise',
  'config_policies.version': 'the compare-and-swap version of the sealed record',
  'config_policies.ciphertext':
    'the sealed policy document; its security keys are judged through POLICY_RULE_KEYS',
  'config_policies.cek_generation': 'the generation the record was sealed under',
  'config_policies.updated_by_user_id': 'row bookkeeping',
  'config_policies.updated_at': 'row bookkeeping',
  'organizations.id': 'row identity',
  'organizations.name': 'display name',
  'organizations.owner_user_id': 'ownership, moved only by a transfer, never by a level',
  'organizations.customer_id': 'billing identity',
  'organizations.data_region': 'data residency, chosen at creation; not a security level',
  'organizations.posture_level':
    'the derived label the one-time stamp writes (`meets` over the settings above); an output of the levels, not a setting an owner sets',
  'organizations.posture_stamped_at': 'when the one-time stamp wrote posture_level; bookkeeping',
  'organizations.console_executor_blocked_at': 'a root (operator) switch, not an org-set value',
  'organizations.ai_credits_blocked_at': 'a root (operator) switch, not an org-set value',
  'organizations.executor_placement': 'executor placement bookkeeping',
  'organizations.executor_relocated_at': 'executor placement bookkeeping',
  'organizations.executor_url': 'on-premise deployment wiring, not a level',
  'organizations.executor_ca_pem': 'on-premise deployment wiring, not a level',
  'organizations.audit_visible_from': 'support audit visibility, set by support',
  'organizations.audit_paid_seen_at': 'audit retention bookkeeping',
  'organizations.security_contact_name':
    'the display name beside security_contact_email; the contact ceremony is judged by the email',
  'organizations.ai_feedback_offers_off_at': 'a product preference (bug-report offers)',
  'organizations.ai_members_choose_model': 'a product preference (AI model choice)',
  'organizations.ai_allowed_models': 'a product preference (AI model list)',
  'organizations.ai_tell_names':
    'a privacy choice with its own text beside the switch, off until an owner or admin turns it on; it opens no access, and no level may turn it on or off',
  'organizations.ai_keeps_own_runs':
    'what the assistant may read of commands typed by hand, its own switch on the page of the assistant, with a passkey to open it again',
  'organizations.terminal_approval':
    'the passkey question of rdc in a terminal: a guard against mistakes only, which a changed rdc leaves out and which does not hold a person with the key of the machine, so no level counts it and no compliance page claims it; a plain switch, off only with a passkey',
  'organizations.advisory_broadcast_opt_out_at': 'a product preference (advisory broadcasts)',
  'organizations.value_statement_opt_out_at':
    'a product preference (the monthly value statement of a free plan)',
  'organizations.last_activity_at':
    'activity bookkeeping written by the system at most once an hour for the dormant sweep; never an owner-set value',
  'organizations.closed_at':
    'account lifecycle state: when the owner or the dormant sweep closed the org; an outcome of the close action, not a setting',
  'organizations.closed_by_user_id':
    'account lifecycle bookkeeping: the owner who closed the org, null for the dormant sweep',
  'organizations.close_reason':
    'account lifecycle bookkeeping: closed by the owner or the dormant sweep',
  'organizations.purge_after':
    'account lifecycle bookkeeping: the end of the 30-day restore window after closed_at',
  'organizations.purged_at':
    'account lifecycle bookkeeping: when the purge removed the closed org data',
  'organizations.retention_hold_at': 'a root (operator) switch, not an org-set value',
  'organizations.retention_hold_by': 'a root (operator) switch, not an org-set value',
  'organizations.retention_hold_reason': 'a root (operator) switch, not an org-set value',
  'organizations.security_hold_until':
    'a wait that the server sets after "This was not me" and that ends by itself, not an org-set value',
  'organizations.ever_paid_at': 'billing bookkeeping: when the org first paid',
  'organizations.paid_ended_at':
    'billing bookkeeping: when the org last returned from a paid plan to a no-charge one',
  'organizations.free_limits_suspended_at': 'a root (operator) switch, not an org-set value',
  'organizations.free_limits_suspended_by': 'a root (operator) switch, not an org-set value',
  'organizations.abuse_pool_id':
    'abuse linkage bookkeeping set by root when it pools orgs; not an org-set value',
  'organizations.dora_addendum_signed_at':
    'a contract fact root records when the org signs the DORA addendum; it moves a notice deadline and is not an org-set value',
  'organizations.created_at': 'row bookkeeping',
  'organizations.updated_at': 'row bookkeeping',
  'org_security_settings.org_id': 'row identity: the owning org',
  'org_security_settings.two_factor_deadline':
    'derived: the enabling instant plus identity.twoFactorGraceDays; DERIVED_COLUMN_WRITERS pins its one writer',
  'org_security_settings.updated_by_user_id': 'row bookkeeping',
  'org_security_settings.updated_at': 'row bookkeeping',
  'config_org_settings.org_id': 'row identity: the owning org',
  'config_org_settings.configs_per_team':
    'a product setting (how many configs one team may hold); neither value protects more than the other',
  'config_org_settings.updated_by_user_id': 'row bookkeeping',
  'config_org_settings.updated_at': 'row bookkeeping',
};

/** POLICY_RULE_KEYS that no level can name a value for, each with its reason. */
export const POLICY_KEYS_OUTSIDE_LEVELS: Readonly<Record<string, string>> = {
  commands: 'org-specific authorization content (which commands); no level can name a value',
  machines: 'org-specific authorization content (which machines); no level can name a value',
  repos: 'org-specific authorization content (which repos); no level can name a value',
  allowGrandRepos:
    'org-specific authorization content (which grand repos); no level can name a value',
  allowClusterOps:
    'org-specific authorization content (cluster operations); no level can name a value',
  mutationScopes:
    'org-specific authorization content (mutation classes); no level can name a value',
};

/**
 * The ceremonies of D1 that the registry holds today, as an independent witness: a preset must never
 * write them, so a flip of their `apply.mode` is a finding. Renet enforcement, owner
 * recovery and backup codes confirmed join this list in the box that registers them.
 */
export const CEREMONY_KEYS: readonly string[] = [
  'config.requirePasskey',
  'config.requireSeparateApprovalKey',
  'config.teamIsolation',
  'notice.securityContact',
];

/**
 * Derived columns the NOT_SECURITY_COLUMNS excuse rests on: each is an output of the levels, written
 * only by the files named here. An excuse that says "never set by an owner" is a claim; this pins it.
 */
export const DERIVED_COLUMN_WRITERS: Readonly<
  Record<string, { readonly keys: readonly string[]; readonly writers: readonly string[] }>
> = {
  'organizations.posture_level': {
    keys: ['postureLevel'],
    writers: ['src/services/org-security/stamp.ts'],
  },
  'organizations.posture_stamped_at': {
    keys: ['postureStampedAt'],
    writers: ['src/services/org-security/stamp.ts'],
  },
  'organizations.retention_hold_at': {
    keys: ['retentionHoldAt'],
    writers: [
      'src/services/account-lifecycle/lifecycle.service.ts',
      'src/services/account-lifecycle/retention-hold.ts',
    ],
  },
  'organizations.retention_hold_by': {
    keys: ['retentionHoldBy'],
    writers: [
      'src/services/account-lifecycle/lifecycle.service.ts',
      'src/services/account-lifecycle/retention-hold.ts',
    ],
  },
  'organizations.retention_hold_reason': {
    keys: ['retentionHoldReason'],
    writers: [
      'src/services/account-lifecycle/lifecycle.service.ts',
      'src/services/account-lifecycle/retention-hold.ts',
    ],
  },
  'organizations.security_hold_until': {
    keys: ['securityHoldUntil'],
    writers: ['src/services/account-lifecycle/security-wait.ts'],
  },
  'organizations.free_limits_suspended_at': {
    keys: ['freeLimitsSuspendedAt'],
    // The end of a stop of the free licenses, which root or a payment causes, clears the three columns.
    writers: [
      'src/services/abuse/abuse-admin.service.ts',
      'src/routes/root-abuse.ts',
      'src/services/stops/org-stop.service.ts',
    ],
  },
  'organizations.free_limits_suspended_by': {
    keys: ['freeLimitsSuspendedBy'],
    writers: [
      'src/services/abuse/abuse-admin.service.ts',
      'src/services/stops/org-stop.service.ts',
    ],
  },
  'organizations.abuse_pool_id': {
    keys: ['abusePoolId'],
    writers: [
      'src/services/abuse/abuse-admin.service.ts',
      'src/routes/root-abuse.ts',
      'src/services/stops/org-stop.service.ts',
    ],
  },
  'organizations.dora_addendum_signed_at': {
    keys: ['doraAddendumSignedAt'],
    writers: [
      'src/services/subscription-addon.service.ts',
      'src/routes/root-subscription-addons.ts',
    ],
  },
  'org_security_settings.two_factor_deadline': {
    keys: ['twoFactorDeadline'],
    writers: ['src/services/org-security/settings.service.ts'],
  },
};

/** The text of an UPDATE or INSERT before its own top-level WHERE: a WHERE inside parentheses (a subquery) does not end the assigned part. */
function assignedPart(stmt: string): string {
  let depth = 0;
  for (let i = 0; i < stmt.length; i++) {
    const c = stmt[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (
      depth === 0 &&
      /^where\b/i.test(stmt.slice(i, i + 6)) &&
      !/\w/.test(stmt[i - 1] ?? ' ')
    )
      return stmt.slice(0, i);
  }
  return stmt;
}

/**
 * A key position (`{ postureLevel: x }`, `postureLevel:` opening a line, shorthand `{ postureLevel }` or
 * `postureLevel,`) or the raw column name in the assigned part of an UPDATE or INSERT (`posture_level`,
 * before its top-level WHERE; a quoted key such as `{ 'postureLevel': x }` is a write too) is a write. A read is not: `organizations.postureLevel`, an import, a declaration, a
 * return, a destructuring (`{ postureLevel } = row`) and a SQL `WHERE posture_level = 1`. A computed key or a
 * SQL string built from pieces is beyond a text scan.
 */
export function derivedWriteFindings(
  sources: ReadonlyMap<string, string>,
  derived: typeof DERIVED_COLUMN_WRITERS = DERIVED_COLUMN_WRITERS
): string[] {
  const out: string[] = [];
  for (const [ref, d] of Object.entries(derived))
    for (const [rel, rawText] of sources) {
      if (d.writers.includes(rel) || rel === 'src/db/schema.ts') continue;
      // Only a module-specifier statement goes (`import x, { a } from '…'`, `export * from '…'`): `[^;]*` here once let an `export function` with no `;` swallow everything up to a later `.from(`.
      const text = rawText.replace(
        /^\s*(?:import|export)\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|[\w$]+\s*,?\s*)?(?:\{[^{}]*\})?\s*from\s*['"][^'"\n]*['"];?/gm,
        ''
      );
      const column = ref.slice(ref.indexOf('.') + 1);
      const rawRe = new RegExp(`\\b${column}\\b`);
      const rawWrite = [...text.matchAll(/\b(?:update|insert)\b[^;]{0,200}/gi)].some((m) =>
        rawRe.test(assignedPart(m[0]))
      );
      const patterns = [
        ...d.keys.map((key): [string, boolean] => [
          key,
          new RegExp(
            `(?:^|[{,])\\s*(?:${key}\\s*(?::|,|\\}(?!\\s*=[^=]))|(['"\`])${key}\\1\\s*:)`,
            'm'
          ).test(text),
        ]),
        [column, rawWrite],
      ] as const;
      for (const [key, hit] of patterns)
        if (hit)
          out.push(
            `${ref} is written in ${rel} (key ${key}); only ${d.writers.join(', ')} may write it`
          );
    }
  return out;
}

/** The named writers absent from the scanned sources: a scan that cannot see its writer passes on nothing. */
export function missingWriters(sources: ReadonlyMap<string, string>): string[] {
  const writers = [...new Set(Object.values(DERIVED_COLUMN_WRITERS).flatMap((d) => d.writers))];
  return writers.filter((wr) => !sources.has(wr));
}

/**
 * Every member of a Hono instance (hono's `dist/types/hono-base.d.ts`), sorted by how the root gate treats it.
 * A member in none of the lists is refused, and the test reads the installed hono's types to fail on one that
 * a hono upgrade adds unsorted.
 */
/** The members that register a route with its own argument list: the handler last, for `use` every argument. */
export const HONO_ROUTE_MEMBERS = [
  'get',
  'post',
  'put',
  'delete',
  'options',
  'patch',
  'query',
  'all',
  'on',
  'use',
] as const;
/** The members that return an instance and are followed down their chain; `route` and `mount` must take a same-file instance. */
export const HONO_CHAIN_MEMBERS = ['route', 'mount', 'basePath'] as const;
/** The members that register nothing: the serving and test entry points. */
export const HONO_INERT_MEMBERS = ['fetch', 'request', 'fire'] as const;
/**
 * The members refused outright: a handler that runs outside every route's own middleware (`onError`,
 * `notFound`), or a registration the judge cannot read (`router`, `routes`, `errorHandler`, `getPath`, `_basePath`).
 */
export const HONO_REFUSED_MEMBERS = [
  'onError',
  'notFound',
  'router',
  'routes',
  'errorHandler',
  'getPath',
  '_basePath',
] as const;

/** An oxc ESTree node: its type, its source span and its fields. */
interface AstNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [k: string]: unknown;
}

const isNode = (v: unknown): v is AstNode =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';

/** The fields that hold a type, never a value: an identifier under one is a type name, not a use. */
const TYPE_KEYS = new Set([
  'typeAnnotation',
  'typeArguments',
  'typeParameters',
  'superTypeArguments',
  'returnType',
  'implements',
]);
const TYPE_ONLY_NODES = new Set(['TSTypeAliasDeclaration', 'TSInterfaceDeclaration']);
const FUNCTION_NODES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);
/** The nodes that wrap a value without changing it, which the judge climbs through. */
const WRAPPERS = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ChainExpression',
]);

interface Visit {
  readonly node: AstNode;
  readonly parent: AstNode | undefined;
  readonly key: string;
  /** Inside a binding pattern (a declarator's name, a parameter, a catch), where an identifier declares a name. */
  readonly binding: boolean;
}

/** Every value node of the program with its parent and the field it sits in; type positions are left out. */
function valueNodes(program: AstNode): Visit[] {
  const out: Visit[] = [];
  const walk = (
    node: AstNode,
    parent: AstNode | undefined,
    key: string,
    binding: boolean
  ): void => {
    out.push({ node, parent, key, binding });
    if (TYPE_ONLY_NODES.has(node.type)) return;
    for (const [k, v] of Object.entries(node)) {
      if (TYPE_KEYS.has(k)) continue;
      // A pattern's default value and a computed key are values; a declarator's name, a parameter and a catch
      // parameter are bindings.
      const inner =
        (node.type === 'AssignmentPattern' && k === 'right') ||
        (node.type === 'Property' && k === 'key' && node.computed === true)
          ? false
          : binding ||
            (node.type === 'VariableDeclarator' && k === 'id') ||
            (/Function/.test(node.type) && k === 'params') ||
            (node.type === 'CatchClause' && k === 'param');
      if (Array.isArray(v)) {
        for (const item of v) if (isNode(item)) walk(item, node, k, inner);
      } else if (isNode(v)) walk(v, node, k, inner);
    }
  };
  walk(program, undefined, '', false);
  return out;
}

/** The names a binding pattern declares (`a`, `{ a, b: c }`, `[a, ...d]`, `a = 1`). */
function patternNames(p: unknown): string[] {
  if (!isNode(p)) return [];
  switch (p.type) {
    case 'Identifier':
      return [String(p.name)];
    case 'ObjectPattern':
      return (p.properties as AstNode[]).flatMap((q) =>
        patternNames(q.type === 'RestElement' ? q.argument : q.value)
      );
    case 'ArrayPattern':
      return (p.elements as unknown[]).flatMap(patternNames);
    case 'AssignmentPattern':
      return patternNames(p.left);
    case 'RestElement':
      return patternNames(p.argument);
    case 'TSParameterProperty':
      return patternNames(p.parameter);
    case 'TSQualifiedName':
      // `namespace a.b {}` declares `a`.
      return patternNames(p.left);
    default:
      return [];
  }
}

/** The TypeScript declarations that bind a value name: an enum, a namespace and an `import x = ...`. */
const TS_VALUE_DECLARATIONS = new Set([
  'TSEnumDeclaration',
  'TSModuleDeclaration',
  'TSImportEqualsDeclaration',
]);

/**
 * Every name the file declares, once per declaration: variables, parameters, functions, classes, catches, imports,
 * and the TypeScript enums, namespaces and import-equals.
 */
function declaredNames(visits: readonly Visit[]): string[] {
  const out: string[] = [];
  for (const { node } of visits) {
    if (TS_VALUE_DECLARATIONS.has(node.type)) out.push(...patternNames(node.id));
    if (node.type === 'VariableDeclarator') out.push(...patternNames(node.id));
    if (/Function/.test(node.type))
      for (const p of (node.params as unknown[] | undefined) ?? []) out.push(...patternNames(p));
    if (/^(?:Function|Class)(?:Declaration|Expression)$/.test(node.type))
      out.push(...patternNames(node.id));
    if (node.type === 'CatchClause') out.push(...patternNames(node.param));
    if (/^Import(?:Default|Namespace)?Specifier$/.test(node.type))
      out.push(...patternNames(node.local));
  }
  return out;
}

/** Whether an identifier at this place names a value in scope, rather than a key, a label or a declaration. */
function isReference({ parent, key, binding }: Visit): boolean {
  if (!parent || binding) return false;
  const t = parent.type;
  if (t === 'MemberExpression' && key === 'property') return parent.computed === true;
  if (
    /^(?:Property|MethodDefinition|PropertyDefinition|TSPropertySignature)$/.test(t) &&
    key === 'key'
  )
    return parent.computed === true;
  if (/Function|^Class/.test(t) && key === 'id') return false;
  if ((TS_VALUE_DECLARATIONS.has(t) || t === 'TSEnumMember') && key === 'id') return false;
  if (t.startsWith('Import') || (t === 'ExportSpecifier' && key === 'exported')) return false;
  if (/^(?:LabeledStatement|BreakStatement|ContinueStatement)$/.test(t)) return false;
  return true;
}

/**
 * Why a route file is not root-gated, or undefined when it is. The file is parsed (oxc, the parser the repo's
 * other source gates share; typescript 7 ships no in-process parser), so the judge reads real call, member and
 * binding nodes and a comment, a string or a line break cannot hide one.
 *
 * The file must bind `rootAuth()` and `requireRole('root')` with `const`, each name declared nowhere else (a
 * parameter of the same name would pass an ungated value under it). The Hono instances are every `new` of a
 * Hono class (any `...Hono`, or a local name imported as `Hono` from hono), every `createApp()`, every call on an
 * instance that returns one (a route, `route`, `mount`, `basePath`), every call of a helper that `return`s one (at
 * any depth), and every name bound to one. A Hono class name used other than by `new` (`extends Hono`, passed
 * along) is refused. A helper that returns an instance is called by its declared name (once declared) and used no
 * other way but a call or an `export { }`; a `return` of an instance from a function bound to no name (a callback,
 * a method, an IIFE) other than a default export is refused, since its caller is out of sight.
 *
 * Every use of an instance is judged where it sits, after climbing parentheses, casts, `!` and `?.`:
 * - a member: computed (`app['post']`, `app.get(...)?.['post']`) is refused, and a named one is sorted by
 *   HONO_ROUTE_MEMBERS, HONO_CHAIN_MEMBERS and HONO_INERT_MEMBERS (anything else refused). A route or chain member
 *   must be called on the spot, and its result is an instance judged the same way, which is how a chain is
 *   followed to its end.
 * - a route call: its leading path arguments (string, template or array literals) are skipped, and the next two
 *   arguments must be the `rootAuth()` and `requireRole('root')` names, in either order, so no middleware runs
 *   ahead of the gates; a non-`use` route needs a handler after them, and a spread argument is refused.
 * - `route`/`mount`: exactly two arguments, the second a same-file instance (for `mount` also its `.fetch`).
 * - a bare use passes only as a `const`/`let`/`var` name's whole initializer, a `return`, an `export default`, an
 *   expression statement, a `typeof`, or the target of a mount. Anywhere else (an argument to any other call,
 *   an inner arrow's result, an assignment, an object, a destructuring, `export { }`) routes could be added where
 *   the judge cannot follow, and it is refused.
 * - an instance no name holds (a build, or a call of a helper that returns one, through its chain) must end bound
 *   to a name, as the target of a mount, or in a `return` from a helper that is not exported and is called in this
 *   file (whose call is then judged the same way). Discarded, returned from an exported or uncalled function, or
 *   default-exported, it is counted as bound to no name and refused.
 *
 * A file oxc cannot parse, or one with no route, is refused: the safe direction.
 */
export function rootGateProblem(text: string): string | undefined {
  const parsed = parseSync('route.ts', text, { sourceType: 'module', lang: 'ts' });
  if (parsed.errors.length > 0)
    return `it does not parse (${parsed.errors[0]?.message ?? 'unknown error'}), so its routes cannot be read`;
  const visits = valueNodes(parsed.program as unknown as AstNode);
  const lineOf = (at: number): number => text.slice(0, at).split('\n').length;
  const parentOf = new Map<AstNode, Visit>(visits.map((v) => [v.node, v]));
  const name = (n: unknown): string | undefined =>
    isNode(n) && n.type === 'Identifier' ? String(n.name) : undefined;
  const unwrap = (n: AstNode): AstNode => {
    let cur = n;
    while (WRAPPERS.has(cur.type) && isNode(cur.expression)) cur = cur.expression;
    return cur;
  };
  /** The node's context: the first parent that is not a wrapper, the field it holds the value in, and the value. */
  const climb = (n: AstNode): { parent: AstNode | undefined; key: string; child: AstNode } => {
    let child = n;
    let v = parentOf.get(child);
    while (v?.parent && WRAPPERS.has(v.parent.type)) {
      child = v.parent;
      v = parentOf.get(child);
    }
    return { parent: v?.parent, key: v?.key ?? '', child };
  };

  // The gates: a const binding of rootAuth() and of requireRole('root'), each name declared once in the file.
  const gateName = (want: (init: AstNode) => boolean): string | undefined => {
    for (const { node, parent } of visits)
      if (
        node.type === 'VariableDeclarator' &&
        parent?.kind === 'const' &&
        isNode(node.init) &&
        want(unwrap(node.init))
      )
        return name(node.id);
    return undefined;
  };
  const callOf = (n: AstNode, callee: string): boolean =>
    n.type === 'CallExpression' && name(n.callee) === callee;
  const auth = gateName((n) => callOf(n, 'rootAuth') && (n.arguments as unknown[]).length === 0);
  if (!auth) return 'it never binds rootAuth() to a const name';
  const root = gateName((n) => {
    const args = n.arguments as AstNode[] | undefined;
    return (
      callOf(n, 'requireRole') &&
      args?.length === 1 &&
      args[0]?.type === 'Literal' &&
      args[0].value === 'root'
    );
  });
  if (!root) return "it never binds requireRole('root') to a const name";
  const declared = declaredNames(visits);
  for (const gate of [auth, root])
    if (declared.filter((d) => d === gate).length !== 1)
      return `the gate name ${gate} is declared more than once, so a use of it may not be the gate`;

  // The Hono classes: any `...Hono` name, and every local name imported as Hono from hono.
  const honoClasses = new Set<string>(['Hono']);
  for (const { node, parent } of visits)
    if (
      node.type === 'ImportSpecifier' &&
      name(node.imported) === 'Hono' &&
      parent?.type === 'ImportDeclaration' &&
      /^hono(?:\/|$)/.test(String((parent.source as AstNode | undefined)?.value ?? ''))
    )
      honoClasses.add(name(node.local) ?? '');
  const isHonoClass = (n: string | undefined): boolean =>
    n !== undefined && (honoClasses.has(n) || n.endsWith('Hono'));

  const routeMembers: readonly string[] = HONO_ROUTE_MEMBERS;
  const chainMembers: readonly string[] = HONO_CHAIN_MEMBERS;
  const inertMembers: readonly string[] = HONO_INERT_MEMBERS;
  const memberName = (m: AstNode): string | undefined =>
    m.computed ? undefined : name(m.property);
  /** A `new` of a Hono class or a createApp() call: an instance this node builds, not one a chain returns. */
  const builds = (n: AstNode): boolean => {
    if (n.type === 'NewExpression') {
      const c = unwrap(n.callee as AstNode);
      return isHonoClass(name(c) ?? (c.type === 'MemberExpression' ? memberName(c) : undefined));
    }
    if (n.type !== 'CallExpression') return false;
    const c = unwrap(n.callee as AstNode);
    return (
      name(c) === 'createApp' || (c.type === 'MemberExpression' && memberName(c) === 'createApp')
    );
  };
  const apps = new Set<string>();
  /** The names of the helpers that `return` an instance: a call of one is an instance like any other. */
  const factories = new Set<string>();
  const factoryCalled = (n: AstNode): boolean => {
    const callee = n.type === 'CallExpression' ? name(unwrap(n.callee as AstNode)) : undefined;
    return callee !== undefined && factories.has(callee);
  };
  /** Whether a value node is a Hono instance: built here, a name bound to one, a call of a helper that returns one, or a call on one that returns one. */
  const isInstance = (raw: AstNode): boolean => {
    const n = unwrap(raw);
    if (n.type === 'Identifier') return apps.has(String(n.name));
    if (builds(n) || factoryCalled(n)) return true;
    if (n.type !== 'CallExpression') return false;
    const c = unwrap(n.callee as AstNode);
    if (c.type !== 'MemberExpression') return false;
    const m = memberName(c);
    return (
      m !== undefined &&
      (routeMembers.includes(m) || chainMembers.includes(m)) &&
      isInstance(c.object as AstNode)
    );
  };
  /** The function a node sits in, at any depth. */
  const enclosingFunction = (n: AstNode): AstNode | undefined => {
    for (let v = parentOf.get(n); v?.parent; v = parentOf.get(v.parent))
      if (FUNCTION_NODES.has(v.parent.type)) return v.parent;
    return undefined;
  };
  /** The names a function is called by in this file: its own name, and the name its whole initializer binds. */
  const functionNames = (fn: AstNode): string[] => {
    const out: string[] = [];
    const own = name(fn.id);
    if (own) out.push(own);
    const { parent, key } = climb(fn);
    const bound = parent?.type === 'VariableDeclarator' && key === 'init' ? name(parent.id) : '';
    if (bound) out.push(bound);
    return out;
  };
  /** Every `return` of an instance, with the function it leaves. */
  const instanceReturns = (): Array<{ ret: AstNode; fn: AstNode | undefined }> =>
    visits
      .filter(
        ({ node }) =>
          node.type === 'ReturnStatement' && isNode(node.argument) && isInstance(node.argument)
      )
      .map(({ node }) => ({ ret: node, fn: enclosingFunction(node) }));
  for (let grew = true; grew; ) {
    grew = false;
    for (const { node } of visits) {
      const bound = name(node.id);
      if (
        node.type === 'VariableDeclarator' &&
        bound &&
        !apps.has(bound) &&
        isNode(node.init) &&
        isInstance(node.init)
      ) {
        apps.add(bound);
        grew = true;
      }
    }
    for (const { fn } of instanceReturns())
      for (const f of fn ? functionNames(fn) : [])
        if (!factories.has(f)) {
          factories.add(f);
          grew = true;
        }
  }
  if (apps.size === 0) return 'it builds no Hono app bound to a name';
  // A function that returns an instance and is called by no name (a callback, a method, an IIFE) hands the instance
  // to a caller the judge cannot see, which may add routes to it; only a default export has no caller in this file.
  for (const { ret, fn } of instanceReturns())
    if (
      !fn ||
      (functionNames(fn).length === 0 && climb(fn).parent?.type !== 'ExportDefaultDeclaration')
    )
      return `line ${lineOf(ret.start)} returns a Hono instance from a function bound to no name, so routes added on its result cannot be followed`;
  for (const f of factories)
    if (declared.filter((d) => d === f).length !== 1)
      return `the helper ${f} returns a Hono instance and its name is declared more than once, so a call of it may not be that helper`;

  // An instance no name holds: a build, or a call of a helper that returns one, followed through its chain. Its
  // routes are judged where they sit, but the instance itself must end up bound to a name, mounted, or returned
  // from a helper this file calls; otherwise the caller that receives it is out of sight.
  const anonymousFactories = new Set<string>();
  const anonymous = (raw: AstNode): boolean => {
    const n = unwrap(raw);
    if (builds(n)) return true;
    if (n.type !== 'CallExpression') return false;
    const c = unwrap(n.callee as AstNode);
    if (factoryCalled(n)) return anonymousFactories.has(name(c) ?? '');
    return c.type === 'MemberExpression' && anonymous(c.object as AstNode);
  };
  for (let grew = true; grew; ) {
    grew = false;
    for (const { ret, fn } of instanceReturns())
      if (fn && anonymous(ret.argument as AstNode))
        for (const f of functionNames(fn))
          if (!anonymousFactories.has(f)) {
            anonymousFactories.add(f);
            grew = true;
          }
  }
  const calledFactories = new Set<string>();
  for (const { node } of visits)
    if (node.type === 'CallExpression' && factoryCalled(node))
      calledFactories.add(name(unwrap(node.callee as AstNode)) ?? '');
  const exportedNames = new Set<string>();
  for (const { node } of visits)
    if (node.type === 'ExportSpecifier') exportedNames.add(name(node.local) ?? '');
  /** Whether a function leaves the file: a default export, or exported under any name it is called by. */
  const exported = (fn: AstNode): boolean => {
    const { parent } = climb(fn);
    if (parent?.type === 'ExportDefaultDeclaration' || parent?.type === 'ExportNamedDeclaration')
      return true;
    if (parent?.type === 'VariableDeclarator') {
      const declaration = parentOf.get(parent)?.parent;
      if (declaration && climb(declaration).parent?.type === 'ExportNamedDeclaration') return true;
    }
    return functionNames(fn).some((f) => exportedNames.has(f));
  };
  /** Whether a `return` hands its instance to a caller in this file: a helper, not exported, called here. */
  const returnsToCaller = (ret: AstNode): boolean => {
    const fn = enclosingFunction(ret);
    return (
      fn !== undefined && !exported(fn) && functionNames(fn).some((f) => calledFactories.has(f))
    );
  };
  const anon = new Set<AstNode>();
  const unbound: AstNode[] = [];

  // The uses to judge: every instance a node starts (a reference to an instance name, a `new`, a createApp()),
  // and every Hono class name.
  const starts: AstNode[] = [];
  for (const visit of visits) {
    const { node, parent, key } = visit;
    if (node.type === 'Identifier' && isReference(visit)) {
      const n = String(node.name);
      if (apps.has(n)) starts.push(node);
      else if (factories.has(n)) {
        const use = climb(node);
        const called = use.parent?.type === 'CallExpression' && use.key === 'callee';
        if (!called && use.parent?.type !== 'ExportSpecifier')
          return `line ${lineOf(node.start)} uses the helper ${n}, which returns a Hono instance, other than by calling it, so routes added on its result cannot be followed`;
      } else if (isHonoClass(n) && !(parent?.type === 'NewExpression' && key === 'callee'))
        return `line ${lineOf(node.start)} uses the Hono class ${n} other than by new, so its instances cannot be followed`;
    } else if (builds(node) || factoryCalled(node)) {
      starts.push(node);
      if (anonymous(node)) anon.add(node);
    }
  }

  const mountTargets = new Set<AstNode>();
  const middlewareOf = (
    member: string,
    args: readonly AstNode[],
    at: number
  ): string | undefined => {
    if (args.some((a) => a.type === 'SpreadElement'))
      return `the route at line ${lineOf(at)} (.${member}()) spreads an argument, which can hide middleware ahead of the gates`;
    const isPath = (a: AstNode): boolean => {
      const u = unwrap(a);
      return (
        (u.type === 'Literal' && typeof u.value === 'string') ||
        u.type === 'TemplateLiteral' ||
        (u.type === 'ArrayExpression' &&
          (u.elements as unknown[]).every((e) => isNode(e) && isPath(e)))
      );
    };
    let k = 0;
    while (k < args.length && isPath(args[k] as AstNode)) k++;
    const gates = args.slice(k, k + 2).map((a) => name(unwrap(a)));
    const shown = args[0] && isPath(args[0]) ? text.slice(args[0].start, args[0].end) : '';
    for (const [label, gate] of [
      ['rootAuth()', auth],
      ["requireRole('root')", root],
    ] as const)
      if (!gates.includes(gate))
        return `the route at line ${lineOf(at)} (.${member}(${shown}, ...)) lacks ${label} (${gate}) as one of its first two middleware`;
    if (member !== 'use' && args.length < k + 3)
      return `the route at line ${lineOf(at)} (.${member}(${shown}, ...)) has no handler after its gates`;
    return undefined;
  };

  let routes = 0;
  const judged = new Set<AstNode>();
  const queue = [...starts];
  const handoff = (n: AstNode, what: string): string =>
    `line ${lineOf(n.start)} hands the Hono instance ${what} somewhere the judge cannot follow`;
  const label = (n: AstNode): string =>
    text.slice(n.start, n.end).replace(/\s+/g, ' ').slice(0, 60);
  // Mount targets are marked before the bare uses are judged, so a target is known whichever comes first.
  const verdicts: Array<() => string | undefined> = [];
  while (queue.length > 0) {
    const use = queue.shift() as AstNode;
    if (judged.has(use)) continue;
    judged.add(use);
    const { parent, key, child } = climb(use);
    if (parent?.type === 'MemberExpression' && key === 'object') {
      const member = memberName(parent);
      if (member === undefined)
        return `line ${lineOf(parent.start)} reads ${label(child)} by a computed member, which the judge cannot sort`;
      if (inertMembers.includes(member)) continue;
      if (!(routeMembers.includes(member) || chainMembers.includes(member)))
        return `line ${lineOf(parent.start)} uses .${member} of a Hono instance, which ${
          (HONO_REFUSED_MEMBERS as readonly string[]).includes(member)
            ? 'registers a handler outside the own middleware of every route, or one the judge cannot read'
            : 'is not a route, a mount or a basePath the judge reads'
        }`;
      const call = climb(parent);
      if (call.parent?.type !== 'CallExpression' || call.key !== 'callee')
        return `line ${lineOf(parent.start)} reads .${member} of a Hono instance without calling it there, so what it registers cannot be judged`;
      const args = call.parent.arguments as AstNode[];
      if (member === 'route' || member === 'mount') {
        const target = args[1] ? unwrap(args[1]) : undefined;
        const ok =
          args.length === 2 &&
          target !== undefined &&
          (isInstance(target) ||
            (member === 'mount' &&
              target.type === 'MemberExpression' &&
              memberName(target) === 'fetch' &&
              isInstance(target.object as AstNode)));
        if (!ok)
          return `the mount at line ${lineOf(call.parent.start)} (${label(call.parent)}) is not of a Hono instance built in this file, so its routes cannot be judged`;
        if (target) mountTargets.add(target);
      } else if (member !== 'basePath') {
        const problem = middlewareOf(member, args, call.parent.start);
        if (problem) return problem;
        routes++;
      }
      if (anon.has(use)) anon.add(call.parent);
      queue.push(call.parent);
      continue;
    }
    verdicts.push(() => {
      const mounted = mountTargets.has(unwrap(child)) || mountTargets.has(use);
      if (parent?.type === 'VariableDeclarator' && key === 'init')
        return name(parent.id) ? undefined : handoff(use, `${label(child)} to a destructuring`);
      if (
        anon.has(use) &&
        !mounted &&
        !(parent?.type === 'ReturnStatement' && returnsToCaller(parent))
      )
        if (
          parent?.type === 'ReturnStatement' ||
          parent?.type === 'ExportDefaultDeclaration' ||
          parent?.type === 'ExpressionStatement' ||
          (parent?.type === 'UnaryExpression' && parent.operator === 'typeof')
        ) {
          unbound.push(use);
          return undefined;
        }
      if (parent?.type === 'ReturnStatement' || parent?.type === 'ExportDefaultDeclaration')
        return undefined;
      if (parent?.type === 'ExpressionStatement') return undefined;
      if (parent?.type === 'UnaryExpression' && parent.operator === 'typeof') return undefined;
      if (mounted) return undefined;
      return handoff(use, label(child));
    });
  }
  for (const verdict of verdicts) {
    const problem = verdict();
    if (problem) return problem;
  }
  if (unbound.length > 0)
    return `it builds ${unbound.length} Hono instance(s) bound to no name (line ${unbound
      .map((u) => lineOf(u.start))
      .join(
        ', '
      )}), whose routes cannot be followed; bind each to a name that is mounted, or return it from a helper whose call is bound`;
  if (routes === 0) return 'it registers no route, so there is nothing to prove gated';
  return undefined;
}

/**
 * A route file named as a writer of a derived column is excused from the write scan, which is safe only when
 * no owner can reach it: it must be a root-gated route file. Every `src/routes/` writer in DERIVED_COLUMN_WRITERS
 * is judged by `rootGateProblem`; a service writer is not a route and is not judged here.
 */
export function rootGateFindings(
  sources: ReadonlyMap<string, string>,
  derived: typeof DERIVED_COLUMN_WRITERS = DERIVED_COLUMN_WRITERS
): string[] {
  const routeWriters = new Set(
    Object.values(derived).flatMap((d) => d.writers.filter((wr) => wr.startsWith('src/routes/')))
  );
  const out: string[] = [];
  for (const rel of routeWriters) {
    const text = sources.get(rel);
    if (text === undefined) continue; // missingWriters names an absent writer
    const problem = rootGateProblem(text);
    if (problem)
      out.push(
        `${rel} is a named writer of a root-only column but is not a root-gated route file: ${problem}`
      );
  }
  return out;
}

export function readAccountSources(accountRoot: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.ts') && !/\.(test|spec)\.ts$/.test(e.name))
        out.set(
          path.relative(accountRoot, full).split(path.sep).join('/'),
          fs.readFileSync(full, 'utf8')
        );
    }
  };
  const src = path.join(accountRoot, 'src');
  if (fs.existsSync(src)) walk(src);
  return out;
}

export interface ColumnInfo {
  readonly name: string;
  readonly hasDefault: boolean;
  readonly default: unknown;
  readonly notNull: boolean;
}

export interface World {
  readonly settings: readonly SecuritySetting[];
  readonly tables: ReadonlyMap<string, ReadonlyMap<string, ColumnInfo>>;
  readonly watched: readonly WatchedTable[];
  readonly notSecurityColumns: Readonly<Record<string, string>>;
  readonly policyKeys: readonly string[];
  readonly policyKeysOutsideLevels: Readonly<Record<string, string>>;
  readonly ceremonyKeys: readonly string[];
}

export const CHECKS = [
  'coverage',
  'stale',
  'monotonic',
  'ceremony',
  'defaults',
  'controls',
] as const;
export type CheckName = (typeof CHECKS)[number];

export interface Finding {
  readonly check: CheckName;
  readonly subject: string;
  readonly message: string;
  readonly fix: string;
}

export const findingId = (f: { check: string; subject: string }): string =>
  `${f.check}:${f.subject}`;

export interface Report {
  readonly findings: Finding[];
  /** Entries whose column default is strictly stricter than Standard: passes, printed every run. */
  readonly stricterDefaults: string[];
  /** Entries with levels whose default could not be read from a column (sealed key, no mirror). */
  readonly uncomparedDefaults: string[];
  readonly comparedDefaults: number;
  readonly watchedPresent: string[];
  readonly watchedPending: string[];
  readonly columnsSeen: number;
  readonly columnsRegistered: number;
  readonly columnsExcused: number;
}

const isColumnStorage = (
  s: SecuritySetting['storage']
): s is { readonly table: string; readonly columns: readonly [string, ...string[]] } =>
  'table' in s;

/** Every `table.column` a setting claims: its storage columns, or its policy mirror. */
export function claimedColumns(setting: SecuritySetting): string[] {
  const s = setting.storage;
  if (isColumnStorage(s)) return s.columns.map((c) => `${s.table}.${c}`);
  return s.mirror ? [`${s.mirror.table}.${s.mirror.column}`] : [];
}

const hasLevels = (s: SecuritySetting): boolean => s.levels !== undefined;
const levelled = (s: SecuritySetting): boolean =>
  s.apply.mode === 'preset' || s.apply.mode === 'recommend';

function dotted(ref: string): [string, string] {
  const i = ref.indexOf('.');
  return [ref.slice(0, i), ref.slice(i + 1)];
}

function columnExists(
  tables: ReadonlyMap<string, ReadonlyMap<string, ColumnInfo>>,
  ref: string
): boolean {
  const [t, c] = dotted(ref);
  return tables.get(t)?.has(c) ?? false;
}

export function checkCoverage(w: World): Finding[] {
  const out: Finding[] = [];
  const claims = new Map<string, string[]>();
  const keys = new Map<string, number>();
  for (const s of w.settings) {
    keys.set(s.key, (keys.get(s.key) ?? 0) + 1);
    for (const ref of claimedColumns(s)) claims.set(ref, [...(claims.get(ref) ?? []), s.key]);
    const table = isColumnStorage(s.storage) ? s.storage.table : s.storage.mirror?.table;
    if (table !== undefined && !w.watched.some((t) => t.table === table)) {
      out.push({
        check: 'coverage',
        subject: `${s.key}@${table}`,
        message: `${s.key} stores on ${table}, which is not a watched table, so its sibling columns go unjudged`,
        fix: `add { table: '${table}' } to WATCHED_TABLES in ${GATE_REL} and classify its columns`,
      });
    }
  }
  for (const [key, n] of keys) {
    if (n > 1)
      out.push({
        check: 'coverage',
        subject: key,
        message: `${key} is registered ${n} times`,
        fix: `keep one entry for ${key} in ${REGISTRY_REL}`,
      });
  }
  for (const [ref, owners] of claims) {
    if (owners.length > 1)
      out.push({
        check: 'coverage',
        subject: ref,
        message: `${ref} is the storage of ${owners.length} entries (${owners.join(', ')})`,
        fix: 'one column is one setting; merge the entries or give each its own column',
      });
  }
  for (const wt of w.watched) {
    const cols = w.tables.get(wt.table);
    if (!cols) {
      if (!wt.pending)
        out.push({
          check: 'coverage',
          subject: wt.table,
          message: `watched table ${wt.table} is not in the account schema (${SCHEMA_FILES.join(', ')})`,
          fix: `correct the name in WATCHED_TABLES of ${GATE_REL}, or mark it pending with the box that lands it`,
        });
      continue;
    }
    for (const col of cols.keys()) {
      const ref = `${wt.table}.${col}`;
      const claimed = claims.has(ref);
      const excused = Object.hasOwn(w.notSecurityColumns, ref);
      if (claimed && excused) {
        out.push({
          check: 'coverage',
          subject: ref,
          message: `${ref} is both registered (${claims.get(ref)?.join(', ')}) and listed in NOT_SECURITY_COLUMNS`,
          fix: `delete its NOT_SECURITY_COLUMNS line in ${GATE_REL}`,
        });
      } else if (!claimed && !excused) {
        out.push({
          check: 'coverage',
          subject: ref,
          message: `${ref} is a column of a watched table that no registry entry stores`,
          fix: `register it in ${REGISTRY_REL} in the commit that adds it, or, if it is not a security setting, add it to NOT_SECURITY_COLUMNS in ${GATE_REL} with the reason`,
        });
      }
    }
  }
  const policyClaims = new Set(
    w.settings.flatMap((s) => (isColumnStorage(s.storage) ? [] : [s.storage.policyKey as string]))
  );
  for (const key of w.policyKeys) {
    const claimed = policyClaims.has(key);
    const excused = Object.hasOwn(w.policyKeysOutsideLevels, key);
    if (claimed && excused)
      out.push({
        check: 'coverage',
        subject: `policy:${key}`,
        message: `policy key ${key} is both registered and listed in POLICY_KEYS_OUTSIDE_LEVELS`,
        fix: `delete its POLICY_KEYS_OUTSIDE_LEVELS line in ${GATE_REL}`,
      });
    else if (!claimed && !excused)
      out.push({
        check: 'coverage',
        subject: `policy:${key}`,
        message: `policy rule key ${key} is neither registered nor excluded`,
        fix: `register it in ${REGISTRY_REL}, or add it to POLICY_KEYS_OUTSIDE_LEVELS in ${GATE_REL} with the reason`,
      });
  }
  return out;
}

export function checkStale(w: World): Finding[] {
  const out: Finding[] = [];
  for (const s of w.settings) {
    const st = s.storage;
    const missing: string[] = [];
    if (isColumnStorage(st)) {
      if (!w.tables.has(st.table)) missing.push(`table ${st.table}`);
      else
        for (const c of st.columns)
          if (!columnExists(w.tables, `${st.table}.${c}`)) missing.push(`column ${st.table}.${c}`);
    } else {
      if (!w.policyKeys.includes(st.policyKey)) missing.push(`policy key ${st.policyKey}`);
      if (st.mirror && !columnExists(w.tables, `${st.mirror.table}.${st.mirror.column}`))
        missing.push(`mirror column ${st.mirror.table}.${st.mirror.column}`);
    }
    if (missing.length > 0)
      out.push({
        check: 'stale',
        subject: s.key,
        message: `${s.key} stores on ${missing.join(', ')}, which does not exist`,
        fix: `point ${s.key} in ${REGISTRY_REL} at the column that holds it, or delete the entry with its knob`,
      });
  }
  const pendingAbsent = new Set(
    w.watched.filter((t) => t.pending && !w.tables.has(t.table)).map((t) => t.table)
  );
  for (const ref of Object.keys(w.notSecurityColumns)) {
    const [t] = dotted(ref);
    if (pendingAbsent.has(t)) continue;
    if (!w.watched.some((x) => x.table === t) || !columnExists(w.tables, ref))
      out.push({
        check: 'stale',
        subject: `not-security:${ref}`,
        message: `NOT_SECURITY_COLUMNS names ${ref}, which is not a column of a watched table`,
        fix: `delete the line from ${GATE_REL}`,
      });
  }
  for (const key of Object.keys(w.policyKeysOutsideLevels))
    if (!w.policyKeys.includes(key))
      out.push({
        check: 'stale',
        subject: `policy-outside:${key}`,
        message: `POLICY_KEYS_OUTSIDE_LEVELS names ${key}, which is not a POLICY_RULE_KEYS entry`,
        fix: `delete the line from ${GATE_REL}`,
      });
  return out;
}

function tryStricter(d: SettingDirection, a: unknown, b: unknown): boolean | string {
  try {
    return stricterOrEqual(d, a, b);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function checkMonotonic(w: World): Finding[] {
  const out: Finding[] = [];
  for (const s of w.settings) {
    // A preset or recommend entry with no levels would skip this check and `defaults` in silence.
    if (levelled(s) && !hasLevels(s)) {
      out.push({
        check: 'monotonic',
        subject: s.key,
        message:
          s.apply.mode === 'preset'
            ? `${s.key} is a preset entry with no levels, so no preset can write it`
            : `${s.key} is a recommend entry with no levels, so neither its order nor its column default can be checked against Standard`,
        fix: `give ${s.key} its standard, hardened and strict values in ${REGISTRY_REL}, or register it as excluded with its reason`,
      });
      continue;
    }
    if (!levelled(s) || !s.levels) continue;
    const problems: string[] = [];
    for (const [upper, lower] of [
      ['hardened', 'standard'],
      ['strict', 'hardened'],
    ] as const) {
      const a = s.levels[upper];
      const b = s.levels[lower];
      const r = tryStricter(s.direction, a, b);
      if (typeof r === 'string') problems.push(`${upper} vs ${lower}: ${r}`);
      else if (!r)
        problems.push(`${upper} ${JSON.stringify(a)} is looser than ${lower} ${JSON.stringify(b)}`);
    }
    if (problems.length > 0)
      out.push({
        check: 'monotonic',
        subject: s.key,
        message: `${s.key}: ${problems.join('; ')}`,
        fix: `each level must be at least as strict as the one below it; correct the levels of ${s.key} in ${REGISTRY_REL}`,
      });
  }
  return out;
}

export function checkCeremony(w: World): Finding[] {
  const out: Finding[] = [];
  for (const s of w.settings) {
    const problems: string[] = [];
    const listed = w.ceremonyKeys.includes(s.key);
    if (listed && s.apply.mode !== 'ceremony')
      problems.push(
        `it is a ceremony (CEREMONY_KEYS) registered with apply.mode '${s.apply.mode}'`
      );
    if ((s.apply.mode === 'ceremony' || s.apply.mode === 'excluded') && hasLevels(s))
      problems.push(`a ${s.apply.mode} entry carries levels`);
    if (s.apply.mode === 'ceremony' && !listed)
      problems.push(`it is a ceremony entry missing from CEREMONY_KEYS in ${GATE_REL}`);
    if (problems.length > 0)
      out.push({
        check: 'ceremony',
        subject: s.key,
        message: `${s.key}: ${problems.join('; ')}`,
        fix: 'a preset never writes a ceremony: give it apply.mode ceremony with a fixLink and no levels, and list it in CEREMONY_KEYS',
      });
  }
  return out;
}

/** The value a NULL column default stands for under `direction`: always that direction's loosest. */
export function nullReading(direction: SettingDirection): unknown {
  if (typeof direction === 'object') return direction.order[direction.order.length - 1] ?? null;
  if (direction === 'superset-stricter') return [];
  return null;
}

type Read = { ok: true; value: unknown } | { ok: false; why: string };

export function columnDefault(col: ColumnInfo): Read {
  if (!col.hasDefault) {
    if (col.notNull) return { ok: false, why: `${col.name} is NOT NULL with no default` };
    return { ok: true, value: null };
  }
  const v = col.default;
  if (v === null || ['number', 'string', 'boolean'].includes(typeof v))
    return { ok: true, value: v };
  return { ok: false, why: `${col.name} has an SQL or function default the gate cannot compare` };
}

/** The setting value an org that never touched the knob holds, read from the column defaults. */
export function entryDefault(
  s: SecuritySetting,
  tables: ReadonlyMap<string, ReadonlyMap<string, ColumnInfo>>
): Read | null {
  const st = s.storage;
  const refs = isColumnStorage(st)
    ? st.columns.map((c) => [st.table, c] as const)
    : st.mirror
      ? [[st.mirror.table, st.mirror.column] as const]
      : null;
  if (refs === null) return null;
  const reads: unknown[] = [];
  for (const [t, c] of refs) {
    const col = tables.get(t)?.get(c);
    if (!col) return { ok: false, why: `${t}.${c} does not exist` };
    const r = columnDefault(col);
    if (!r.ok) return r;
    reads.push(r.value);
  }
  if (s.direction === 'off-or-lower-cap') {
    if (reads.length !== 2)
      return { ok: false, why: 'off-or-lower-cap reads two columns (enabled, maxMinutes)' };
    return { ok: true, value: { enabled: reads[0] ?? false, maxMinutes: reads[1] ?? null } };
  }
  if (reads.length !== 1)
    return { ok: false, why: `${reads.length} storage columns and no reader that combines them` };
  return { ok: true, value: reads[0] === null ? nullReading(s.direction) : reads[0] };
}

export function checkDefaults(w: World): {
  findings: Finding[];
  stricter: string[];
  uncompared: string[];
  compared: number;
} {
  const findings: Finding[] = [];
  const stricter: string[] = [];
  const uncompared: string[] = [];
  let compared = 0;
  for (const s of w.settings) {
    // A levelled entry with no levels is the monotonic check's finding; there is no Standard here.
    if (!levelled(s) || !s.levels) continue;
    const d = entryDefault(s, w.tables);
    if (d === null) {
      uncompared.push(`${s.key} (sealed policy key with no plaintext mirror)`);
      continue;
    }
    if (!d.ok) {
      // A missing column is the stale check's finding; this one names only what it alone sees.
      if (!d.why.endsWith('does not exist'))
        findings.push({
          check: 'defaults',
          subject: s.key,
          message: `${s.key}: ${d.why}`,
          fix: 'give the column a literal default, or teach entryDefault to read it',
        });
      continue;
    }
    compared += 1;
    const std = s.levels.standard;
    const meets = tryStricter(s.direction, d.value, std);
    if (meets !== true) {
      findings.push({
        check: 'defaults',
        subject: s.key,
        message:
          typeof meets === 'string'
            ? `${s.key}: the default ${JSON.stringify(d.value)} cannot be compared with Standard: ${meets}`
            : `${s.key}: the column default ${JSON.stringify(d.value)} is LOOSER than Standard ${JSON.stringify(std)}, so an untouched org would not meet Standard`,
        fix: `Standard is today's value: set Standard of ${s.key} in ${REGISTRY_REL} to the column default, or tighten the default in a migration`,
      });
      continue;
    }
    if (tryStricter(s.direction, std, d.value) !== true)
      stricter.push(
        `${s.key}: default ${JSON.stringify(d.value)} is stricter than Standard ${JSON.stringify(std)}`
      );
  }
  return { findings, stricter, uncompared, compared };
}

export function checkControls(w: World): Finding[] {
  const out: Finding[] = [];
  const soc2 = new Set<string>(SOC2_CONTROLS);
  const iso = new Set<string>(ISO27001_CONTROLS);
  for (const s of w.settings) {
    const unknown = [
      ...s.controls.soc2.filter((c) => !soc2.has(c)),
      ...s.controls.iso27001.filter((c) => !iso.has(c)),
    ];
    const problems: string[] = [];
    if (unknown.length > 0) problems.push(`unknown control id(s) ${unknown.join(', ')}`);
    if (levelled(s)) {
      if (s.controls.soc2.length === 0) problems.push('no SOC 2 control');
      if (s.controls.iso27001.length === 0) problems.push('no ISO 27001 control');
    }
    if (problems.length > 0)
      out.push({
        check: 'controls',
        subject: s.key,
        message: `${s.key}: ${problems.join('; ')}`,
        fix: `cite at least one id from SOC2_CONTROLS and one from ISO27001_CONTROLS in ${REGISTRY_REL}`,
      });
  }
  return out;
}

export function judge(w: World): Report {
  const defaults = checkDefaults(w);
  const findings = [
    ...checkCoverage(w),
    ...checkStale(w),
    ...checkMonotonic(w),
    ...checkCeremony(w),
    ...defaults.findings,
    ...checkControls(w),
  ];
  const watchedPresent = w.watched.filter((t) => w.tables.has(t.table)).map((t) => t.table);
  const watchedPending = w.watched
    .filter((t) => t.pending && !w.tables.has(t.table))
    .map((t) => `${t.table} (${t.pending})`);
  const claimed = new Set(w.settings.flatMap(claimedColumns));
  let columnsSeen = 0;
  let columnsRegistered = 0;
  let columnsExcused = 0;
  for (const t of watchedPresent)
    for (const c of w.tables.get(t)?.keys() ?? []) {
      columnsSeen += 1;
      if (claimed.has(`${t}.${c}`)) columnsRegistered += 1;
      else if (Object.hasOwn(w.notSecurityColumns, `${t}.${c}`)) columnsExcused += 1;
    }
  return {
    findings,
    stricterDefaults: defaults.stricter,
    uncomparedDefaults: defaults.uncompared,
    comparedDefaults: defaults.compared,
    watchedPresent,
    watchedPending,
    columnsSeen,
    columnsRegistered,
    columnsExcused,
  };
}

/** The world with the given plants merged in. */
export function plantedWorld(w: World, plants: readonly SecurityLevelsControlPlant[]): World {
  const tables = new Map<string, Map<string, ColumnInfo>>();
  for (const [t, cols] of w.tables) tables.set(t, new Map(cols));
  for (const p of plants)
    for (const c of p.columns) {
      const cols = tables.get(c.table);
      if (!cols) throw new Error(`control plant table ${c.table} is not in the schema`);
      cols.set(c.column, {
        name: c.column,
        hasDefault: c.default !== undefined,
        default: c.default,
        notNull: c.notNull,
      });
    }
  return {
    ...w,
    tables,
    settings: [...w.settings, ...plants.flatMap((p) => p.settings)],
    ceremonyKeys: [...w.ceremonyKeys, ...plants.flatMap((p) => p.ceremonyKeys)],
  };
}

export interface ControlVerdict {
  fired: string[];
  /** Expected plant findings that did not fire: a check that cannot fire. */
  missing: string[];
  /** Findings the plants caused that no plant was meant to: an instrument that over-reports. */
  extra: string[];
}

/** Judge real+plants, subtract the real findings, and compare with what the plants must fire. */
export function runControl(
  w: World,
  plants: readonly SecurityLevelsControlPlant[],
  drop: ReadonlySet<string> = new Set()
): ControlVerdict {
  const base = new Set(judge(w).findings.map(findingId));
  const planted = plantedWorld(
    w,
    plants.filter((p) => !drop.has(p.check))
  );
  const fired = [...new Set(judge(planted).findings.map(findingId))].filter((id) => !base.has(id));
  const expected = plants.map(findingId);
  return {
    fired,
    missing: expected.filter((id) => !fired.includes(id)),
    extra: fired.filter((id) => !expected.includes(id)),
  };
}

// ─── Loading the real world ──────────────────────────────────────────────────

interface DrizzleApi {
  is: (value: unknown, type: unknown) => boolean;
  Table: unknown;
  getTableName: (table: unknown) => string;
  getTableColumns: (table: unknown) => Record<string, ColumnInfo>;
}

/** Every drizzle table the schema modules export, by SQL name, read with the account's own drizzle. */
export async function loadAccountTables(
  accountRoot: string
): Promise<ReadonlyMap<string, ReadonlyMap<string, ColumnInfo>>> {
  const drizzle = (await import(
    pathToFileURL(path.join(accountRoot, 'node_modules/drizzle-orm/index.js')).href
  )) as DrizzleApi;
  const tables = new Map<string, Map<string, ColumnInfo>>();
  for (const rel of SCHEMA_FILES) {
    const mod = (await import(pathToFileURL(path.join(accountRoot, rel)).href)) as Record<
      string,
      unknown
    >;
    for (const value of Object.values(mod)) {
      if (!drizzle.is(value, drizzle.Table)) continue;
      const name = drizzle.getTableName(value);
      if (tables.has(name)) throw new Error(`table ${name} is exported twice by ${SCHEMA_FILES}`);
      const cols = new Map<string, ColumnInfo>();
      for (const c of Object.values(drizzle.getTableColumns(value)))
        cols.set(c.name, {
          name: c.name,
          hasDefault: c.hasDefault,
          default: c.default,
          notNull: c.notNull,
        });
      tables.set(name, cols);
    }
  }
  return tables;
}

// ─── Selftest ────────────────────────────────────────────────────────────────

const col = (name: string, def: unknown, notNull = true): ColumnInfo => ({
  name,
  hasDefault: def !== undefined,
  default: def,
  notNull,
});

const C = { soc2: ['CC6.1'], iso27001: ['A.8.5'] } as const;

function synthWorld(over: Partial<World> = {}): World {
  const tables: ReadonlyMap<string, ReadonlyMap<string, ColumnInfo>> = new Map([
    [
      't',
      new Map([
        ['id', col('id', undefined)],
        ['idle', col('idle', 240)],
        ['flag', col('flag', false)],
        ['stepup', col('stepup', undefined, false)],
        ['dz_on', col('dz_on', false)],
        ['dz_cap', col('dz_cap', undefined, false)],
      ]),
    ],
  ]);
  const settings: SecuritySetting[] = [
    {
      key: 's.idle',
      class: 'config',
      scope: 'store',
      storage: { table: 't', columns: ['idle'] },
      apply: { mode: 'preset' },
      direction: 'lower-stricter',
      levels: { standard: 240, hardened: 60, strict: 15 },
      controls: C,
    },
    {
      key: 's.flag',
      class: 'config',
      scope: 'store',
      storage: { table: 't', columns: ['flag'] },
      apply: { mode: 'ceremony', fixLink: '/x' },
      direction: 'true-stricter',
      controls: C,
    },
    {
      key: 's.stepup',
      class: 'config',
      scope: 'org-policy',
      storage: { table: 't', columns: ['stepup'] },
      apply: { mode: 'preset' },
      direction: { order: ['passkey', 'totp', 'password'] },
      levels: { standard: 'password', hardened: 'totp', strict: 'passkey' },
      controls: C,
    },
    {
      key: 's.dz',
      class: 'config',
      scope: 'store',
      storage: { table: 't', columns: ['dz_on', 'dz_cap'] },
      apply: { mode: 'preset' },
      direction: 'off-or-lower-cap',
      levels: {
        standard: { enabled: true, maxMinutes: 480 },
        hardened: { enabled: true, maxMinutes: 60 },
        strict: { enabled: false, maxMinutes: null },
      },
      controls: C,
    },
    {
      key: 's.ai',
      class: 'console',
      scope: 'org-policy',
      storage: { policyKey: 'aiModesDisabled' },
      apply: { mode: 'preset' },
      direction: 'superset-stricter',
      levels: { standard: [], hardened: ['skip'], strict: ['auto', 'skip'] },
      controls: C,
    },
  ];
  return {
    settings,
    tables,
    watched: [{ table: 't' }, { table: 'later', pending: 'not yet' }],
    notSecurityColumns: { 't.id': 'identity' },
    policyKeys: ['aiModesDisabled', 'commands'],
    policyKeysOutsideLevels: { commands: 'org-specific' },
    ceremonyKeys: ['s.flag'],
    ...over,
  };
}

const withSetting = (w: World, key: string, patch: Partial<SecuritySetting>): World => ({
  ...w,
  settings: w.settings.map((s) => (s.key === key ? ({ ...s, ...patch } as SecuritySetting) : s)),
});

const withColumn = (w: World, c: ColumnInfo): World => {
  const t = new Map(w.tables.get('t'));
  t.set(c.name, c);
  return { ...w, tables: new Map([...w.tables, ['t', t]]) };
};

const ids = (w: World): string[] => judge(w).findings.map(findingId);
const only = (w: World, id: string): ControlCase['ok'] => {
  const got = ids(w);
  return got.length === 1 && got[0] === id;
};

export function selftestCases(): ControlCase[] {
  const w = synthWorld();
  const clean = judge(w);
  return [
    {
      name: 'a sound synthetic world has no finding (no check over-fires)',
      ok: clean.findings.length === 0,
      detail: clean.findings.map(findingId).join(', '),
    },
    {
      name: 'the off-or-lower-cap default (off) is stricter than Standard and printed, not failed',
      ok: clean.stricterDefaults.some((l) => l.startsWith('s.dz:')),
    },
    {
      name: 'a null order default reads as the weakest member, equal to Standard password',
      ok: !clean.stricterDefaults.some((l) => l.startsWith('s.stepup:')),
    },
    {
      name: 'a sealed key with no mirror is reported uncompared, never silently passed',
      ok: clean.uncomparedDefaults.some((l) => l.startsWith('s.ai ')),
    },
    {
      name: 'a pending watched table that is absent is no finding',
      ok: clean.watchedPending.length === 1,
    },
    {
      name: 'coverage fires on an unregistered column',
      ok: only(withColumn(w, col('new_knob', 1)), 'coverage:t.new_knob'),
    },
    {
      name: 'coverage does not fire on a column NOT_SECURITY_COLUMNS excuses',
      ok:
        ids({
          ...withColumn(w, col('new_knob', 1)),
          notSecurityColumns: { 't.id': 'identity', 't.new_knob': 'bookkeeping' },
        }).length === 0,
    },
    {
      name: 'derived writes fire on a write outside the named writer',
      ok:
        derivedWriteFindings(
          new Map([['src/routes/org.ts', 'db.update(o).set({ postureLevel: x })']])
        ).length === 1,
    },
    {
      name: 'derived writes fire on a shorthand key',
      ok:
        derivedWriteFindings(new Map([['src/routes/a.ts', '.set({ postureLevel })']])).length === 1,
    },
    {
      name: 'derived writes fire on a multi-line shorthand key',
      ok:
        derivedWriteFindings(new Map([['src/routes/a.ts', '.set({\n  name,\n  postureLevel,\n})']]))
          .length === 1,
    },
    {
      name: 'derived writes fire on the raw column name in an UPDATE',
      ok:
        derivedWriteFindings(
          new Map([['src/routes/b.ts', 'sql`UPDATE organizations SET posture_level = 1`']])
        ).length === 1,
    },
    {
      name: 'derived writes fire on the raw column name in an INSERT',
      ok:
        derivedWriteFindings(
          new Map([
            ['src/routes/b.ts', 'sql`INSERT INTO organizations (id, posture_level) VALUES (1, 2)`'],
          ])
        ).length === 1,
    },
    {
      name: "derived writes fire on a quoted key (`{ 'postureLevel': l }`) and pass a quoted name in a list",
      ok:
        derivedWriteFindings(new Map([['src/routes/q.ts', ".set({ 'postureLevel': l })"]]))
          .length === 1 &&
        derivedWriteFindings(new Map([['src/routes/q.ts', '.set({ "postureLevel": l })']]))
          .length === 1 &&
        derivedWriteFindings(new Map([['src/routes/q.ts', "const names = ['postureLevel', 'x'];"]]))
          .length === 0,
    },
    {
      name: 'derived writes fire on an assignment after a subquery that carries its own WHERE, and pass a filter-only UPDATE',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/routes/s.ts',
              'sql`UPDATE organizations SET name=(SELECT id FROM u WHERE a=1), posture_level=2`',
            ],
          ])
        ).length === 1 &&
        derivedWriteFindings(
          new Map([
            [
              'src/routes/s.ts',
              'sql`UPDATE organizations SET name=(SELECT n FROM u WHERE a=1) WHERE posture_level = 1`',
            ],
          ])
        ).length === 0,
    },
    {
      name: 'the 2FA deadline column is pinned to its writer: a write elsewhere fires, the writer and a read pass',
      ok:
        derivedWriteFindings(
          new Map([['src/routes/d.ts', 'db.update(s).set({ twoFactorDeadline: null })']])
        ).length === 1 &&
        derivedWriteFindings(
          new Map([
            ['src/routes/d.ts', 'sql`UPDATE org_security_settings SET two_factor_deadline = 0`'],
          ])
        ).length === 1 &&
        derivedWriteFindings(
          new Map([
            [
              'src/services/org-security/settings.service.ts',
              '.set({ twoFactorDeadline: new Date().toISOString() })',
            ],
            ['src/routes/r.ts', 'return { deadline: s.twoFactorDeadline };'],
          ])
        ).length === 0,
    },
    {
      name: 'derived writes pass a bare read, a return and an import of the key',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/routes/read.ts',
              "import { postureLevel } from './x';\nconst postureLevel2 = row.postureLevel;\nconst postureLevel = f();\nreturn postureLevel;\nconst { postureLevel } = row;",
            ],
          ])
        ).length === 0,
    },
    {
      name: 'derived writes pass a SQL read and an UPDATE that only filters on the column',
      ok:
        derivedWriteFindings(
          new Map([
            ['src/routes/r.ts', 'sql`SELECT posture_level FROM organizations`'],
            ['src/routes/w.ts', "sql`UPDATE organizations SET name = 'x' WHERE posture_level = 1`"],
          ])
        ).length === 0,
    },
    {
      name: 'derived writes fire on a quoted key',
      ok:
        derivedWriteFindings(
          new Map([['src/routes/q.ts', '.set({ \'postureLevel\': l, "postureLevel": l })']])
        ).length === 1,
    },
    {
      name: 'derived writes fire on an assignment after a subselect with its own WHERE',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/routes/s.ts',
              'sql`UPDATE t SET name = (SELECT id FROM u WHERE a = 1), posture_level = 2`',
            ],
          ])
        ).length === 1,
    },
    {
      name: 'derived writes fire on a write that follows an export statement with no semicolon',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/routes/e.ts',
              'export function f() {\n  db.update(o).set({ postureLevel: l })\n}\nconst r = db.select().from(o)',
            ],
          ])
        ).length === 1,
    },
    {
      name: 'derived writes still pass a multi-line import and an export-from of the key',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/routes/i.ts',
              "import {\n  postureLevel,\n  other,\n} from './x';\nexport { postureLevel } from './y'",
            ],
          ])
        ).length === 0,
    },
    {
      name: 'readAccountSources returns an empty map, not a throw, when src is absent',
      ok: (() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seclevels-'));
        try {
          return readAccountSources(root).size === 0;
        } finally {
          fs.rmSync(root, { recursive: true, force: true });
        }
      })(),
    },
    {
      name: 'a missing src leaves every named writer missing, so the gate refuses instead of passing',
      ok: (() => {
        const all = [...new Set(Object.values(DERIVED_COLUMN_WRITERS).flatMap((d) => d.writers))];
        return (
          all.length > 2 &&
          missingWriters(new Map()).length === all.length &&
          missingWriters(new Map(all.map((wr) => [wr, '']))).length === 0
        );
      })(),
    },
    {
      name: 'readAccountSources reads a non-test .ts under src and skips a test file',
      ok: (() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'seclevels-'));
        try {
          fs.mkdirSync(path.join(root, 'src', 'a'), { recursive: true });
          fs.writeFileSync(path.join(root, 'src', 'a', 'x.ts'), 'x');
          fs.writeFileSync(path.join(root, 'src', 'a', 'x.test.ts'), 'y');
          const m = readAccountSources(root);
          return m.size === 1 && m.has('src/a/x.ts');
        } finally {
          fs.rmSync(root, { recursive: true, force: true });
        }
      })(),
    },
    {
      name: 'derived writes pass the named writer, a select and the schema',
      ok:
        derivedWriteFindings(
          new Map([
            [
              'src/services/org-security/stamp.ts',
              '.set({ postureLevel: l, postureStampedAt: a })',
            ],
            ['src/routes/read.ts', 'select({ level: organizations.postureLevel })'],
            ['src/db/schema.ts', "postureLevel: text('posture_level')"],
          ])
        ).length === 0,
    },
    {
      name: 'every pinned writer of every derived column stays clean, the second of a pair included',
      ok: Object.entries(DERIVED_COLUMN_WRITERS).every(([ref, d]) =>
        d.writers.every(
          (wr) =>
            derivedWriteFindings(
              new Map([[wr, d.keys.map((k) => `db.update(t).set({ ${k}: x });`).join('\n')]])
            ).filter((f) => f.startsWith(`${ref} `)).length === 0
        )
      ),
    },
    {
      name: 'the root gate passes a route file behind rootAuth and requireRole(root) on every route',
      ok:
        rootGateFindings(
          new Map([
            [
              'src/routes/root-abuse.ts',
              "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, async (c) => 1);\napp.post('/b', auth, root, elevated, async (c) => 2);",
            ],
          ])
        ).length === 0,
    },
    {
      name: 'the root gate fires on a pinned route writer with one route missing the root role',
      ok:
        rootGateFindings(
          new Map([
            [
              'src/routes/root-abuse.ts',
              "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, async (c) => 1);\napp.post('/b', auth, async (c) => 2);",
            ],
          ])
        ).length === 1,
    },
    {
      name: 'the root gate fires on an ungated route on a second Hono instance, and passes it gated',
      ok:
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, async (c) => 1);\nconst sub = new Hono();\nsub.get('/x', async (c) => 2);\napp.route('/s', sub);"
        ) !== undefined &&
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, async (c) => 1);\nconst sub = new Hono();\nsub.get('/x', auth, root, async (c) => 2);\napp.route('/s', sub);"
        ) === undefined,
    },
    {
      name: 'the root gate judges a named-function route by its own argument list, not a later bare root',
      ok:
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, handler);\nfoo(root);"
        ) !== undefined &&
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, handler);\nfoo(x);"
        ) === undefined,
    },
    {
      name: 'the root gate refuses an instance a helper returns that no name binds, and passes one bound and mounted',
      ok:
        /bound to no name/.test(
          rootGateProblem(
            "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);\nfunction make() {\n  return new Hono();\n}"
          ) ?? ''
        ) &&
        /bound to no name/.test(
          rootGateProblem(
            "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);\nfunction make() {\n  return new Hono();\n}\nmake();"
          ) ?? ''
        ) &&
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);\nfunction make() {\n  return new Hono();\n}\nconst s = make();\ns.get('/x', auth, root, h);\napp.route('/s', s);"
        ) === undefined,
    },
    {
      name: 'the root gate refuses a file oxc cannot parse, and reads a renamed Hono import from its import node',
      ok:
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);\nconst = 1;"
        )?.startsWith('it does not parse (') === true &&
        rootGateProblem(
          "import { Hono as Web } from 'hono';\nconst app = new Web();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, h);"
        ) !== undefined &&
        rootGateProblem(
          "import { Hono as Web } from 'hono';\nconst app = new Web();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);"
        ) === undefined,
    },
    {
      name: 'the root gate follows a chain across a comment, and passes it gated',
      ok:
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h)\n// note\n.post('/b', h);"
        ) !== undefined &&
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h)\n// note\n.post('/b', auth, root, h);"
        ) === undefined,
    },
    {
      name: 'the root gate refuses a mount() of a handler it cannot see, and passes one of a same-file instance',
      ok:
        rootGateProblem(
          "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\napp.get('/a', auth, root, h);\napp.mount('/m', other);"
        ) !== undefined &&
        rootGateProblem(
          "const app = new Hono();\nconst sub = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');\nsub.get('/a', auth, root, h);\napp.mount('/m', sub.fetch);"
        ) === undefined,
    },
    {
      name: 'the root gate fires on a pinned route writer that registers no route, and skips a service writer',
      ok:
        rootGateFindings(
          new Map([
            [
              'src/routes/root-abuse.ts',
              "const app = new Hono();\nconst auth = rootAuth();\nconst root = requireRole('root');",
            ],
            ['src/services/abuse/abuse-admin.service.ts', 'const x = 1;'],
          ])
        ).length === 1,
    },
    {
      name: 'coverage fires on a column both registered and excused',
      ok: only({ ...w, notSecurityColumns: { 't.id': 'x', 't.idle': 'x' } }, 'coverage:t.idle'),
    },
    {
      name: 'coverage fires on a watched table missing from the schema',
      ok: only({ ...w, watched: [...w.watched, { table: 'gone' }] }, 'coverage:gone'),
    },
    {
      name: 'coverage fires on an unregistered policy key',
      ok: only({ ...w, policyKeys: [...w.policyKeys, 'repos'] }, 'coverage:policy:repos'),
    },
    {
      name: 'coverage fires on a storage table that is not watched',
      ok: ids({
        ...w,
        tables: new Map([...w.tables, ['u', new Map([['x', col('x', 1)]])]]),
        settings: [
          ...w.settings,
          {
            key: 's.u',
            class: 'config',
            scope: 'store',
            storage: { table: 'u', columns: ['x'] },
            apply: { mode: 'excluded', reason: 'r' },
            direction: 'lower-stricter',
            controls: C,
          },
        ],
      }).includes('coverage:s.u@u'),
    },
    {
      // Moving the storage off `flag` also leaves `t.flag` unclaimed, so coverage fires beside it.
      name: 'stale fires on a storage column that does not exist',
      ok: ids(withSetting(w, 's.flag', { storage: { table: 't', columns: ['gone'] } })).includes(
        'stale:s.flag'
      ),
    },
    {
      name: 'stale fires on an unknown policy key',
      ok: ids(
        withSetting(w, 's.ai', {
          storage: { policyKey: 'nope' as unknown as 'aiModesDisabled' },
        })
      ).includes('stale:s.ai'),
    },
    {
      name: 'stale fires on a NOT_SECURITY_COLUMNS line naming no column',
      ok: only(
        { ...w, notSecurityColumns: { 't.id': 'identity', 't.gone': 'x' } },
        'stale:not-security:t.gone'
      ),
    },
    {
      name: 'monotonic fires when Hardened is looser than Standard',
      ok: only(
        withSetting(w, 's.idle', { levels: { standard: 240, hardened: 300, strict: 15 } }),
        'monotonic:s.idle'
      ),
    },
    {
      name: 'monotonic fires on a preset with no levels',
      ok: ids(withSetting(w, 's.idle', { levels: undefined })).includes('monotonic:s.idle'),
    },
    {
      // Without this, a recommend entry with no levels skips monotonic AND defaults in silence.
      name: 'monotonic fires on a recommend entry with no levels',
      ok: only(
        withSetting(w, 's.idle', { apply: { mode: 'recommend', reason: 'r' }, levels: undefined }),
        'monotonic:s.idle'
      ),
    },
    {
      name: 'CONTROL: a recommend entry with sound levels is no finding',
      ok: ids(withSetting(w, 's.idle', { apply: { mode: 'recommend', reason: 'r' } })).length === 0,
    },
    {
      name: 'defaults judges a recommend entry with levels like a preset',
      ok: only(
        withSetting(withColumn(w, col('idle', 480)), 's.idle', {
          apply: { mode: 'recommend', reason: 'r' },
        }),
        'defaults:s.idle'
      ),
    },
    {
      name: 'monotonic fires on a misshaped level instead of throwing',
      ok: ids(
        withSetting(w, 's.idle', { levels: { standard: 240, hardened: 'x', strict: 15 } })
      ).includes('monotonic:s.idle'),
    },
    {
      name: 'ceremony fires on a CEREMONY_KEYS entry registered as preset',
      ok: ids(
        withSetting(w, 's.flag', {
          apply: { mode: 'preset' },
          levels: { standard: false, hardened: true, strict: true },
        })
      ).includes('ceremony:s.flag'),
    },
    {
      name: 'ceremony fires on an excluded entry carrying levels',
      ok: ids(
        withSetting(w, 's.idle', {
          apply: { mode: 'excluded', reason: 'r' },
        })
      ).includes('ceremony:s.idle'),
    },
    {
      name: 'ceremony fires on a ceremony entry missing from CEREMONY_KEYS',
      ok: only({ ...w, ceremonyKeys: [] }, 'ceremony:s.flag'),
    },
    {
      name: 'defaults fires on a default looser than Standard',
      ok: only(withColumn(w, col('idle', 480)), 'defaults:s.idle'),
    },
    {
      name: 'defaults passes a default stricter than Standard and prints it',
      ok: (() => {
        const r = judge(withColumn(w, col('idle', 120)));
        return r.findings.length === 0 && r.stricterDefaults.some((l) => l.startsWith('s.idle:'));
      })(),
    },
    {
      name: 'defaults fires on a NOT NULL column with no default',
      ok: only(withColumn(w, col('idle', undefined)), 'defaults:s.idle'),
    },
    {
      name: 'defaults fires on an SQL default it cannot compare',
      ok: only(withColumn(w, col('idle', { sql: 'now()' })), 'defaults:s.idle'),
    },
    {
      name: 'controls fires on a preset entry with no ISO 27001 id',
      ok: only(
        withSetting(w, 's.idle', { controls: { soc2: ['CC6.1'], iso27001: [] } }),
        'controls:s.idle'
      ),
    },
    {
      name: 'controls does not demand ids of a ceremony',
      ok: ids(withSetting(w, 's.flag', { controls: { soc2: [], iso27001: [] } })).length === 0,
    },
    {
      name: 'the control harness reports a withheld plant as missing',
      ok: (() => {
        const watchedReal: World = {
          ...w,
          tables: new Map<string, ReadonlyMap<string, ColumnInfo>>([
            ...w.tables,
            ['config_stores', new Map()],
          ]),
          watched: [...w.watched, { table: 'config_stores' }],
        };
        const all = runControl(watchedReal, SECURITY_LEVELS_CONTROL_PLANTS);
        const dropped = runControl(
          watchedReal,
          SECURITY_LEVELS_CONTROL_PLANTS,
          new Set(['monotonic'])
        );
        return (
          all.missing.length === 0 &&
          all.extra.length === 0 &&
          dropped.missing.length === 1 &&
          dropped.missing[0] === 'monotonic:control.nonMonotonic'
        );
      })(),
    },
  ];
}

function selftest(): void {
  requireControls('check-security-levels controls:', selftestCases);
}

// ─── Main ────────────────────────────────────────────────────────────────────

function printFindings(findings: readonly Finding[]): void {
  for (const check of CHECKS) {
    const mine = findings.filter((f) => f.check === check);
    if (mine.length === 0) continue;
    console.error(`${RED}✗${NC} ${check}: ${mine.length} finding(s)`);
    for (const f of mine) {
      console.error(`    ${f.message}`);
      console.error(`      fix: ${f.fix}`);
    }
  }
}

export async function main(): Promise<void> {
  if (dispatchSelftest('check-security-levels', selftest)) return;
  const accountRoot = submodulePath('private/account');
  if (
    !requireSubmodule('org security levels against the account schema', [
      ...SCHEMA_FILES.map((f) => path.join(accountRoot, f)),
      path.join(accountRoot, 'node_modules/drizzle-orm'),
    ])
  )
    return;

  const tables = await loadAccountTables(accountRoot);
  const settings = SECURITY_SETTINGS as readonly SecuritySetting[];
  if (tables.size === 0 || settings.length === 0)
    refuse(
      `${RED}✗${NC} VACUOUS: ${tables.size} table(s) read from ${SCHEMA_FILES.join(', ')} and ${settings.length} registry entr(ies); the gate is not seeing the tree and its green would mean nothing.`
    );
  const world: World = {
    settings,
    tables,
    watched: WATCHED_TABLES,
    notSecurityColumns: NOT_SECURITY_COLUMNS,
    policyKeys: POLICY_RULE_KEYS,
    policyKeysOutsideLevels: POLICY_KEYS_OUTSIDE_LEVELS,
    ceremonyKeys: CEREMONY_KEYS,
  };

  // ── Control: every check must FIRE on its plant before its green means anything ──
  const drop = new Set(
    (process.env.SECURITY_LEVELS_CONTROL_DROP ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  for (const d of drop)
    if (!(SECURITY_LEVELS_CONTROL_CHECKS as readonly string[]).includes(d))
      refuse(
        `${RED}✗${NC} SECURITY_LEVELS_CONTROL_DROP names ${d}; the plants are ${SECURITY_LEVELS_CONTROL_CHECKS.join(', ')}.`
      );
  const control = runControl(world, SECURITY_LEVELS_CONTROL_PLANTS, drop);
  if (control.missing.length > 0 || control.extra.length > 0) {
    for (const id of control.missing)
      console.error(
        `${RED}✗${NC} control: the ${id.split(':')[0]} check did not fire on its plant (${id}); that check cannot fail, so this gate's green would mean nothing.`
      );
    for (const id of control.extra)
      console.error(
        `${RED}✗${NC} control: the plants fired ${id}, which no plant was meant to; the instrument over-reports.`
      );
    refuse(
      '  Fix the check (or the plant in packages/shared/src/policy/__fixtures__/security-levels-control.ts), never the expectation.'
    );
  }
  for (const id of control.fired) console.log(`Control: ${id} fires on its plant -- OK`);

  // ── Derived columns: the NOT_SECURITY_COLUMNS excuse for them is pinned to their writers ──
  const sources = readAccountSources(accountRoot);
  for (const wr of missingWriters(sources))
    refuse(
      `${RED}✗${NC} VACUOUS: derived-column writer ${wr} is not under ${accountRoot}/src; the write scan would pass on nothing.`
    );
  const derivedFindings = derivedWriteFindings(sources);
  if (derivedFindings.length > 0) {
    for (const f of derivedFindings) console.error(`    ${f}`);
    refuse(
      `${RED}✗${NC} ${derivedFindings.length} derived-column write(s) outside the named writer; if an owner may now set it, register it in ${REGISTRY_REL} and delete its NOT_SECURITY_COLUMNS line.`
    );
  }
  const gateFindings = rootGateFindings(sources);
  if (gateFindings.length > 0) {
    for (const f of gateFindings) console.error(`    ${f}`);
    refuse(
      `${RED}✗${NC} ${gateFindings.length} named route writer(s) of a derived column not behind rootAuth and requireRole('root'); an exempt writer an owner can call defeats the pin.`
    );
  }

  // ── The real check ──
  const report = judge(world);
  for (const p of report.watchedPending)
    console.log(`${YELLOW}!${NC} pending watched table, not in the schema yet: ${p}`);
  for (const l of report.stricterDefaults)
    console.log(`${YELLOW}!${NC} default stricter than Standard (passes): ${l}`);
  for (const l of report.uncomparedDefaults)
    console.log(`${YELLOW}!${NC} default not compared: ${l}`);

  const modes = new Map<string, number>();
  for (const s of settings) modes.set(s.apply.mode, (modes.get(s.apply.mode) ?? 0) + 1);
  const modeCounts = [...modes].map(([m, n]) => `${n} ${m}`).join(', ');
  const shape = [
    `${settings.length} setting(s) (${modeCounts})`,
    `${report.watchedPresent.length} watched table(s) of ${tables.size} read (${report.columnsSeen} column(s): ${report.columnsRegistered} registered, ${report.columnsExcused} excused)`,
    `${POLICY_RULE_KEYS.length} policy key(s)`,
    `${report.comparedDefaults} default(s) compared (${report.stricterDefaults.length} stricter than Standard, ${report.uncomparedDefaults.length} not compared)`,
    `${control.fired.length}/${SECURITY_LEVELS_CONTROL_PLANTS.length} controls fired.`,
  ].join(', ');
  if (report.columnsSeen === 0)
    refuse(`${RED}✗${NC} VACUOUS: no column of a watched table was read. ${shape}`);
  if (report.findings.length > 0) {
    printFindings(report.findings);
    refuse(`${RED}✗${NC} ${report.findings.length} security-level finding(s). ${shape}`);
  }
  console.log(`${GREEN}✓${NC} org security levels match the account schema: ${shape}`);
}

if (isEntryPoint(import.meta.filename)) await main();
