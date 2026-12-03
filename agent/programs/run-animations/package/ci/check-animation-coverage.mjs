#!/usr/bin/env node
// Run-animation coverage check (reference implementation, Node 18+, no dependencies).
//
// What it does:
//   1. Loads the real command registry (adapt loadRegistry() to your codebase).
//   2. Loads every spec in specs/commands/*.json and validates it.
//   3. Reports commands with no spec, specs with no command, and status counts.
//   4. Enforces a ratchet: the baseline (ci/coverage-baseline.json) lists the known gaps.
//      - A gap that is NOT in the baseline fails CI (new command without a spec, or a regression).
//      - A baseline entry that is no longer a gap fails CI too, so the baseline only ever shrinks.
//        Fix it with --update-baseline and commit the smaller file.
//
// Usage:
//   node ci/check-animation-coverage.mjs [--registry registry.json | --registry-cmd "<cmd>" | --registry-tsv data/command-inventory.tsv]
//                                        [--specs specs/commands] [--baseline ci/coverage-baseline.json]
//                                        [--target implemented|verified] [--report report.md] [--update-baseline]
//
// --target sets which status counts as "done" for the ratchet (default: implemented).

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(name);

const specsDir = opt('--specs', 'specs/commands');
const baselinePath = opt('--baseline', 'ci/coverage-baseline.json');
const target = opt('--target', 'implemented');
const reportPath = opt('--report', null);

const STATUS_RANK = { predicted: 0, verified: 1, implemented: 2, excluded: 3 };
const FAMILIES = ['cow-clone', 'transfer', 'history', 'lifecycle', 'traffic', 'storage', 'backup-vault', 'machine-lifecycle', 'health-check', 'access', 'destructive', 'inspect'];

// ---------- 1. registry (ADAPT THIS) ----------
function loadRegistry() {
  // Option A: a JSON file with an array of command strings, e.g. ["repo fork", "repo push", ...]
  const file = opt('--registry', null);
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  // Option B: a command that prints that JSON array (e.g. a script that walks the CLI's command tree).
  const cmd = opt('--registry-cmd', null);
  if (cmd) return JSON.parse(execSync(cmd, { encoding: 'utf8' }));
  // Option C (demo only): the outside-in inventory shipped with this package.
  const tsv = opt('--registry-tsv', null);
  if (tsv) return fs.readFileSync(tsv, 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t')[0]);
  throw new Error('No registry given. Use --registry, --registry-cmd or --registry-tsv (demo).');
}

// ---------- 2. specs ----------
function validate(spec, file) {
  const errs = [];
  const req = (k) => { if (spec[k] === undefined) errs.push(`missing "${k}"`); };
  ['command', 'status', 'family', 'priority', 'destructive'].forEach(req);
  if (spec.status && !(spec.status in STATUS_RANK)) errs.push(`bad status "${spec.status}"`);
  if (spec.family && !FAMILIES.includes(spec.family)) errs.push(`bad family "${spec.family}"`);
  if (spec.priority && !['P1', 'P2', 'P3'].includes(spec.priority)) errs.push(`bad priority "${spec.priority}"`);
  const rank = STATUS_RANK[spec.status] ?? 0;
  if (spec.status === 'excluded' && !spec.reason) errs.push('excluded needs "reason"');
  if (spec.status !== 'excluded' && rank >= STATUS_RANK.verified) {
    if (!Array.isArray(spec.steps) || spec.steps.length < 1) errs.push('verified+ needs at least one step');
    if (spec.steps?.length > 6) errs.push('more than 6 steps; group internal steps');
    (spec.steps || []).forEach((s, i) => { if (!s.internal?.length) errs.push(`step ${i + 1} (${s.id}) maps to no internal step`); });
    if (!spec.endStates?.succeeded) errs.push('verified+ needs endStates.succeeded');
    if (!spec.endStates || !('failed' in spec.endStates)) errs.push('verified+ needs endStates.failed (or null with a note)');
    if (!spec.source?.files?.length) errs.push('verified+ needs source.files (the code it was checked against)');
  }
  if (spec.status === 'implemented') {
    if (!spec.tests?.fixtures?.length) errs.push('implemented needs tests.fixtures');
    if (!spec.tests?.snapshots?.length) errs.push('implemented needs tests.snapshots');
  }
  const expected = spec.command ? spec.command.replace(/ /g, '.') + '.json' : null;
  if (expected && path.basename(file) !== expected) errs.push(`file should be named ${expected}`);
  return errs;
}

const registry = [...new Set(loadRegistry().map((c) => c.trim()).filter(Boolean))].sort();
const specs = new Map();
const invalid = [];
for (const f of fs.readdirSync(specsDir).filter((f) => f.endsWith('.json')).sort()) {
  const p = path.join(specsDir, f);
  let spec;
  try { spec = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { invalid.push([f, [`invalid JSON: ${e.message}`]]); continue; }
  const errs = validate(spec, p);
  if (errs.length) invalid.push([f, errs]);
  specs.set(spec.command, spec);
  for (const a of spec.aliases || []) specs.set(a, spec);
}

// ---------- 3. coverage ----------
const missingSpec = registry.filter((c) => !specs.has(c));
const orphanSpecs = [...new Set([...specs.values()].map((s) => s.command))].filter((c) => !registry.includes(c) && !(specs.get(c).aliases || []).some((a) => registry.includes(a)));
const isDone = (s) => s.status === 'excluded' || STATUS_RANK[s.status] >= STATUS_RANK[target];
const notDone = registry.filter((c) => specs.has(c) && !isDone(specs.get(c)));
const counts = {};
registry.forEach((c) => { const st = specs.get(c)?.status || 'no spec'; counts[st] = (counts[st] || 0) + 1; });

// ---------- 4. ratchet ----------
const current = { target, missingSpec, notDone };
if (flag('--update-baseline')) {
  fs.writeFileSync(baselinePath, JSON.stringify(current, null, 2) + '\n');
  console.log(`Baseline written: ${missingSpec.length} missing specs, ${notDone.length} not ${target}.`);
  process.exit(0);
}
const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : { missingSpec: [], notDone: [] };
const newGaps = [...missingSpec.filter((c) => !baseline.missingSpec.includes(c)).map((c) => `${c} (no spec)`), ...notDone.filter((c) => !baseline.notDone.includes(c) && !baseline.missingSpec.includes(c)).map((c) => `${c} (not ${target})`)];
const stale = [...baseline.missingSpec.filter((c) => !missingSpec.includes(c)), ...baseline.notDone.filter((c) => !notDone.includes(c))];

// ---------- report ----------
const done = registry.length - missingSpec.length - notDone.length;
const pct = registry.length ? Math.round((done / registry.length) * 100) : 0;
const lines = [];
lines.push(`## Run-animation coverage: ${done}/${registry.length} commands ${target} (${pct}%)`, '');
lines.push('| Status | Commands |', '|---|---|');
Object.entries(counts).sort().forEach(([k, v]) => lines.push(`| ${k} | ${v} |`));
const byPriority = (list) => ['P1', 'P2', 'P3', '?'].map((p) => [p, list.filter((c) => (specs.get(c)?.priority || '?') === p)]).filter(([, l]) => l.length);
if (notDone.length) { lines.push('', `### Not ${target} yet`); byPriority(notDone).forEach(([p, l]) => lines.push(`- **${p}** (${l.length}): ${l.join(', ')}`)); }
if (missingSpec.length) lines.push('', `### No spec (${missingSpec.length})`, missingSpec.map((c) => `- ${c}`).join('\n'));
if (orphanSpecs.length) lines.push('', `### Specs for unknown commands (${orphanSpecs.length}); renamed? add "aliases" or rename`, orphanSpecs.map((c) => `- ${c}`).join('\n'));
if (invalid.length) lines.push('', `### Invalid specs (${invalid.length})`, ...invalid.map(([f, e]) => `- ${f}: ${e.join('; ')}`));
const gaps = specs.size ? [...new Set([...specs.values()])].filter((s) => s.backendGaps?.length && registry.includes(s.command)) : [];
if (gaps.length) lines.push('', `### Backend gaps (${gaps.length} commands)`, ...gaps.map((s) => `- ${s.command}: ${s.backendGaps.join('; ')}`));
if (newGaps.length) lines.push('', '### ❌ New gaps not in the baseline', newGaps.map((c) => `- ${c}`).join('\n'));
if (stale.length) lines.push('', '### ❌ Baseline is out of date (these are done now; run with --update-baseline and commit)', stale.map((c) => `- ${c}`).join('\n'));
const report = lines.join('\n') + '\n';
if (reportPath) fs.writeFileSync(reportPath, report);
console.log(report);

const failed = invalid.length || orphanSpecs.length || newGaps.length || stale.length;
process.exit(failed ? 1 : 0);
