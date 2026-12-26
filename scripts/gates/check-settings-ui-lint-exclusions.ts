#!/usr/bin/env tsx
/**
 * check-settings-ui-lint-exclusions -- every file biome.json excludes from a settings-UI plugin
 * carries a BLOCKER: reason, and the exclusion set only shrinks.
 *
 *   tsx scripts/gates/check-settings-ui-lint-exclusions.ts --selftest
 *   tsx scripts/gates/check-settings-ui-lint-exclusions.ts
 *
 * WHY A LIST BESIDE biome.json. PLAN-settings-ui-gates.md SU8b scopes five GritQL plugins
 * (no-raw-table, no-raw-select, no-raw-checkbox, no-raw-button, no-inline-style-prop) to
 * private/account/web/src minus components/ui, and excludes each still-unmigrated file with a
 * `!private/account/web/src/<file>` include in that plugin's override. biome.json takes no
 * comments (biome 2.6.10 refused a `// BLOCKER:` line), so the reason for each exclusion lives
 * in .ci/config/settings-ui-lint-exclusions.json, one entry per (plugin, file).
 *
 * WHAT IS REFUSED:
 *   1. a biome.json exclusion with no list entry, and a list entry with no biome.json exclusion;
 *   2. a reason that does not start with `BLOCKER:` or names no PLAN-*.md that removes it;
 *   3. growth: an entry absent from the committed reference (the list at the merge base, or at
 *      the commit that seeded it on this branch);
 *   4. a dead entry: the file, linted under biome.json with its exclusion removed, no longer
 *      trips that plugin. This is what makes the list drain as the migration batches land.
 *
 * HOW LIVENESS IS JUDGED. Never by editing biome.json. A temp mirror (a fresh git repo in the
 * OS temp dir) carries a copy of biome.json with the per-file exclusions of the five overrides
 * removed, every biome-plugins/*.grit, and each excluded file at its repo-relative path; one
 * `biome lint .` runs there. A diagnostic is attributed to a plugin by its exact message, read
 * from the plugin's own .grit file, so a reworded message moves with the plugin. If biome ran
 * no plugin at all, every entry reads dead and the gate is red: the failure mode of the mirror
 * is loud, never a quiet pass.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { summarizeControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { baselineAdditions } from '../lib/shrink-only-baseline.js';
import { requireSubmodule } from '../lib/submodule-presence.js';

export const LIST_PATH = '.ci/config/settings-ui-lint-exclusions.json';
export const SCOPE_PREFIX = 'private/account/web/src/';
export const PLUGINS = [
  'no-raw-table',
  'no-raw-select',
  'no-raw-checkbox',
  'no-raw-button',
  'no-inline-style-prop',
] as const;

const GLOB_CHARS = /[*?[{]/;

export interface Entry {
  plugin: string;
  file: string;
  reason: string;
}

export const pairKey = (plugin: string, file: string): string => `${plugin}\t${file}`;

type Override = { includes?: unknown; plugins?: unknown };

/** The per-file exclusions of each settings-UI plugin override: `!<scope><file>` includes with no glob. The globbed `!` entries (components/ui/**, the tests) are the plugin's SCOPE, not exclusions. */
export function biomeExclusions(biome: unknown): {
  byPlugin: Map<string, string[]>;
  problems: string[];
} {
  const problems: string[] = [];
  const byPlugin = new Map<string, string[]>();
  const overrides =
    typeof biome === 'object' && biome !== null
      ? (biome as { overrides?: unknown }).overrides
      : undefined;
  if (!Array.isArray(overrides)) {
    problems.push(
      'biome.json has no `overrides` array; the settings-UI plugin overrides cannot be read'
    );
    return { byPlugin, problems };
  }
  for (const plugin of PLUGINS) {
    const ref = `biome-plugins/${plugin}.grit`;
    const hits = (overrides as (Override | null)[]).filter(
      (o): o is Override =>
        o !== null && Array.isArray(o.plugins) && o.plugins.length === 1 && o.plugins[0] === ref
    );
    if (hits.length !== 1) {
      problems.push(
        `biome.json has ${hits.length} override(s) whose only plugin is ${ref} (expected exactly 1); the gate cannot tell which one scopes it`
      );
      continue;
    }
    const includes = Array.isArray(hits[0].includes) ? (hits[0].includes as unknown[]) : [];
    if (!includes.some((i) => typeof i === 'string' && i.startsWith(SCOPE_PREFIX))) {
      problems.push(
        `the ${ref} override has no ${SCOPE_PREFIX}** scope include; it lints nothing in the portal`
      );
    }
    byPlugin.set(
      plugin,
      includes
        .filter(
          (i): i is string =>
            typeof i === 'string' && i.startsWith(`!${SCOPE_PREFIX}`) && !GLOB_CHARS.test(i)
        )
        .map((i) => i.slice(1))
    );
  }
  return { byPlugin, problems };
}

/** The list file's entries, with every shape problem named. */
export function parseList(text: string): { entries: Entry[]; problems: string[] } {
  const problems: string[] = [];
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { entries: [], problems: [`${LIST_PATH} is not JSON: ${(e as Error).message}`] };
  }
  const d = doc as { schema?: unknown; entries?: unknown } | null;
  if (d?.schema !== 1) problems.push(`${LIST_PATH}: schema must be 1`);
  if (!Array.isArray(d?.entries)) {
    problems.push(`${LIST_PATH}: \`entries\` must be an array`);
    return { entries: [], problems };
  }
  const entries: Entry[] = [];
  const seen = new Set<string>();
  d.entries.forEach((raw, i) => {
    const e = raw as Partial<Entry> | null;
    if (
      typeof e?.plugin !== 'string' ||
      typeof e.file !== 'string' ||
      typeof e.reason !== 'string'
    ) {
      problems.push(`${LIST_PATH}: entries[${i}] needs string plugin, file and reason`);
      return;
    }
    if (!(PLUGINS as readonly string[]).includes(e.plugin))
      problems.push(
        `${LIST_PATH}: entries[${i}] names plugin "${e.plugin}", not one of ${PLUGINS.join(', ')}`
      );
    const key = pairKey(e.plugin, e.file);
    if (seen.has(key)) problems.push(`${LIST_PATH}: ${e.plugin} ${e.file} is listed twice`);
    seen.add(key);
    entries.push({ plugin: e.plugin, file: e.file, reason: e.reason });
  });
  return { entries, problems };
}

/** Both directions: an exclusion with no entry, an entry with no exclusion. */
export function pairingProblems(byPlugin: Map<string, string[]>, entries: Entry[]): string[] {
  const problems: string[] = [];
  const listed = new Set(entries.map((e) => pairKey(e.plugin, e.file)));
  const excluded = new Set<string>();
  for (const [plugin, files] of byPlugin)
    for (const file of files) {
      excluded.add(pairKey(plugin, file));
      if (!listed.has(pairKey(plugin, file)))
        problems.push(
          `biome.json excludes ${file} from ${plugin}.grit with no entry in ${LIST_PATH}. ` +
            'Migrate the file and drop the exclusion; do not add an entry (the list only shrinks).'
        );
    }
  for (const e of entries)
    if (!excluded.has(pairKey(e.plugin, e.file)))
      problems.push(
        `${LIST_PATH} lists ${e.plugin} ${e.file}, but biome.json does not exclude it. Delete the entry.`
      );
  return problems;
}

/** A reason starts with BLOCKER: and names the plan that removes it. */
export function reasonProblems(entries: Entry[]): string[] {
  const problems: string[] = [];
  for (const e of entries) {
    if (!e.reason.startsWith('BLOCKER:'))
      problems.push(
        `${LIST_PATH}: the reason for ${e.plugin} ${e.file} does not start with "BLOCKER:"`
      );
    else if (!/PLAN-[A-Za-z0-9-]+\.md/.test(e.reason))
      problems.push(
        `${LIST_PATH}: the reason for ${e.plugin} ${e.file} names no PLAN-*.md batch that removes it`
      );
  }
  return problems;
}

/** Entries the committed reference does not hold. */
export function growthProblems(
  reference: Iterable<string>,
  entries: Entry[],
  label: string
): string[] {
  const added = baselineAdditions(
    [...reference],
    entries.map((e) => pairKey(e.plugin, e.file))
  );
  return added.map((k) => {
    const [plugin, file] = k.split('\t');
    return (
      `${LIST_PATH} GREW: ${plugin} ${file} is not in ${label}. The list only shrinks. ` +
      `Migrate the file instead. Do not add it to ${LIST_PATH}.`
    );
  });
}

/** Every diagnostic message a .grit file can register. */
export function gritMessages(grit: string): string[] {
  const out: string[] = [];
  for (const m of grit.matchAll(/message\s*=\s*"((?:[^"\\]|\\.)*)"/g))
    out.push(m[1].replace(/\\(.)/g, '$1'));
  return out;
}

/** biome.json with the per-file exclusions of the five plugin overrides removed; every other byte of config kept. */
export function strippedConfig(biome: unknown): unknown {
  const copy = structuredClone(biome) as { overrides?: Override[] };
  for (const o of copy.overrides ?? []) {
    if (!Array.isArray(o.plugins) || o.plugins.length !== 1) continue;
    const only = (o.plugins as unknown[])[0];
    if (!PLUGINS.some((p) => only === `biome-plugins/${p}.grit`)) continue;
    if (Array.isArray(o.includes))
      o.includes = (o.includes as unknown[]).filter(
        (i) => !(typeof i === 'string' && i.startsWith(`!${SCOPE_PREFIX}`) && !GLOB_CHARS.test(i))
      );
  }
  return copy;
}

type Diagnostic = { category?: string; message?: string; location?: { path?: string } };

/** The entries no diagnostic of their own plugin lands on. */
export function deadEntries(
  diagnostics: Diagnostic[],
  entries: Entry[],
  messages: Map<string, string[]>
): Entry[] {
  const fired = new Set<string>();
  for (const d of diagnostics) {
    if (d.category !== 'plugin' || !d.location?.path || d.message === undefined) continue;
    for (const [plugin, msgs] of messages)
      if (msgs.includes(d.message)) fired.add(pairKey(plugin, d.location.path));
  }
  return entries.filter((e) => !fired.has(pairKey(e.plugin, e.file)));
}

// ── git: the committed reference the growth check compares against ─────────

const git = (root: string, args: string[]): string | undefined => {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : undefined;
};

export type Reference = { keys: Set<string>; label: string; warn?: string } | { error: string };

function keysOf(text: string | undefined): Set<string> | undefined {
  if (text === undefined) return undefined;
  return new Set(parseList(text).entries.map((e) => pairKey(e.plugin, e.file)));
}

function exclusionKeysOf(biomeText: string | undefined): Set<string> | undefined {
  if (biomeText === undefined) return undefined;
  const { byPlugin } = biomeExclusions(JSON.parse(biomeText));
  const out = new Set<string>();
  for (const [p, files] of byPlugin) for (const f of files) out.add(pairKey(p, f));
  return out;
}

function resolveBase(root: string): { sha: string; label: string } | { error: string } {
  const parents = (git(root, ['log', '-1', '--format=%P', 'HEAD']) ?? '').trim().split(/\s+/);
  if (process.env.GITHUB_ACTIONS === 'true' && parents.length >= 2 && parents[0]) {
    if (git(root, ['cat-file', '-e', `${parents[0]}^{tree}`]) === undefined)
      git(root, ['fetch', '--no-tags', '--depth=1', 'origin', parents[0]]);
    if (git(root, ['cat-file', '-e', `${parents[0]}^{tree}`]) !== undefined)
      return { sha: parents[0], label: 'the PR merge commit base parent' };
  }
  // Asked only on a fallback path: the probe reads .git/shallow, which a trace counts as whole-tree history.
  const shallow = (): boolean =>
    (git(root, ['rev-parse', '--is-shallow-repository']) ?? '').trim() === 'true';
  for (const ref of ['origin/main', 'main']) {
    let has = git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]) !== undefined;
    // A depth-1 CI checkout of a push has no origin/main; fetch its tip, as check-docs-proofs does.
    if (!has && ref === 'origin/main' && process.env.GITHUB_ACTIONS === 'true' && shallow())
      has =
        git(root, [
          'fetch',
          '--no-tags',
          '--depth=1',
          'origin',
          '+refs/heads/main:refs/remotes/origin/main',
        ]) !== undefined;
    if (!has) continue;
    const mb = git(root, ['merge-base', 'HEAD', ref])?.trim();
    if (mb) return { sha: mb, label: `the merge base of HEAD and ${ref}` };
    const tip = git(root, ['rev-parse', `${ref}^{commit}`])?.trim();
    if (tip && shallow())
      return { sha: tip, label: `the ${ref} tip (no merge base in this shallow clone)` };
  }
  return { error: 'no base revision resolves (no origin/main or main and no merge commit parent)' };
}

/** The committed state growth is judged against: the list at the merge base; else at the commit that seeded it on this branch; else (the list not yet committed) the exclusions of the committed biome.json. */
export function resolveReference(root: string): Reference {
  const base = resolveBase(root);
  if ('error' in base)
    return {
      error: `${base.error}; growth cannot be judged. Fix: git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main`,
    };
  const atBase = keysOf(git(root, ['show', `${base.sha}:${LIST_PATH}`]));
  if (atBase)
    return { keys: atBase, label: `the list at ${base.label} (${base.sha.slice(0, 10)})` };
  const seed = (
    git(root, [
      'log',
      '--format=%H',
      '--diff-filter=A',
      '--reverse',
      `${base.sha}..HEAD`,
      '--',
      LIST_PATH,
    ]) ?? ''
  )
    .trim()
    .split('\n')[0];
  if (seed) {
    const atSeed = keysOf(git(root, ['show', `${seed}:${LIST_PATH}`]));
    if (atSeed) return { keys: atSeed, label: `the list at its seed commit ${seed.slice(0, 10)}` };
  }
  const tracked = git(root, ['ls-files', '--error-unmatch', LIST_PATH]) !== undefined;
  if (!tracked) {
    const committed = exclusionKeysOf(git(root, ['show', `HEAD:biome.json`]));
    if (committed)
      return {
        keys: committed,
        label: 'the exclusions of the committed biome.json (the list is not committed yet)',
      };
    return {
      error: 'neither the list nor biome.json is committed at HEAD; growth cannot be judged',
    };
  }
  if ((git(root, ['rev-parse', '--is-shallow-repository']) ?? '').trim() === 'true') {
    const atHead = keysOf(git(root, ['show', `HEAD:${LIST_PATH}`]));
    if (atHead)
      return {
        keys: atHead,
        label: 'the list at HEAD',
        warn:
          `the list is absent at ${base.label} and its seed commit is not in this shallow clone, so growth is judged ` +
          'against HEAD only; the check is strict once the seed reaches main',
      };
  }
  return {
    error: `the list is tracked but absent at ${base.label} and no commit in ${base.sha.slice(0, 10)}..HEAD adds it`,
  };
}

// ── liveness: lint the excluded files with their exclusions removed, in a temp mirror ──

export function lintMirror(
  root: string,
  biome: unknown,
  files: string[]
): { diagnostics: Diagnostic[] } | { error: string } {
  const bin = path.join(root, 'node_modules', '.bin', 'biome');
  if (!fs.existsSync(bin)) return { error: `biome is not installed at ${bin}. Fix: npm ci` };
  const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-ui-exclusions-'));
  try {
    fs.writeFileSync(
      path.join(mirror, 'biome.json'),
      JSON.stringify(strippedConfig(biome), null, 2)
    );
    fs.mkdirSync(path.join(mirror, 'biome-plugins'));
    const grits = fs
      .readdirSync(path.join(root, 'biome-plugins'))
      .filter((g) => g.endsWith('.grit'));
    // Fewer plugins than the overrides name is a mirror that cannot fire: a lint of it would pass every exclusion as dead.
    if (grits.length < PLUGINS.length)
      return {
        error: `VACUOUS: ${grits.length} .grit plugin(s) under ${path.join(root, 'biome-plugins')}, below the floor of ${PLUGINS.length} (one per settings-UI plugin)`,
      };
    for (const g of grits)
      fs.copyFileSync(path.join(root, 'biome-plugins', g), path.join(mirror, 'biome-plugins', g));
    for (const f of new Set(files)) {
      fs.mkdirSync(path.dirname(path.join(mirror, f)), { recursive: true });
      fs.copyFileSync(path.join(root, f), path.join(mirror, f));
    }
    // biome.json turns on vcs.useIgnoreFile, which biome refuses outside a repository.
    execFileSync('git', ['init', '-q'], { cwd: mirror, stdio: 'ignore' });
    const r = spawnSync(bin, ['lint', '.', '--reporter=json', '--max-diagnostics=none'], {
      cwd: mirror,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (r.error) return { error: `biome did not start: ${r.error.message}` };
    try {
      const parsed = JSON.parse(r.stdout) as { diagnostics?: Diagnostic[] };
      return { diagnostics: parsed.diagnostics ?? [] };
    } catch (e) {
      return {
        error: `biome lint exited ${r.status} with non-JSON stdout (${(e as Error).message}): ${r.stdout.slice(0, 300)} ${r.stderr.slice(0, 300)}`,
      };
    }
  } finally {
    fs.rmSync(mirror, { recursive: true, force: true });
  }
}

// ── the whole check, callable in-process by the controls ───────────────────

export interface Result {
  problems: string[];
  shape: string;
  warnings: string[];
}

export function runCheck(root: string): Result {
  const problems: string[] = [];
  const warnings: string[] = [];
  const biomeText = fs.readFileSync(path.join(root, 'biome.json'), 'utf8');
  const biome = JSON.parse(biomeText) as unknown;
  const { byPlugin, problems: bp } = biomeExclusions(biome);
  problems.push(...bp);
  const listAbs = path.join(root, LIST_PATH);
  if (!fs.existsSync(listAbs)) {
    problems.push(
      `${LIST_PATH} is missing; every biome.json exclusion needs its BLOCKER: entry there`
    );
    return { problems, warnings, shape: '' };
  }
  const { entries, problems: lp } = parseList(fs.readFileSync(listAbs, 'utf8'));
  problems.push(...lp, ...pairingProblems(byPlugin, entries), ...reasonProblems(entries));

  const ref = resolveReference(root);
  if ('error' in ref) problems.push(`growth UNCHECKED: ${ref.error}`);
  else {
    problems.push(...growthProblems(ref.keys, entries, ref.label));
    if (ref.warn) warnings.push(ref.warn);
  }

  let alive = 0;
  const live = entries.filter((e) => (PLUGINS as readonly string[]).includes(e.plugin));
  const missing = live.filter((e) => !fs.existsSync(path.join(root, e.file)));
  for (const e of missing)
    problems.push(
      `${e.file} no longer exists; delete its ${e.plugin} entry and its biome.json exclusion`
    );
  const present = live.filter((e) => !missing.includes(e));
  if (present.length > 0) {
    const messages = new Map<string, string[]>();
    for (const p of PLUGINS) {
      const msgs = gritMessages(
        fs.readFileSync(path.join(root, 'biome-plugins', `${p}.grit`), 'utf8')
      );
      if (msgs.length === 0)
        problems.push(`biome-plugins/${p}.grit registers no message the gate can read`);
      messages.set(p, msgs);
    }
    const linted = lintMirror(
      root,
      biome,
      present.map((e) => e.file)
    );
    if ('error' in linted) problems.push(`liveness UNCHECKED: ${linted.error}`);
    else {
      const dead = deadEntries(linted.diagnostics, present, messages);
      alive = present.length - dead.length;
      for (const e of dead)
        problems.push(
          `${e.file} no longer trips ${e.plugin}.grit. Delete its entry in ${LIST_PATH} and its ` +
            `\`!${e.file}\` include in the ${e.plugin}.grit override of biome.json, in the same commit.`
        );
    }
  }
  const perPlugin = PLUGINS.map(
    (p) => `${p.replace(/^no-/, '')} ${byPlugin.get(p)?.length ?? 0}`
  ).join(', ');
  const total = [...byPlugin.values()].reduce((n, f) => n + f.length, 0);
  const shape =
    `${total} biome.json exclusion(s) across ${byPlugin.size} plugin override(s) (${perPlugin}), ` +
    `${entries.length} list entr(ies), ${alive} still firing in the mirror, growth against ` +
    `${'error' in ref ? 'NOTHING (unchecked)' : ref.label}`;
  return { problems, warnings, shape };
}

// ── selftest: the pure helpers, both directions ─────────────────────────────

function selftest(): number {
  const cases: [string, boolean][] = [];
  const biome = {
    overrides: [
      {
        includes: [
          `${SCOPE_PREFIX}**/*.tsx`,
          `!${SCOPE_PREFIX}components/ui/**`,
          `!${SCOPE_PREFIX}a.tsx`,
        ],
        plugins: ['biome-plugins/no-raw-table.grit'],
      },
      ...PLUGINS.slice(1).map((p) => ({
        includes: [`${SCOPE_PREFIX}**/*.tsx`],
        plugins: [`biome-plugins/${p}.grit`],
      })),
    ],
  };
  const ex = biomeExclusions(biome);
  cases.push([
    'five overrides read, the scope glob is not an exclusion',
    ex.problems.length === 0 && ex.byPlugin.get('no-raw-table')?.join() === `${SCOPE_PREFIX}a.tsx`,
  ]);
  cases.push([
    'a missing plugin override is refused',
    biomeExclusions({ overrides: biome.overrides.slice(1) }).problems.length === 1,
  ]);
  const ok: Entry = {
    plugin: 'no-raw-table',
    file: `${SCOPE_PREFIX}a.tsx`,
    reason: 'BLOCKER: x. PLAN-settings-ui-migration.md SU-ME',
  };
  cases.push([
    'an exclusion with its entry pairs',
    pairingProblems(ex.byPlugin, [ok]).length === 0,
  ]);
  cases.push([
    'an exclusion with no entry is refused',
    pairingProblems(ex.byPlugin, []).length === 1,
  ]);
  cases.push([
    'an entry with no exclusion is refused',
    pairingProblems(ex.byPlugin, [ok, { ...ok, file: `${SCOPE_PREFIX}b.tsx` }]).length === 1,
  ]);
  cases.push(['a BLOCKER: reason naming a plan passes', reasonProblems([ok]).length === 0]);
  cases.push([
    'a reason without BLOCKER: is refused',
    reasonProblems([{ ...ok, reason: 'migrated later, PLAN-x.md' }]).length === 1,
  ]);
  cases.push([
    'a reason naming no plan is refused',
    reasonProblems([{ ...ok, reason: 'BLOCKER: later' }]).length === 1,
  ]);
  cases.push([
    'an equal set has no growth',
    growthProblems([pairKey(ok.plugin, ok.file)], [ok], 'ref').length === 0,
  ]);
  cases.push([
    'a shrink has no growth',
    growthProblems([pairKey(ok.plugin, ok.file), 'x\ty'], [ok], 'ref').length === 0,
  ]);
  cases.push([
    'a drain of one that adds one is growth',
    growthProblems(['x\ty'], [ok], 'ref').length === 1,
  ]);
  cases.push([
    'a duplicate entry is refused',
    parseList(JSON.stringify({ schema: 1, entries: [ok, ok] })).problems.length === 1,
  ]);
  cases.push([
    'grit messages are read',
    gritMessages('register_diagnostic(span = $n, message = "Raw \\"x\\" here")').join() ===
      'Raw "x" here',
  ]);
  const stripped = strippedConfig(biome) as typeof biome;
  cases.push([
    'the stripped config keeps the scope and drops the file',
    stripped.overrides[0].includes.join() ===
      `${SCOPE_PREFIX}**/*.tsx,!${SCOPE_PREFIX}components/ui/**` &&
      biome.overrides[0].includes.length === 3,
  ]);
  const msgs = new Map([
    ['no-raw-table', ['Raw <table>']],
    ['no-raw-button', ['Raw <button>']],
  ]);
  const diag = (message: string, p: string) => ({
    category: 'plugin',
    message,
    location: { path: p },
  });
  cases.push([
    'an entry its plugin fires on is alive',
    deadEntries([diag('Raw <table>', ok.file)], [ok], msgs).length === 0,
  ]);
  cases.push([
    'an entry only another plugin fires on is dead',
    deadEntries([diag('Raw <button>', ok.file)], [ok], msgs).length === 1,
  ]);
  cases.push(['an entry nothing fires on is dead', deadEntries([], [ok], msgs).length === 1]);
  cases.push([
    'a non-plugin diagnostic does not keep an entry alive',
    deadEntries([{ ...diag('Raw <table>', ok.file), category: 'lint/x' }], [ok], msgs).length === 1,
  ]);
  return summarizeControls(cases.map(([name, ok]) => ({ name, ok })));
}

async function main(): Promise<number> {
  if (process.argv.includes('--selftest')) {
    // The pure cases, then the plant-per-rule controls against a temp git repo (scripts/gates/__tests__/), so CI runs both.
    if (selftest() !== 0) return 1;
    const { runControls } = await import('./__tests__/check-settings-ui-lint-exclusions.test.js');
    return runControls();
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  // Every excluded file lives in the private/account submodule: absent in CI is a refusal, absent locally a loud skip.
  if (!requireSubmodule('settings-ui lint exclusions', [path.join(root, SCOPE_PREFIX)])) return 0;
  const { problems, warnings, shape } = runCheck(root);
  for (const w of warnings) console.log(`  WARN ${w}`);
  if (problems.length > 0) {
    console.error(`x settings-ui lint exclusions: ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  ${p}`);
    if (shape) console.error(`  (${shape})`);
    return 1;
  }
  console.log(`settings-ui lint exclusions OK: ${shape}`);
  return 0;
}

// Not a top-level await: the controls import this module back, and an await here would leave it unsettled under them.
if (isEntryPoint(import.meta.filename)) void main().then((code) => process.exit(code));
