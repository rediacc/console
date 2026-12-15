/**
 * Controls for scripts/gates/check-settings-ui-lint-exclusions.ts, run against a temp git repo.
 *
 *   npx tsx scripts/gates/__tests__/check-settings-ui-lint-exclusions.test.ts
 *
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design. The gate's
 * own `--selftest` runs these too, so CI exercises them on every run.
 *
 * The temp repo carries the real biome.json with the five settings-UI plugin overrides' per-file exclusions replaced
 * by two of its own, every biome-plugins/*.grit, two portal files that trip no-raw-table and no-raw-button, the list
 * file, and a link to the real node_modules for the biome binary. `runCheck` is called in-process. Each control is
 * one plant against a known-green tree; each must go red for the reason it names, and the unplanted tree must stay
 * green, so a rule that never fires and a rule that fires on everything both fail here.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { exitWithMainIfEntryPoint } from '../../lib/entry-point.js';
import {
  LIST_PATH,
  PLUGINS,
  runCheck,
  SCOPE_PREFIX,
} from '../check-settings-ui-lint-exclusions.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TABLE_FILE = `${SCOPE_PREFIX}pages/__ctl_table.tsx`;
const BUTTON_FILE = `${SCOPE_PREFIX}pages/__ctl_button.tsx`;
const NEW_FILE = `${SCOPE_PREFIX}pages/__ctl_new.tsx`;
const REASON = 'BLOCKER: control entry. PLAN-settings-ui-migration.md SU-ME migrates it.';

type Biome = { overrides: { plugins?: string[]; includes?: string[] }[] };

const sh = (cwd: string, ...args: string[]): void => {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
};

function write(root: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function biomeWith(pairs: [string, string][]): string {
  const b = JSON.parse(fs.readFileSync(path.join(REPO, 'biome.json'), 'utf8')) as Biome;
  for (const o of b.overrides) {
    const plugin = PLUGINS.find(
      (p) => o.plugins?.length === 1 && o.plugins[0] === `biome-plugins/${p}.grit`
    );
    if (!plugin || !o.includes) continue;
    o.includes = o.includes
      .filter((i) => !(i.startsWith(`!${SCOPE_PREFIX}`) && !/[*?[{]/.test(i)))
      .concat(pairs.filter(([p]) => p === plugin).map(([, f]) => `!${f}`));
  }
  return `${JSON.stringify(b, null, 2)}\n`;
}

const listWith = (pairs: [string, string][], reason = REASON): string =>
  `${JSON.stringify({ schema: 1, entries: pairs.map(([plugin, file]) => ({ plugin, file, reason })) }, null, 2)}\n`;

const SEED: [string, string][] = [
  ['no-raw-table', TABLE_FILE],
  ['no-raw-button', BUTTON_FILE],
];

/** A temp repo: `main` holds the tree (with the list when `listOnMain`), HEAD is a `feature` branch off it. */
function makeRepo(listOnMain: boolean): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-ui-exclusions-ctl-'));
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.email', 'ctl@example.invalid');
  sh(root, 'config', 'user.name', 'ctl');
  fs.mkdirSync(path.join(root, 'biome-plugins'));
  const grits = fs.readdirSync(path.join(REPO, 'biome-plugins')).filter((g) => g.endsWith('.grit'));
  // A temp repo short of the plugins the controls plant against would make every control vacuous.
  if (grits.length < PLUGINS.length)
    throw new Error(
      `VACUOUS: ${grits.length} .grit plugin(s) under biome-plugins/, below the floor of ${PLUGINS.length}`
    );
  for (const g of grits)
    fs.copyFileSync(path.join(REPO, 'biome-plugins', g), path.join(root, 'biome-plugins', g));
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
  write(root, '.gitignore', 'node_modules\n');
  write(root, TABLE_FILE, 'export const A = () => <table />;\n');
  write(root, BUTTON_FILE, 'export const B = () => <button type="button">b</button>;\n');
  write(root, NEW_FILE, 'export const C = () => <table />;\n');
  write(root, 'biome.json', biomeWith(SEED));
  if (listOnMain) write(root, LIST_PATH, listWith(SEED));
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'seed');
  sh(root, 'checkout', '-q', '-b', 'feature');
  return root;
}

interface Control {
  name: string;
  listOnMain: boolean;
  /** Plant; may commit. Omitted for a green control. */
  plant?: (root: string) => void;
  /** A problem text the run must print; omitted means the run must be green. */
  expect?: RegExp;
  /** For a green control, the reference label the run must have used. */
  shape?: RegExp;
}

const CONTROLS: Control[] = [
  {
    name: 'green: the list at the merge base',
    listOnMain: true,
    shape: /the list at the merge base of HEAD and main/,
  },
  {
    name: 'green: a branch-seeded list is judged against its seed commit',
    listOnMain: false,
    plant: (r) => {
      write(r, LIST_PATH, listWith(SEED));
      sh(r, 'add', '-A');
      sh(r, 'commit', '-q', '-m', 'list');
    },
    shape: /the list at its seed commit/,
  },
  {
    name: 'green: an uncommitted list is judged against the committed biome.json',
    listOnMain: false,
    plant: (r) => write(r, LIST_PATH, listWith(SEED)),
    shape: /the exclusions of the committed biome\.json/,
  },
  {
    name: 'red: a biome.json exclusion with no entry',
    listOnMain: true,
    plant: (r) => write(r, LIST_PATH, listWith(SEED.slice(0, 1))),
    expect: /biome\.json excludes .*__ctl_button\.tsx from no-raw-button\.grit with no entry/,
  },
  {
    name: 'red: an entry with no biome.json exclusion',
    listOnMain: true,
    plant: (r) => write(r, 'biome.json', biomeWith(SEED.slice(0, 1))),
    expect: /lists no-raw-button .*__ctl_button\.tsx, but biome\.json does not exclude it/,
  },
  {
    name: 'red: a reason without BLOCKER:',
    listOnMain: true,
    plant: (r) =>
      write(r, LIST_PATH, listWith(SEED, 'control entry. PLAN-settings-ui-migration.md SU-ME')),
    expect: /does not start with "BLOCKER:"/,
  },
  {
    name: 'red: growth against the merge base, even once committed',
    listOnMain: true,
    plant: (r) => {
      const grown: [string, string][] = [...SEED, ['no-raw-table', NEW_FILE]];
      write(r, 'biome.json', biomeWith(grown));
      write(r, LIST_PATH, listWith(grown));
      sh(r, 'add', '-A');
      sh(r, 'commit', '-q', '-m', 'grow');
    },
    expect: /GREW: no-raw-table .*__ctl_new\.tsx is not in the list at the merge base/,
  },
  {
    name: 'red: growth after a branch seed, against the seed commit',
    listOnMain: false,
    plant: (r) => {
      write(r, LIST_PATH, listWith(SEED));
      sh(r, 'add', '-A');
      sh(r, 'commit', '-q', '-m', 'list');
      const grown: [string, string][] = [...SEED, ['no-raw-table', NEW_FILE]];
      write(r, 'biome.json', biomeWith(grown));
      write(r, LIST_PATH, listWith(grown));
      sh(r, 'add', '-A');
      sh(r, 'commit', '-q', '-m', 'grow');
    },
    expect: /GREW: no-raw-table .*__ctl_new\.tsx is not in the list at its seed commit/,
  },
  {
    name: 'red: an excluded file that no longer trips its plugin',
    listOnMain: true,
    plant: (r) => write(r, TABLE_FILE, 'export const A = () => <div />;\n'),
    expect: /__ctl_table\.tsx no longer trips no-raw-table\.grit/,
  },
  {
    name: 'red: a file tripping only ANOTHER plugin is still dead for its own',
    listOnMain: true,
    plant: (r) =>
      write(r, TABLE_FILE, 'export const A = () => <button type="button">a</button>;\n'),
    expect: /__ctl_table\.tsx no longer trips no-raw-table\.grit/,
  },
];

export function runControls(): number {
  let failed = 0;
  for (const c of CONTROLS) {
    const root = makeRepo(c.listOnMain);
    try {
      c.plant?.(root);
      const r = runCheck(root);
      const text = r.problems.join('\n');
      let ok: boolean;
      let why = '';
      if (c.expect) {
        ok = c.expect.test(text);
        why = ok ? '' : `expected ${c.expect} in:\n${text || '(no problems)'}`;
      } else {
        ok =
          r.problems.length === 0 &&
          (c.shape?.test(r.shape) ?? true) &&
          /2 still firing/.test(r.shape);
        why = ok ? '' : `expected green with ${c.shape} and 2 firing, got:\n${text}\n${r.shape}`;
      }
      console.log(
        `  ${ok ? 'PASS' : 'FAIL'} control ${c.name}${why ? `\n    ${why.replace(/\n/g, '\n    ')}` : ''}`
      );
      if (!ok) failed++;
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
  if (failed > 0) {
    console.error(`x settings-ui lint exclusions controls: ${failed} of ${CONTROLS.length} failed`);
    return 1;
  }
  console.log(`settings-ui lint exclusions controls: ${CONTROLS.length} passed`);
  return 0;
}

exitWithMainIfEntryPoint(import.meta.filename, () => runControls());
