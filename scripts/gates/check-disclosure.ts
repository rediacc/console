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
 *   command_exceptions  REVIEWED, one per command form: {term, command, pages, reason, reviewed}. For
 *                  a command, option, variable or path that a customer types and that holds a
 *                  blocked name. Four rules, each with a control that goes red without it:
 *                  1. only the listed form counts (`renet compose`, not `renet backup`);
 *                  2. only inside a code span or a closed code block of a docs page; the name in
 *                     prose, in a heading, in the front matter or in a post always fails;
 *                  3. `pages` holds the count of the English page, and that count is the ceiling
 *                     of the page in every language; an English page with fewer is stale;
 *                  4. a term with such an entry has no file_baseline line and no old exception.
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

export interface CommandException {
  term: string;
  /** The form a customer types, for example `renet compose`. It holds the term once, and more than the term. */
  command: string;
  /** Docs page (its path below the language directory) to the number of times the English page shows the form. */
  pages: Record<string, number>;
  reason: string;
  reviewed: string;
}

export interface Config {
  _comment?: string[];
  scope: { dir: string; exts: string[]; min_files: number }[];
  terms: Term[];
  allow: string[];
  exceptions: Exception[];
  command_exceptions: CommandException[];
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
    command_exceptions: (c.command_exceptions ?? []).map((x: Partial<CommandException>) => ({
      term: x.term ?? '',
      command: x.command ?? '',
      pages: x.pages ?? {},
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

// ---------------------------------------------------------------- commands in code

const DOCS_DIR = 'packages/www/src/content/docs';
const HEADING = /^\s*(?:>\s*)*#{1,6}(?:\s|$)|<h[1-6][\s>]/i;
const SETEXT = /^\s{0,3}(?:=+|-+)\s*$/;

/**
 * The code of a page, as [from, to) columns per line: inline code spans, and the lines of a closed code block. Front
 * matter, headings and a code block that is never closed hold none. In doubt a place is prose: after a backtick that
 * closes nothing on its line, the rest of the paragraph has no spans, because its pairs cannot be told apart.
 */
export function codeRanges(text: string): [number, number][][] {
  const lines = text.split('\n');
  const out: [number, number][][] = lines.map(() => []);
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end < 0) return out;
    i = end + 1;
  }
  let unpaired = false;
  for (; i < lines.length; i++) {
    const line = lines[i] as string;
    if (line.trim() === '') unpaired = false;
    const open = /^\s*(?:(`{3,})[^`]*|(~{3,}).*)$/.exec(line);
    const fence = open?.[1] ?? open?.[2];
    if (fence !== undefined) {
      const isEnd = (l: string): boolean =>
        l.trim().startsWith(fence) && new Set(l.trim()).size === 1;
      const end = lines.findIndex((l, k) => k > i && isEnd(l));
      if (end < 0) return out;
      for (let k = i + 1; k < end; k++) out[k] = [[0, (lines[k] as string).length]];
      i = end;
      continue;
    }
    if (HEADING.test(line) || (line.trim() !== '' && SETEXT.test(lines[i + 1] ?? ''))) continue;
    const spans = [...line.matchAll(/(?<![`\\])(`+)(?!`)(.+?)(?<!`)\1(?!`)/g)];
    const rest = spans.reduceRight(
      (l, m) => l.slice(0, m.index) + l.slice(m.index + m[0].length),
      line
    );
    unpaired ||= /(?<!\\)`/.test(rest);
    if (unpaired) continue;
    out[i] = spans.map((m) => [m.index, m.index + m[0].length]);
  }
  return out;
}

const commandPattern = (command: string): RegExp =>
  new RegExp(
    `(?<![\\w/.~-])${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/\w$/.test(command) ? '(?![\\w-])' : ''}`,
    'g'
  );

/** Per line, how often one command form stands in code. */
export function commandsInCode(text: string, command: string): number[] {
  const ranges = codeRanges(text);
  const re = commandPattern(command);
  return text
    .split('\n')
    .map(
      (line, i) =>
        [...line.matchAll(re)].filter((m) =>
          ranges[i]?.some(([a, b]) => a <= m.index && m.index + m[0].length <= b)
        ).length
    );
}

/** `packages/www/src/content/docs/de/hub.md` is the page `hub.md` in `de`; a post is no docs page. */
function docsPage(file: string): { lang: string; page: string } | undefined {
  const m = file.startsWith(`${DOCS_DIR}/`)
    ? /^([^/]+)\/(.+)$/.exec(file.slice(DOCS_DIR.length + 1))
    : null;
  return m ? { lang: m[1] as string, page: m[2] as string } : undefined;
}

export interface CommandVerdict {
  /** The occurrences of each term that no command form covers. */
  left: Map<string, number>;
  covered: number;
  /** For each term in `left`: where to look. */
  where: Map<string, string>;
}

/** Takes the reviewed commands in code off the counts of one file, up to the ceiling of its page. */
export function coverCommands(
  cfg: Config,
  file: string,
  text: string,
  hits: ReadonlyMap<string, number>
): CommandVerdict {
  const left = new Map(hits);
  const where = new Map<string, string>();
  const page = docsPage(file)?.page;
  let covered = 0;
  for (const [term, n] of hits) {
    const entries = cfg.command_exceptions.filter((x) => x.term === term);
    const def = cfg.terms.find((t) => t.id === term);
    if (entries.length === 0 || def === undefined) continue;
    const seen: number[] = [];
    let ok = 0;
    for (const x of entries) {
      const ceiling = page === undefined ? 0 : (x.pages[page] ?? 0);
      const found = commandsInCode(text, x.command);
      if (ceiling > 0)
        found.forEach((k, i) => {
          seen[i] = (seen[i] ?? 0) + k;
        });
      ok += Math.min(
        found.reduce((a, b) => a + b, 0),
        ceiling
      );
    }
    covered += ok;
    if (ok === n) {
      left.delete(term);
      continue;
    }
    left.set(term, n - ok);
    const re = compile(def);
    const open = text
      .split('\n')
      .flatMap((l, i) => ((l.match(re)?.length ?? 0) > (seen[i] ?? 0) ? [i + 1] : []));
    where.set(
      term,
      open.length > 0
        ? `line ${open.join(', ')}: not a reviewed command in code`
        : 'more commands than the English page has'
    );
  }
  return { left, covered, where };
}

/** Command entries whose English page shows the form less often than `pages` says, or is gone. */
export function staleCommands(cfg: Config, english: ReadonlyMap<string, string>): string[] {
  return cfg.command_exceptions.flatMap((x) =>
    Object.entries(x.pages).flatMap(([page, count]) => {
      const n = commandsInCode(english.get(page) ?? '', x.command).reduce((a, b) => a + b, 0);
      return n < count
        ? [
            `command exception ${x.command} / ${page}: ${count} listed, ${n} on the English page; lower or remove it`,
          ]
        : [];
    })
  );
}

function commandProblems(cfg: Config, today: string): string[] {
  const out: string[] = [];
  const terms = new Map(cfg.terms.map((t) => [t.id, t]));
  cfg.command_exceptions.forEach((x, i) => {
    const where = `command exception ${x.command || `#${i + 1}`}`;
    const term = terms.get(x.term);
    if (!term) out.push(`${where}: unknown term id`);
    else {
      const hits = x.command.match(compile(term)) ?? [];
      if (hits.length !== 1 || hits[0] === x.command)
        out.push(`${where}: must hold the term ${x.term} once, and more than the bare name`);
    }
    if (cfg.command_exceptions.some((y, k) => k !== i && x.command.includes(y.command)))
      out.push(`${where}: holds another listed form, so one place would count twice`);
    if (Object.keys(x.pages).length === 0) out.push(`${where}: names no page`);
    for (const [page, n] of Object.entries(x.pages))
      if (!Number.isInteger(n) || n < 1)
        out.push(`${where} / ${page}: count must be a positive integer`);
    if (x.reason.trim().length < 20)
      out.push(`${where}: reason must say what the customer types or sees (20+ characters)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x.reviewed) || x.reviewed > today)
      out.push(`${where}: reviewed must be the ISO date of the human review, not in the future`);
  });
  for (const id of new Set(cfg.command_exceptions.map((x) => x.term))) {
    for (const [file, debt] of Object.entries(cfg.file_baseline))
      if (id in debt)
        out.push(`file_baseline ${file} / ${id}: a term with command exceptions has no baseline`);
    for (const x of cfg.exceptions)
      if (x.term === id)
        out.push(`exception ${x.path} / ${id}: a term with command exceptions takes no other`);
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
  out.push(...commandProblems(cfg, today));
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

export interface Measured {
  /** Occurrences no reviewed command form covers. */
  counts: Record<string, number>;
  where: Record<string, string>;
  /** Occurrences covered by a reviewed command form. */
  covered: number;
  staleCommands: string[];
  files: number;
  floor: string[];
}

/** Measures the tree. Returns the counts, or a refusal when a scope dir is under its floor. */
export function measure(root: string, cfg: Config): Measured {
  const counts: Record<string, number> = {};
  const where: Record<string, string> = {};
  const english = new Map<string, string>();
  let covered = 0;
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
      const text = readFileSync(abs, 'utf8');
      const at = docsPage(rel);
      if (at?.lang === 'en') english.set(at.page, text);
      const v = coverCommands(cfg, rel, text, scanText(text, cfg.terms));
      covered += v.covered;
      for (const [term, n] of v.left) counts[key(rel, term)] = n;
      for (const [term, hint] of v.where) where[key(rel, term)] = hint;
    }
  }
  return { counts, where, covered, staleCommands: staleCommands(cfg, english), files, floor };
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
    command_exceptions: [],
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
      command_exceptions: [],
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
  out.push(...commandControls(cfg, today));
  out.push(...sharedSelftestCases());
  return out;
}

/** The four rules of `command_exceptions`, each with the text that must fail beside the one that may pass. */
function commandControls(cfg: Config, today: string): ControlCase[] {
  const docs = (lang: string, page = 'x.md'): string => `${DOCS_DIR}/${lang}/${page}`;
  const entry: CommandException = {
    term: 'renet',
    command: 'renet compose',
    pages: { 'x.md': 1 },
    reason: 'the customer types this command',
    reviewed: '2026-12-25',
  };
  const only = (x: Partial<Config>): Config => ({
    ...cfg,
    exceptions: [],
    file_baseline: {},
    command_exceptions: [entry],
    ...x,
  });
  const probe = only({});
  const left = (text: string, file = docs('en'), c = probe): number =>
    [...coverCommands(c, file, text, scanText(text, c.terms)).left.values()].reduce(
      (a, b) => a + b,
      0
    );
  const refused = (c: Config, part: string): boolean =>
    configProblems(c, today).some((p) => p.includes(part));
  const cmd = '`renet compose`';
  const page = (text: string): string => `---\ntitle: T\n---\n\n${text}\n`;
  const cases: [string, boolean][] = [
    ['SILENT: a reviewed command in a code span passes', left(page(`Run ${cmd} there.`)) === 0],
    [
      'SILENT: a reviewed command in a closed code block passes',
      left(page('```bash\n  renet compose -- up -d\n```')) === 0,
    ],
    [
      'SILENT: a double backtick span passes',
      left(page('Run ``renet compose -- `x` `` there.')) === 0,
    ],
    // Rule 1: only the listed form.
    ['CONTROL rule 1: another command in code fails', left(page('Run `renet backup push`.')) === 1],
    ['CONTROL rule 1: a longer word fails', left(page('Run `renet compose-check`.')) === 1],
    [
      'CONTROL rule 1: a path to the program fails',
      left(page('Run `/usr/bin/renet compose`.')) === 1,
    ],
    ['CONTROL rule 1: the bare name in code fails', left(page('Run `renet`.')) === 1],
    [
      'CONTROL rule 1: the bare name beside a covered command fails',
      left(page(`The renet program: ${cmd}.`)) === 1,
    ],
    // Rule 2: only in code of a docs page.
    ['CONTROL rule 2: the command in prose fails', left(page('Run renet compose there.')) === 1],
    ['CONTROL rule 2: a heading fails, even as code', left(page(`## Run ${cmd}`)) === 1],
    ['CONTROL rule 2: an underlined heading fails', left(page(`Run ${cmd}\n---`)) === 1],
    [
      'CONTROL rule 2: front matter fails',
      left(`---\ntitle: "Run ${cmd}"\nlanguage: en\n---\n\nText.\n`) === 1,
    ],
    [
      'CONTROL rule 2: a code block that is never closed fails',
      left(page('```bash\nrenet compose up')) === 1,
    ],
    [
      'CONTROL rule 2: text between two spans is prose',
      left(page('Set `a` renet compose `b`.')) === 1,
    ],
    [
      'CONTROL rule 2: after an open backtick the paragraph has no code',
      left(page('See `a\nb` renet compose `c`d`.')) === 1 &&
        left(page('b` renet compose `c` d')) === 1,
    ],
    [
      'CONTROL rule 2: an escaped backtick opens no code',
      left(page('Run \\`renet compose\\`.')) === 1,
    ],
    [
      'CONTROL rule 2: a post is never covered',
      left(page(cmd), docs('en').replace('/docs/', '/blog/')) === 1,
    ],
    // Rule 3: the English count is the ceiling of every language.
    ['SILENT: a translation with the English count passes', left(page(cmd), docs('de')) === 0],
    [
      'CONTROL rule 3: a translation with one more than the English fails',
      left(page(`${cmd} ${cmd}`), docs('de')) === 1,
    ],
    ['CONTROL rule 3: an English page with one more fails', left(page(`${cmd} ${cmd}`)) === 1],
    ['CONTROL rule 3: a page that is not listed fails', left(page(cmd), docs('en', 'y.md')) === 1],
    [
      'CONTROL rule 3: an English page with fewer, or none, is stale',
      staleCommands(probe, new Map([['x.md', page('Text.')]])).length === 1 &&
        staleCommands(probe, new Map()).length === 1 &&
        staleCommands(probe, new Map([['x.md', page(cmd)]])).length === 0,
    ],
    // Rule 4: no baseline and no old exception beside it.
    ['SILENT: the probe entry is a valid config', configProblems(probe, today).length === 0],
    [
      'CONTROL rule 4: a baseline line for the term is refused',
      refused(only({ file_baseline: { [docs('en')]: { renet: 1 } } }), 'has no baseline'),
    ],
    [
      'CONTROL rule 4: an old exception for the term is refused',
      refused(
        only({
          exceptions: [
            {
              path: docs('en'),
              term: 'renet',
              count: 1,
              reason: 'exact error text the CLI prints',
              reviewed: '2026-12-25',
            },
          ],
        }),
        'takes no other'
      ),
    ],
    // The shape of an entry.
    [
      'CONTROL: the bare name is no command form',
      refused(only({ command_exceptions: [{ ...entry, command: 'renet' }] }), 'bare name'),
    ],
    [
      'CONTROL: a form inside another one is refused',
      refused(
        only({ command_exceptions: [entry, { ...entry, command: 'renet compose up' }] }),
        'count twice'
      ),
    ],
    [
      'CONTROL: no reason, no review date and a count of 0 are refused',
      configProblems(
        only({
          command_exceptions: [{ ...entry, reason: '', reviewed: '', pages: { 'x.md': 0 } }],
        }),
        today
      ).length === 3,
    ],
  ];
  for (const x of cfg.command_exceptions) {
    const [first] = Object.keys(x.pages);
    if (first === undefined) continue;
    const tail = /\w$/.test(x.command) ? '' : '7/file';
    const file = docs('en', first);
    cases.push([
      `CONTROL: ${x.command} is covered in code and fails in prose`,
      left(page(`\`${x.command}${tail}\``), file, cfg) === 0 &&
        left(page(`${x.command}${tail}`), file, cfg) === 1,
    ]);
  }
  return cases.map(([name, ok]) => ({ name, ok }));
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
  const {
    counts,
    where,
    covered,
    staleCommands: staleForms,
    files,
    floor,
  } = measure(opts.root, cfg);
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
  v.stale.push(...staleForms);
  const summary = `${files} file(s) scanned, ${cfg.terms.length} terms, ${v.baselined} baselined, ${v.excepted} under reviewed exceptions, ${covered} reviewed commands in code`;
  if (v.fresh.length === 0 && v.stale.length === 0) {
    console.log(`${GREEN}✓${NC} no new never-publish term (${summary})`);
    return 0;
  }
  const reasons = new Map(cfg.terms.map((t) => [t.id, t.reason]));
  console.error(`\n${RED}✗${NC} ${v.fresh.length} new, ${v.stale.length} stale:\n`);
  for (const s of v.fresh) {
    const term = s.slice(s.lastIndexOf('::') + 2).split(':')[0];
    const hint = where[s.slice(0, s.lastIndexOf(`::${term}`) + 2 + (term?.length ?? 0))];
    console.error(`  NEW   ${s}${hint ? ` (${hint})` : ''}\n        ${reasons.get(term) ?? ''}`);
  }
  for (const s of v.stale) console.error(`  STALE ${s}`);
  console.error(`\n${summary}`);
  console.error(
    'Rewrite the sentence from the reader side (what changes for them), not with a synonym of the mechanism. Do NOT add it to the baseline. A word a customer must literally type or see goes through a reviewed exception in the config; a command goes through command_exceptions.'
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
