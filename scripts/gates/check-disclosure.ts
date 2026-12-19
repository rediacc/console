#!/usr/bin/env tsx
/**
 * check:ci-disclosure: no NEW never-publish term in a blog post or a docs page, in any locale.
 *
 * WHY THIS EXISTS. Operator decision 2026-12-17: published posts and docs had disclosed trade
 * secrets (how forks, diffs and snapshots work underneath, kernel and filesystem calls, key
 * handling, internal component names, socket paths, user ids) and read as engineering diaries.
 * Readers want what is in it for them. The never-publish list in .claude/agents/www-blog.md is
 * the editorial rule; this gate is its mechanical half for the terms a regex can see.
 *
 * THE TEST is the customer world against our implementation, not "publicly known". A term the
 * customer runs, touches or is audited against (Docker, Kubernetes, Linux, SSH, Git, PostgreSQL,
 * S3, GDPR, NIS2, "encrypted at rest") is always publishable: the config's `allow` list names
 * them, and every run checks that no term pattern matches any allow entry.
 *
 * SCOPE: every .md and .mdx file under packages/www/src/content/blog and
 * packages/www/src/content/docs, every locale, the WHOLE file (front matter, prose and code
 * fences alike: a code fence is published text). Each scope dir has a file floor, so a
 * collapsed walk is a failure, never a pass.
 *
 * CONFIG: .ci/config/disclosure-terms.json.
 *   terms          regex entries {id, pattern, case_sensitive, reason, must_match, must_not_match}.
 *                  Every match on every line counts.
 *   allow          customer-world terms no pattern may match (checked on every run).
 *   exceptions     REVIEWED, per file and per term: {path, term, count, reason, reviewed}. Only
 *                  for a blocked word a customer must literally type or see (an exact error
 *                  message, a documented command or path). `count` is a ceiling, `reason` is
 *                  required, `reviewed` is the ISO date a human approved it. Added by hand in a
 *                  reviewed change, never by --write-baseline. An exception whose occurrences
 *                  are gone (count above the measured number) fails as stale, so none can creep.
 *   file_baseline  SHRINK-ONLY debt {path: {term: count}} seeded 2026-12-17 from the tree. Record<string, number>
 *                  above the exception ceiling are charged to it. Above its ceiling, or an
 *                  unlisted (path, term), is NEW and fails; below it is STALE and fails until
 *                  `--write-baseline` lowers it. That verb only lowers and removes, so a drained
 *                  occurrence cannot come back. There is no inline suppression marker.
 *
 * FIXING A FINDING: rewrite the sentence from the reader's side (what changes for them), not a
 * synonym of the mechanism. Never add to the baseline. Then drain with --write-baseline.
 *
 * Usage:
 *   npx tsx scripts/gates/check-disclosure.ts                  (the gate)
 *   npx tsx scripts/gates/check-disclosure.ts --selftest       (pattern self-tests, allow list, controls)
 *   npx tsx scripts/gates/check-disclosure.ts --list           (every finding, baselined or not)
 *   npx tsx scripts/gates/check-disclosure.ts --write-baseline (drain; REFUSES to add or raise)
 *   npx tsx scripts/gates/check-disclosure.ts --write-baseline --first-seed
 *
 * ---- gate ----
 * step: Published content discloses no internals
 * needs: node
 * lane: quality-content
 * selftest: true
 * why: posts and docs disclosed storage, kernel, key-handling and internal-name details; a new
 *      never-publish term fails while the backlog drains through a shrink-only baseline
 * ---- end gate ----
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import {
  countAdditions,
  renderRefusal,
  sharedSelftestCases,
  writeBaselineVerdict,
} from '../lib/shrink-only-baseline.js';

const CONFIG_REL = '.ci/config/disclosure-terms.json';
const GATE = 'scripts/gates/check-disclosure.ts';

export interface Term {
  id: string;
  pattern: string;
  case_sensitive: boolean;
  reason: string;
  must_match: string[];
  must_not_match: string[];
}

export interface Exception {
  path: string;
  term: string;
  count: number;
  reason: string;
  reviewed: string;
}

export interface Config {
  _comment?: string[];
  scope: { dir: string; exts: string[]; min_files: number }[];
  terms: Term[];
  allow: string[];
  exceptions: Exception[];
  /** ISO date of the first seed. Once set, --first-seed does not reseed, even after a full drain. */
  baseline_seeded?: string;
  file_baseline: Record<string, Record<string, number>>;
}

/** Byte order, never localeCompare: the written baseline must not depend on the host collation. */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Reads the config and fills absent lists and strings with empty ones, so configProblems reports a missing field as
 * a problem instead of the gate throwing on it.
 */
export function readConfig(raw: string): Config {
  const c = JSON.parse(raw) as Partial<Config>;
  return {
    ...c,
    scope: c.scope ?? [],
    terms: (c.terms ?? []).map((t: Partial<Term>) => ({
      id: t.id ?? '',
      pattern: t.pattern ?? '',
      case_sensitive: t.case_sensitive ?? false,
      reason: t.reason ?? '',
      must_match: t.must_match ?? [],
      must_not_match: t.must_not_match ?? [],
    })),
    allow: c.allow ?? [],
    exceptions: (c.exceptions ?? []).map((x: Partial<Exception>) => ({
      path: x.path ?? '',
      term: x.term ?? '',
      count: x.count ?? 0,
      reason: x.reason ?? '',
      reviewed: x.reviewed ?? '',
    })),
    file_baseline: c.file_baseline ?? {},
  };
}

const key = (file: string, term: string): string => `${file}::${term}`;

export function compile(t: Term): RegExp {
  return new RegExp(t.pattern, t.case_sensitive ? 'g' : 'gi');
}

/** Occurrences of each term in one file's text. */
export function scanText(text: string, terms: readonly Term[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of terms) {
    const re = compile(t);
    let n = 0;
    for (const line of text.split('\n')) n += line.match(re)?.length ?? 0;
    if (n > 0) out.set(t.id, n);
  }
  return out;
}

/** Problems with the config itself: pattern self-tests, the allow list, exception shape. */
export function configProblems(cfg: Config, today: string): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const t of cfg.terms) {
    if (ids.has(t.id)) out.push(`term ${t.id}: duplicate id`);
    ids.add(t.id);
    if (!t.reason.trim()) out.push(`term ${t.id}: no reason`);
    if (t.must_match.length === 0 || t.must_not_match.length === 0)
      out.push(`term ${t.id}: needs at least one must_match and one must_not_match`);
    let re: RegExp;
    try {
      re = compile(t);
    } catch (e) {
      out.push(`term ${t.id}: pattern does not compile: ${(e as Error).message}`);
      continue;
    }
    const hit = (s: string) => {
      re.lastIndex = 0;
      return re.test(s);
    };
    for (const s of t.must_match)
      if (!hit(s)) out.push(`term ${t.id}: must_match ${JSON.stringify(s)} did not match`);
    for (const s of t.must_not_match)
      if (hit(s)) out.push(`term ${t.id}: must_not_match ${JSON.stringify(s)} matched`);
    for (const s of cfg.allow)
      if (hit(s))
        out.push(`term ${t.id}: matches the allowed customer-world term ${JSON.stringify(s)}`);
  }
  if (cfg.allow.length === 0) out.push('allow list is empty');
  const seen = new Set<string>();
  for (const x of cfg.exceptions) {
    const where = `exception ${x.path} / ${x.term}`;
    if (!ids.has(x.term)) out.push(`${where}: unknown term id`);
    if (seen.has(key(x.path, x.term))) out.push(`${where}: duplicate`);
    seen.add(key(x.path, x.term));
    if (!Number.isInteger(x.count) || x.count < 1)
      out.push(`${where}: count must be a positive integer`);
    if (x.reason.trim().length < 20)
      out.push(`${where}: reason must say what the customer types or sees (20+ characters)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.reviewed) || x.reviewed > today)
      out.push(`${where}: reviewed must be the ISO date of the human review, not in the future`);
  }
  return out;
}

export interface Verdict {
  fresh: string[];
  stale: string[];
  baselined: number;
  excepted: number;
}

/** Splits measured counts into exception, baseline, new and stale. */
export function judge(cfg: Config, measured: Record<string, number>): Verdict {
  const exc = new Map(cfg.exceptions.map((x) => [key(x.path, x.term), x.count]));
  const base: Record<string, number> = {};
  for (const [file, terms] of Object.entries(cfg.file_baseline))
    for (const [term, n] of Object.entries(terms)) base[key(file, term)] = n;
  const fresh: string[] = [];
  const stale: string[] = [];
  let baselined = 0;
  let excepted = 0;
  for (const [k, ceiling] of exc) {
    const n = measured[k] ?? 0;
    if (n < ceiling)
      stale.push(`${k}: exception allows ${ceiling}, ${n} found; lower or remove the exception`);
    excepted += Math.min(n, ceiling);
  }
  const charged = chargeable(cfg, measured);
  for (const [k, n] of Object.entries(charged)) {
    const b = base[k];
    if (b === undefined) fresh.push(`${k}: ${n} NEW occurrence(s)`);
    else if (n > b) fresh.push(`${k}: ${b} -> ${n} (grew)`);
    else baselined += n;
  }
  for (const [k, b] of Object.entries(base)) {
    const n = charged[k] ?? 0;
    if (n < b)
      stale.push(
        `${k}: baseline ${b}, ${n} found; drain with \`npx tsx ${GATE} --write-baseline\``
      );
  }
  return { fresh: fresh.sort(byCode), stale: stale.sort(byCode), baselined, excepted };
}

/** Measured counts minus each reviewed exception's ceiling: what the baseline answers for. */
export function chargeable(cfg: Config, measured: Record<string, number>): Record<string, number> {
  const exc = new Map(cfg.exceptions.map((x) => [key(x.path, x.term), x.count]));
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(measured)) {
    const left = n - (exc.get(k) ?? 0);
    if (left > 0) out[k] = left;
  }
  return out;
}

function walk(dir: string, exts: readonly string[], acc: string[]): string[] {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir).sort(byCode)) {
    if (name.startsWith('.')) continue;
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, exts, acc);
    else if (exts.includes(path.extname(name))) acc.push(abs);
  }
  return acc;
}

/** Measures the tree. Returns the counts, or a refusal when a scope dir is under its floor. */
export function measure(
  root: string,
  cfg: Config
): { counts: Record<string, number>; files: number; floor: string[] } {
  const counts: Record<string, number> = {};
  const floor: string[] = [];
  let files = 0;
  for (const s of cfg.scope) {
    const found = walk(path.join(root, s.dir), s.exts, []);
    if (found.length < s.min_files)
      floor.push(
        `${s.dir}: ${found.length} file(s), floor ${s.min_files}; the walk collapsed or the dir moved`
      );
    files += found.length;
    for (const abs of found) {
      const rel = path.relative(root, abs).split(path.sep).join('/');
      for (const [term, n] of scanText(readFileSync(abs, 'utf8'), cfg.terms))
        counts[key(rel, term)] = n;
    }
  }
  return { counts, files, floor };
}

export function toBaseline(counts: Record<string, number>): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const k of Object.keys(counts).sort(byCode)) {
    const i = k.lastIndexOf('::');
    const file = k.slice(0, i);
    out[file] ??= {};
    out[file][k.slice(i + 2)] = counts[k];
  }
  return out;
}

// ---------------------------------------------------------------- selftest

function controls(cfg: Config): ControlCase[] {
  const today = new Date().toISOString().slice(0, 10);
  const out: ControlCase[] = configProblems(cfg, today).map((p) => ({ name: p, ok: false }));
  out.push({
    name: `config: ${cfg.terms.length} term patterns pass their self-tests and spare the allow list`,
    ok: out.length === 0,
  });
  // Joined at run time: a fixture name, not a path constant the dead-path scan resolves.
  const f = ['packages', 'www', 'src', 'content', 'blog', 'en', 'x.md'].join('/');
  const probe: Config = {
    ...cfg,
    exceptions: [],
    file_baseline: { [f]: { btrfs: 2 } },
  };
  const counts = (text: string): Record<string, number> =>
    Object.fromEntries([...scanText(text, cfg.terms)].map(([t, n]) => [key(f, t), n]));
  const cases: [string, Verdict, (v: Verdict) => boolean][] = [
    [
      'CONTROL: a baselined count passes',
      judge(probe, counts('btrfs and btrfs')),
      (v) => v.fresh.length === 0 && v.stale.length === 0,
    ],
    [
      'CONTROL: a planted NEW term fails',
      judge(probe, counts('btrfs btrfs\nrenet listens')),
      (v) => v.fresh.some((s) => s.includes('renet')),
    ],
    [
      'CONTROL: a grown count fails',
      judge(probe, counts('btrfs btrfs btrfs')),
      (v) => v.fresh.some((s) => s.includes('grew')),
    ],
    [
      'CONTROL: a drained count is stale until written down',
      judge(probe, counts('btrfs')),
      (v) => v.stale.length === 1,
    ],
    [
      'CONTROL: a code fence is scanned',
      judge(probe, counts('btrfs btrfs\n```\ncat /proc/mounts\n```')),
      (v) => v.fresh.some((s) => s.includes('proc-path')),
    ],
    [
      'SILENT: customer-world terms are not findings',
      judge(
        probe,
        counts('btrfs btrfs\ndocker compose up, kubectl get pods, PostgreSQL 16, encrypted at rest')
      ),
      (v) => v.fresh.length === 0,
    ],
  ];
  const withExc: Config = {
    ...probe,
    exceptions: [
      {
        path: f,
        term: 'renet',
        count: 1,
        reason: 'exact error text the CLI prints',
        reviewed: '2026-12-17',
      },
    ],
  };
  cases.push(
    [
      'CONTROL: a reviewed exception covers its ceiling',
      judge(withExc, counts('btrfs btrfs renet')),
      (v) => v.fresh.length === 0 && v.excepted === 1,
    ],
    [
      'CONTROL: an exception cannot creep past its count',
      judge(withExc, counts('btrfs btrfs renet renet')),
      (v) => v.fresh.length === 1,
    ],
    [
      'CONTROL: an unused exception is stale',
      judge(withExc, counts('btrfs btrfs')),
      (v) => v.stale.some((s) => s.includes('exception')),
    ]
  );
  for (const [name, v, ok] of cases) out.push({ name, ok: ok(v), detail: JSON.stringify(v) });
  const badExc = configProblems(
    {
      ...cfg,
      exceptions: [{ path: f, term: 'renet', count: 1, reason: 'ok', reviewed: '2999-01-01' }],
    },
    today
  );
  out.push({
    name: 'CONTROL: an exception without a real reason or with a future review date is refused',
    ok: badExc.length === 2,
    detail: JSON.stringify(badExc),
  });
  out.push({
    name: 'CONTROL: --write-baseline refuses to raise a count',
    ok:
      countAdditions({ a: 1 }, { a: 2 }).length === 1 &&
      countAdditions({ a: 2 }, { a: 1 }).length === 0,
  });
  out.push(...sharedSelftestCases());
  return out;
}

// ---------------------------------------------------------------- main

export function runGate(opts: {
  root: string;
  configPath: string;
  write: boolean;
  firstSeed: boolean;
  list: boolean;
}): number {
  const raw = readFileSync(opts.configPath, 'utf8');
  const cfg = readConfig(raw);
  const problems = configProblems(cfg, new Date().toISOString().slice(0, 10));
  if (problems.length > 0) {
    console.error(`${RED}✗${NC} ${CONFIG_REL} is invalid:\n  ${problems.join('\n  ')}`);
    return 1;
  }
  const { counts, files, floor } = measure(opts.root, cfg);
  if (floor.length > 0) {
    console.error(`${RED}✗${NC} cannot run:\n  ${floor.join('\n  ')}`);
    return 1;
  }
  if (opts.list)
    for (const [k, n] of Object.entries(counts).sort(([a], [b]) => byCode(a, b)))
      console.log(`${k}: ${n}`);
  if (opts.write) {
    const current = chargeable(cfg, counts);
    const previous: Record<string, number> = {};
    for (const [file, terms] of Object.entries(cfg.file_baseline))
      for (const [term, n] of Object.entries(terms)) previous[key(file, term)] = n;
    const hadBaseline = cfg.baseline_seeded !== undefined;
    const verdict = writeBaselineVerdict({
      baselineExists: hadBaseline,
      firstSeedFlag: opts.firstSeed,
      additions: hadBaseline ? countAdditions(previous, current) : [],
    });
    if (verdict !== null) {
      console.error(
        `${RED}✗${NC} ${renderRefusal(verdict, {
          baselineLabel: `${CONFIG_REL} file_baseline`,
          noun: 'never-publish occurrence',
          previousCount: Object.keys(previous).length,
          newCount: Object.keys(current).length,
        })}`
      );
      return 1;
    }
    cfg.baseline_seeded ??= new Date().toISOString().slice(0, 10);
    cfg.file_baseline = toBaseline(current);
    // tree-write: mode --write-baseline the drain path only, never a gate run
    writeFileSync(opts.configPath, `${JSON.stringify(cfg, null, 2)}\n`);
    const total = Object.values(current).reduce((a, b) => a + b, 0);
    console.log(
      `baseline written: ${Object.keys(cfg.file_baseline).length} file(s), ${total} occurrence(s)`
    );
    return 0;
  }
  const v = judge(cfg, counts);
  const summary = `${files} file(s) scanned, ${cfg.terms.length} terms, ${v.baselined} baselined, ${v.excepted} under reviewed exceptions`;
  if (v.fresh.length === 0 && v.stale.length === 0) {
    console.log(`${GREEN}✓${NC} no new never-publish term (${summary})`);
    return 0;
  }
  const reasons = new Map(cfg.terms.map((t) => [t.id, t.reason]));
  console.error(`\n${RED}✗${NC} ${v.fresh.length} new, ${v.stale.length} stale:\n`);
  for (const s of v.fresh) {
    const term = s.slice(s.lastIndexOf('::') + 2).split(':')[0];
    console.error(`  NEW   ${s}\n        ${reasons.get(term) ?? ''}`);
  }
  for (const s of v.stale) console.error(`  STALE ${s}`);
  console.error(`\n${summary}`);
  console.error(
    'Rewrite the sentence from the reader side (what changes for them), not with a synonym of the mechanism. Do NOT add it to the baseline. A word a customer must literally type or see goes through a reviewed exception in the config.'
  );
  return 1;
}

function main(): void {
  const configPath = path.join(REPO_ROOT, CONFIG_REL);
  if (process.argv.includes('--selftest')) {
    requireControls('disclosure controls', () =>
      controls(readConfig(readFileSync(configPath, 'utf8')))
    );
    return;
  }
  process.exitCode = runGate({
    root: REPO_ROOT,
    configPath,
    write: process.argv.includes('--write-baseline'),
    firstSeed: process.argv.includes('--first-seed'),
    list: process.argv.includes('--list'),
  });
}

if (isEntryPoint(import.meta.filename)) main();
