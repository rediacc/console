#!/usr/bin/env tsx
/**
 * Control harness for the five settings-UI Biome plugins (PLAN-settings-ui-gates.md SU8b):
 * biome-plugins/no-raw-table.grit, no-raw-select.grit, no-raw-checkbox.grit, no-raw-button.grit
 * and no-inline-style-prop.grit.
 *
 * One planted raw element per plugin, each in its own file at a real repo-relative path under
 * private/account/web/src/pages/, must make `biome lint` go red naming that plugin's message.
 * Two controls of the control keep a broken mirror from proving nothing: the same elements in
 * components/ui/** (the shared components) and a clean page must stay silent.
 *
 * The plants go into a git-initialised mirror under the OS temp dir with the verbatim
 * biome.json and plugins, never into the real tree.
 *
 * Run: npx tsx scripts/__tests__/check-settings-ui-plugins.control.ts
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const PLANTS: { plugin: string; code: string; message: string }[] = [
  { plugin: 'no-raw-table', code: '<table />', message: 'Raw <table>' },
  { plugin: 'no-raw-select', code: '<select />', message: 'Raw <select>' },
  { plugin: 'no-raw-checkbox', code: '<input type="checkbox" />', message: 'Raw checkbox' },
  { plugin: 'no-raw-button', code: '<button />', message: 'Raw <button>' },
  {
    plugin: 'no-inline-style-prop',
    code: '<div style={{ color: "red" }} />',
    message: 'Inline styles are not allowed',
  },
];
const page = (name: string, code: string) => `export const ${name} = () => ${code};\n`;
const PAGES = 'private/account/web/src/pages';
const UI = 'private/account/web/src/components/ui';

const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-ui-plugins-'));
const failures: string[] = [];
try {
  fs.copyFileSync(path.join(REPO_ROOT, 'biome.json'), path.join(mirror, 'biome.json'));
  spawnSync('git', ['init', '-q'], { cwd: mirror });
  fs.mkdirSync(path.join(mirror, 'biome-plugins'), { recursive: true });
  // biome.json names every plugin, and a missing file aborts the run, so the whole directory is copied.
  const plugins = fs.readdirSync(path.join(REPO_ROOT, 'biome-plugins'));
  // Every planted plugin must be in the copy, or its plant cannot fire and the control proves nothing.
  const MIN_PLUGINS = PLANTS.length;
  if (plugins.filter((f) => f.endsWith('.grit')).length < MIN_PLUGINS)
    throw new Error(`VACUOUS: fewer than ${MIN_PLUGINS} .grit plugins under biome-plugins/`);
  for (const f of plugins) {
    fs.copyFileSync(
      path.join(REPO_ROOT, 'biome-plugins', f),
      path.join(mirror, 'biome-plugins', f)
    );
  }
  const plant = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(mirror, rel)), { recursive: true });
    fs.writeFileSync(path.join(mirror, rel), body);
  };
  PLANTS.forEach((p, i) => {
    plant(`${PAGES}/__plant_${p.plugin}.tsx`, page(`Plant${i}`, p.code));
    plant(`${UI}/__plant_${p.plugin}.tsx`, page(`Ui${i}`, p.code));
  });
  plant(`${PAGES}/__clean.tsx`, page('Clean', '<div className="p-4" />'));
  const r = spawnSync(
    path.join(REPO_ROOT, 'node_modules/.bin/biome'),
    ['lint', '.', '--reporter=json', '--max-diagnostics=none'],
    { cwd: mirror, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  const diags: { category?: string; message?: string; location?: { path?: string } }[] =
    JSON.parse(r.stdout || '{"diagnostics":[]}').diagnostics ?? [];
  const hits = (file: string) =>
    diags.filter((d) => d.category === 'plugin' && d.location?.path === file);
  if (diags.length === 0) failures.push('biome produced no diagnostics at all (mirror is broken)');
  for (const p of PLANTS) {
    const h = hits(`${PAGES}/__plant_${p.plugin}.tsx`);
    if (!h.some((d) => (d.message ?? '').includes(p.message)))
      failures.push(`${p.plugin} did not go red on its planted element (${p.code})`);
    if (hits(`${UI}/__plant_${p.plugin}.tsx`).length > 0)
      failures.push(
        `${p.plugin} fired inside components/ui/** (the shared components must stay silent)`
      );
  }
  if (hits(`${PAGES}/__clean.tsx`).length > 0)
    failures.push('a clean page drew a plugin diagnostic (mirror is broken)');
} finally {
  fs.rmSync(mirror, { recursive: true, force: true });
}

if (failures.length > 0) {
  for (const f of failures) console.error(`${RED}FAIL${NC} ${f}`);
  process.exit(1);
}
// One PASS line per control, the report line check:ci-standalone-selftests counts.
for (const p of PLANTS) {
  console.log(
    `  ${GREEN}PASS${NC}  ${p.plugin} goes red on a planted element and stays silent in components/ui`
  );
}
console.log(`  ${GREEN}PASS${NC}  a clean page draws no plugin diagnostic`);
