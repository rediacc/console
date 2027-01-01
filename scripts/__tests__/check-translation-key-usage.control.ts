#!/usr/bin/env node

/**
 * Control harness for check-translation-key-usage.ts's namespace discovery.
 *
 * WHY THIS EXISTS. The gate resolved `t(`${...}.suffix`)` prefixes from a
 * hard-coded pair of variable names, `ns` and `PAGE_KEY`. A component using
 * `const NS = 'pages.partners.form'` was therefore invisible to it, and a key
 * that existed in NO locale shipped to production while the gate reported
 * success. The fix derives names from the source instead.
 *
 * A fix like that regresses silently: someone "simplifies" the regex back to a
 * list and every gate stays green, because the tree happens to contain no
 * unusual name that day. So this asserts the BEHAVIOUR, both directions:
 * unusual names must be discovered, and non-namespace constants must not be.
 *
 * Run: npx tsx scripts/__tests__/check-translation-key-usage.control.ts
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globSync } from 'glob';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(__dirname, '../..');
const WWW_SRC = path.join(REPO, 'packages/www/src');
const GATE = path.join(REPO, 'scripts/gates/check-translation-key-usage.ts');
const EN = path.join(WWW_SRC, 'i18n/translations/en.json');

interface Case {
  name: string;
  /** Probe file name inside the mirror's components/. Default: __control_probe__.tsx. */
  file?: string;
  source: string;
  /** true when the gate must REPORT the planted bad key */
  shouldDetect: boolean;
  /** What the report would contain if the gate flagged this source. Default: BAD. */
  marker?: string;
}

const BAD = 'thisKeyDoesNotExistAnywhere';
/** A key only the mirror's portal catalog (aiTimeline) holds, never the site's en.json. */
const PORTAL_KEY = 'controlPortalOnlyKey';

const CASES: Case[] = [
  {
    name: 'lowercase `ns` (the original supported spelling)',
    source:
      "const ns = 'pages.partners.form';\nexport const C = () => <p>{t(`${ns}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'uppercase `NS` (the spelling that was invisible)',
    source:
      "const NS = 'pages.partners.form';\nexport const C = () => <p>{t(`${NS}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'arbitrary `FORM_NS`',
    source:
      "const FORM_NS = 'pages.partners.form';\nexport const C = () => <p>{t(`${FORM_NS}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'arbitrary `sectionKey`',
    source:
      "const sectionKey = 'pages.partners.form';\nexport const C = () => <p>{t(`${sectionKey}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'PAGE_KEY (the other originally supported spelling)',
    source:
      "const PAGE_KEY = 'pages.partners.form';\nexport const C = () => <p>{t(`${PAGE_KEY}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'undotted constant must NOT be treated as a namespace',
    source:
      "const LABEL = 'Partners';\nexport const C = () => <p>{t(`${LABEL}." + BAD + '`)}</p>;\n',
    shouldDetect: false,
  },
  {
    // This was `shouldDetect: false` ("dynamic suffix stays unresolvable") until 2026-11-17, when the gate learned to check a dynamic key as a wildcard. Its fixed tail matches no en.json path, so it is now a finding.
    name: 'dynamic suffix under a namespace whose fixed tail matches nothing is detected',
    source:
      "const NS = 'pages.partners.form';\nexport const C = ({ i }: { i: string }) => <p>{t(`${NS}.${i}." +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'literal-prefix dynamic key whose fixed tail matches nothing is detected',
    source:
      'export const C = ({ id }: { id: string }) => <p>{t(`pages.pricing.plans.${id}.' +
      BAD +
      '`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'literal-prefix dynamic key with a glued segment is detected',
    source: 'export const C = ({ c }: { c: string }) => <p>{t(`' + BAD + '_${c}`)}</p>;\n',
    shouldDetect: true,
  },
  {
    name: 'SILENT: a dynamic key whose wildcard matches real paths (the pricing card) is clean',
    source:
      'export const C = ({ id }: { id: string }) => <p>{t(`pages.pricing.plans.${id}.name`)}</p>;\n',
    shouldDetect: false,
    marker: 'pages.pricing.plans.*.name',
  },
  {
    // A wildcard matching only a BRANCH passed the gate while the strict translator threw on the object (review 885c6c5d.2).
    name: 'a dynamic key whose wildcard reaches only a branch object is detected',
    source:
      'export const C = ({ id }: { id: string }) => <p>{t(`pages.pricing.plans.${id}`)}</p>;\n',
    shouldDetect: true,
    marker: 'pages.pricing.plans.*',
  },
  {
    // The chat islands read portal strings: useTranslation('aiTimeline'), then t('commandRunning'). The mirror's account root declares UI_NAMESPACES = ['aiTimeline'] with that one key.
    name: 'SILENT: a portal key under a UI namespace the file opens is resolved from the portal catalog',
    source:
      "import { useTranslation } from 'react-i18next';\nexport const C = () => { const { t } = useTranslation('aiTimeline'); return <p>{t('" +
      PORTAL_KEY +
      "')}</p>; };\n",
    shouldDetect: false,
    marker: PORTAL_KEY,
  },
  {
    name: 'a key missing from the portal namespace the file opens is detected',
    source:
      "import { useTranslation } from 'react-i18next';\nexport const C = () => { const { t } = useTranslation('aiTimeline'); return <p>{t('" +
      BAD +
      "')}</p>; };\n",
    shouldDetect: true,
  },
  {
    name: 'a portal key in a file that opens NO portal namespace is detected',
    source: "export const C = () => <p>{t('" + PORTAL_KEY + "')}</p>;\n",
    shouldDetect: true,
    marker: PORTAL_KEY,
  },
  {
    name: 'a portal key under a namespace that is not in UI_NAMESPACES is detected',
    source:
      "import { useTranslation } from 'react-i18next';\nexport const C = () => { const { t } = useTranslation('aiCredits'); return <p>{t('" +
      PORTAL_KEY +
      "')}</p>; };\n",
    shouldDetect: true,
    marker: PORTAL_KEY,
  },
  {
    name: 'a plain .ts helper is scanned, not only .astro/.tsx',
    file: '__control_probe__.ts',
    source: "export const k = (t: (k: string) => string) => t('pages." + BAD + "');\n",
    shouldDetect: true,
  },
];

/**
 * Every namespace variable name the www tree ACTUALLY uses today, read from
 * source rather than listed here.
 *
 * This is the anti-enumeration guard, and the distinction is the whole point.
 * A written-down list of "valid namespace patterns" is exactly the bug this
 * gate had: it accepted `ns` and `PAGE_KEY`, and the tree used five names -
 * `NS`, `ctaNamespace` and `metaPath` were all invisible, not just the one
 * that happened to surface a missing key. Any list, however carefully
 * enumerated and however well tested against itself, goes stale the first time
 * someone picks a sixth name, and it goes stale SILENTLY because a
 * list-checks-its-own-list assertion passes regardless of what the code does.
 *
 * So this derives the set and asserts the gate resolves each member. A
 * regression to any fixed list fails here the moment real code steps outside
 * it, with no maintenance and no enumeration to keep current.
 */
function namespaceVarsInUse(): string[] {
  const files = globSync('**/*.{astro,tsx}', { cwd: WWW_SRC, absolute: true });
  const names = new Set<string>();
  const re = /\bt[ao]?\(\s*`\$\{([A-Za-z_$][\w$]*)\}\./g;
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) names.add(m[1]);
  }
  return [...names].sort((a, b) => Number(a > b) - Number(a < b));
}

/** Run the gate against the MIRROR through its KEY_USAGE_WWW_SRC seam. */
function gateReports(bad: string, mirror: string): boolean {
  try {
    const out = execFileSync('npx', ['tsx', GATE], {
      cwd: REPO,
      encoding: 'utf8',
      env: {
        ...process.env,
        KEY_USAGE_WWW_SRC: mirror,
        KEY_USAGE_UI_ROOT: path.join(mirror, 'account'),
        REDIACC_KEY_USAGE_PROBE: '1',
      },
    });
    return out.includes(bad);
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    return `${e.stdout ?? ''}${e.stderr ?? ''}`.includes(bad);
  }
}

function main(): void {
  // The control must be able to fail. If the gate cannot even see a planted
  // key under the ORIGINAL supported spelling, the harness is measuring
  // nothing and a green run would be meaningless.
  if (!fs.existsSync(EN)) {
    console.error('VACUOUS: en.json not found, nothing can be checked');
    process.exit(1);
  }

  // The probe goes into a MIRROR of the www source, never the real tree. It used to be
  // written into packages/www/src/components and unlinked in a `finally`, because the gate
  // scanned a hard-coded WWW_SRC and a probe anywhere else was invisible to it; a SIGKILL
  // mid-run left __control_probe__.tsx in real source, and every concurrent reader of that
  // tree saw it (check:ci-gate-tree-writes V4). The gate now takes KEY_USAGE_WWW_SRC, so
  // the mirror holds exactly what it reads: the real en.json, copied, and the probe. The
  // probe is the only .tsx in the mirror, so each case measures that source and nothing else.
  const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'key-usage-mirror-'));
  let failures = 0;
  try {
    failures = runCases(mirror);
  } finally {
    fs.rmSync(mirror, { recursive: true, force: true });
  }
  report(failures);
}

function runCases(mirror: string): number {
  fs.mkdirSync(path.join(mirror, 'i18n', 'translations'), { recursive: true });
  fs.copyFileSync(EN, path.join(mirror, 'i18n', 'translations', 'en.json'));
  // The portal side of the mirror: a UI package declaring one namespace, and its English catalog. aiCredits has a catalog too, holding the same key, but is not declared, so it must not resolve.
  const account = path.join(mirror, 'account');
  fs.mkdirSync(path.join(account, 'ui', 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(account, 'ui', 'src', 'i18n.tsx'),
    "export const UI_NAMESPACES = ['aiTimeline'] as const;\n"
  );
  const uiEn = path.join(account, 'web', 'src', 'i18n', 'locales', 'en');
  fs.mkdirSync(uiEn, { recursive: true });
  for (const ns of ['aiTimeline', 'aiCredits']) {
    fs.writeFileSync(path.join(uiEn, `${ns}.json`), JSON.stringify({ [PORTAL_KEY]: 'Running' }));
  }
  const probeDir = path.join(mirror, 'components');
  fs.mkdirSync(probeDir, { recursive: true });
  const probe = path.join(probeDir, '__control_probe__.tsx');
  let failures = 0;

  for (const c of CASES) {
    const target = path.join(probeDir, c.file ?? '__control_probe__.tsx');
    fs.writeFileSync(target, c.source, 'utf8');
    const detected = gateReports(c.marker ?? BAD, mirror);
    if (target !== probe) fs.rmSync(target);
    const ok = detected === c.shouldDetect;
    failures += ok ? 0 : 1;
    console.log(
      `${ok ? '  ok  ' : '  FAIL'} ${c.name} — want ${c.shouldDetect ? 'detected' : 'ignored'}, got ${
        detected ? 'detected' : 'ignored'
      }`
    );
  }

  // ── the anti-enumeration guard, derived from the tree, not from a list ──
  const inUse = namespaceVarsInUse();
  if (inUse.length < 2) {
    console.error(
      `VACUOUS: found only ${inUse.length} namespace variable(s) in www source.\n` +
        '  Expected several. Either the scan broke or the convention changed;\n' +
        '  either way this guard would pass while checking nothing.'
    );
    process.exit(1);
  }
  const unresolved: string[] = [];
  for (const name of inUse) {
    fs.writeFileSync(
      probe,
      `const ${name} = 'pages.partners.form';\nexport const C = () => <p>{t(\`\${${name}}.${BAD}\`)}</p>;\n`,
      'utf8'
    );
    if (!gateReports(BAD, mirror)) unresolved.push(name);
  }
  if (unresolved.length > 0) {
    failures += unresolved.length;
    console.log(`  FAIL in-use namespace names the gate cannot resolve: ${unresolved.join(', ')}`);
  } else {
    console.log(`  ok   all ${inUse.length} in-use namespace names resolve: ${inUse.join(', ')}`);
  }
  return failures;
}

function report(failures: number): void {
  if (failures > 0) {
    console.error(
      `\n✗ ${failures} control case(s) failed. Namespace discovery has regressed —\n` +
        '  most likely back to a hard-coded list of variable names, which is exactly\n' +
        '  how a key missing from every locale shipped to production once already.'
    );
    process.exit(1);
  }
  console.log(
    `\n✓ namespace discovery and dynamic-key wildcards handle ${CASES.length} shapes, both directions`
  );
}

main();
