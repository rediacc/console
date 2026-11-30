#!/usr/bin/env tsx
/**
 * One vocabulary for the portal and `rdc` (agent/plans/PLAN-cli-vocabulary.md G1).
 *
 * WHY THIS EXISTS. On 2026-11-30 the portal moved to one-word names and the operator ordered the same words in `rdc`,
 * with a clean break: `subscription login` became `auth login`, `config remote` became `vault`, `machine provider`
 * became `provider`, and five more. packages/shared/src/vocabulary/nouns.ts is the one table both sides read. A table
 * nothing holds the tree to drifts the day a page or a command is added, and a rename leaves its old spelling in
 * docs, drills and hints that nothing reads until a user types it and gets "unknown command".
 *
 * WHAT IT CHECKS, four questions, each a red on its own:
 *   1. NAV. Every customer-facing portal entry in private/account/web/src/lib/nav-config.ts (the customer sidebar
 *      with its sub-menus and console hub tiles, the Usage tabs, the settings dialog's tabs and the palette's
 *      account pages) has a row: one whose id is the entry's id, whose label key is the entry's label key, or
 *      whose route is the entry's route. The file is PARSED (oxc), never imported, so the gate needs no portal
 *      dependencies; an `item(...)` or `tab(...)` call whose id, route or label the evaluator cannot resolve is a
 *      red naming its line, never a skip.
 *   2. CLI. Every top-level noun of the CLI contract (packages/shared/src/cli-contract/data/contract.json) is bound
 *      by a row; no command sits on a reserved path (RESERVED_NOUNS); and every `cli` row (a portal page paired
 *      with a noun) names a command path the contract has.
 *   3. REASONS. A `portal-only` or `cli-only` row, and a reserved noun, carries a reason of at least MIN_REASON
 *      characters.
 *   4. RETIRED PATHS. No scanned file names a retired command: `rdc <old path>` in prose or a shell line (global
 *      flags between `rdc` and the noun are allowed for), and the argv form `"config", "remote"` that a drill or a
 *      contract array writes. RETIRED is cross-checked against the table in both directions: every reserved noun
 *      whose reason starts `Retired:` has a RETIRED entry, and every RETIRED entry sits on a reserved noun.
 *
 * WHAT THE RETIRED-PATH SCAN READS, and what it does not, printed on every run. The scan reads SCAN_ROOTS in this
 * repository (git ls-files, name-only) and every tracked file of SUBMODULE_ROOTS. It does NOT read every tracked
 * file: a gate whose inputs reach more than 30% of the tracked entries is whole-tree under the gate contract
 * (scripts/ci-runner/path-trace.ts WHOLE_TREE_FRACTION), and a new whole-tree gate is refused
 * (.ci/policy/gate-contract-baseline.json only shrinks). So the roots are the surfaces that name a command to a
 * reader or run one: the docs and their translations, the CLI and contract message catalogs, shared hints, the
 * workers, the workflows and CI config, the drills, tutorials and e2e suite, the agent skills, guards and hooks,
 * the design docs, and the account and renet submodules. NOT_SCANNED names the rest by prefix with its reason and
 * the success line prints it, so this green is never read as a whole-tree claim. agent/** is never scanned: it
 * holds the records (reviews, worklists, ledgers, plans), and a plan is where a rename is described.
 *
 * THE DEBT FILE, .ci/config/vocabulary-retired-paths.json, is SHRINK-ONLY listed debt: the files that still named
 * an old path when this gate landed, while the other writers of the same wave rename them. Each entry is
 * `{ path, count, box, blocker }`, keyed on the PATH and the number of hits in it, never a line number, so a
 * paragraph moving above a hit does not re-key it. `box` names the plan box that clears it (W1, W2, D1, A1, R1,
 * T1, P1, P2), or `none` when no box owns the file yet; every `none` entry is printed by path on every run, so the
 * debt cannot be forgotten. A file not listed, or a count above its entry, is NEW and red: rename the command, and
 * do not add it to the debt file. A count below its entry is STALE and red until drained with `--write-baseline`,
 * which lowers counts, removes entries that reached zero, lowers DEBT_CEILING in this file to match, and refuses to
 * add or raise anything (it diffs the old and new sets and aborts when the added side is not empty: the
 * composition trap). DEBT_CEILING equals the entry count; a longer list is red, a shorter one red until the ceiling
 * is lowered. EXCLUDED drops a directory (an entry ending in `/`) or one exact file with a BLOCKER and a kind (`applied` migrations, which never change, or `historical` dated records that keep the words of their day), printed on every
 * run, and an excluded prefix that matches no file is red, so an exclusion cannot outlive what it excuses.
 *
 * WHAT IT CANNOT SEE, said out loud: a command spelled through a variable (`rdc ${noun} login`), a retired path
 * named without `rdc` in front and outside an argv list (prose saying "the subscription login command"), the
 * one-word argv form of `credits` (too common a word to match alone), a CLI noun hidden from the contract (`run`,
 * `executor-daemon`: their `cli-only` rows are not checked against the contract), and the partner and admin menus,
 * which are org-internal pages with no CLI side.
 *
 * Usage:
 *   npx tsx scripts/gates/check-vocabulary-parity.ts [--selftest] [--write-baseline]
 *   VOCABULARY_PARITY_ROOT=<dir>    read this repository's files from a mirror (the control harness's seam)
 *   SUBMODULE_PRESENCE_ROOT=<dir>   read private/* from a mirror (the shared seam)
 *
 * ---- gate ----
 * step: Portal and CLI share one vocabulary
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: the portal and rdc read one noun table (PLAN-cli-vocabulary); a nav item or CLI noun
 *      missing from it, a one-sided row with no reason, or a retired command left in a doc,
 *      drill or hint is a word a user meets that the other side does not know
 * ---- end gate ----
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { parseSync } from 'oxc-parser';
import {
  RESERVED_NOUNS,
  type ReservedNoun,
  VOCABULARY,
  type VocabularyNoun,
} from '../../packages/shared/src/vocabulary/nouns.js';
import { validateBlockerQuality } from '../lib/blocker-validator.js';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { envRoot, REPO_ROOT } from '../lib/repo-root.js';
import { renderRefusal, writeBaselineVerdict } from '../lib/shrink-only-baseline.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import { foldedControl } from './lib/run-control.js';

export const GATE_REL = 'scripts/gates/check-vocabulary-parity.ts';
export const DEBT_REL = '.ci/config/vocabulary-retired-paths.json';
export const NAV_REL = 'private/account/web/src/lib/nav-config.ts';
export const CONTRACT_REL = 'packages/shared/src/cli-contract/data/contract.json';
/** Shrink-only: the number of entries in DEBT_REL. `--write-baseline` lowers it; never raise it to absorb a finding. */
export const DEBT_CEILING = 1;
/** A one-sided row's reason shorter than this says nothing a reader can check. */
export const MIN_REASON = 20;
/** The plan boxes that clear debt, and `none` for a file no box owns yet. */
export const BOXES = ['W1', 'W2', 'D1', 'A1', 'R1', 'T1', 'P1', 'P2', 'none'] as const;

/** A retired command path, what replaced it, and (for a group) what each old verb became. */
export interface RetiredPath {
  path: string;
  instead: string;
  /** Old verb under this path -> its new command. Also turns on the argv form for a one-word path. */
  verbs?: Record<string, string>;
}

/** PLAN-cli-vocabulary Design 1. Cross-checked against RESERVED_NOUNS by retiredCoverage(). */
export const RETIRED: readonly RetiredPath[] = [
  {
    path: 'subscription',
    instead: '`rdc auth` (sign-in) or `rdc plan` (plan and licences)',
    verbs: {
      login: '`rdc auth login`',
      logout: '`rdc auth logout`',
      register: '`rdc auth register`',
      'proxy-token': '`rdc auth token`',
      status: '`rdc auth status` (identity) or `rdc plan status` (plan and licences)',
      refresh: '`rdc plan refresh`',
      retire: '`rdc plan retire`',
      notices: '`rdc notices`',
    },
  },
  { path: 'config remote', instead: '`rdc vault`' },
  { path: 'config rotate-cek', instead: '`rdc vault rotate-key`' },
  { path: 'machine provider', instead: '`rdc provider`' },
  { path: 'server licence', instead: '`rdc server cert apply` or `rdc server cert mint`' },
  { path: 'machine infra cert', instead: '`rdc machine infra tls`' },
  { path: 'repo permission', instead: '`rdc repo privilege`' },
  { path: 'credits', instead: '`rdc legal credits`' },
];

/** Prefixes of this repository the retired-path scan reads. A directory ends in `/`; a file prefix is exact or a stem. */
export const SCAN_ROOTS: readonly string[] = [
  'packages/www/src/content/docs/',
  'packages/www/src/i18n/',
  'packages/www/src/data/account-onboarding.json',
  'packages/www/public/install.sh',
  'packages/www/public/search-index',
  'packages/www/public/assets/tutorials/',
  'packages/cli/src/i18n/',
  'packages/cli/templates/',
  'packages/shared/src/',
  'packages/e2e-tests/',
  'workers/',
  '.github/',
  '.ci/config/',
  '.ci/tutorials/',
  '.ci/rediacc_ci/',
  '.claude/',
  'docs/',
  'CLAUDE.md',
  'README.md',
  '.devcontainer/',
];

/** Submodules whose every tracked file is scanned. Each costs one gitlink entry of the gate's inputs. */
export const SUBMODULE_ROOTS: readonly string[] = ['private/account', 'private/renet'];

/** Prefixes under the scan roots that are not read, each with why. */
export const NOT_SCANNED_UNDER_ROOTS: ReadonlyArray<{ prefix: string; why: string }> = [
  {
    prefix: '.ci/rediacc_ci/tests/',
    why: 'its 2,243 files would carry the gate past the 30% input line; the drills, ops and testrun code they drive is scanned',
  },
  {
    prefix: '.ci/config/carried-reds.json',
    why: 'a record (.ci/policy/record-paths.json); a gate reading it could no longer let a record-only commit advance a receipt',
  },
  {
    prefix: '.ci/config/plan-boxes.json',
    why: 'a plan record (.ci/policy/record-paths.json), for the same reason',
  },
  {
    prefix: '.ci/rediacc_ci/quality/',
    why: 'gate code whose fixtures name old paths on purpose, as scripts/ does',
  },
  {
    prefix: '.claude/rediacc_hooks/tests/',
    why: 'guard test fixtures (473 files, past the 30% input line); the guards they test are scanned',
  },
];

/** What the scan never reads, by prefix, with why; printed in the success line. */
export const NOT_SCANNED: ReadonlyArray<{ prefix: string; why: string }> = [
  {
    prefix: 'agent/',
    why: 'records (reviews, worklists, ledgers, plans), where a rename is described',
  },
  {
    prefix: 'packages/cli/src/ outside i18n/',
    why: 'the command tree itself, held by the contract half of this gate and the CLI tests',
  },
  {
    prefix:
      'packages/www/ outside the docs, i18n, onboarding data, install.sh, search index and casts',
    why: 'components and data that render no command, kept out under the 30% input line',
  },
  { prefix: 'scripts/', why: 'gate fixtures name old paths on purpose, this gate included' },
  ...NOT_SCANNED_UNDER_ROOTS,
];

/** Directories (ending in `/`) and single files dropped from the scan with a BLOCKER, printed on every run. An entry matching no file is red. */
export const EXCLUDED: ReadonlyArray<{
  prefix: string;
  /** `applied`: a file that cannot change. `historical`: a dated record that must keep the words of its day. */
  kind: 'applied' | 'historical';
  blocker: string;
}> = [
  {
    prefix: 'private/account/drizzle/',
    kind: 'applied',
    blocker:
      'BLOCKER: applied drizzle migrations are append-only and their SQL comments keep the command name of the day they shipped; a rewrite would change an applied migration',
  },
  {
    prefix: 'docs/design/spec/03-cli-contracts.md',
    kind: 'historical',
    blocker:
      'BLOCKER: the P0 CLI contract record maps each pre-reshape command to its replacement, so it names the retired paths it retired; rewriting them would erase the record of what changed',
  },
  {
    prefix: 'packages/www/public/assets/tutorials/tutorial-backup-restore.cast',
    kind: 'historical',
    blocker:
      'BLOCKER: a recorded terminal capture holds the output of the CLI build that was recorded, and re-recording needs the VM fleet and the narration pipeline, so the capture is replaced only when its tutorial is re-recorded',
  },
  {
    prefix: 'packages/www/public/assets/tutorials/tutorial-monitoring.cast',
    kind: 'historical',
    blocker:
      'BLOCKER: a recorded terminal capture holds the output of the CLI build that was recorded, and re-recording needs the VM fleet and the narration pipeline, so the capture is replaced only when its tutorial is re-recorded',
  },
];

/** Whether EXCLUDED drops `rel`: an entry ending in `/` drops its directory, any other entry that one file exactly. */
export function isExcluded(rel: string, entries: ReadonlyArray<{ prefix: string }> = EXCLUDED) {
  return entries.some((x) =>
    x.prefix.endsWith('/') ? rel.startsWith(x.prefix) : rel === x.prefix
  );
}

// ---------------------------------------------------------------- retired-path matching (pure)

/** Code-unit order, so a sort is not a locale question. */
const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `rdc`, `rdc.sh` or `./rdc.sh`, then any global flags (`--config eu-bench`, `-o json`, `--dev`). */
const RDC_HEAD = String.raw`\brdc(?:\.sh)?(?:\s+-{1,2}[A-Za-z][\w-]*(?:[= ](?!-)[^\s'"\x60]+)?)*\s+`;

export interface RetiredHit {
  path: string;
  line: number;
  text: string;
  instead: string;
}

/** The patterns one retired path is searched with: the prose/shell form always, the argv form for a group or a multi-word path. */
export function retiredPatterns(r: RetiredPath): RegExp[] {
  const words = r.path.split(' ').map(esc);
  const out = [
    new RegExp(
      RDC_HEAD + words.join(String.raw`\s+`) + String.raw`(?![\w-])(?:\s+([a-z][\w-]*))?`,
      'g'
    ),
  ];
  const Q = `["']`;
  const SEP = String.raw`["']\s*,\s*["']`;
  if (r.verbs) {
    const verbs = Object.keys(r.verbs).map(esc).join('|');
    out.push(new RegExp(`${Q}${words.join(SEP)}${SEP}(${verbs})${Q}`, 'g'));
  } else if (words.length > 1) {
    out.push(new RegExp(`${Q}${words.join(SEP)}${Q}`, 'g'));
  }
  return out;
}

const PATTERNS: ReadonlyArray<{ r: RetiredPath; re: RegExp }> = RETIRED.flatMap((r) =>
  retiredPatterns(r).map((re) => ({ r, re }))
);

/** Every retired command `text` names, with its line and replacement. */
export function findRetired(text: string): RetiredHit[] {
  const hits: RetiredHit[] = [];
  for (const { r, re } of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m !== null; m = re.exec(text)) {
      const verb = m[1];
      const known = verb !== undefined ? r.verbs?.[verb] : undefined;
      hits.push({
        path: known ? `${r.path} ${verb}` : r.path,
        line: text.slice(0, m.index).split('\n').length,
        text: m[0].replace(/\s+/g, ' ').trim(),
        instead: known ?? r.instead,
      });
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}

/** Both directions between RETIRED and the table's `Retired:` reserved nouns. */
export function retiredCoverage(
  retired: readonly RetiredPath[],
  reserved: readonly ReservedNoun[]
): string[] {
  const out: string[] = [];
  const covers = (r: RetiredPath, n: ReservedNoun): boolean =>
    r.path === n.path || r.path.endsWith(` ${n.path}`);
  for (const n of reserved.filter((x) => x.reason.trim().startsWith('Retired:'))) {
    if (!retired.some((r) => covers(r, n)))
      out.push(
        `reserved noun \`${n.path}\` is Retired in the table but RETIRED in ${GATE_REL} has no entry for it, so nothing scans for it; add one`
      );
  }
  for (const r of retired) {
    if (!reserved.some((n) => covers(r, n)))
      out.push(
        `RETIRED entry \`${r.path}\` in ${GATE_REL} sits on no reserved noun of the table; add it to RESERVED_NOUNS or drop the entry`
      );
  }
  return out;
}

// ---------------------------------------------------------------- table and contract (pure)

/** One-sided rows and reserved nouns with no reason worth reading. */
export function reasonFindings(
  table: readonly VocabularyNoun[],
  reserved: readonly ReservedNoun[]
): string[] {
  const out: string[] = [];
  for (const row of table) {
    if (row.cli.kind === 'cli') continue;
    const reason = (row.cli.reason ?? '').trim();
    if (reason.length < MIN_REASON)
      out.push(
        `row \`${row.id}\` is ${row.cli.kind} with ${reason ? `a ${reason.length}-character reason` : 'no reason'}; write why the other side has no ${row.cli.kind === 'portal-only' ? 'CLI noun' : 'portal page'} (at least ${MIN_REASON} characters)`
      );
  }
  for (const n of reserved) {
    if (n.reason.trim().length < MIN_REASON)
      out.push(
        `reserved noun \`${n.path}\` carries no reason worth reading; write why no command may take it`
      );
  }
  return out;
}

const isReserved = (p: string, reserved: readonly ReservedNoun[]): boolean =>
  reserved.some((r) => p === r.path || p.startsWith(`${r.path} `));

/** The CLI half: contract nouns bound, no command on a reserved path, every `cli` row on a real command. */
export function cliFindings(
  pathKeys: readonly string[],
  table: readonly VocabularyNoun[],
  reserved: readonly ReservedNoun[]
): string[] {
  const out: string[] = [];
  const bound = new Set(
    table.flatMap((r) => (r.cli.kind === 'portal-only' ? [] : [r.cli.path.split(' ')[0]]))
  );
  for (const noun of [...new Set(pathKeys.map((p) => p.split(' ')[0]))].sort(byteOrder)) {
    if (!bound.has(noun))
      out.push(
        `CLI noun \`rdc ${noun}\` has no row in packages/shared/src/vocabulary/nouns.ts; add one (a \`cli\` row beside its portal page, or \`cli-only\` with the reason it has none)`
      );
  }
  for (const p of pathKeys) {
    if (isReserved(p, reserved))
      out.push(
        `the CLI contract has a command at \`rdc ${p}\`, a reserved path (RESERVED_NOUNS); rename the command`
      );
  }
  for (const row of table) {
    if (row.cli.kind !== 'cli') continue;
    const p = row.cli.path;
    if (!pathKeys.some((k) => k === p || k.startsWith(`${p} `)))
      out.push(
        `row \`${row.id}\` binds \`rdc ${p}\`, which no command in the CLI contract has; fix the path or the command`
      );
  }
  return out;
}

// ---------------------------------------------------------------- nav-config (pure)

export interface NavEntry {
  kind: 'item' | 'tab' | 'page';
  id: string;
  labelKey: string;
  route: string | null;
  line: number;
}

/** An ESTree node from oxc-parser, read through the accessors below. */
interface Node {
  type: string;
  start: number;
  [k: string]: unknown;
}
type Value = string | Record<string, string>;

const isNode = (v: unknown): v is Node =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as Node).type === 'string';
/** The child node at `k`, or undefined. */
const kid = (n: Node | undefined, k: string): Node | undefined => {
  const v = n?.[k];
  return isNode(v) ? v : undefined;
};
/** The child nodes at `k` (holes and non-nodes dropped). */
const kids = (n: Node | undefined, k: string): Node[] => {
  const v = n?.[k];
  return Array.isArray(v) ? v.filter(isNode) : [];
};
/** The identifier name of `n`, or undefined. */
const nameOf = (n: Node | undefined): string | undefined =>
  n !== undefined && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : undefined;

interface Module {
  consts: Map<string, Node>;
  imports: Map<string, { from: string; name: string }>;
}

function loadModule(rel: string, src: string): Module {
  // The file name tells oxc the dialect: a bare import specifier (`./resource-pages`) is TypeScript here.
  const res = parseSync(/\.tsx?$/.test(rel) ? rel : `${rel}.ts`, src, { sourceType: 'module' });
  if (res.errors.length > 0) throw new Error(`${rel}: parse error: ${res.errors[0]?.message}`);
  const consts = new Map<string, Node>();
  const imports = new Map<string, { from: string; name: string }>();
  for (const st of kids(res.program as unknown as Node, 'body')) {
    const decl = st.type === 'ExportNamedDeclaration' ? kid(st, 'declaration') : st;
    if (decl?.type === 'VariableDeclaration') {
      for (const d of kids(decl, 'declarations')) {
        const name = nameOf(kid(d, 'id'));
        const init = kid(d, 'init');
        if (name && init) consts.set(name, init);
      }
    }
    if (st.type === 'ImportDeclaration') {
      const from = kid(st, 'source')?.value;
      for (const s of kids(st, 'specifiers')) {
        const local = nameOf(kid(s, 'local'));
        const imported = nameOf(kid(s, 'imported'));
        if (s.type === 'ImportSpecifier' && local && imported && typeof from === 'string')
          imports.set(local, { from, name: imported });
      }
    }
  }
  return { consts, imports };
}

const WRAPPERS = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'ParenthesizedExpression',
  'TSNonNullExpression',
]);
const unwrap = (n: Node | undefined): Node | undefined =>
  n && WRAPPERS.has(n.type) ? unwrap(kid(n, 'expression')) : n;

/**
 * Every customer-facing entry nav-config.ts declares, read statically. `readSibling` returns the source of a
 * module nav-config imports by relative specifier (`./resource-pages`), or null. `labelById` is the table's
 * label key per row id, which nav-config's `item()` uses before its `nav:item.<id>` default.
 */
export function navEntries(
  src: string,
  readSibling: (spec: string) => string | null,
  labelById: ReadonlyMap<string, string>
): { entries: NavEntry[]; problems: string[] } {
  const nav = loadModule(NAV_REL, src);
  const modules = new Map<string, Module | null>();
  const sibling = (spec: string): Module | null => {
    if (!modules.has(spec)) {
      const s = readSibling(spec);
      modules.set(spec, s === null ? null : loadModule(spec, s));
    }
    return modules.get(spec) ?? null;
  };
  const entries: NavEntry[] = [];
  const problems: string[] = [];
  const lineOf = (n: Node): number => src.slice(0, n.start).split('\n').length;

  /** The initializer of a const named `name`, in `mod` or the module it is imported from. */
  const constOf = (name: string, mod: Module): { init: Node; mod: Module } | null => {
    const local = mod.consts.get(name);
    if (local) return { init: local, mod };
    const imp = mod.imports.get(name);
    if (imp?.from.startsWith('.')) {
      const m = sibling(imp.from);
      const init = m?.consts.get(imp.name);
      if (m && init) return { init, mod: m };
    }
    return null;
  };

  const str = (n0: Node | undefined, env: Map<string, Value>, mod: Module): string | undefined => {
    const n = unwrap(n0);
    if (!n) return undefined;
    if (n.type === 'Literal') return typeof n.value === 'string' ? n.value : undefined;
    if (n.type === 'TemplateLiteral') {
      const quasis = kids(n, 'quasis');
      const exprs = kids(n, 'expressions');
      let out = '';
      for (let i = 0; i < quasis.length; i++) {
        const cooked = (quasis[i]?.value as { cooked?: unknown } | undefined)?.cooked;
        if (typeof cooked !== 'string') return undefined;
        out += cooked;
        if (i < exprs.length) {
          const v = str(exprs[i], env, mod);
          if (v === undefined) return undefined;
          out += v;
        }
      }
      return out;
    }
    const name = nameOf(n);
    if (name) {
      const bound = env.get(name);
      if (typeof bound === 'string') return bound;
      const c = constOf(name, mod);
      return c ? str(c.init, new Map(), c.mod) : undefined;
    }
    if (n.type === 'MemberExpression' && n.computed !== true) {
      const obj = env.get(nameOf(kid(n, 'object')) ?? '');
      const prop = nameOf(kid(n, 'property'));
      return typeof obj === 'object' && prop ? obj[prop] : undefined;
    }
    return undefined;
  };

  const visited = new Set<Node>();
  const walk = (n0: Node | undefined, env: Map<string, Value>, mod: Module): void => {
    const n = unwrap(n0);
    if (!n) return;
    if (n.type === 'ArrayExpression') {
      for (const el of kids(n, 'elements'))
        walk(el.type === 'SpreadElement' ? kid(el, 'argument') : el, env, mod);
      return;
    }
    if (n.type === 'ObjectExpression') {
      const props = new Map<string, Node>();
      for (const p of kids(n, 'properties')) {
        const key = nameOf(kid(p, 'key'));
        const value = kid(p, 'value');
        if (p.type === 'Property' && key && value) props.set(key, value);
      }
      if (props.has('id') && props.has('labelKey') && props.has('to') && !props.has('items')) {
        const id = str(props.get('id'), env, mod);
        const labelKey = str(props.get('labelKey'), env, mod);
        const route = str(props.get('to'), env, mod);
        if (id === undefined || labelKey === undefined || route === undefined)
          problems.push(
            `${NAV_REL}:${lineOf(n)}: a page entry whose id, label or route the gate cannot resolve`
          );
        else entries.push({ kind: 'page', id, labelKey, route, line: lineOf(n) });
      }
      for (const v of props.values()) walk(v, env, mod);
      return;
    }
    const ident = nameOf(n);
    if (ident) {
      // Follow a reference to another menu constant of nav-config (CONSOLE_HUB_PAGES, CONFIG_STORAGE_CHILDREN).
      const c = constOf(ident, mod);
      if (c && c.mod === nav && !visited.has(c.init)) {
        visited.add(c.init);
        walk(c.init, new Map(), c.mod);
      }
      return;
    }
    if (n.type !== 'CallExpression') return;
    const callee = kid(n, 'callee');
    const args = kids(n, 'arguments');
    const fname = nameOf(callee);
    if (fname === 'item') {
      const id = str(args[0], env, mod);
      const route = str(args[1], env, mod);
      const label = args[4]
        ? str(args[4], env, mod)
        : id && (labelById.get(id) ?? `nav:item.${id}`);
      if (id === undefined || route === undefined || label === undefined)
        problems.push(
          `${NAV_REL}:${lineOf(n)}: an item() call whose id, route or label the gate cannot resolve; give it literals or teach ${GATE_REL}`
        );
      else entries.push({ kind: 'item', id, labelKey: label, route, line: lineOf(n) });
      walk(args[3], env, mod);
      return;
    }
    if (fname === 'tab') {
      const slug = str(args[0], env, mod);
      const label = str(args[1], env, mod);
      const routeNode = unwrap(args[3]);
      const route =
        routeNode?.type === 'Literal' && routeNode.value === null ? null : str(args[3], env, mod);
      if (slug === undefined || label === undefined || route === undefined)
        problems.push(
          `${NAV_REL}:${lineOf(n)}: a tab() call whose slug, label or route the gate cannot resolve`
        );
      else entries.push({ kind: 'tab', id: slug, labelKey: label, route, line: lineOf(n) });
      walk(args[4], env, mod);
      return;
    }
    // `LIST.map((page) => item(...))`: expand over LIST's object literals with the parameter bound.
    const listName = nameOf(kid(callee, 'object'));
    if (
      callee?.type === 'MemberExpression' &&
      nameOf(kid(callee, 'property')) === 'map' &&
      listName
    ) {
      const list = constOf(listName, mod);
      const fn = unwrap(args[0]);
      const param = nameOf(kids(fn, 'params')[0]);
      const arr = unwrap(list?.init);
      if (!list || arr?.type !== 'ArrayExpression' || !param) {
        problems.push(
          `${NAV_REL}:${lineOf(n)}: a .map() over \`${listName}\` the gate cannot expand`
        );
        return;
      }
      for (const el of kids(arr, 'elements')) {
        const obj = unwrap(el);
        if (obj?.type !== 'ObjectExpression') {
          problems.push(
            `${NAV_REL}:${lineOf(n)}: \`${listName}\` holds an element that is not an object literal`
          );
          continue;
        }
        const rec: Record<string, string> = {};
        for (const p of kids(obj, 'properties')) {
          const key = nameOf(kid(p, 'key'));
          const v = str(kid(p, 'value'), new Map(), list.mod);
          if (key && v !== undefined) rec[key] = v;
        }
        walk(kid(fn, 'body'), new Map([...env, [param, rec]]), mod);
      }
      return;
    }
    for (const a of args) walk(a, env, mod);
  };

  const customerOf = (init: Node): Node | undefined =>
    kids(init, 'properties').find((p) => nameOf(kid(p, 'key')) === 'customer')?.value as
      | Node
      | undefined;
  const ROOTS: [string, (init: Node) => Node | undefined][] = [
    ['NAV', customerOf],
    ['USAGE_TABS', (init) => init],
    ['SETTINGS_GROUPS', (init) => init],
    ['ACCOUNT_PAGES', (init) => init],
  ];
  for (const [name, pick] of ROOTS) {
    const init = unwrap(nav.consts.get(name));
    const node = init ? pick(init) : undefined;
    if (!init || !isNode(node)) {
      problems.push(
        `${NAV_REL} no longer declares \`${name}\`${name === 'NAV' ? '.customer' : ''}; update the roots in ${GATE_REL}`
      );
      continue;
    }
    const before = entries.length;
    visited.add(init);
    walk(node, new Map(), nav);
    if (entries.length === before)
      problems.push(`${NAV_REL}: \`${name}\` yielded no entry; the gate is not reading the menu`);
  }
  const seen = new Set<string>();
  return {
    entries: entries.filter((e) => {
      const k = `${e.kind}:${e.id}:${e.labelKey}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }),
    problems,
  };
}

/** Entries no row covers by id, label key or route. */
export function navFindings(
  entries: readonly NavEntry[],
  table: readonly VocabularyNoun[]
): string[] {
  const out: string[] = [];
  for (const e of entries) {
    const covered = table.some(
      (r) =>
        r.id === e.id ||
        (r.portalLabelKey !== undefined && r.portalLabelKey === e.labelKey) ||
        (r.portalRoute !== undefined && e.route !== null && r.portalRoute === e.route)
    );
    if (!covered)
      out.push(
        `${NAV_REL}:${e.line}: portal ${e.kind === 'tab' ? 'settings tab' : 'nav item'} \`${e.id}\` (${e.labelKey}${e.route ? `, ${e.route}` : ''}) has no row in packages/shared/src/vocabulary/nouns.ts; add one (\`cli\` with its noun, or \`portal-only\` with the reason it has none)`
      );
  }
  return out;
}

// ---------------------------------------------------------------- debt (pure)

export interface DebtEntry {
  path: string;
  count: number;
  box: (typeof BOXES)[number];
  blocker: string;
}

export interface DebtVerdict {
  problems: string[];
  newHits: string[];
  stale: string[];
  skipped: number;
}

/** Shape problems of the debt file's entries, and the entries that passed. */
export function readDebt(raw: unknown, file: string): { entries: DebtEntry[]; problems: string[] } {
  const list = raw && typeof raw === 'object' ? (raw as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(list))
    return { entries: [], problems: [`${file}: expected { "entries": [ ... ] }`] };
  const entries: DebtEntry[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const item of list as unknown[]) {
    const e = (item !== null && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const p = typeof e.path === 'string' ? e.path : '';
    const where = `${file} ${p || '(no path)'}`;
    const box = e.box as DebtEntry['box'];
    const blocker = typeof e.blocker === 'string' ? e.blocker.trim() : '';
    let problem: string | null = null;
    if (!p) problem = `${where}: "path" must be a repository-relative path`;
    else if (seen.has(p)) problem = `${where}: listed twice`;
    else if (!Number.isInteger(e.count) || (e.count as number) < 1)
      problem = `${where}: "count" must be a positive integer`;
    else if (!BOXES.includes(box)) problem = `${where}: "box" must be one of ${BOXES.join(', ')}`;
    else if (!blocker.startsWith('BLOCKER:'))
      problem = `${where}: "blocker" must start with BLOCKER:`;
    else if (box !== 'none' && !blocker.includes(`box ${box}`))
      problem = `${where}: "blocker" must name the box that clears it ("box ${box}")`;
    else
      problem =
        validateBlockerQuality(p, blocker.slice('BLOCKER:'.length).trim(), file)?.message ?? null;
    if (p) seen.add(p);
    if (problem) problems.push(problem);
    else entries.push({ path: p, count: e.count as number, box, blocker });
  }
  return { entries, problems };
}

/**
 * Judge hit counts per scanned file against the debt. `unread(path)` is true for an entry the run could not
 * judge (its submodule absent locally): SKIPPED, never STALE.
 */
export function judgeDebt(
  counts: ReadonlyMap<string, RetiredHit[]>,
  debt: readonly DebtEntry[],
  unread: (p: string) => boolean,
  file: string
): DebtVerdict {
  const byPath = new Map(debt.map((d) => [d.path, d]));
  const problems: string[] = [];
  const newHits: string[] = [];
  const stale: string[] = [];
  let skipped = 0;
  for (const [p, hits] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const d = byPath.get(p);
    if (d && hits.length <= d.count) continue;
    newHits.push(
      d
        ? `  ${p} names a retired command ${hits.length} time(s), above the ${d.count} the debt file lists:`
        : `  ${p} names a retired command and is not in the debt file:`
    );
    for (const h of hits)
      newHits.push(`    ${p}:${h.line}: \`${h.text}\` (rdc ${h.path}); use ${h.instead}`);
  }
  for (const d of debt) {
    if (unread(d.path)) {
      skipped++;
      continue;
    }
    const n = counts.get(d.path)?.length ?? 0;
    if (n < d.count)
      stale.push(
        `  ${d.path}: the debt file lists ${d.count} hit(s) (box ${d.box}), the file now holds ${n}`
      );
  }
  if (newHits.length > 0)
    problems.push(
      `NEW: a retired command in a scanned file. Rename it to the new command; do not add it to ${file}.`
    );
  if (stale.length > 0)
    problems.push(
      `STALE: ${stale.length} debt entr${stale.length === 1 ? 'y' : 'ies'} shrank. Drain: npx tsx ${GATE_REL} --write-baseline`
    );
  return { problems, newHits, stale, skipped };
}

/** The drained debt: counts lowered and zeroed entries removed. Never adds or raises; `added` must come back empty. */
export function drainDebt(
  debt: readonly DebtEntry[],
  counts: ReadonlyMap<string, RetiredHit[]>
): { next: DebtEntry[]; removed: string[]; lowered: string[]; added: string[] } {
  const next: DebtEntry[] = [];
  const removed: string[] = [];
  const lowered: string[] = [];
  for (const d of debt) {
    const n = counts.get(d.path)?.length ?? 0;
    if (n === 0) removed.push(d.path);
    else if (n < d.count) {
      lowered.push(`${d.path} ${d.count} -> ${n}`);
      next.push({ ...d, count: n });
    } else next.push(d);
  }
  const old = new Map(debt.map((d) => [d.path, d.count]));
  const added = next
    .filter((d) => !old.has(d.path) || d.count > (old.get(d.path) ?? 0))
    .map((d) => d.path);
  return { next, removed, lowered, added };
}

// ---------------------------------------------------------------- controls

const FIXTURE_NAV = `
import { CONSOLE_BASE } from './console-routes';
import { FAMILY_PAGES } from './resource-pages';
const A = '/account';
export const HUB = [
  item('consoleRepositories', \`\${CONSOLE_BASE}/repositories\`, X, {}, 'console:navRepos'),
  ...FAMILY_PAGES.map((page) => item(\`console-\${page.slug}\`, \`\${CONSOLE_BASE}/\${page.slug}\`, X, {}, \`console:\${page.navLabelKey}\`)),
];
const KIDS = [item('configKeys', \`\${A}/config-storage/keys\`, X)];
export const USAGE_TABS = [item('usageOverview', \`\${A}/usage\`, X, {}, 'nav:item.overview')];
export const SETTINGS_GROUPS = [[tab('vault', 'nav:item.configStorage', X, \`\${A}/config-storage\`, { children: KIDS }), tab('language', 'nav:user.language', X, null)]];
export const NAV = {
  customer: [{ id: 'home', items: [item('dashboard', \`\${A}/dashboard\`, X), item('console', CONSOLE_BASE, X, { hub: HUB }, 'console:navConsole')] }],
  admin: [{ id: 'x', labelKey: 'nav:group.x', items: [item('adminOnly', '/account/admin/x', X)] }],
};
const ACCOUNT_PAGES = [{ id: 'notices', labelKey: 'nav:item.notices', to: \`\${A}/notices\`, icon: X }] as const;
`;

const fixtureSibling = (spec: string): string | null =>
  spec === './console-routes'
    ? "export const CONSOLE_BASE = '/account/console';"
    : spec === './resource-pages'
      ? "export const FAMILY_PAGES: P[] = [{ slug: 'datastores', navLabelKey: 'navDatastores', x: 1 }];"
      : null;

function matcherControls(add: (name: string, ok: boolean, detail?: unknown) => void): void {
  const fire: ReadonlyArray<readonly [string, string]> = [
    ['rdc subscription login', 'subscription login'],
    ['run `./rdc.sh --config eu-bench subscription status -o json`', 'subscription status'],
    ['rdc -o json config remote status', 'config remote'],
    ['rdc --dev config rotate-cek', 'config rotate-cek'],
    ['rdc machine provider list', 'machine provider'],
    ['rdc server licence mint', 'server licence'],
    ['rdc machine infra cert pull hostinger', 'machine infra cert'],
    ['rdc repo permission grant x --root', 'repo permission'],
    ['rdc credits', 'credits'],
    ['[self.rdc, "subscription", "login", "--token", "-"]', 'subscription login'],
    ['_rdc(config, "config", "remote", "disable")', 'config remote'],
    ['rdc_argv("repo", "permission", "grant", ref)', 'repo permission'],
    ['"path": [\n  "machine",\n  "infra",\n  "cert"\n]', 'machine infra cert'],
    ['/usr/local/bin/rdc subscription', 'subscription'],
  ];
  for (const [text, want] of fire) {
    const hits = findRetired(text);
    add(
      `CONTROL: \`${text.replace(/\n\s*/g, ' ')}\` is a retired command`,
      hits.length === 1 && hits[0]?.path === want,
      hits
    );
  }
  const silent = [
    'rdc auth login',
    'rdc plan status',
    'rdc vault enable',
    'rdc vault rotate-key',
    'rdc provider list',
    'rdc server cert apply',
    'rdc machine infra tls status hostinger',
    'rdc repo privilege grant',
    'rdc legal credits',
    'rdc config list',
    'rdc config remote-thing',
    'commands.subscription.login.descriptionShort',
    'the subscription page shows the plan',
    '["machine", "status", machine]',
    '"subscription", "plan"',
    'machine_provider_list',
    'rdc machine infra certificates',
  ];
  for (const text of silent)
    add(
      `SILENT: \`${text}\` names no retired command`,
      findRetired(text).length === 0,
      findRetired(text)
    );
  const two = findRetired('one\ntwo rdc subscription proxy-token\n');
  add(
    'CONTROL: a hit reports its line and the replacement',
    two.length === 1 && two[0]?.line === 2 && two[0].instead === '`rdc auth token`',
    two
  );

  add(
    'SILENT: a RETIRED list covering every Retired reserved noun passes',
    retiredCoverage(
      [
        { path: 'old', instead: 'x' },
        { path: 'grp sub', instead: 'y' },
      ],
      [
        { path: 'old', reason: 'Retired: `new`.' },
        { path: 'sub', reason: 'Retired: `grp other`.' },
      ]
    ).length === 0
  );
  add(
    'CONTROL: a Retired reserved noun with no RETIRED entry is red',
    retiredCoverage(RETIRED, [
      ...RESERVED_NOUNS,
      { path: 'zz old', reason: 'Retired: `zz new`.' },
    ]).some((p) => p.includes('`zz old`'))
  );
  add(
    'CONTROL: a RETIRED entry on no reserved noun is red',
    retiredCoverage([...RETIRED, { path: 'zz stray', instead: 'x' }], RESERVED_NOUNS).some((p) =>
      p.includes('`zz stray`')
    )
  );
  add(
    'SILENT: a held (not Retired) reserved noun needs no RETIRED entry',
    retiredCoverage([], [{ path: 'ai provider', reason: 'Held for AI providers, not retired.' }])
      .length === 0
  );
}

function tableControls(add: (name: string, ok: boolean, detail?: unknown) => void): void {
  const portal = (id: string, reason: string): VocabularyNoun => ({
    id,
    portalLabelKey: `nav:item.${id}`,
    portalRoute: `/account/${id}`,
    cli: { kind: 'portal-only', reason },
  });
  add(
    'CONTROL: a portal-only row with an empty reason is red',
    reasonFindings([portal('a', '  ')], []).length === 1
  );
  add(
    'CONTROL: a cli-only row with a short reason is red',
    reasonFindings([{ id: 'b', cli: { kind: 'cli-only', path: 'b', reason: 'local' } }], [])
      .length === 1
  );
  add(
    'CONTROL: a reserved noun with no reason is red',
    reasonFindings([], [{ path: 'x', reason: '' }]).length === 1
  );
  add(
    'SILENT: one-sided rows and reserved nouns with real reasons pass',
    reasonFindings(
      [portal('c', 'A billing page with no machine-side meaning.')],
      [{ path: 'y', reason: 'Retired: the new noun replaced it.' }]
    ).length === 0
  );

  const T: VocabularyNoun[] = [
    {
      id: 'machines',
      portalLabelKey: 'nav:item.machines',
      portalRoute: '/account/machines',
      cli: { kind: 'cli', path: 'machine' },
    },
    { id: 'auth', cli: { kind: 'cli-only', path: 'auth', reason: 'Sign-in of this device only.' } },
  ];
  add('SILENT: bound nouns pass', cliFindings(['machine list', 'auth login'], T, []).length === 0);
  add(
    'CONTROL: a contract noun with no row is red',
    cliFindings(['machine list', 'auth login', 'zzz go'], T, []).some((p) =>
      p.includes('`rdc zzz`')
    )
  );
  const probe: VocabularyNoun = {
    id: 's',
    cli: { kind: 'cli-only', path: 'subscription', reason: 'a probe row for the control' },
  };
  add(
    'CONTROL: a command on a retired path is red (a planted `subscription login` in the contract)',
    cliFindings(['machine list', 'subscription login'], [...T, probe], RESERVED_NOUNS).some((p) =>
      p.includes('`rdc subscription login`')
    )
  );
  add(
    'CONTROL: a cli row on a command the contract lacks is red',
    cliFindings(['auth login'], T, []).some((p) => p.includes('binds `rdc machine`'))
  );

  const fx = navEntries(
    FIXTURE_NAV,
    fixtureSibling,
    new Map([['dashboard', 'nav:item.dashboard']])
  );
  const ids = fx.entries.map((e) => e.id).sort(byteOrder);
  const want = [
    'configKeys',
    'console',
    'console-datastores',
    'consoleRepositories',
    'dashboard',
    'language',
    'notices',
    'usageOverview',
    'vault',
  ];
  add(
    'SILENT: the fixture menu resolves every entry, hub tiles and map() expansion included, and no admin item',
    fx.problems.length === 0 && JSON.stringify(ids) === JSON.stringify(want),
    fx
  );
  const tile = fx.entries.find((e) => e.id === 'console-datastores');
  add(
    'SILENT: a map() tile takes its label and route from the list element',
    tile?.labelKey === 'console:navDatastores' && tile.route === '/account/console/datastores',
    tile
  );
  const planted = navEntries(
    FIXTURE_NAV.replace(
      "item('dashboard',",
      "item('zzPlantedProbe', `${A}/zz-planted`, X), item('dashboard',"
    ),
    fixtureSibling,
    new Map()
  );
  add(
    'CONTROL: a planted nav item with no row is red and named',
    navFindings(planted.entries, VOCABULARY).some((p) => p.includes('`zzPlantedProbe`')),
    navFindings(planted.entries, VOCABULARY)
  );
  add(
    'CONTROL: an item() whose id is not resolvable is red, never skipped',
    navEntries(
      FIXTURE_NAV.replace("item('dashboard',", 'item(someVar,'),
      fixtureSibling,
      new Map()
    ).problems.some((p) => p.includes('cannot resolve'))
  );
  add(
    'CONTROL: a root the menu no longer declares is red',
    navEntries(
      FIXTURE_NAV.replace('USAGE_TABS', 'USAGE_TABZ'),
      fixtureSibling,
      new Map()
    ).problems.some((p) => p.includes('`USAGE_TABS`'))
  );
  add(
    'SILENT: an entry covered by id, label key or route passes',
    navFindings(
      [
        { kind: 'item', id: 'machines', labelKey: 'x:y', route: null, line: 1 },
        { kind: 'item', id: 'q', labelKey: 'nav:item.machines', route: null, line: 1 },
        { kind: 'tab', id: 'r', labelKey: 'x:z', route: '/account/machines', line: 1 },
      ],
      T
    ).length === 0
  );
}

function debtControls(add: (name: string, ok: boolean, detail?: unknown) => void): void {
  const B =
    'BLOCKER: PLAN-cli-vocabulary.md box W1 renames the old command paths in the English docs';
  const hit = (n: number): RetiredHit[] =>
    Array.from({ length: n }, (_, i) => ({
      path: 'credits',
      line: i + 1,
      text: 'rdc credits',
      instead: 'x',
    }));
  const debt: DebtEntry[] = [{ path: 'a.md', count: 2, box: 'W1', blocker: B }];
  const none = (): boolean => false;
  const at = judgeDebt(new Map([['a.md', hit(2)]]), debt, none, 'd.json');
  add('SILENT: a listed file at its count passes', at.problems.length === 0, at);
  const grown = judgeDebt(new Map([['a.md', hit(3)]]), debt, none, 'd.json');
  add(
    'CONTROL: a listed file above its count is NEW and says not to add it',
    grown.problems.some((p) => p.includes('do not add it')),
    grown
  );
  const fresh = judgeDebt(
    new Map([
      ['a.md', hit(2)],
      ['b.md', hit(1)],
    ]),
    debt,
    none,
    'd.json'
  );
  add(
    'CONTROL: an unlisted file with a hit is NEW and names the line',
    fresh.newHits.some((l) => l.includes('b.md:1:')),
    fresh
  );
  const shrunk = judgeDebt(new Map([['a.md', hit(1)]]), debt, none, 'd.json');
  add(
    'CONTROL: a listed file below its count is STALE until drained',
    shrunk.problems.some((p) => p.startsWith('STALE')),
    shrunk
  );
  const away = judgeDebt(new Map(), debt, (p) => p === 'a.md', 'd.json');
  add(
    'SILENT: an entry the run could not read is SKIPPED, never STALE',
    away.problems.length === 0 && away.skipped === 1,
    away
  );
  const drained = drainDebt(
    [...debt, { path: 'c.md', count: 1, box: 'D1', blocker: B.replace('W1', 'D1') }],
    new Map([
      ['a.md', hit(1)],
      ['z.md', hit(4)],
    ])
  );
  add(
    'CONTROL: a drain lowers and removes, and never adds (the composition trap)',
    drained.next.length === 1 &&
      drained.next[0]?.count === 1 &&
      drained.removed[0] === 'c.md' &&
      drained.added.length === 0,
    drained
  );
  const shape = readDebt(
    {
      entries: [
        { path: 'a', count: 1, box: 'W1', blocker: B },
        { path: 'a', count: 1, box: 'W1', blocker: B },
        { path: 'b', count: 0, box: 'W1', blocker: B },
        { path: 'c', count: 1, box: 'Q9', blocker: B },
        { path: 'd', count: 1, box: 'D1', blocker: B },
        { path: 'e', count: 1, box: 'W1', blocker: 'not a blocker' },
      ],
    },
    'd.json'
  );
  add(
    'CONTROL: a duplicate, a zero count, an unknown box, a blocker naming another box and a missing BLOCKER each fail',
    shape.problems.length === 5 && shape.entries.length === 1,
    shape
  );
}

/** --write-baseline's two refusals, driven through the real writeBaseline with console.error captured. */
function writeBaselineControls(add: (name: string, ok: boolean, detail?: unknown) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vocab-wb-'));
  const entry: DebtEntry = { path: 'a.md', count: 1, box: 'W1', blocker: 'BLOCKER: x' };
  const run = (abs: string, drain?: typeof drainDebt): { rc: number; err: string } => {
    const lines: string[] = [];
    const real = console.error;
    console.error = (...a: unknown[]) => void lines.push(a.join(' '));
    try {
      const rc = writeBaseline(
        abs,
        { entries: [entry] },
        { entries: [entry], problems: [] },
        new Map([['a.md', [] as RetiredHit[]]]),
        new Map(),
        drain
      );
      return { rc, err: lines.join('\n') };
    } finally {
      console.error = real;
    }
  };
  try {
    const missing = run(path.join(dir, 'absent.json'));
    add(
      'CONTROL: --write-baseline refuses a missing debt file and does not say the drain only removes',
      missing.rc === 1 &&
        missing.err.includes('does not exist') &&
        !missing.err.includes('The drain only removes'),
      missing
    );
    const present = path.join(dir, 'debt.json');
    fs.writeFileSync(present, '{"entries":[]}\n');
    const grow = run(present, (debt) => ({
      next: [...debt, { ...entry, path: 'new.md' }],
      removed: [],
      lowered: [],
      added: ['new.md'],
    }));
    add(
      'CONTROL: --write-baseline refuses growth, names the added entry and says the drain only removes',
      grow.rc === 1 &&
        grow.err.includes('new.md') &&
        grow.err.includes('GAIN 1') &&
        grow.err.includes('The drain only removes'),
      grow
    );
    add(
      'CONTROL: a refused --write-baseline leaves the debt file untouched',
      fs.readFileSync(present, 'utf8') === '{"entries":[]}\n'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function exclusionControls(add: (name: string, ok: boolean, detail?: unknown) => void): void {
  const historical = (prefix: string) => ({ prefix, kind: 'historical' as const, blocker: 'x' });
  const dir = [historical('docs/old/')];
  const file = [historical('docs/old/record.md')];
  add('SILENT: a directory exclusion drops a file under it', isExcluded('docs/old/a/b.md', dir));
  add(
    'CONTROL: a file exclusion drops that file only, not a sibling sharing its name as a prefix',
    isExcluded('docs/old/record.md', file) && !isExcluded('docs/old/record.md.bak', file)
  );
  add(
    'CONTROL: a file exclusion leaves the rest of its directory scanned',
    !isExcluded('docs/old/other.md', file)
  );
  add(
    'CONTROL: no docs/design file other than the dated CLI contract record is excluded',
    !isExcluded('docs/design/06-cli-reshape.md') &&
      !isExcluded('docs/design/spec/12-carried-debt.md') &&
      isExcluded('docs/design/spec/03-cli-contracts.md')
  );
  add(
    'CONTROL: every EXCLUDED entry is a single file or a directory ending in /',
    EXCLUDED.every((x) => x.prefix.endsWith('/') || path.extname(x.prefix) !== ''),
    EXCLUDED.map((x) => x.prefix)
  );
}

function controls(): ControlCase[] {
  const out: ControlCase[] = [];
  const add = (name: string, ok: boolean, detail?: unknown): void => {
    out.push({ name, ok, detail: ok ? undefined : JSON.stringify(detail ?? '').slice(0, 600) });
  };
  matcherControls(add);
  exclusionControls(add);
  writeBaselineControls(add);
  tableControls(add);
  debtControls(add);
  return out;
}

// ---------------------------------------------------------------- main

const inRoots = (p: string): boolean =>
  SCAN_ROOTS.some((r) => p === r || p.startsWith(r)) &&
  !NOT_SCANNED_UNDER_ROOTS.some((x) => p.startsWith(x.prefix));

function lsFiles(dir: string): string[] {
  const r = spawnSync('git', ['-C', dir, 'ls-files', '-z'], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) {
    console.error(
      `${RED}✗${NC} git ls-files in ${dir} failed (rc=${r.status}): ${r.stderr.trim()}`
    );
    process.exit(1);
  }
  return r.stdout.split('\0').filter(Boolean);
}

/** Text of a regular file, or null for a symlink, a directory (a gitlink) or a binary (a NUL in the first 4 KiB). */
function readText(abs: string): string | null {
  const st = fs.lstatSync(abs, { throwIfNoEntry: false });
  if (!st?.isFile()) return null;
  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, 4096).includes(0)) return null;
  return buf.toString('utf8');
}

export interface Scan {
  files: number;
  submoduleFiles: number;
  read: number;
  excluded: number;
  counts: Map<string, RetiredHit[]>;
  problems: string[];
}

export function scanRetired(root: string, present: ReadonlyMap<string, boolean>): Scan {
  const problems: string[] = [];
  const files = lsFiles(root).filter(inRoots);
  for (const r of SCAN_ROOTS)
    if (!files.some((f) => f === r || f.startsWith(r)))
      problems.push(
        `scan root \`${r}\` matches no tracked file; it moved or was deleted, so update SCAN_ROOTS in ${GATE_REL}`
      );
  const submoduleFiles: string[] = [];
  for (const sm of SUBMODULE_ROOTS) {
    if (!present.get(sm)) continue;
    const listed = lsFiles(submodulePath(sm)).map((f) => `${sm}/${f}`);
    if (listed.length === 0)
      problems.push(`${sm} is checked out but lists no tracked file; the scan cannot run`);
    submoduleFiles.push(...listed);
  }
  const all = [...files, ...submoduleFiles];
  for (const x of EXCLUDED) {
    const sm = SUBMODULE_ROOTS.find((s) => x.prefix.startsWith(`${s}/`));
    if ((sm === undefined || present.get(sm)) && !all.some((f) => isExcluded(f, [x])))
      problems.push(
        `excluded prefix \`${x.prefix}\` matches no file; delete it from EXCLUDED in ${GATE_REL}`
      );
  }
  const counts = new Map<string, RetiredHit[]>();
  let read = 0;
  let excluded = 0;
  for (const rel of all) {
    if (isExcluded(rel)) {
      excluded++;
      continue;
    }
    const text = readText(rel.startsWith('private/') ? submodulePath(rel) : path.join(root, rel));
    if (text === null) continue;
    read++;
    const hits = findRetired(text);
    if (hits.length > 0) counts.set(rel, hits);
  }
  return {
    files: files.length,
    submoduleFiles: submoduleFiles.length,
    read,
    excluded,
    counts,
    problems,
  };
}

function navProblems(): { count: number; problems: string[] } {
  const navAbs = submodulePath(NAV_REL);
  const labelById = new Map(
    VOCABULARY.flatMap((r) => (r.portalLabelKey ? [[r.id, r.portalLabelKey] as const] : []))
  );
  const readSibling = (spec: string): string | null => {
    for (const ext of ['.ts', '.tsx', '/index.ts']) {
      const f = path.resolve(path.dirname(navAbs), spec + ext);
      if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
    }
    return null;
  };
  const nav = navEntries(fs.readFileSync(navAbs, 'utf8'), readSibling, labelById);
  return {
    count: nav.entries.length,
    problems: [...nav.problems, ...navFindings(nav.entries, VOCABULARY)],
  };
}

export function writeBaseline(
  debtAbs: string,
  debtRaw: Record<string, unknown>,
  debt: { entries: DebtEntry[]; problems: string[] },
  counts: ReadonlyMap<string, RetiredHit[]>,
  present: ReadonlyMap<string, boolean>,
  drain: typeof drainDebt = drainDebt
): number {
  if ([...present.values()].some((v) => !v)) {
    console.error(
      `${RED}✗${NC} --write-baseline refuses while a submodule is not checked out: its debt would read as fixed.`
    );
    return 1;
  }
  if (debt.problems.length > 0) {
    for (const p of debt.problems) console.error(`${RED}✗${NC} ${p}`);
    return 1;
  }
  const d = drain(debt.entries, counts);
  const verdict = writeBaselineVerdict({
    baselineExists: fs.existsSync(debtAbs),
    firstSeedFlag: false,
    additions: d.added,
  });
  if (verdict) {
    console.error(
      `${RED}✗${NC} ${renderRefusal(verdict, {
        baselineLabel: DEBT_REL,
        noun: 'retired-path debt entry',
        previousCount: debt.entries.length,
        newCount: d.next.length,
      })}${verdict.kind === 'would-grow' ? '\n  The drain only removes; rename the command instead.' : ''}`
    );
    return 1;
  }
  const gateAbs = path.join(REPO_ROOT, GATE_REL);
  const src = fs.readFileSync(gateAbs, 'utf8');
  const line = /^export const DEBT_CEILING = \d+;$/m;
  if (!line.test(src)) {
    console.error(`${RED}✗${NC} could not find the DEBT_CEILING line in ${GATE_REL}`);
    return 1;
  }
  // tree-write: mode --write-baseline the operator's drain rewrites the debt file, never a gate run
  fs.writeFileSync(debtAbs, `${JSON.stringify({ ...debtRaw, entries: d.next }, null, 2)}\n`);
  // tree-write: mode --write-baseline the operator's drain lowers DEBT_CEILING, never a gate run
  fs.writeFileSync(gateAbs, src.replace(line, `export const DEBT_CEILING = ${d.next.length};`));
  for (const p of d.removed) console.log(`  removed  ${p}`);
  for (const p of d.lowered) console.log(`  lowered  ${p}`);
  console.log(
    `${GREEN}✓${NC} drained ${DEBT_REL}: ${debt.entries.length} -> ${d.next.length} entries, added side empty; DEBT_CEILING = ${d.next.length}`
  );
  return 0;
}

function main(): number {
  requireControls('vocabulary-parity controls', controls);
  if (foldedControl(() => import('../__tests__/check-vocabulary-parity.control.ts'))) return 0;

  const root = envRoot('VOCABULARY_PARITY_ROOT');
  const problems: string[] = [
    ...reasonFindings(VOCABULARY, RESERVED_NOUNS),
    ...retiredCoverage(RETIRED, RESERVED_NOUNS),
  ];

  // 1. The CLI contract.
  const contractAbs = path.join(root, CONTRACT_REL);
  if (!fs.existsSync(contractAbs)) {
    console.error(`${RED}✗${NC} ${CONTRACT_REL} is missing; regenerate the CLI contract.`);
    return 1;
  }
  const contract = JSON.parse(fs.readFileSync(contractAbs, 'utf8')) as {
    commands?: Array<{ pathKey?: unknown }>;
  };
  const pathKeys = (contract.commands ?? [])
    .map((c) => c.pathKey)
    .filter((k): k is string => typeof k === 'string' && k !== '');
  if (pathKeys.length === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${CONTRACT_REL} lists no command; the gate is not seeing the CLI, so its green would mean nothing.`
    );
    return 1;
  }
  problems.push(...cliFindings(pathKeys, VOCABULARY, RESERVED_NOUNS));

  // 2. The portal menu.
  const present = new Map<string, boolean>();
  for (const sm of SUBMODULE_ROOTS) {
    const marker = sm === 'private/account' ? submodulePath(NAV_REL) : submodulePath(sm, '.git');
    present.set(sm, requireSubmodule(`vocabulary parity (${sm})`, [marker]));
  }
  let navCount = 0;
  if (present.get('private/account')) {
    const nav = navProblems();
    navCount = nav.count;
    problems.push(...nav.problems);
  }

  // 3. Retired paths.
  const scan = scanRetired(root, present);
  problems.push(...scan.problems);
  if (scan.read === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: the retired-path scan read no file; the gate is not seeing the tree, so its green would mean nothing.`
    );
    return 1;
  }
  const debtAbs = path.join(root, DEBT_REL);
  if (!fs.existsSync(debtAbs)) {
    console.error(
      `${RED}✗${NC} ${DEBT_REL} is missing; it must exist, even with no entries ({ "entries": [] }).`
    );
    return 1;
  }
  const debtRaw = JSON.parse(fs.readFileSync(debtAbs, 'utf8')) as Record<string, unknown>;
  const debt = readDebt(debtRaw, DEBT_REL);
  if (process.argv.includes('--write-baseline'))
    return writeBaseline(debtAbs, debtRaw, debt, scan.counts, present);

  problems.push(...debt.problems);
  if (debt.entries.length > DEBT_CEILING)
    problems.push(
      `${DEBT_REL} holds ${debt.entries.length} entries, above DEBT_CEILING ${DEBT_CEILING}. The list is shrink-only: rename the command. Do not add it to the debt file.`
    );
  else if (debt.entries.length < DEBT_CEILING)
    problems.push(
      `${DEBT_REL} holds ${debt.entries.length} entries and DEBT_CEILING is still ${DEBT_CEILING}. Lower it to ${debt.entries.length} in ${GATE_REL} (--write-baseline does), so the freed slots cannot be refilled.`
    );
  const unread = (p: string): boolean =>
    SUBMODULE_ROOTS.some((sm) => p.startsWith(`${sm}/`) && !present.get(sm));
  const v = judgeDebt(scan.counts, debt.entries, unread, DEBT_REL);
  problems.push(...v.problems);

  // Visible on every run: what is debt, what is excluded, what is not scanned.
  const byBox = new Map<string, number>();
  for (const d of debt.entries) byBox.set(d.box, (byBox.get(d.box) ?? 0) + 1);
  if (debt.entries.length > 0)
    console.log(
      `${YELLOW}!${NC} retired-path debt: ${debt.entries.length} file(s), ${debt.entries.reduce((n, d) => n + d.count, 0)} hit(s); by box ${[
        ...byBox,
      ]
        .sort(([a], [b]) => byteOrder(a, b))
        .map(([b, n]) => `${b} ${n}`)
        .join(', ')}`
    );
  for (const d of debt.entries.filter((e) => e.box === 'none'))
    console.log(`${YELLOW}!${NC} debt with no box: ${d.path} (${d.count})`);
  for (const x of EXCLUDED)
    console.log(`${YELLOW}!${NC} excluded (${x.kind}): ${x.prefix} (${x.blocker})`);

  const sms = [...present].filter(([, p]) => p).map(([s]) => s);
  const shape = `${VOCABULARY.length} rows, ${RESERVED_NOUNS.length} reserved nouns; ${navCount} portal entries; ${new Set(pathKeys.map((k) => k.split(' ')[0])).size} CLI nouns over ${pathKeys.length} commands; ${scan.read} file(s) scanned (${scan.files} under ${SCAN_ROOTS.length} roots, ${scan.submoduleFiles} in ${sms.join(' and ') || 'no submodule'}), ${scan.excluded} excluded, ${scan.counts.size} holding a retired command, ${v.skipped} debt entr${v.skipped === 1 ? 'y' : 'ies'} skipped`;
  if (problems.length > 0) {
    for (const p of problems) console.error(`${RED}✗${NC} ${p}`);
    for (const l of v.newHits) console.error(l);
    for (const l of v.stale) console.error(l);
    console.error(`  (${shape})`);
    return 1;
  }
  console.log(`  not scanned: ${NOT_SCANNED.map((x) => `${x.prefix} (${x.why})`).join('; ')}`);
  console.log(`${GREEN}✓${NC} vocabulary parity: ${shape}`);
  return 0;
}

if (isEntryPoint(import.meta.filename)) {
  const rc = main();
  // A --selftest run has started the folded control harness, which sets the exit code itself.
  if (rc !== 0 || !process.argv.includes('--selftest')) process.exit(rc);
}
