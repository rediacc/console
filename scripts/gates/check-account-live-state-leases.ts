#!/usr/bin/env tsx
/**
 * Every account database state column that can say "some process is still working on this row" holds that
 * claim only under a lease: it is registered in LEASED_STATES (private/account/src/services/lease.ts) with a
 * heartbeat column that exists, a lost state the column can hold, and a reconciler the Worker's `scheduled`
 * handler reaches. A column that only waits on a person, or on a client bounded by an expiry, is classed by
 * name with a reason instead.
 *
 * WHY THIS EXISTS (PLAN-ui-defect-classes D2, box U7). Operator, 2026-11-30: three `machine status` runs showed
 * "Detached" for five days and spun in the run bar, because console_runs had live states and nothing that ever
 * ended a run whose executor died. RUN-1 built the lease rule once (services/lease.ts). This gate keeps every
 * future live state on it: a new table with a `running` column and no lease would bring the five-day spinner
 * back with every other gate green.
 *
 * WHAT IT CHECKS, over every `sqliteTable(...)` in private/account/src/db/*schema.ts, parsed with oxc. A column's
 * value set is its `enum` (inline, or a `const X = [...] as const` it names) plus the string literals of a
 * `.$type<...>()` (inline union, an alias of one, or `(typeof X)[number]`).
 *   - A column holding a LIVE word (running, detached, in_progress, in-progress, queued, starting, processing)
 *     must be a LEASED_STATES entry for that table and column. The entry must list every live word the column
 *     holds, name a lost state the column holds, and name heartbeat, reason and ended columns the table has.
 *   - A column holding `pending` and no live word must be leased or classed in .ci/config/live-state-tables.json.
 *   - Every LEASED_STATES entry must name a column that exists; its `reconciler` (`Class.method`) must be a
 *     method of a class under src/ whose class calls `reconcileLapsed(` with the entry, and some function the
 *     `scheduled` handler of src/entry/cloudflare.ts reaches must construct that class and call that method.
 * LEASED_STATES is read statically (no import), so the gate needs no account dependencies installed.
 *
 * THE CLASS FILE is .ci/config/live-state-tables.json, `{ "entries": [ { table, column, kind, reason,
 * boundedBy?, retriedBy? } ] }`. kind `human`: the row waits on a person (an invitee, an approver, a confirming
 * click), so nothing is lost when it waits. kind `expiry`: a client job bounded by a deadline column, which
 * `boundedBy` names and the gate checks exists. kind `retry`: no writer claims the row; the scheduled handler
 * re-reads every waiting row each tick through `retriedBy` (`Class.method`), which the gate checks is reached the
 * way a reconciler is, so a dead writer strands nothing (a VAT check waiting on VIES). Every reason starts `BLOCKER:` and passes the shared quality validator. A
 * classed column that holds a live word is refused (lease it), and an entry naming a column that is gone or no
 * longer pending is STALE. Every classed column is printed on every run. SHRINK-ONLY: CEILING below equals the
 * entry count.
 *
 * WHAT IT CANNOT SEE, said out loud: a state column with no enum and no `$type` (a plain `text('status')`) has
 * no value set to read; those are COUNTED and printed in the success line, never judged.
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-live-state-leases.ts [--selftest]
 *   ACCOUNT_LIVE_STATE_CLASSES=<file>  read another class file (the control seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>      read private/account from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Account live states carry a lease and a reconciler
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: a live state with no lease is believed forever once its writer dies; the operator met three runs
 *      "Detached" for five days on 2026-11-30 (PLAN-ui-defect-classes D2)
 * ---- end gate ----
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, dispatchSelftest, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import {
  blockerReason,
  ceilingProblems as ceilingFor,
  entriesOf,
  exitWithProblems,
  kindProblem,
  loadListFile,
} from './lib/listed-exemptions.js';
import { lineAt, parseModule as parse } from './lib/oxc-module.js';
import { type Node, walk } from './lib/page-reachability.js';

/** The values that claim a writer is still working on the row. */
export const LIVE_WORDS = [
  'running',
  'detached',
  'in_progress',
  'in-progress',
  'queued',
  'starting',
  'processing',
] as const;
/** A waiting value that is either leased or classed with a reason. */
export const PENDING_WORDS = ['pending'] as const;
/** Shrink-only: the number of entries in the class file. Lower it as entries go; never raise it to dodge a lease. */
export const CEILING = 12;
const KINDS = ['human', 'expiry', 'retry'] as const;
type Kind = (typeof KINDS)[number];

export interface Column {
  prop: string;
  name: string;
  line: number;
  /** Null when the column declares no value set. */
  values: string[] | null;
  /** True when the column names a value set the gate could not resolve in this file (an imported const or type): its words are unknown, so it is a finding and not a pass (review 1c8e3f96.2). */
  unresolved?: boolean;
}
export interface Table {
  name: string;
  file: string;
  line: number;
  columns: Column[];
}
export interface LeaseSpec {
  /** The exported constant holding it, or null for an inline literal. */
  constName: string | null;
  table: string;
  stateColumn: string;
  liveStates: string[];
  heartbeatColumn: string;
  lostState: string;
  reasonColumn: string;
  endedColumn: string | null;
  reconciler: string;
}
export interface ClassEntry {
  table: string;
  column: string;
  kind: Kind;
  reason: string;
  boundedBy: string | null;
  /** kind `retry`: the `Class.method` the scheduled handler runs to re-read every waiting row. */
  retriedBy: string | null;
}

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string';
const child = (n: Node | null, k: string): Node | null =>
  n && isNode(n[k]) ? (n[k] as Node) : null;
const kids = (n: Node | null, k: string): Node[] =>
  n && Array.isArray(n[k]) ? (n[k] as unknown[]).filter(isNode) : [];
const nameOf = (n: Node | null): string | null =>
  n && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : null;
const strOf = (n: Node | null): string | null =>
  n && n.type === 'Literal' && typeof n.value === 'string' ? n.value : null;
const keyOf = (p: Node): string | null => nameOf(child(p, 'key')) ?? strOf(child(p, 'key'));

/** Strip `as const`, `satisfies T`, parentheses. */
function unwrap(n: Node | null): Node | null {
  let cur = n;
  while (
    cur &&
    (cur.type === 'TSAsExpression' ||
      cur.type === 'TSSatisfiesExpression' ||
      cur.type === 'ParenthesizedExpression')
  )
    cur = child(cur, 'expression');
  return cur;
}

function literalArray(n: Node | null): string[] | null {
  const a = unwrap(n);
  if (a?.type !== 'ArrayExpression') return null;
  const out: string[] = [];
  for (const el of kids(a, 'elements')) {
    const s = strOf(el);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}

const snake = (s: string): string => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);

/** Columns that name states the live-state words are judged on. */
const STATE_PROPS = /^(state|status|phase)$/i;

/** Answers the string literals of a `const <imported> = [...]` that module `source` exports, or null when it cannot follow it. */
export type ImportResolver = (source: string, imported: string) => string[] | null;

/** Every table in one schema module, with each column's value set. Pure. A shape the reader cannot follow (a `sqliteTable` whose name or columns are not inline literals, a column that is no builder call) is pushed to `unread` and never dropped silently (reviews 1c8e3f96.1 and .3). A value set imported from another module (`ADVISORY_CASE_STATES` from `@rediacc/shared/advisory`) is read through `resolveImport`; one it cannot follow stays unresolved, which is a finding. */
export function parseTables(
  file: string,
  src: string,
  unread: string[] = [],
  resolveImport: ImportResolver = () => null
): Table[] {
  const ast = parse(file, src);
  const arrays = new Map<string, string[]>();
  const aliases = new Map<string, Node>();
  const imports = new Map<string, { source: string; imported: string }>();
  for (const st of kids(ast, 'body')) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    const source = strOf(child(st, 'source'));
    if (!source) continue;
    for (const sp of kids(st, 'specifiers')) {
      if (sp.type !== 'ImportSpecifier' || sp.importKind === 'type') continue;
      const local = nameOf(child(sp, 'local'));
      const imported = nameOf(child(sp, 'imported')) ?? strOf(child(sp, 'imported'));
      if (local && imported) imports.set(local, { source, imported });
    }
  }
  const arrayOf = (name: string): string[] | null => {
    const own = arrays.get(name);
    if (own) return own;
    const imp = imports.get(name);
    return imp ? resolveImport(imp.source, imp.imported) : null;
  };
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator') {
      const name = nameOf(child(n, 'id'));
      const vals = literalArray(child(n, 'init'));
      if (name && vals) arrays.set(name, vals);
    } else if (n.type === 'TSTypeAliasDeclaration') {
      const name = nameOf(child(n, 'id'));
      const t = child(n, 'typeAnnotation');
      if (name && t) aliases.set(name, t);
    }
    return undefined;
  });
  const typeValues = (t: Node | null, depth = 0): string[] => {
    if (!t || depth > 8) return [];
    if (t.type === 'TSLiteralType') {
      const s = strOf(child(t, 'literal'));
      return s === null ? [] : [s];
    }
    if (t.type === 'TSUnionType') return kids(t, 'types').flatMap((x) => typeValues(x, depth + 1));
    if (t.type === 'TSTypeReference') {
      const ref = nameOf(child(t, 'typeName'));
      return ref && aliases.has(ref) ? typeValues(aliases.get(ref) ?? null, depth + 1) : [];
    }
    if (t.type === 'TSIndexedAccessType') {
      const q = child(t, 'objectType');
      const inner = q?.type === 'TSParenthesizedType' ? child(q, 'typeAnnotation') : q;
      if (inner?.type === 'TSTypeQuery') {
        const ref = nameOf(child(inner, 'exprName'));
        return ref ? (arrayOf(ref) ?? []) : [];
      }
    }
    if (t.type === 'TSParenthesizedType') return typeValues(child(t, 'typeAnnotation'), depth + 1);
    return [];
  };
  const columnOf = (prop: string, value: Node): Column | null => {
    let cur: Node | null = value;
    const typed: string[] = [];
    let sawType = false;
    let unresolvedType = false;
    while (cur && cur.type === 'CallExpression') {
      const callee = child(cur, 'callee');
      // `.notNull()`, `.$type<T>()` and the other chained methods hang off a call; `t.text('status', ...)` is the builder call itself, reached through a member callee whose object is no call (review 1c8e3f96.3).
      if (
        callee?.type === 'MemberExpression' &&
        child(callee, 'object')?.type === 'CallExpression'
      ) {
        if (nameOf(child(callee, 'property')) === '$type') {
          sawType = true;
          for (const p of kids(child(cur, 'typeArguments'), 'params')) {
            const got = typeValues(p);
            if (got.length === 0) unresolvedType = true;
            typed.push(...got);
          }
        }
        cur = child(callee, 'object');
        continue;
      }
      const builder =
        callee?.type === 'MemberExpression' ? nameOf(child(callee, 'property')) : nameOf(callee);
      if (!builder) return null;
      const args = kids(cur, 'arguments');
      const name = strOf(args[0] ?? null) ?? snake(prop);
      const opts = args.find((a) => a.type === 'ObjectExpression') ?? null;
      let values: string[] | null = null;
      for (const p of kids(opts, 'properties')) {
        if (keyOf(p) !== 'enum') continue;
        const v = child(p, 'value');
        values = literalArray(v) ?? (nameOf(v) ? arrayOf(nameOf(v) as string) : null);
      }
      if (sawType && typed.length > 0) values = [...new Set([...(values ?? []), ...typed])];
      // A value set this file cannot resolve (an enum naming an imported const, a `$type<Imported>()`) matters on a state-shaped column only: other enums and json blobs are typed the same way and hold no live word the gate looks for.
      const stateShaped = STATE_PROPS.test(prop) || STATE_PROPS.test(name);
      const enumNamed = opts !== null && kids(opts, 'properties').some((p) => keyOf(p) === 'enum');
      const unresolved = stateShaped && values === null && (enumNamed || unresolvedType);
      return {
        prop,
        name,
        line: lineAt(src, value.start),
        values,
        ...(unresolved ? { unresolved } : {}),
      };
    }
    return null;
  };
  const tables: Table[] = [];
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || nameOf(child(n, 'callee')) !== 'sqliteTable')
      return undefined;
    const args = kids(n, 'arguments');
    const name = strOf(args[0] ?? null);
    const cols = args[1];
    if (!name || !cols || cols.type !== 'ObjectExpression') {
      unread.push(
        `${file}:${lineAt(src, n.start)}: a sqliteTable call whose name or columns are not an inline string and object literal, so its columns are not judged`
      );
      return undefined;
    }
    const columns: Column[] = [];
    for (const p of kids(cols, 'properties')) {
      const prop = keyOf(p);
      const v = child(p, 'value');
      if (!prop || !v) {
        unread.push(
          `${file}:${lineAt(src, p.start)}: a column entry of table ${name} that is a spread or has no readable key, so it is not judged`
        );
        continue;
      }
      const col = columnOf(prop, v);
      if (col) columns.push(col);
      else
        unread.push(
          `${file}:${lineAt(src, p.start)}: column ${name}.${prop} is not a builder call the gate can read, so it is not judged`
        );
    }
    tables.push({ name, file, line: lineAt(src, n.start), columns });
    return false;
  });
  return tables;
}

/**
 * The module file an import specifier names, seen from `fromFile`: a relative path (`.js` read as its `.ts` source,
 * or a directory's `index.ts`), or a `@rediacc/shared/<sub>` subpath read from `sharedSrc` (packages/shared/src). Any
 * other package is not followed, so a value set it holds stays unresolved and is a finding.
 */
export function moduleFileFor(
  fromFile: string,
  source: string,
  sharedSrc: string,
  exists: (file: string) => boolean
): string | null {
  const candidates: string[] = [];
  if (source.startsWith('.')) {
    const base = path.resolve(path.dirname(fromFile), source).replace(/\.js$/, '');
    candidates.push(`${base}.ts`, path.join(base, 'index.ts'));
  } else {
    const sub = /^@rediacc\/shared\/(.+)$/.exec(source)?.[1];
    if (sub)
      candidates.push(path.join(sharedSrc, `${sub}.ts`), path.join(sharedSrc, sub, 'index.ts'));
  }
  return candidates.find(exists) ?? null;
}

/**
 * The string literals of the `const <name> = [...] as const` module `file` exports, followed through `export { x }
 * from`, `export * from` and an imported-then-re-exported name, at most four hops. Null when any step cannot be
 * followed: an unresolved set is reported, never read as empty.
 */
export function exportedArray(
  file: string,
  name: string,
  read: (file: string) => string | null,
  locate: (fromFile: string, source: string) => string | null,
  depth = 0
): string[] | null {
  if (depth > 4) return null;
  const src = read(file);
  if (src === null) return null;
  const ast = parse(file, src);
  const follow = (source: string | null, imported: string): string[] | null => {
    const next = source ? locate(file, source) : null;
    return next ? exportedArray(next, imported, read, locate, depth + 1) : null;
  };
  const stars: string[] = [];
  for (const st of kids(ast, 'body')) {
    const decl = st.type === 'ExportNamedDeclaration' ? child(st, 'declaration') : st;
    if (st.type === 'ExportNamedDeclaration' && decl?.type === 'VariableDeclaration')
      for (const d of kids(decl, 'declarations'))
        if (nameOf(child(d, 'id')) === name) return literalArray(child(d, 'init'));
    if (st.type === 'ExportNamedDeclaration' && child(st, 'source'))
      for (const sp of kids(st, 'specifiers')) {
        const exported = nameOf(child(sp, 'exported')) ?? strOf(child(sp, 'exported'));
        const local = nameOf(child(sp, 'local')) ?? strOf(child(sp, 'local'));
        if (exported === name && local) return follow(strOf(child(st, 'source')), local);
      }
    if (st.type === 'ImportDeclaration')
      for (const sp of kids(st, 'specifiers'))
        if (sp.type === 'ImportSpecifier' && nameOf(child(sp, 'local')) === name) {
          const imported = nameOf(child(sp, 'imported')) ?? strOf(child(sp, 'imported'));
          return imported ? follow(strOf(child(st, 'source')), imported) : null;
        }
    if (st.type === 'ExportAllDeclaration' && !child(st, 'exported')) {
      const source = strOf(child(st, 'source'));
      if (source) stars.push(source);
    }
  }
  for (const source of stars) {
    const got = follow(source, name);
    if (got) return got;
  }
  return null;
}

/** LEASED_STATES as declared in lease.ts, read statically. Problems name each field it could not read. */
export function parseLeasedStates(
  file: string,
  src: string
): { specs: LeaseSpec[]; problems: string[] } {
  const ast = parse(file, src);
  const objects = new Map<string, Node>();
  let list: Node | null = null;
  walk(ast, (n) => {
    if (n.type !== 'VariableDeclarator') return undefined;
    const name = nameOf(child(n, 'id'));
    const init = unwrap(child(n, 'init'));
    if (name === 'LEASED_STATES') list = init;
    else if (name && init?.type === 'ObjectExpression') objects.set(name, init);
    return undefined;
  });
  const problems: string[] = [];
  const found = list as Node | null;
  if (found?.type !== 'ArrayExpression')
    return {
      specs: [],
      problems: [`${file}: no \`export const LEASED_STATES = [ ... ]\` array literal to read`],
    };
  const specs: LeaseSpec[] = [];
  for (const el of kids(found, 'elements')) {
    const constName = nameOf(el);
    const obj = constName ? (objects.get(constName) ?? null) : unwrap(el);
    const label = constName ?? `an inline entry at line ${lineAt(src, el.start)}`;
    if (obj?.type !== 'ObjectExpression') {
      problems.push(
        `${file}: LEASED_STATES names ${label}, which is not an object literal in that file`
      );
      continue;
    }
    const fields = new Map<string, Node>();
    for (const p of kids(obj, 'properties')) {
      const k = keyOf(p);
      const v = child(p, 'value');
      if (k && v) fields.set(k, v);
    }
    const s = (k: string): string | null => strOf(fields.get(k) ?? null);
    const need = [
      'table',
      'stateColumn',
      'heartbeatColumn',
      'lostState',
      'reasonColumn',
      'reconciler',
    ];
    const missing = need.filter((k) => s(k) === null);
    const live = literalArray(fields.get('liveStates') ?? null);
    if (!live || live.length === 0) missing.push('liveStates');
    if (missing.length > 0) {
      problems.push(`${file}: ${label} has no string literal for ${missing.join(', ')}`);
      continue;
    }
    specs.push({
      constName,
      table: s('table') as string,
      stateColumn: s('stateColumn') as string,
      liveStates: live as string[],
      heartbeatColumn: s('heartbeatColumn') as string,
      lostState: s('lostState') as string,
      reasonColumn: s('reasonColumn') as string,
      endedColumn: s('endedColumn'),
      reconciler: s('reconciler') as string,
    });
  }
  return { specs, problems };
}

/** Lint the class file's shape. */
export function readClasses(
  raw: unknown,
  file: string
): { problems: string[]; entries: ClassEntry[] } {
  const problems: string[] = [];
  const entries: ClassEntry[] = [];
  const list = entriesOf(raw, file);
  if (typeof list === 'string') return { problems: [list], entries };
  const seen = new Set<string>();
  for (const [i, e] of list.entries()) {
    const ent = (e && typeof e === 'object' ? e : {}) as Partial<ClassEntry>;
    const key = `${ent.table ?? '?'}.${ent.column ?? '?'}`;
    const where = `${file} entries[${i}] ${key}`;
    if (typeof ent.table !== 'string' || typeof ent.column !== 'string') {
      problems.push(`${where}: needs "table" and "column" (SQL names)`);
      continue;
    }
    const badKind = kindProblem(ent.kind, KINDS, where);
    if (badKind) {
      problems.push(badKind);
      continue;
    }
    const boundedBy = typeof ent.boundedBy === 'string' ? ent.boundedBy : null;
    if (ent.kind === 'expiry' && !boundedBy) {
      problems.push(`${where}: kind "expiry" needs "boundedBy", the deadline column`);
      continue;
    }
    const retriedBy = typeof ent.retriedBy === 'string' ? ent.retriedBy : null;
    if (ent.kind === 'retry' && !/^\w+\.\w+$/.test(retriedBy ?? '')) {
      problems.push(
        `${where}: kind "retry" needs "retriedBy", the Class.method the scheduled handler runs over every waiting row`
      );
      continue;
    }
    const r = blockerReason(key, ent.reason, file, 'say who or what ends the wait');
    if ('problem' in r) {
      problems.push(r.problem);
      continue;
    }
    if (seen.has(key)) {
      problems.push(`${where}: duplicate entry`);
      continue;
    }
    seen.add(key);
    entries.push({
      table: ent.table,
      column: ent.column,
      kind: ent.kind as Kind,
      reason: r.reason,
      boundedBy,
      retriedBy,
    });
  }
  return { problems, entries };
}

/** The shrink-only ratchet on the class file. */
export function ceilingProblems(count: number, ceiling: number, file: string): string[] {
  return ceilingFor(
    count,
    ceiling,
    file,
    'scripts/gates/check-account-live-state-leases.ts',
    'give the column a lease in LEASED_STATES'
  );
}

/** Where a reconciler resolves: its class's source and whether the scheduled walk reaches it. */
export interface ReconcilerFacts {
  /** The source of the class's file, or null when no class of that name exists under src/. */
  classSource: string | null;
  classFile: string | null;
  /** The method's own source, or null when the class has no such method. */
  methodSource: string | null;
  /** The chain of functions from `scheduled` to the one that calls it, or null when none does. */
  scheduledPath: string[] | null;
}

/**
 * Every identifier the code of a method names. A word in a comment or a string literal is not one, so a retrier that
 * only MENTIONS the table and column (a comment, a log line) does not count as re-reading them (review 215edcc8.1).
 * An interpolation inside a template literal is code, so sql`... ${invites.status}` is read.
 */
export function codeIdentifiers(methodSrc: string): Set<string> {
  const names = new Set<string>();
  walk(parse('method.ts', `class _ {\n${methodSrc}\n}`), (n) => {
    const name = nameOf(n);
    if (name !== null) names.add(name);
    return undefined;
  });
  return names;
}

/** The method's source in a class of one module, or null. */
export function methodSource(
  file: string,
  src: string,
  cls: string,
  method: string
): string | null {
  const ast = parse(file, src);
  let out: string | null = null;
  walk(ast, (n) => {
    if (out !== null) return false;
    if (
      (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') &&
      nameOf(child(n, 'id')) === cls
    ) {
      for (const m of kids(child(n, 'body'), 'body'))
        if (
          (m.type === 'MethodDefinition' || m.type === 'PropertyDefinition') &&
          keyOf(m) === method
        )
          out = src.slice(m.start, m.end);
      return false;
    }
    return undefined;
  });
  return out;
}

/**
 * The call chain from the `scheduled` handler of the Worker entry to a function whose body constructs `cls`
 * and calls `.method(`, or null. Follows calls to the module's own top-level functions. Pure.
 */
export function scheduledPath(
  file: string,
  src: string,
  cls: string,
  method: string
): string[] | null {
  const ast = parse(file, src);
  const fns = new Map<string, Node>();
  let scheduled: Node | null = null;
  for (const st of kids(ast, 'body')) {
    const decl = st.type === 'ExportNamedDeclaration' ? child(st, 'declaration') : st;
    if (decl?.type === 'FunctionDeclaration') {
      const name = nameOf(child(decl, 'id'));
      if (name) fns.set(name, decl);
    } else if (decl?.type === 'VariableDeclaration') {
      for (const d of kids(decl, 'declarations')) {
        const name = nameOf(child(d, 'id'));
        const init = unwrap(child(d, 'init'));
        if (
          name &&
          init &&
          (init.type === 'ArrowFunctionExpression' || init.type === 'FunctionExpression')
        )
          fns.set(name, init);
      }
    }
  }
  walk(ast, (n) => {
    if (scheduled) return false;
    if ((n.type === 'Property' || n.type === 'MethodDefinition') && keyOf(n) === 'scheduled') {
      scheduled = child(n, 'value');
      return false;
    }
    return undefined;
  });
  if (!scheduled) return null;
  // The call must hang off the instance: `new Cls(...).method(` (one level of nested parentheses in the arguments), or `x = new Cls(...)` and then `x.method(`; an unrelated `.method(` in the same function does not count (review 1c8e3f96.4).
  const chained = new RegExp(
    `\\bnew\\s+${cls}\\s*\\((?:[^()]|\\([^()]*\\))*\\)\\s*\\.${method}\\s*\\(`
  );
  const bound = new RegExp(`\\b(\\w+)\\s*=\\s*new\\s+${cls}\\s*\\(`, 'g');
  const reaches = (body: string): boolean => {
    if (chained.test(body)) return true;
    for (const m of body.matchAll(bound))
      if (new RegExp(`\\b${m[1]}\\s*\\.${method}\\s*\\(`).test(body)) return true;
    return false;
  };
  const calls = (body: Node): string[] => {
    const out: string[] = [];
    walk(body, (n) => {
      if (n.type === 'CallExpression') {
        const name = nameOf(child(n, 'callee'));
        if (name && fns.has(name)) out.push(name);
      }
      return undefined;
    });
    return out;
  };
  const queue: { node: Node; path: string[] }[] = [{ node: scheduled, path: ['scheduled'] }];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const { node, path: p } = queue.shift() as { node: Node; path: string[] };
    const body = src.slice(node.start, node.end);
    if (reaches(body)) return p;
    for (const name of calls(node)) {
      if (seen.has(name)) continue;
      seen.add(name);
      queue.push({ node: fns.get(name) as Node, path: [...p, name] });
    }
  }
  return null;
}

export interface Verdict {
  /** Columns holding a live word with no lease. */
  unleased: { table: Table; column: Column; words: string[] }[];
  /** Pending columns neither leased nor classed. */
  unclassed: { table: Table; column: Column }[];
  classed: { table: Table; column: Column; entry: ClassEntry }[];
  leased: { spec: LeaseSpec; path: string[] }[];
  problems: string[];
}

/** Judge the schema against LEASED_STATES and the class file. Pure, given the reconciler lookup. */
export function judge(
  tables: Table[],
  specs: LeaseSpec[],
  classes: ClassEntry[],
  classFile: string,
  reconciler: (spec: Pick<LeaseSpec, 'reconciler'>) => ReconcilerFacts
): Verdict {
  const v: Verdict = { unleased: [], unclassed: [], classed: [], leased: [], problems: [] };
  const byName = new Map(tables.map((t) => [t.name, t]));
  const leasedKeys = new Set(specs.map((s) => `${s.table}.${s.stateColumn}`));
  const classByKey = new Map(classes.map((c) => [`${c.table}.${c.column}`, c]));
  const usedClasses = new Set<string>();
  const has = (t: Table, col: string): boolean => t.columns.some((c) => c.name === col);

  for (const t of tables)
    for (const c of t.columns) {
      if (c.unresolved) {
        v.problems.push(
          `${t.file}:${c.line}: ${t.name}.${c.name} names a value set the gate cannot resolve in this file (an imported const or type), so a live word in it would pass; declare the values inline or in this module`
        );
        continue;
      }
      if (!c.values) continue;
      const key = `${t.name}.${c.name}`;
      const live = c.values.filter((x) => (LIVE_WORDS as readonly string[]).includes(x));
      const pending = c.values.some((x) => (PENDING_WORDS as readonly string[]).includes(x));
      const cls = classByKey.get(key);
      if (live.length > 0) {
        if (cls) {
          usedClasses.add(key);
          v.problems.push(
            `${classFile}: ${key} holds the live state(s) ${live.join(', ')}, which a class cannot excuse; register it in LEASED_STATES and delete the entry`
          );
        }
        if (!leasedKeys.has(key)) v.unleased.push({ table: t, column: c, words: live });
        continue;
      }
      if (!pending || leasedKeys.has(key)) continue;
      if (!cls) {
        v.unclassed.push({ table: t, column: c });
        continue;
      }
      usedClasses.add(key);
      if (cls.boundedBy && !has(t, cls.boundedBy)) {
        v.problems.push(
          `${classFile}: ${key} is bounded by ${cls.boundedBy}, which ${t.name} has no column named`
        );
        continue;
      }
      if (cls.retriedBy) {
        const facts = reconciler({ reconciler: cls.retriedBy });
        if (!facts.methodSource || !facts.scheduledPath) {
          v.problems.push(
            `${classFile}: ${key} is retried by ${cls.retriedBy}, which ${facts.methodSource ? 'no function the scheduled handler of src/entry/cloudflare.ts reaches calls on a new instance' : 'is no method of a class under private/account/src'}, so a waiting row is never re-read`
          );
          continue;
        }
        const camel = t.name.replace(/_(\w)/g, (_m, ch: string) => ch.toUpperCase());
        const named = codeIdentifiers(facts.methodSource);
        const tableRef = named.has(t.name) || named.has(camel);
        const columnRef = named.has(c.name) || named.has(c.prop);
        if (!tableRef || !columnRef) {
          v.problems.push(
            `${classFile}: ${key} is retried by ${cls.retriedBy}, whose body names no ${t.name} table and ${c.name} column, so it does not re-read the waiting rows of this column`
          );
          continue;
        }
      }
      v.classed.push({ table: t, column: c, entry: cls });
    }
  for (const c of classes)
    if (!usedClasses.has(`${c.table}.${c.column}`))
      v.problems.push(
        `${classFile}: STALE entry ${c.table}.${c.column}: no such column holds pending any more; delete the entry and lower CEILING`
      );

  for (const s of specs) {
    const label = `LEASED_STATES ${s.constName ?? s.table} (${s.table}.${s.stateColumn})`;
    const t = byName.get(s.table);
    const col = t?.columns.find((c) => c.name === s.stateColumn);
    if (!t || !col) {
      v.problems.push(
        `${label}: no table ${s.table} with a column ${s.stateColumn} in the schema; fix the entry or delete it`
      );
      continue;
    }
    const before = v.problems.length;
    const values = col.values ?? [];
    const missingLive = values.filter(
      (x) => (LIVE_WORDS as readonly string[]).includes(x) && !s.liveStates.includes(x)
    );
    if (missingLive.length > 0)
      v.problems.push(
        `${label}: the column holds ${missingLive.join(', ')}, which liveStates does not list, so a lapsed row in it is never lost`
      );
    const notHeld = s.liveStates.filter((x) => !values.includes(x));
    if (notHeld.length > 0)
      v.problems.push(
        `${label}: liveStates names ${notHeld.join(', ')}, which the column cannot hold`
      );
    if (!values.includes(s.lostState))
      v.problems.push(
        `${label}: the lost state ${s.lostState} is not a value of the column, so the sweep would write an invalid state`
      );
    for (const [what, c] of [
      ['heartbeat', s.heartbeatColumn],
      ['reason', s.reasonColumn],
      ['ended', s.endedColumn],
    ] as const)
      if (c && !has(t, c))
        v.problems.push(`${label}: the ${what} column ${c} is not a column of ${s.table}`);
    const [cls, method] = s.reconciler.split('.');
    if (!cls || !method) {
      v.problems.push(`${label}: reconciler ${s.reconciler} is not Class.method`);
      continue;
    }
    const facts = reconciler(s);
    if (!facts.classSource)
      v.problems.push(
        `${label}: no class ${cls} under private/account/src for reconciler ${s.reconciler}`
      );
    else if (!facts.methodSource)
      v.problems.push(`${label}: class ${cls} (${facts.classFile}) has no method ${method}`);
    else {
      if (!/reconcileLapsed\s*\(/.test(facts.methodSource))
        v.problems.push(
          `${label}: ${s.reconciler} never calls reconcileLapsed, so it does not persist the lease rule`
        );
      if (
        s.constName &&
        !new RegExp(`reconcileLapsed\\s*\\([^;]*\\b${s.constName}\\b`).test(facts.classSource)
      )
        v.problems.push(
          `${label}: nothing in ${facts.classFile} calls reconcileLapsed with ${s.constName}`
        );
      if (!facts.scheduledPath)
        v.problems.push(
          `${label}: no function the scheduled handler of src/entry/cloudflare.ts reaches calls new ${cls}(...).${method}(), so lapsed rows are never swept on the Worker`
        );
    }
    if (v.problems.length === before && facts.scheduledPath)
      v.leased.push({ spec: s, path: facts.scheduledPath });
  }
  return v;
}

const GOOD_REASON =
  'BLOCKER: an invitation waits on the invitee clicking the emailed link, and expires_at ends the wait for every reader';

/** In-memory fixtures for the controls. */
const FIX_LEASE = `
export const RUN_LEASE = { table: 'jobs', stateColumn: 'state', liveStates: ['running', 'detached'], heartbeatColumn: 'updated_at', leaseMs: 1, renewEveryMs: 1, lostState: 'lost', reasonCode: 'X', reasonColumn: 'error_code', endedColumn: 'ended_at', reconciler: 'JobService.purgeExpired' } as const satisfies LeasedState;
export const LEASED_STATES: readonly LeasedState[] = [RUN_LEASE];`;
const FIX_SCHEMA = `
export const JOB_STATES = ['running', 'detached', 'succeeded', 'lost'] as const;
export const jobs = sqliteTable('jobs', {
  state: text('state', { enum: JOB_STATES }).notNull(),
  errorCode: text('error_code'), updatedAt: text('updated_at').notNull(), endedAt: text('ended_at'),
});
export const invites = sqliteTable('invites', {
  status: text('status', { enum: ['pending', 'accepted'] }).notNull(), expiresAt: text('expires_at').notNull(),
});
export const done = sqliteTable('done', { outcome: text('outcome', { enum: ['succeeded', 'failed'] }) });`;
const FIX_SERVICE = `export class JobService { constructor(private db: D) {}
  reconcileLapsed(now) { return reconcileLapsed(this.db, RUN_LEASE, now); }
  async purgeExpired(now = new Date()) { await this.reconcileLapsed(now); } }`;
const FIX_ENTRY = `
async function purgeJobs(env) { await new JobService(db(env)).purgeExpired(); }
async function runRetentionSweeps(env) { await Promise.allSettled([purgeJobs(env)]); }
export default { scheduled: (c, env, ctx) => { ctx.waitUntil(runRetentionSweeps(env)); } };`;

function fixtureFacts(
  service: string,
  entry: string
): (s: Pick<LeaseSpec, 'reconciler'>) => ReconcilerFacts {
  return (s) => {
    const [cls = '', method = ''] = s.reconciler.split('.');
    const has = new RegExp(`class\\s+${cls}\\b`).test(service);
    return {
      classSource: has ? service : null,
      classFile: has ? 'services/job.ts' : null,
      methodSource: has ? methodSource('services/job.ts', service, cls, method) : null,
      scheduledPath: scheduledPath('entry/cloudflare.ts', entry, cls, method),
    };
  };
}

/** The controls: what must fire and what must not, through the same functions the real run uses. */
export function controls(): ControlCase[] {
  const cases: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail?: unknown): void => {
    cases.push({ name, ok, detail: ok ? undefined : JSON.stringify(detail) });
  };
  const invite: ClassEntry = {
    table: 'invites',
    column: 'status',
    kind: 'human',
    reason: GOOD_REASON,
    boundedBy: 'expires_at',
    retriedBy: null,
  };
  const run = (
    schema = FIX_SCHEMA,
    lease = FIX_LEASE,
    classes: ClassEntry[] = [invite],
    service = FIX_SERVICE,
    entry = FIX_ENTRY
  ): Verdict => {
    const parsed = parseLeasedStates('lease.ts', lease);
    const v = judge(
      parseTables('schema.ts', schema),
      parsed.specs,
      classes,
      'classes.json',
      fixtureFacts(service, entry)
    );
    v.problems.push(...parsed.problems);
    return v;
  };
  const clean = (v: Verdict): boolean =>
    v.unleased.length === 0 && v.unclassed.length === 0 && v.problems.length === 0;

  const base = run();
  add(
    'the fixture passes: one leased table reached from scheduled, one classed pending, one finished-only table',
    clean(base) && base.leased.length === 1 && base.classed.length === 1,
    base
  );
  add(
    'the scheduled chain is named',
    base.leased[0]?.path.join(' > ') === 'scheduled > runRetentionSweeps > purgeJobs',
    base.leased
  );

  const planted = run(
    `${FIX_SCHEMA}\nexport const exports_ = sqliteTable('exports', { state: text('state', { enum: ['queued', 'running', 'done'] }) });`
  );
  add(
    'PLANTED: a running table with no lease is a finding',
    planted.unleased.length === 1 &&
      planted.unleased.some(
        (u) => u.table.name === 'exports' && u.words.join() === 'queued,running'
      ),
    planted.unleased
  );
  const typed = run(
    `${FIX_SCHEMA}\ntype S = 'starting' | 'up';\nexport const vms = sqliteTable('vms', { phase: text('phase').$type<S>().notNull() });`
  );
  add(
    'a live word reached through .$type<Alias>() is a finding',
    typed.unleased[0]?.column.name === 'phase',
    typed.unleased
  );
  const indexed = run(
    `${FIX_SCHEMA}\nconst P = ['in_progress', 'ok'] as const;\nexport const t2 = sqliteTable('t2', { s: text('s').$type<(typeof P)[number]>() });`
  );
  add(
    'a live word reached through (typeof X)[number] is a finding',
    indexed.unleased[0]?.column.name === 's',
    indexed.unleased
  );
  const unclassed = run(FIX_SCHEMA, FIX_LEASE, []);
  add(
    'a pending column neither leased nor classed is a finding',
    unclassed.unclassed.length === 1 && unclassed.unclassed[0]?.table.name === 'invites',
    unclassed
  );
  const stale = run(FIX_SCHEMA, FIX_LEASE, [invite, { ...invite, table: 'gone' }]);
  add(
    'a class entry naming no pending column is stale',
    stale.problems.some((p) => p.includes('STALE entry gone.status')),
    stale.problems
  );
  const excused = run(FIX_SCHEMA, FIX_LEASE, [
    invite,
    { ...invite, table: 'jobs', column: 'state', boundedBy: null },
  ]);
  add(
    'a class cannot excuse a live state',
    excused.problems.some((p) => p.includes('which a class cannot excuse')),
    excused.problems
  );
  const bound = run(FIX_SCHEMA, FIX_LEASE, [{ ...invite, boundedBy: 'deadline' }]);
  add(
    'a boundedBy column the table lacks is a finding',
    bound.problems.some((p) => p.includes('bounded by deadline')),
    bound.problems
  );

  const noBeat = run(FIX_SCHEMA.replace("updatedAt: text('updated_at').notNull(), ", ''));
  add(
    'a lease whose heartbeat column is gone is a finding',
    noBeat.problems.some((p) => p.includes('heartbeat column updated_at')),
    noBeat.problems
  );
  const noLost = run(FIX_SCHEMA.replace(", 'lost'] as const", '] as const'));
  add(
    'a lost state the column cannot hold is a finding',
    noLost.problems.some((p) => p.includes('lost state lost')),
    noLost.problems
  );
  const wider = run(
    FIX_SCHEMA.replace("'detached', 'succeeded'", "'detached', 'queued', 'succeeded'")
  );
  add(
    'a live word the lease does not list is a finding',
    wider.problems.some((p) => p.includes('queued, which liveStates does not list')),
    wider.problems
  );
  const unreached = run(
    FIX_SCHEMA,
    FIX_LEASE,
    [invite],
    FIX_SERVICE,
    FIX_ENTRY.replace('[purgeJobs(env)]', '[]')
  );
  add(
    'a reconciler the scheduled handler never reaches is a finding',
    unreached.problems.some((p) => p.includes('no function the scheduled handler')),
    unreached.problems
  );
  const noCall = run(
    FIX_SCHEMA,
    FIX_LEASE,
    [invite],
    FIX_SERVICE.replace('await this.reconcileLapsed(now);', 'return now;')
  );
  add(
    'a reconciler method that never calls reconcileLapsed is a finding',
    noCall.problems.some((p) => p.includes('never calls reconcileLapsed')),
    noCall.problems
  );
  const noClass = run(
    FIX_SCHEMA,
    FIX_LEASE.replace('JobService.purgeExpired', 'GoneService.purgeExpired')
  );
  add(
    'a reconciler naming no class is a finding',
    noClass.problems.some((p) => p.includes('no class GoneService')),
    noClass.problems
  );
  const ghost = run(FIX_SCHEMA, FIX_LEASE.replace("table: 'jobs'", "table: 'ghosts'"));
  add(
    'a lease naming a table the schema lacks is a finding, and the real table goes unleased',
    ghost.problems.some((p) => p.includes('no table ghosts')) && ghost.unleased.length === 1,
    ghost
  );
  const noList = parseLeasedStates('lease.ts', 'export const X = 1;');
  add(
    'a lease module with no LEASED_STATES array is refused',
    noList.problems.length === 1 && noList.specs.length === 0,
    noList
  );
  const thin = parseLeasedStates('lease.ts', "export const LEASED_STATES = [{ table: 'jobs' }];");
  add(
    'a lease entry missing fields is refused',
    thin.problems.length === 1 && thin.problems[0]?.includes('stateColumn') === true,
    thin
  );
  let threw = false;
  try {
    parseTables('schema.ts', 'export const = ;');
  } catch {
    threw = true;
  }
  add('a schema oxc cannot parse fails instead of reading as no tables', threw);

  // Reviews 1c8e3f96.1-.4: a shape the reader cannot follow is a finding, a member-callee builder is read, and the call must hang off the constructed instance.
  const dropped: string[] = [];
  parseTables(
    'schema.ts',
    `${FIX_SCHEMA}\nconst cols = {};\nexport const shared = sqliteTable('shared', cols);\nexport const spread = sqliteTable('spread', { ...cols, a: text('a') });\nexport const odd = sqliteTable('odd', { b: 5 });`,
    dropped
  );
  add(
    'a sqliteTable with non-inline columns, a spread entry and a non-builder column are each named, never dropped',
    dropped.length === 3 &&
      dropped.some((d) => d.includes("'shared'") === false && d.includes('inline string')) &&
      dropped.some((d) => d.includes('spread or has no readable key')) &&
      dropped.some((d) => d.includes('odd.b')),
    dropped
  );
  const viaMember = run(
    `${FIX_SCHEMA}\nexport const m = sqliteTable('m', { status: t.text('status', { enum: ['running', 'ok'] }) });`
  );
  add(
    'a column built through a member callee (t.text(...)) is read and its live word is a finding',
    viaMember.unleased.some((u) => u.table.name === 'm' && u.column.name === 'status'),
    viaMember.unleased
  );
  const imported = run(
    `${FIX_SCHEMA}\nexport const im = sqliteTable('im', { status: text('status', { enum: IMPORTED_STATES }) });`
  );
  add(
    'an enum naming a const this module does not declare is a finding, not a pass',
    imported.problems.some((p) => p.includes('im.status') && p.includes('cannot resolve')),
    imported.problems
  );
  const importedType = run(
    `${FIX_SCHEMA}\nexport const it = sqliteTable('it', { phase: text('phase').$type<Imported>() });`
  );
  add(
    'a $type<Imported>() on a state-shaped column is a finding, and on a json blob column is not',
    importedType.problems.some((p) => p.includes('it.phase')) &&
      !run(
        `${FIX_SCHEMA}\nexport const blob = sqliteTable('blob', { data: text('data', { mode: 'json' }).$type<Imported>() });`
      ).problems.some((p) => p.includes('blob.data')),
    importedType.problems
  );
  const strayCall = run(
    FIX_SCHEMA,
    FIX_LEASE,
    [invite],
    FIX_SERVICE,
    FIX_ENTRY.replace(
      'await new JobService(db(env)).purgeExpired();',
      'new JobService(db(env)); await other.purgeExpired();'
    )
  );
  add(
    'an unrelated .purgeExpired( beside a bare new JobService( does not reach the reconciler',
    strayCall.problems.some((p) => p.includes('no function the scheduled handler')),
    strayCall.problems
  );
  const viaVar = run(
    FIX_SCHEMA,
    FIX_LEASE,
    [invite],
    FIX_SERVICE,
    FIX_ENTRY.replace(
      'await new JobService(db(env)).purgeExpired();',
      'const svc = new JobService(db(env)); await svc.purgeExpired();'
    )
  );
  add(
    'a variable bound to the new instance and called is reached',
    viaVar.problems.length === 0 && viaVar.leased.length === 1,
    viaVar
  );

  // An imported value set is read from the module that declares it, through `export *` and a re-exported import.
  const modules: Record<string, string> = {
    '/r/shared/src/advisory/index.ts': "export * from './case.js';\nexport * from './other.js';",
    '/r/shared/src/advisory/other.ts': "export const OTHER = ['a'] as const;",
    '/r/shared/src/advisory/case.ts':
      "import { BASE } from './base.js';\nexport { BASE };\nexport const CASE_STATES = ['new', 'in_progress', 'fixed'] as const;",
    '/r/shared/src/advisory/base.ts': "export const BASE = ['pending', 'done'] as const;",
    '/r/shared/src/advisory/private.ts':
      "const HIDDEN = ['x'] as const;\nexport const SHOWN = ['y'] as const;",
  };
  const readFixture = (f: string): string | null => modules[f] ?? null;
  const locateFixture = (from: string, source: string): string | null =>
    moduleFileFor(from, source, '/r/shared/src', (f) => f in modules);
  const resolveFixture: ImportResolver = (source, imported) => {
    const target = locateFixture('/r/account/src/db/schema.ts', source);
    return target ? exportedArray(target, imported, readFixture, locateFixture) : null;
  };
  const hidden = exportedArray(
    '/r/shared/src/advisory/private.ts',
    'HIDDEN',
    readFixture,
    locateFixture
  );
  const shown = exportedArray(
    '/r/shared/src/advisory/private.ts',
    'SHOWN',
    readFixture,
    locateFixture
  );
  add(
    'a const the module does not export is not resolved, an exported one is',
    hidden === null && shown?.join() === 'y',
    { hidden, shown }
  );
  const importedSchema = `import { CASE_STATES, BASE } from '@rediacc/shared/advisory';\n${FIX_SCHEMA}\nexport const cases = sqliteTable('cases', { state: text('state', { enum: CASE_STATES }).notNull() });\nexport const outbox = sqliteTable('outbox', { status: text('status').$type<(typeof BASE)[number]>() });`;
  const resolved = parseTables('schema.ts', importedSchema, [], resolveFixture);
  const casesCol = resolved.find((t) => t.name === 'cases')?.columns[0];
  const outboxCol = resolved.find((t) => t.name === 'outbox')?.columns[0];
  add(
    'an enum imported from @rediacc/shared is read through export * and its live word is judged',
    casesCol?.values?.join() === 'new,in_progress,fixed' && casesCol.unresolved !== true,
    casesCol
  );
  add(
    'a (typeof X)[number] type over an imported-then-re-exported const is read',
    outboxCol?.values?.join() === 'pending,done',
    outboxCol
  );
  const blind = parseTables('schema.ts', importedSchema);
  add(
    'CONTROL: without the resolver the same imported enum stays unresolved, a finding',
    blind.find((t) => t.name === 'cases')?.columns[0]?.unresolved === true,
    blind
  );
  const foreign = parseTables(
    'schema.ts',
    `import { CASE_STATES } from 'some-package';\nexport const f = sqliteTable('f', { state: text('state', { enum: CASE_STATES }) });`,
    [],
    resolveFixture
  );
  add(
    'an enum imported from a package outside the workspace stays unresolved',
    foreign[0]?.columns[0]?.unresolved === true,
    foreign
  );

  // kind `retry`: the retrier must be a method the scheduled handler reaches.
  const retryEntry: ClassEntry = {
    ...invite,
    kind: 'retry',
    boundedBy: null,
    retriedBy: 'JobService.purgeExpired',
  };
  const retrierReads = FIX_SERVICE.replace(
    'await this.reconcileLapsed(now);',
    "await this.reconcileLapsed(now); await this.db.select().from(invites).where(eq(invites.status, 'pending'));"
  );
  const retried = run(FIX_SCHEMA, FIX_LEASE, [retryEntry], retrierReads);
  add(
    'a retry entry whose retrier the scheduled handler reaches is classed',
    clean(retried) && retried.classed[0]?.entry.kind === 'retry',
    retried
  );
  const retryUnreached = run(
    FIX_SCHEMA,
    FIX_LEASE,
    [retryEntry],
    FIX_SERVICE,
    FIX_ENTRY.replace('[purgeJobs(env)]', '[]')
  );
  add(
    'a retry entry whose retrier the scheduled handler never reaches is a finding',
    retryUnreached.problems.some((p) => p.includes('so a waiting row is never re-read')),
    retryUnreached.problems
  );
  const retryUnrelated = run(FIX_SCHEMA, FIX_LEASE, [retryEntry]);
  add(
    'a retry entry whose retrier never names the classed table and column is a finding',
    retryUnrelated.problems.some((p) => p.includes('does not re-read the waiting rows')),
    retryUnrelated.problems
  );
  // The words of a comment or a string literal are not a read (review 215edcc8.1); an interpolated identifier is.
  const retrierWith = (body: string) =>
    run(
      FIX_SCHEMA,
      FIX_LEASE,
      [retryEntry],
      FIX_SERVICE.replace(
        'await this.reconcileLapsed(now);',
        `await this.reconcileLapsed(now); ${body}`
      )
    );
  const refused = (r: ReturnType<typeof retrierWith>) =>
    r.problems.some((p) => p.includes('does not re-read the waiting rows'));
  const inComment = retrierWith('/* re-read invites.status pending rows */');
  add(
    'a retrier naming the table and column only in a comment is a finding',
    refused(inComment),
    inComment.problems
  );
  const inString = retrierWith("const note = 'invites status';");
  add(
    'a retrier naming the table and column only in a string is a finding',
    refused(inString),
    inString.problems
  );
  const inTemplate = retrierWith(
    'await this.db.execute(sql`select 1 from ${invites} where ${invites.status} = 1`);'
  );
  add(
    'a retrier naming them in a template interpolation is classed',
    !refused(inTemplate) && clean(inTemplate),
    inTemplate.problems
  );
  const retryGhost = run(FIX_SCHEMA, FIX_LEASE, [
    { ...retryEntry, retriedBy: 'JobService.retryNothing' },
  ]);
  add(
    'a retry entry naming no method is a finding',
    retryGhost.problems.some((p) => p.includes('is no method of a class')),
    retryGhost.problems
  );
  const retryShape = readClasses(
    { entries: [{ table: 'a', column: 'b', kind: 'retry', reason: GOOD_REASON }] },
    'f'
  );
  add('kind retry without retriedBy is refused', retryShape.problems.length === 1, retryShape);

  add('more class entries than the ceiling fails', ceilingProblems(7, 6, 'f').length === 1);
  add(
    'fewer class entries than the ceiling fails until it is lowered',
    ceilingProblems(5, 6, 'f').length === 1
  );
  add('class entries equal to the ceiling passes', ceilingProblems(6, 6, 'f').length === 0);
  const shape = readClasses(
    { entries: [{ table: 'a', column: 'b', kind: 'human', reason: 'waits' }] },
    'f'
  );
  add(
    'a reason without BLOCKER: is refused',
    shape.problems.length === 1 && shape.entries.length === 0,
    shape
  );
  const expiry = readClasses(
    { entries: [{ table: 'a', column: 'b', kind: 'expiry', reason: GOOD_REASON }] },
    'f'
  );
  add('kind expiry without boundedBy is refused', expiry.problems.length === 1, expiry);
  const good = readClasses(
    { entries: [{ table: 'a', column: 'b', kind: 'human', reason: GOOD_REASON }] },
    'f'
  );
  add(
    'a well-formed class entry is accepted',
    good.problems.length === 0 && good.entries.length === 1,
    good
  );
  return cases;
}

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name !== 'node_modules' && ent.name !== '__tests__') out.push(...tsFiles(abs));
    } else if (/\.ts$/.test(ent.name) && !/\.(test|spec|d)\.ts$/.test(ent.name)) out.push(abs);
  }
  return out;
}

function main(): void {
  if (
    dispatchSelftest('check-account-live-state-leases', () =>
      requireControls('account-live-state-leases controls', controls)
    )
  )
    return;
  requireControls('account-live-state-leases controls', controls);

  const acct = submodulePath('private/account');
  const srcDir = path.join(acct, 'src');
  const dbDir = path.join(srcDir, 'db');
  const leaseFile = path.join(srcDir, 'services/lease.ts');
  const entryFile = path.join(srcDir, 'entry/cloudflare.ts');
  if (
    !requireSubmodule('account live-state leases', [
      path.join(dbDir, 'schema.ts'),
      leaseFile,
      entryFile,
    ])
  )
    process.exit(0);
  const rel = (p: string): string => path.relative(acct, p).split(path.sep).join('/');

  const { raw, rel: classRel } = loadListFile(
    'ACCOUNT_LIVE_STATE_CLASSES',
    '.ci/config/live-state-tables.json'
  );
  const { problems: shapeProblems, entries } = readClasses(raw, classRel);

  const schemaFiles = fs
    .readdirSync(dbDir)
    .filter((f) => /schema\.ts$/.test(f) && !f.endsWith('.d.ts'))
    .map((f) => path.join(dbDir, f));
  const unread: string[] = [];
  // An imported value set (`ADVISORY_CASE_STATES` from `@rediacc/shared/advisory`) is read from its source module in the workspace.
  const sharedSrc = path.resolve(import.meta.dirname, '..', '..', 'packages', 'shared', 'src');
  const read = (f: string): string | null => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  const locate = (from: string, source: string): string | null =>
    moduleFileFor(from, source, sharedSrc, (f) => fs.existsSync(f));
  // A file oxc cannot parse is a named problem, never a stack trace that reads as flake.
  const tables = schemaFiles.flatMap((f) => {
    try {
      return parseTables(rel(f), fs.readFileSync(f, 'utf8'), unread, (source, imported) => {
        const target = locate(f, source);
        return target ? exportedArray(target, imported, read, locate) : null;
      });
    } catch (e) {
      unread.push(e instanceof Error ? e.message : String(e));
      return [];
    }
  });
  let lease: ReturnType<typeof parseLeasedStates>;
  try {
    lease = parseLeasedStates(rel(leaseFile), fs.readFileSync(leaseFile, 'utf8'));
  } catch (e) {
    unread.push(e instanceof Error ? e.message : String(e));
    lease = { specs: [], problems: [] };
  }
  const { specs, problems: leaseProblems } = lease;
  // An empty LEASED_STATES is not vacuous by itself: every live column then reports unleased below.
  if (tables.length === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: no sqliteTable in ${schemaFiles.length} schema file(s) under private/account/src/db; the gate is not seeing the account database, so its green would mean nothing.`
    );
    process.exit(1);
  }

  const sources = tsFiles(srcDir);
  const entrySrc = fs.readFileSync(entryFile, 'utf8');
  const facts = (s: Pick<LeaseSpec, 'reconciler'>): ReconcilerFacts => {
    const [cls = '', method = ''] = s.reconciler.split('.');
    const re = new RegExp(`\\bclass\\s+${cls}\\b`);
    for (const f of sources) {
      const src = fs.readFileSync(f, 'utf8');
      if (!re.test(src)) continue;
      return {
        classSource: src,
        classFile: rel(f),
        methodSource: methodSource(rel(f), src, cls, method),
        scheduledPath: scheduledPath(rel(entryFile), entrySrc, cls, method),
      };
    }
    return { classSource: null, classFile: null, methodSource: null, scheduledPath: null };
  };
  const v = judge(tables, specs, entries, classRel, facts);

  for (const { spec, path: p } of v.leased)
    console.log(
      `  leased: ${spec.table}.${spec.stateColumn} [${spec.liveStates.join(', ')}] heartbeat ${spec.heartbeatColumn}, lost ${spec.lostState}, ${spec.reconciler} via ${p.join(' > ')}`
    );
  for (const { table, column, entry } of v.classed)
    console.log(
      `${YELLOW}!${NC} classed (${entry.kind}${entry.boundedBy ? `, bounded by ${entry.boundedBy}` : ''}${entry.retriedBy ? `, retried by ${entry.retriedBy}` : ''}): ${table.name}.${column.name} (${table.file}:${column.line})`
    );

  const problems = [
    ...leaseProblems,
    ...shapeProblems,
    ...unread,
    ...ceilingProblems(entries.length, CEILING, classRel),
    ...v.problems,
  ];
  const columns = tables.reduce((n, t) => n + t.columns.length, 0);
  const valued = tables.reduce((n, t) => n + t.columns.filter((c) => c.values).length, 0);
  const plainState = tables.flatMap((t) =>
    t.columns
      .filter((c) => !c.values && /^(state|status|phase)$/.test(c.name))
      .map((c) => `${t.name}.${c.name}`)
  );
  const shape = `${tables.length} table(s) in ${schemaFiles.length} schema file(s), ${columns} column(s) of which ${valued} declare a value set, ${specs.length} leased, ${v.classed.length} classed, ceiling ${CEILING}; ${plainState.length} state column(s) with no value set not judged${plainState.length > 0 ? ` (${plainState.join(', ')})` : ''}.`;
  if (v.unleased.length > 0 || v.unclassed.length > 0 || problems.length > 0) {
    if (v.unleased.length > 0) {
      console.error(`${RED}✗${NC} ${v.unleased.length} live state column(s) with no lease:`);
      for (const { table, column, words } of v.unleased)
        console.error(
          `    ${table.name}.${column.name} holds ${words.join(', ')}  (private/account/${table.file}:${column.line})`
        );
      console.error(
        '  Fix: add a heartbeat column the writer renews and a lost state to the column, register a LeasedState for it in LEASED_STATES (private/account/src/services/lease.ts), and call reconcileLapsed for it from a service method the scheduled handler of src/entry/cloudflare.ts reaches. A live state cannot be classed away.'
      );
    }
    if (v.unclassed.length > 0) {
      console.error(
        `${RED}✗${NC} ${v.unclassed.length} pending column(s) neither leased nor classed:`
      );
      for (const { table, column } of v.unclassed)
        console.error(
          `    ${table.name}.${column.name}  (private/account/${table.file}:${column.line})`
        );
      console.error(
        `  Fix: when a process ends the wait, lease it in LEASED_STATES; when a person does, class it in ${classRel} as kind "human" (or "expiry" with its deadline column, or "retry" with the scheduled Class.method that re-reads it) with a BLOCKER reason naming who ends it, and CEILING rises with it in review.`
      );
    }
    exitWithProblems(problems, shape);
  }
  console.log(`${GREEN}✓${NC} every account live state carries a lease and a reconciler: ${shape}`);
}

if (isEntryPoint(import.meta.filename)) main();
