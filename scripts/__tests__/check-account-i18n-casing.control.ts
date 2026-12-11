#!/usr/bin/env tsx
/**
 * Control harness for scripts/gates/check-account-i18n-casing.ts (PLAN-settings-ui-gates.md SU8c).
 *
 * The gate is driven through its REAL invocation on a mirror of the account portal's English
 * locales and must go red on each planted defect, naming the namespace, the key, the rule and the
 * token:
 *   a "Change Password" section heading (the string settings.json carries today, under a new key,
 *   so the baseline cannot cover it), a "licence" in a hint, and a rendered `allowGrandRepos` in a
 *   description; and a stale baseline entry (a copy of the baseline holding an id no finding
 *   matches).
 *
 * A CONTROL OF THE CONTROL comes first: the gate must PASS on the unplanted mirror, so a mirror
 * that is merely broken cannot make every plant "fire" and prove nothing.
 *
 * The plants go into a mirror under the OS temp dir, never into the real tree; the gate reads
 * private/account through the shared SUBMODULE_PRESENCE_ROOT seam.
 *
 * Run: npx tsx scripts/__tests__/check-account-i18n-casing.control.ts
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const EN = 'private/account/web/src/i18n/locales/en';
const GATE = 'scripts/gates/check-account-i18n-casing.ts';
const BASELINE = path.join(REPO_ROOT, '.ci/config/account-i18n-casing.json');

interface Run {
  rc: number | null;
  out: string;
}

function gate(env: Record<string, string>): Run {
  const r = spawnSync('npx', ['tsx', GATE], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env, FORCE_COLOR: '0' },
    timeout: 300_000,
  });
  return {
    rc: r.status,
    out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}`,
  };
}

let failures = 0;
let passed = 0;
function check(name: string, ok: boolean, r: Run): void {
  if (ok) {
    passed++;
    console.log(`  ${GREEN}PASS${NC}  ${name}`);
    return;
  }
  failures++;
  console.error(`  ${RED}FAIL${NC}  ${name} (rc=${r.rc})`);
  console.error(
    r.out
      .split('\n')
      .slice(-25)
      .map((l) => `        ${l}`)
      .join('\n')
  );
}

/** The plants, each a key added to settings.json in the mirror, with its pinned diagnostic. */
export const PLANTS: { name: string; key: string; value: string; diagnostic: string }[] = [
  {
    name: 'a planted "Change Password" heading',
    key: 'zzzProbeChangePasswordSection',
    value: 'Change Password',
    diagnostic:
      'locales/en/settings.json zzzProbeChangePasswordSection: [title-case] "Change Password": sentence case',
  },
  {
    name: 'a planted "licence"',
    key: 'zzzProbeLicenceHint',
    value: 'Your licence renews every month.',
    diagnostic:
      'locales/en/settings.json zzzProbeLicenceHint: [british] "licence": American spelling',
  },
  {
    name: 'a rendered allowGrandRepos',
    key: 'zzzProbePolicyDescription',
    value: 'Turn on allowGrandRepos to fork grand repositories.',
    diagnostic:
      'locales/en/settings.json zzzProbePolicyDescription: [identifier] "allowGrandRepos": name the setting in words',
  },
];

function main(): void {
  const enDir = path.join(REPO_ROOT, EN);
  if (!fs.existsSync(path.join(enDir, 'settings.json'))) {
    console.error(
      `${RED}✗${NC} ${enDir} is missing: the account submodule is not checked out, so the gate cannot be controlled. Run \`git submodule update --init private/account\`.`
    );
    process.exit(1);
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-casing-mirror-'));
  try {
    const mirror = path.join(root, EN);
    fs.mkdirSync(mirror, { recursive: true });
    fs.cpSync(enDir, mirror, { recursive: true });
    const seam = { SUBMODULE_PRESENCE_ROOT: root, CI: 'true' };
    const settings = path.join(mirror, 'settings.json');
    const original = fs.readFileSync(settings, 'utf8');

    console.log('control of the control: the gate passes on the unplanted mirror');
    const clean = gate(seam);
    check('the gate passes on the clean mirror', clean.rc === 0, clean);

    console.log('plants');
    for (const p of PLANTS) {
      const tree = JSON.parse(original) as Record<string, unknown>;
      tree[p.key] = p.value;
      fs.writeFileSync(settings, `${JSON.stringify(tree, null, 2)}\n`);
      const r = gate(seam);
      check(
        `${p.name} fails the gate with its pinned diagnostic`,
        r.rc === 1 && r.out.includes(p.diagnostic),
        r
      );
      fs.writeFileSync(settings, original);
    }

    const stale = path.join(root, 'stale-baseline.json');
    const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as { findings: string[] };
    fs.writeFileSync(
      stale,
      JSON.stringify({ findings: [...base.findings, 'settings:zzzNowhere:british:licence'] })
    );
    const s = gate({ ...seam, ACCOUNT_I18N_CASING_BASELINE: stale });
    check(
      'a baseline entry no finding matches fails as stale',
      s.rc === 1 && s.out.includes('STALE baseline entry settings:zzzNowhere:british:licence'),
      s
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(
      `${RED}✗${NC} ${failures} copy-casing control(s) failed: the gate cannot be trusted to catch Title Case, a British spelling or a rendered identifier.`
    );
    process.exit(1);
  }
  console.log(
    `${GREEN}✓${NC} ${passed} copy-casing controls passed: each plant fails with its pinned diagnostic and the clean mirror passes.`
  );
}

main();
