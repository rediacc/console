#!/usr/bin/env tsx
/**
 * Control harness for scripts/gates/check-account-style-tokens.ts (PLAN-settings-ui-gates.md SU8a).
 *
 * The gate is driven through its REAL invocation on a mirror of private/account/web/src and must
 * go red on each planted defect, naming the probe file, the rule and the token:
 *   `p-[13px]`, `text-[#ff0000]` and `<Card className="mb-6">`, each in its own probe file;
 *   and a stale baseline entry (a copy of the baseline holding an id no finding matches).
 * The seam itself must refuse to loosen: a copy of the baseline admitting a planted finding fails,
 * and `--write-baseline` through the seam is refused.
 *
 * A CONTROL OF THE CONTROL comes first: the gate must PASS on the unplanted mirror, so a mirror
 * that is merely broken cannot make every plant "fire" and prove nothing.
 *
 * The plants go into a mirror under the OS temp dir, never into the real tree; the gate reads
 * private/account through the shared SUBMODULE_PRESENCE_ROOT seam.
 *
 * Run: npx tsx scripts/__tests__/check-account-style-tokens.control.ts
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { REPO_ROOT } from '../lib/repo-root.js';

const WEB_SRC = path.join(REPO_ROOT, 'private/account/web/src');
const GATE = 'scripts/gates/check-account-style-tokens.ts';
const BASELINE = path.join(REPO_ROOT, '.ci/config/account-style-tokens.json');

interface Run {
  rc: number | null;
  out: string;
}

function gate(env: Record<string, string>, args: string[] = []): Run {
  const r = spawnSync('npx', ['tsx', GATE, ...args], {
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

/** The plants, each with the diagnostic the gate must print for it (pinned). */
export const PLANTS: {
  name: string;
  file: string;
  body: string;
  diagnostic: string;
}[] = [
  {
    name: 'a planted p-[13px]',
    file: 'pages/__style_probe_arbitrary__.tsx',
    body: 'export const P = () => <div className="p-[13px]" />;\n',
    diagnostic:
      'web/src/pages/__style_probe_arbitrary__.tsx:1: [arbitrary] p-[13px]: use a Tailwind scale step',
  },
  {
    name: 'a planted text-[#ff0000]',
    file: 'pages/__style_probe_color__.tsx',
    body: 'export const P = () => <p className="text-[#ff0000]">x</p>;\n',
    diagnostic:
      'web/src/pages/__style_probe_color__.tsx:1: [arbitrary] text-[#ff0000]: use a Tailwind scale step',
  },
  {
    name: 'a planted <Card className="mb-6">',
    file: 'pages/__style_probe_card__.tsx',
    body: 'import { Card } from \'@/components/ui/card\';\n\nexport const P = () => <Card className="mb-6">x</Card>;\n',
    diagnostic:
      'web/src/pages/__style_probe_card__.tsx:3: [card-margin] <Card mb-6>: drop the margin and space the cards with the parent gap',
  },
];

function main(): void {
  if (!fs.existsSync(path.join(WEB_SRC, 'styles/app.css'))) {
    console.error(
      `${RED}✗${NC} ${WEB_SRC} is missing: the account submodule is not checked out, so the gate cannot be controlled. Run \`git submodule update --init private/account\`.`
    );
    process.exit(1);
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'style-tokens-mirror-'));
  try {
    const mirror = path.join(root, 'private/account/web/src');
    fs.mkdirSync(mirror, { recursive: true });
    fs.cpSync(WEB_SRC, mirror, {
      recursive: true,
      filter: (src) => fs.statSync(src).isDirectory() || /\.(tsx?|css)$/.test(src),
    });
    const seam = { SUBMODULE_PRESENCE_ROOT: root, CI: 'true' };

    console.log('control of the control: the gate passes on the unplanted mirror');
    const clean = gate(seam);
    check('the gate passes on the clean mirror', clean.rc === 0, clean);

    console.log('plants');
    for (const p of PLANTS) {
      const at = path.join(mirror, p.file);
      fs.writeFileSync(at, p.body);
      const r = gate(seam);
      check(
        `${p.name} fails the gate with its pinned diagnostic`,
        r.rc === 1 && r.out.includes(p.diagnostic),
        r
      );
      fs.rmSync(at);
    }

    const stale = path.join(root, 'stale-baseline.json');
    const base = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as {
      findings: string[];
    };
    fs.writeFileSync(
      stale,
      JSON.stringify({
        findings: [...base.findings, 'pages/Nowhere.tsx:arbitrary:p-[1px]'],
      })
    );
    const s = gate({ ...seam, ACCOUNT_STYLE_TOKENS_BASELINE: stale });
    check(
      'a baseline entry no finding matches fails as stale',
      s.rc === 1 && s.out.includes('STALE baseline entry pages/Nowhere.tsx:arbitrary:p-[1px]'),
      s
    );

    // Finding fb3ff65b.1: the seam must not point the gate at a weaker baseline.
    const plant = PLANTS[0];
    const at = path.join(mirror, plant.file);
    fs.writeFileSync(at, plant.body);
    const padded = path.join(root, 'padded-baseline.json');
    fs.writeFileSync(
      padded,
      JSON.stringify({
        findings: [...base.findings, 'pages/__style_probe_arbitrary__.tsx:arbitrary:p-[13px]'],
      })
    );
    const loose = gate({ ...seam, ACCOUNT_STYLE_TOKENS_BASELINE: padded });
    check(
      'a seam baseline admitting a finding the committed baseline lacks is refused',
      loose.rc === 1 &&
        loose.out.includes('The seam may only be stricter than the committed baseline.'),
      loose
    );
    fs.rmSync(at);
    const write = gate({ ...seam, ACCOUNT_STYLE_TOKENS_BASELINE: padded }, ['--write-baseline']);
    check(
      '--write-baseline through the seam is refused and leaves the seam file as it was',
      write.rc === 1 &&
        write.out.includes('--write-baseline writes only .ci/config/account-style-tokens.json') &&
        fs.readFileSync(padded, 'utf8').includes('__style_probe_arbitrary__'),
      write
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(
      `${RED}✗${NC} ${failures} style-token control(s) failed: the gate cannot be trusted to catch an off-token style.`
    );
    process.exit(1);
  }
  console.log(
    `${GREEN}✓${NC} ${passed} style-token controls passed: each plant fails with its pinned diagnostic and the clean mirror passes.`
  );
}

main();
