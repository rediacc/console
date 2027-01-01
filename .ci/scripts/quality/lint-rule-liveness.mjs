#!/usr/bin/env node
/**
 * Lint-rule liveness, as a matrix derived from scripts/data/source-rules.ts.
 *
 * WHY A MATRIX AND NOT A LIST. The predecessor gate (see the docstring history
 * in check_lint_rule_liveness.py, which is still the entry point) proved three
 * i18n rules at one probe path and was silent about the other twenty-seven. A
 * hand-written probe list is exactly the artefact that misses a config block,
 * so the universe here is READ OUT OF THE RULE TABLE: every rule id
 * scripts/data/source-rules.ts enables for at least one path. The matrix key set must EQUAL
 * the enabled set, both directions, or the run fails. A new enabled rule with
 * no specimen is `unproven`; a specimen for a rule that stopped being enabled
 * is a `stale matrix entry`.
 *
 * WHY ONE PROCESS. A process per lint is how a gate gets switched off.
 * Everything below runs the rule modules through scripts/lib/rule-host.ts (the
 * oxc/momoa host that replaced ESLint) in a single process, where a lint of
 * one specimen costs milliseconds.
 *
 * WHY NOTHING IS WRITTEN INTO THE REPO. 29 of the 30 specimens go through
 * `HostLinter.lintText`, which takes a VIRTUAL filePath (it decides which table
 * entries apply) and never touches disk. Only the two cross-file locale rules need a
 * real directory, and that fixture is an OS temp dir removed in a `finally`.
 * It must NEVER be created inside a locales tree: the cross-file rules
 * enumerate languages by listing `localesDir`, so a probe directory planted
 * there becomes a fourteenth "language" for every i18n rule and for the
 * locale-set gates that derive from @rediacc/locales.
 *
 * DESIGN: agent/plans/PLAN-lint-rule-matrix-probe.md
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// .ci/scripts/quality/ -> repo root
const ROOT = path.resolve(HERE, '../../..');

// Several rules resolve paths against process.cwd() rather than against the linted file: require-path-option.js:24 (every i18n localesDir) and require-command-summary.js:59 (en/cli.json). A wrong cwd makes some of them throw and others silently no-op, i.e. look dead. Pin it.
process.chdir(ROOT);

// The plugin namespaces this gate ever covers: `custom`, `i18n`, `i18n-source`. No longer held in a variable -- the universe comes from `scripts/data/source-rules.ts`'s `RULE_IDS` now (see `sourceRulesUniverse()` below), and a `Set` that nothing read was itself an unreachable-code finding waiting to happen (`@typescript-eslint/no-unused-vars`, caught 2026-09-24).

// Floors. Today the config resolves 35 registered / 30 enabled. These leave room for a deliberate removal and none at all for the config resolving to nothing, which is the failure that would otherwise exit 0 while proving nothing -- indistinguishable from a healthy repo.
const MIN_REGISTERED = 30;
const MIN_ENABLED = 25;
// Directory representatives the .tsx/.jsx reachability sweep must find (§6.3).
const MIN_JSX_DIRS = 10;

// --------------------------------------------------------------------------- Registered but enabled nowhere, by an explicit and documented decision.
// The banner at eslint.config.js:104-137 records why (7245 findings on waking,
// plus a fixer that does not converge). This map must EQUAL registered-minus- enabled exactly, so a FUTURE rule that becomes registered-but-never-enabled -- dead wiring, the way custom/no-raw-api-calls was before it was deleted -- cannot slip in unremarked. ---------------------------------------------------------------------------
const KNOWN_OFF = {
  'i18n/sorted-keys':
    "off since 2026-08-06: 2172 findings on waking, and its 'fixable' fixer does not converge",
  'i18n/no-unused-keys':
    'off since 2026-08-06: 3773 findings, and it cannot see dynamically constructed keys',
  'i18n/key-naming-convention':
    'off since 2026-08-06: 1261 findings; the tree has never conformed to the convention',
  'i18n/no-empty-translations': 'off since 2026-08-06: 39 findings, part of the same wave',
  'i18n/translation-staleness':
    'off since 2026-08-06: same wave, needs the hash sidecars re-scoped',
};

// --------------------------------------------------------------------------- Enabled, alive as code, and unable to report on any file that exists. This is a DISTINCT failure from a dead rule and it is recorded rather than hidden: the gate stays green, the finding stays written down. --------------------------------------------------------------------------- EMPTY ON PURPOSE, and
// it should stay that way.
//
// `custom/require-testid` lived here until 2026-08-15: it was 'error' on the js/jsx/ts/tsx glob while every tree containing JSX switched it off, so it protected ZERO files. The operator's answer was to ENABLE it rather than keep documenting the exception. Measured before the change: packages/www reports 0 findings across its 28 .tsx/.jsx files, so that tree was switched
// on immediately and for free; private/account/** stays off pending a sweep of
// its 287 findings across 68 files, tracked as its own item.
//
// The gate caught the staleness itself the moment www was enabled -- it refused
// with STALE KNOWN_UNREACHABLE rather than letting a documented exception
// outlive the condition that justified it. Adding an entry here is declaring
// that a rule protects nothing; it needs a reason with the same evidence.
const KNOWN_UNREACHABLE = {};

/**
 * Minimum .tsx/.jsx directories a rule must still reach.
 *
 * WHY A FLOOR AND NOT JUST "REACHABLE". A rule can regress from protecting the
 * tree to protecting a corner WITHOUT becoming unreachable: switch it off for
 * one tree and the count falls but stays above zero, so the UNREACHABLE verdict
 * never fires and the rule reads as healthy. Measured 2026-08-15,
 * `custom/require-testid` reached 0 -> 3 (www enabled) -> 27 (account-web swept
 * and enabled, 292 attributes added). The floor sits below 27 on purpose: adding
 * or removing a component directory must not fail the gate, but switching a
 * whole tree back off must.
 */
const REACH_FLOOR = { 'custom/require-testid': 20 };

// --------------------------------------------------------------------------- Specimens that read a live value out of the tree.
//
// A stale specimen going silent reads EXACTLY like a dead rule, and that false accusation is the thing this gate exists to avoid. Each of these entries therefore carries a `precondition` that runs BEFORE the lint and, when it fails, produces its own message saying so in as many words. ---------------------------------------------------------------------------
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const EN_CLI = 'packages/cli/src/i18n/locales/en/cli.json';
/** The portal carries the translated texts the cross-language probes stand on. */
const PORTAL_LOCALES = 'private/account/web/src/i18n/locales';
const EN_COMMON = `${PORTAL_LOCALES}/en/common.json`;
const EN_COMMAND_TEXTS = `${PORTAL_LOCALES}/en/commandTexts.json`;
const EN_TRANSCRIPT =
  'packages/www/src/data/tutorial-transcripts/en/tutorial-storage-management.json';

/** Zero-positional leaves of command-tree.json, the same classification the two
 *  positional-syntax rules do (no-positional-cli-syntax-source.js:63-72). */
let leafCache = null;
const zeroPositionalLeaves = () => {
  if (leafCache) return leafCache;
  const tree = readJson('packages/cli/scripts/command-tree.json');
  const leaves = new Set();
  const freeform = new Set(['run']);
  const walk = (node, parts) => {
    if (parts.length > 0) {
      const commandPath = parts.join(' ');
      const isLeaf = (node.subcommands ?? []).length === 0;
      const takesPositional = (node.arguments ?? []).length > 0;
      if (isLeaf && !takesPositional && !freeform.has(commandPath)) leaves.add(commandPath);
    }
    for (const sub of node.subcommands ?? []) walk(sub, [...parts, sub.name]);
  };
  walk(tree, []);
  leafCache = leaves;
  return leaves;
};

const EN_ISSUANCES_LABEL = 'Monthly repo license issuances';
const EN_TRANSCRIPT_TEXT =
  'Fill the repository most of the way and check: the filesystem is getting tight.';

const preconditions = {
  commandSummaryTooLong: () => {
    const value = readJson(EN_CLI).commands?.cluster?.description;
    if (typeof value !== 'string') {
      return `${EN_CLI} no longer has commands.cluster.description`;
    }
    // require-command-summary.js:125 -> maxSummary = 100 (no options at eslint.config.js:605)
    if (value.length <= 100) {
      return `commands.cluster.description is now ${value.length} chars, at or under the 100-char summary limit, so nothing can be reported`;
    }
    return null;
  },
  configLoadedHasDuration: () => {
    const value = readJson(EN_CLI).timing?.step?.configLoaded;
    if (typeof value !== 'string') return `${EN_CLI} no longer has timing.step.configLoaded`;
    if (!value.includes('{{duration}}')) {
      return `timing.step.configLoaded is now ${JSON.stringify(value)} and no longer carries {{duration}}, so a call with no interpolation is not a mismatch`;
    }
    return null;
  },
  repoListIsZeroPositionalLeaf: () => {
    if (!zeroPositionalLeaves().has('repo list')) {
      return '"repo list" is no longer a zero-positional leaf in packages/cli/scripts/command-tree.json, so it is not on the derived denylist';
    }
    return null;
  },
  configCurrentIsZeroPositionalLeaf: () => {
    if (!zeroPositionalLeaves().has('config current')) {
      return '"config current" is no longer a zero-positional leaf in packages/cli/scripts/command-tree.json, so it is not on the derived denylist';
    }
    return null;
  },
  rotateSummaryNamesTheFlag: () => {
    const value = readJson(EN_COMMAND_TEXTS).commands?.config?.field?.rotate?.descriptionShort;
    if (typeof value !== 'string' || !value.includes('--current')) {
      return `${EN_COMMAND_TEXTS} commands.config.field.rotate.descriptionShort no longer names --current, and cli-flag-consistency compares the flags of a key that exists in the English source`;
    }
    return null;
  },
  issuancesLabelMatchesSpecimen: () => {
    const value = readJson(EN_COMMON).repoLicenseIssuancesLabel;
    if (value !== EN_ISSUANCES_LABEL) {
      return `${EN_COMMON} repoLicenseIssuancesLabel is now ${JSON.stringify(value)}; the specimen copies the OLD English text, so it is no longer byte-identical and no-untranslated-values has nothing to report`;
    }
    return null;
  },
  currentTeamHasTeam: () => {
    const value = readJson(EN_COMMON).currentTeamOption;
    if (typeof value !== 'string' || !value.includes('{{team}}')) {
      return `${EN_COMMON} currentTeamOption is now ${JSON.stringify(value)} and no longer carries {{team}}, so a translation without it loses nothing`;
    }
    return null;
  },
  transcriptTextMatchesSpecimen: () => {
    const value = readJson(EN_TRANSCRIPT).events?.[0]?.text;
    if (value !== EN_TRANSCRIPT_TEXT) {
      return `${EN_TRANSCRIPT} events[0].text is now ${JSON.stringify(value)}; the specimen copies the OLD English text, so it is no longer byte-identical`;
    }
    return null;
  },
};

// --------------------------------------------------------------------------- The matrix.
//
// `filePath` is a VIRTUAL path handed to lintText. It decides which config block applies, so it must sit exactly where the enabling glob matches -- and the gate re-checks that with calculateConfigForFile rather than trusting it, because `packages/www/src/i18n/translations/*.json` is a SINGLE star and a path one directory deeper resolves zero rules while looking like five dead
// ones.
//
// `mode`: in-config - real severity, real options, no override. The strongest proof. option-dir - real path and severity, `localesDir` redirected at a temp fixture, because these two rules never read the linted text.
//   isolated   - own ESLint instance; the only mode for a rule that reports on
// the FILENAME, since no violating filename exists on disk and a virtual .ts path is rejected by the typed-linting projectService. ---------------------------------------------------------------------------
const MATRIX = {
  // -- packages/cli/src/commands/backup.ts ---------------------------------
  'custom/no-direct-sftp-client': {
    filePath: 'packages/cli/src/commands/backup.ts',
    code: 'export const c = new SFTPClient();\n',
    // The `allow` list (no-direct-sftp-client.js:38, set at eslint.config.js:631)
    // exempts machine-connection.ts, so the probe must not be that file.
  },
  'custom/no-direct-guard-call': {
    // A command file judging the policy beside decide(): the evaluator call fires from any
    // file outside the rule's DEFAULT_ALLOW_EVALUATE (no-direct-guard-call.js).
    filePath: 'packages/cli/src/commands/backup.ts',
    code: "import { evaluatePolicy } from '@rediacc/shared/policy';\nexport const v = evaluatePolicy({}, {});\n",
  },
  'custom/no-hardcoded-cli-text': {
    filePath: 'packages/cli/src/commands/backup.ts',
    // The string must contain a space, or shouldIgnore treats it as an identifier.
    code: 'declare const outputService: any;\noutputService.success("Backup completed successfully");\n',
  },
  'custom/require-command-summary': {
    filePath: 'packages/cli/src/commands/backup.ts',
    code: 'declare const cmd: any;\ndeclare const t: any;\ncmd.description(t("commands.cluster.description"));\n',
    precondition: preconditions.commandSummaryTooLong,
  },
  'custom/require-translation': {
    filePath: 'packages/cli/src/commands/backup.ts',
    // The `cli:` namespace prefix is load-bearing: an unprefixed key resolves no namespace and the rule returns silently.
    code: 'declare const t: any;\nt("cli:zz.nope");\n',
  },
  'custom/require-translation-key-arg': {
    filePath: 'packages/cli/src/commands/backup.ts',
    // Function name and arg index come from eslint.config.js:616-621.
    code: 'declare const errorResult: any;\nerrorResult("zz.nope.absent");\n',
  },
  'custom/no-positional-cli-syntax-source': {
    filePath: 'packages/cli/src/commands/backup.ts',
    code: 'export const s = "rdc repo list <name>";\n',
    precondition: preconditions.repoListIsZeroPositionalLeaf,
  },
  'i18n-source/interpolation-match': {
    filePath: 'packages/cli/src/commands/backup.ts',
    code: 'declare const t: any;\nt("cli:timing.step.configLoaded");\n',
    precondition: preconditions.configLoadedHasDuration,
  },

  // -- packages/shared/src/index.ts ----------------------------------------
  'custom/no-duplicate-translation-props': {
    filePath: 'packages/shared/src/index.ts',
    code: 'type TypedTFunction = (k: string) => string;\nexport interface P { t: TypedTFunction; tC: TypedTFunction; }\n',
  },
  'custom/prefer-const-arrays': {
    filePath: 'packages/shared/src/index.ts',
    // Must be UPPER_SNAKE_CASE, all-literal, no `as const`, and in a .ts --
    // the rule is off for **/*.js at eslint.config.js:1265.
    code: 'export const A_B = ["x"];\n',
  },
  'custom/no-hardcoded-nullish-defaults': {
    filePath: 'packages/shared/src/index.ts',
    // 22 avoids the allowlist at eslint.config.js:410-432 (0, 1, -1, 13 strings).
    code: 'export const f = (y?: number) => y ?? 22;\n',
  },

  // -- eslint-rules/zz-probe.js (JSX in a .js path) ------------------------
  'custom/require-testid': {
    filePath: 'eslint-rules/zz-probe.js',
    // `Modal` is in requiredElements at eslint.config.js:437. This co-fires
    // react/jsx-no-undef and no-undef, which is harmless: the assertion is per rule id. See KNOWN_UNREACHABLE -- this is the ONLY shape that can fire, and no real file in the repo has it.
    code: 'export const A = () => <Modal />;\n',
  },

  // -- private/account/web/src/pages/Activity.tsx --------------------------
  'custom/no-hardcoded-text': {
    filePath: 'private/account/web/src/pages/Activity.tsx',
    code: 'export const A = () => <div>Hello world</div>;\n',
  },

  // -- private/account/src/routes/configs.ts -------------------------------
  'custom/no-unawaited-drizzle-terminator': {
    filePath: 'private/account/src/routes/configs.ts',
    code: 'declare const db: any;\ndeclare const tbl: any;\nexport function go() { db.select().from(tbl).all(); }\n',
  },

  // -- packages/www/src/components/AccountCta.tsx --------------------------
  'custom/require-data-track': {
    filePath: 'packages/www/src/components/AccountCta.tsx',
    code: 'export const X = () => <a href="/en/docs">Docs</a>;\n',
  },
  'custom/seo-no-vague-anchor-text': {
    filePath: 'packages/www/src/components/AccountCta.tsx',
    // data-track keeps require-data-track quiet; a dynamic child would silence
    // this rule instead.
    code: 'export const X = () => <a href="/en/docs" data-track="x">Click here</a>;\n',
  },
  'custom/seo-require-img-alt': {
    filePath: 'packages/www/src/components/AccountCta.tsx',
    code: 'export const X = () => <img src="/a.png" />;\n',
  },
  'custom/seo-no-hash-breadcrumb-url': {
    filePath: 'packages/www/src/components/AccountCta.tsx',
    // THE VARIABLE NAME IS THE TRAP: the rule only looks inside an array whose declarator id matches /breadcrumb/i, so the identical object under any other name is silent.
    code: 'const breadcrumbItems = [{ name: "S", url: "/en/#solutions" }];\nexport default breadcrumbItems;\n',
  },
  'custom/seo-no-trailing-slash-internal-link': {
    filePath: 'packages/www/src/components/AccountCta.tsx',
    // The path must not start with an exempt prefix (/account/, /api/, ...).
    code: 'export const X = () => <a href="/en/docs/" data-track="x">Docs</a>;\n',
  },

  // -- packages/www/src/i18n/translations/tr.json -------------------------- Key SHAPE matters as much as content: seo-title-length only looks at paths ending ".meta.title" (seo-title-length.js:53), seo-description-length at ".meta.description" (:51), and seo-no-duplicate-h1-title compares a sibling "hero.title" against "meta.title". Right text under the wrong key is silent, and
  // reads exactly like a dead rule.
  'i18n/seo-title-length': {
    filePath: 'packages/www/src/i18n/translations/tr.json',
    code: JSON.stringify({ pages: { x: { meta: { title: 'uzun baslik '.repeat(12) } } } }, null, 2),
  },
  'i18n/seo-description-length': {
    filePath: 'packages/www/src/i18n/translations/tr.json',
    code: JSON.stringify(
      { pages: { x: { meta: { description: 'cok uzun aciklama '.repeat(20) } } } },
      null,
      2
    ),
  },
  'i18n/seo-no-duplicate-h1-title': {
    filePath: 'packages/www/src/i18n/translations/tr.json',
    code: JSON.stringify(
      {
        pages: { x: { meta: { title: 'Yedekleme Cozumu' }, hero: { title: 'Yedekleme Cozumu' } } },
      },
      null,
      2
    ),
  },

  // -- tutorial transcripts -------------------------------------------------
  'i18n/no-untranslated-tutorial-transcript-values': {
    // The value must be byte-identical to events[0].text of the English cast of
    // the SAME basename, and the rule returns {} for en/ (:80).
    filePath: 'packages/www/src/data/tutorial-transcripts/tr/tutorial-storage-management.json',
    code: JSON.stringify({ events: [{ text: EN_TRANSCRIPT_TEXT }] }, null, 2),
    precondition: preconditions.transcriptTextMatchesSpecimen,
  },

  // -- packages/cli/src/i18n/locales/en/cli.json ---------------------------
  'i18n/no-positional-cli-syntax': {
    filePath: EN_CLI,
    code: JSON.stringify({ cli: { description: 'rdc config current <name>' } }, null, 2),
    precondition: preconditions.configCurrentIsZeroPositionalLeaf,
  },
  'i18n/no-undefined-cli-flags': {
    filePath: EN_CLI,
    // exemptFlags / exemptKeyPrefixes are both empty at eslint.config.js:701-704.
    code: JSON.stringify({ cli: { description: 'Use --zzz-not-a-flag now' } }, null, 2),
  },

  // -- private/account/web/src/i18n/locales/tr ------------------------------
  'i18n/cli-flag-consistency': {
    filePath: `${PORTAL_LOCALES}/tr/commandTexts.json`,
    // The key path must EXIST in the English file of the same name; the rule returns {} for en/.
    code: JSON.stringify(
      {
        commands: {
          config: { field: { rotate: { descriptionShort: 'Degeri --current-ita ile yenile' } } },
        },
      },
      null,
      2
    ),
    precondition: preconditions.rotateSummaryNamesTheFlag,
  },
  'i18n/no-untranslated-values': {
    filePath: `${PORTAL_LOCALES}/tr/common.json`,
    // Byte-identical to en AND must survive the allowlist of the portal (scripts/data/source-rules.ts), which exempts anything with a dot, colon, at-sign or placeholder.
    code: JSON.stringify({ repoLicenseIssuancesLabel: EN_ISSUANCES_LABEL }, null, 2),
    precondition: preconditions.issuancesLabelMatchesSpecimen,
  },
  'i18n/interpolation-consistency': {
    filePath: `${PORTAL_LOCALES}/tr/common.json`,
    // The key path must mirror en exactly. Rule returns {} for en/.
    code: JSON.stringify({ currentTeamOption: 'Gecerli ekip' }, null, 2),
    precondition: preconditions.currentTeamHasTeam,
  },

  // -- option-override mode ------------------------------------------------- These two never read the linted text beyond a type check: they read English off DISK from localesDir. A text-based liveness probe scores them dead while
  // they work. Probe path and severity stay real; only localesDir moves.
  'i18n/cross-language-consistency': {
    filePath: EN_COMMON,
    code: JSON.stringify({ a: 'x', b: 'y' }, null, 2),
    mode: 'option-dir',
    options: (dir) => ({ localesDir: dir, sourceLanguage: 'en' }),
  },
  'i18n/translation-coverage': {
    filePath: EN_COMMON,
    code: JSON.stringify({ a: 'x', b: 'y' }, null, 2),
    mode: 'option-dir',
    options: (dir) => ({ localesDir: dir, sourceLanguage: 'en', minimumCoverage: 100 }),
  },

  // -- isolated mode --------------------------------------------------------
  'custom/e2e-test-naming-convention': {
    // Reports purely on the BASENAME (e2e-test-naming-convention.js:51/:76) and self-guards to paths containing packages/e2e-tests/tests (:62). No violating filename exists on disk -- the repo's files all conform, which is the rule doing its job -- and a virtual .ts path is rejected outright by the typed-linting projectService (allowDefaultProject covers only scripts/*.ts and
    // packages/locales/*.js), which returns a FATAL parse error and runs zero rules. So the firing half runs in an isolated instance carrying only this rule and a plain TS parser, and the enabled half is proven separately with calculateConfigForFile against a REAL e2e test. The two together are the same claim the other 29 get in
    // one step. Do not "simplify" this into the in-config mode; it cannot work.
    filePath: 'packages/e2e-tests/tests/zz_Bad-Name.test.ts',
    code: 'export const x = 1;\n',
    mode: 'isolated',
    enabledAt: 'packages/e2e-tests/tests/01-system-checks.test.ts',
    controlCode: 'export const x = 1;\n',
  },

  // Net-new host-only ports (PLAN-biome-only-lint.md's rule map): NEITHER of
  // these two ruleIds was ever registered in eslint.config.js, so there is no
  // real ESLint config to resolve severity against at any path -- isolated
  // mode is the only mode that can work here, same reasoning as the entry
  // above, just for a rule with no ESLint history at all rather than one a
  // typed-linting parse error rules out.
  'custom/no-unused-underscore-var': {
    filePath: 'packages/shared/src/index.ts',
    code: 'const _biomeLivenessProbe = 1;\n',
    mode: 'isolated',
    enabledAt: 'packages/shared/src/index.ts',
    controlCode: 'const _biomeLivenessProbe = 1;\nconsole.log(_biomeLivenessProbe);\n',
  },
  'custom/e2e-expect-expect': {
    filePath: 'packages/e2e-tests/tests/zz_expect_probe.test.ts',
    code: "test('probe', async () => {\n  console.log('no assertion');\n});\n",
    mode: 'isolated',
    enabledAt: 'packages/e2e-tests/tests/zz_expect_probe.test.ts',
    controlCode: "test('probe', async () => {\n  expect(1).toBe(1);\n});\n",
  },
};

// Rules that can only ever report on JSX. "Enabled somewhere" is not the same as "can ever report", and this is the check that tells those apart.
const REQUIRES_JSX = new Set([
  'custom/require-testid',
  'custom/no-hardcoded-text',
  'custom/require-data-track',
  'custom/seo-no-vague-anchor-text',
  'custom/seo-require-img-alt',
]);

// --------------------------------------------------------------------------- Helpers ---------------------------------------------------------------------------
const err = (...args) => console.error(...args);

// The one text of the missing-rule refusal, shared by the throw and by the control that matches it exactly.
const noRuleMessage = (modulePath, exportName) =>
  `${modulePath} has no rule export '${exportName}'`;

// An absent or non-rule export is a named failure, not an undefined or null rule that every probe then reports as dead or crashes on.
const assertRuleExport = (rule, modulePath, exportName) => {
  if (
    rule === undefined ||
    rule === null ||
    (typeof rule !== 'object' && typeof rule !== 'function')
  )
    throw new Error(noRuleMessage(modulePath, exportName));
  return rule;
};

// The rule loader the gate runs, built over an importer so the control below drives this same code with fake modules: one import per module and export, cached, and every export passed through assertRuleExport.
const makeRuleLoader = (importModule) => {
  const rulesByModule = new Map();
  return async (modulePath, exportName) => {
    const key = `${modulePath}#${exportName}`;
    if (!rulesByModule.has(key)) {
      const rule = (await importModule(modulePath))[exportName];
      rulesByModule.set(key, assertRuleExport(rule, modulePath, exportName));
    }
    return rulesByModule.get(key);
  };
};

// Only the named refusal counts, matched exactly: any other error (a mistyped fake module, a broken loader, or a message that merely contains the refusal) is a control failure, not a refusal.
const refusedAsNoRule = (e, modulePath, exportName) =>
  e instanceof Error && e.message === noRuleMessage(modulePath, exportName);

// The control for assertRuleExport, run on every gate run: each non-rule shape throws and both rule shapes pass, so a guard that stops refusing (or starts refusing a real rule) turns the gate red instead of letting every probe report a missing rule as dead.
const ruleExportControlFailures = async () => {
  const failures = [];
  for (const [label, value] of [
    ['undefined', undefined],
    ['null', null],
    ['a number', 3],
    ['a string', 'x'],
  ]) {
    try {
      assertRuleExport(value, 'control.js', 'r');
      failures.push(`a ${label} export was admitted as a rule`);
    } catch (e) {
      if (!refusedAsNoRule(e, 'control.js', 'r'))
        failures.push(`a ${label} export failed for another reason: ${e}`);
    }
  }
  for (const [label, value] of [
    ['an object', { create() {} }],
    ['a function', () => ({})],
  ]) {
    try {
      assertRuleExport(value, 'control.js', 'r');
    } catch {
      failures.push(`${label} rule export was refused`);
    }
  }
  // The same two directions through makeRuleLoader, so a loader that stops calling assertRuleExport turns this control red too.
  const fakeModules = {
    'null.js': { r: null },
    'scalar.js': { r: 3 },
    'rule.js': { r: { create() {} } },
  };
  const load = makeRuleLoader(async (modulePath) => fakeModules[modulePath]);
  for (const modulePath of ['null.js', 'scalar.js']) {
    try {
      await load(modulePath, 'r');
      failures.push(`the rule loader admitted the non-rule export of ${modulePath}`);
    } catch (e) {
      if (!refusedAsNoRule(e, modulePath, 'r'))
        failures.push(`the rule loader failed ${modulePath} for another reason: ${e}`);
    }
  }
  try {
    await load('rule.js', 'r');
  } catch {
    failures.push('the rule loader refused a real rule export');
  }
  return failures;
};

/**
 * The universe used to come from walking eslint.config.js's `plugins`/`rules`
 * blocks (last-match-wins across 6 modules). It now comes from
 * `scripts/data/source-rules.ts`'s flat `RULE_IDS` -- the same table
 * `check-source-rules.ts` (the host gate) runs against the real tree -- via
 * `sourceRulesUniverse()` below.
 *
 * Pulling the registered rule OBJECT for isolated mode used to mean digging
 * `block.plugins[ns].rules[name]` out of an eslint.config.js block. It is now
 * a plain `import()` of the module path `RULE_INSTANCES` already records for
 * that rule -- `ruleModuleExport()` below -- since a `RuleInstance` carries
 * `modulePath`/`exportName` for exactly this purpose.
 */
async function sourceRulesUniverse() {
  const mod = await import(path.join(ROOT, 'scripts/data/source-rules.ts'));
  return {
    RULE_IDS: mod.RULE_IDS,
    RULE_INSTANCES: mod.RULE_INSTANCES,
    matchesEslintGlob: mod.matchesEslintGlob,
    isGloballyIgnored: mod.isGloballyIgnored,
  };
}

/** Repo-relative `/` paths git TRACKS, submodules included, sorted.
 *  THE SWEEPS BELOW READ THE INDEX, NOT THE DISK. A directory walk from ROOT entered untracked build output (private/bin, packages/shared/dist, .ci/cache/pytest) and a peer's checkout under .claude/worktrees, so the verdict depended on what a previous build had left behind (PLAN-push-decoupling F3). `git ls-files --cached --recurse-submodules`, less RESTRICTED_SUBMODULES, is what CI's checkout holds.
 *  A FAILED LISTING THROWS (execFileSync raises on a non-zero git) and an EMPTY ONE THROWS TOO: an empty listing would read as "no rule file, no JSX file", which is a green without a run. */
/** The submodules CI checks out only in an allow-list of jobs (workflow_submodule_deps.py RESTRICTED); quality-content skips them, so the sweeps leave them out locally too. The same list as `RESTRICTED_SUBMODULES` in .ci/rediacc_ci/gitx.py, pinned by test_gitx. */
const RESTRICTED_SUBMODULES = ['private/ai-lab'];
let trackedFilesCache;
function trackedFiles() {
  if (trackedFilesCache) return trackedFilesCache;
  // A ROOT that is not the work tree's top level lists a subtree or a parent repo's files, so the sweeps would read a different tree than CI's checkout. Loud, like the Python gates' top-level check.
  const top = execFileSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
  if (fs.realpathSync(top) !== fs.realpathSync(ROOT)) {
    throw new Error(`NOT A WORK TREE ROOT: ${ROOT} is inside the work tree at ${top}`);
  }
  const ls = (cwd, args) =>
    execFileSync('git', ['ls-files', '-z', '--cached', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
  // The superproject name-only, then each checked-out gitlink in its own repository, the restricted ones left out: `--recurse-submodules` opens every submodule's index whatever the pathspec, so a skip has to be a skipped listing.
  const files = [];
  for (const entry of ls(ROOT, ['--format=%(objectmode) %(path)'])) {
    const sp = entry.indexOf(' ');
    const mode = entry.slice(0, sp);
    const rel = entry.slice(sp + 1);
    if (mode !== '160000') files.push(rel);
    else if (!RESTRICTED_SUBMODULES.includes(rel) && fs.existsSync(path.join(ROOT, rel, '.git')))
      // One level, no `--recurse-submodules`: no submodule nests another, and path-trace.ts reads that flag as a read of every gitlink.
      for (const f of ls(path.join(ROOT, rel), [])) files.push(`${rel}/${f}`);
  }
  // Code-unit order, as the bare sort gave: the order is part of what the liveness probe hashes.
  files.sort((a, b) => Number(a > b) - Number(a < b));
  if (files.length === 0) {
    throw new Error(
      `VACUOUS INPUT: git tracks no files under ${ROOT}; the sweeps would verify nothing`
    );
  }
  trackedFilesCache = files;
  return files;
}

/** Every `.js` rule module file under eslint-rules/, excluding helpers and tests:
 *  the filesystem-truth half of dead-wiring detection now that there is no
 *  ESLint plugin registration to walk. A file here that is neither wired into
 *  `RULE_INSTANCES` (enabled) nor in `KNOWN_OFF_MODULES` (parked, documented)
 *  is exactly the old "registered but enabled by no block" defect, just
 *  detected from disk instead of from eslint.config.js. */
const RULE_FILE_SKIP_DIRS = new Set(['lib', 'shared', '__tests__']);
const RULE_FILE_SKIP_NAMES = new Set(['index.js', 'translation-helpers.js']);
function allRuleModuleFiles(dir) {
  const prefix = `${path.relative(ROOT, dir).split(path.sep).join('/')}/`;
  const out = [];
  for (const rel of trackedFiles()) {
    if (!rel.startsWith(prefix)) continue;
    const parts = rel.slice(prefix.length).split('/');
    const name = parts[parts.length - 1];
    if (parts.slice(0, -1).some((d) => RULE_FILE_SKIP_DIRS.has(d))) continue;
    if (!name.endsWith('.js') || RULE_FILE_SKIP_NAMES.has(name)) continue;
    // A path the index still lists after an `rm` is not a rule module the disk holds.
    if (!fs.existsSync(path.join(ROOT, rel))) continue;
    out.push(rel);
  }
  return out.sort((a, b) => Number(a > b) - Number(a < b));
}

/** modulePath for each of KNOWN_OFF's 5 rules. `source-rules.ts`'s own docstring
 *  says it deliberately excludes rules that are off everywhere, so these do not
 *  appear in RULE_INSTANCES and must be listed here instead, same as KNOWN_OFF
 *  itself is a hand-kept, deliberately-friction list. */
const KNOWN_OFF_MODULES = {
  'i18n/sorted-keys': 'eslint-rules/i18n/sorted-keys.js',
  'i18n/no-unused-keys': 'eslint-rules/i18n/no-unused-keys.js',
  'i18n/key-naming-convention': 'eslint-rules/i18n/key-naming-convention.js',
  'i18n/no-empty-translations': 'eslint-rules/i18n/no-empty-translations.js',
  'i18n/translation-staleness': 'eslint-rules/i18n/translation-staleness.js',
};

const firedRuleIds = (results) => {
  const fired = new Set();
  const fatals = [];
  for (const result of results) {
    for (const message of result.messages ?? []) {
      if (message.fatal) fatals.push(message.message);
      if (message.ruleId) fired.add(message.ruleId);
    }
  }
  return { fired, fatals };
};

/** Recursive .tsx/.jsx sweep, one representative per (directory, extension). */
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.astro']);
const jsxCandidates = (files, out) => {
  for (const rel of files) {
    if (!rel.endsWith('.tsx') && !rel.endsWith('.jsx')) continue;
    const parts = rel.split('/');
    if (parts.slice(0, -1).some((d) => SKIP_DIRS.has(d))) continue;
    // A path the index still lists after an `rm` is not a file the walk would have found.
    if (!fs.existsSync(path.join(ROOT, rel))) continue;
    // Config is path-scoped, so one file per directory-and-extension decides.
    const key = `${parts.slice(0, -1).join('/')}\0${path.extname(rel)}`;
    if (!out.has(key)) out.set(key, rel);
  }
  return out;
};

// --------------------------------------------------------------------------- Biome half: every GritQL plugin under biome-plugins/ must fire on a planted violation. Biome has no in-memory lint API, so the specimens are REAL files. (An older note here said GritQL plugins evaluate only when the CLI target is the project root `.`; under biome 2.6.10 that is false: a planted raw <table> at private/account/web/src/pages/ fired no-raw-table.grit in the real tree with the target set to that file, to pages/ and to private/account/web/src, and in a temp mirror with `.`, measured 2026-12-11 for PLAN-settings-ui-gates.md SU8b. The mirror still runs `biome lint .`, which covers every fixture in one run.) They are run with `biome lint .` from a project root -- but that root is a MIRROR in an OS temp dir, never the repo itself. The mirror carries the repo's own biome.json VERBATIM and every biome-plugins/*.grit, and each fixture sits at the SAME repo-relative path it would have in the real tree, so each plugin's real `includes` is evaluated against the real path shape. Nothing is written into the shared tree, so a hard kill (which skips every `finally`) cannot leave a planted file or an append to a tracked file behind, and the gate needs no `tree:repo` mutex.
// WHY NOT THE REAL TREE (wave 2 did that, verify3 VERDICT.md N2): it created 7 files, 2 of them in the private/account submodule, and APPENDED to the tracked private/account/src/services/email.service.ts, restoring it only in a `finally`. Under the parallel pool, any reader of the tree saw the planted files; after a SIGKILL the append stayed.
// WHAT KEEPS THE MIRROR HONEST: a fixture's directory must exist in the real tree (a moved or renamed directory fails here instead of being silently invented in the mirror), and an `append` fixture starts from the real file's current content (read, never written).
// ---------------------------------------------------------------------------
const BIOME_BIN = path.join(ROOT, 'node_modules', '.bin', 'biome');

// `var(--ant-` assembled from two pieces: written as one literal, this gate's own source is a no-ant-css-var violation (verify3 VERDICT.md N4 -- `biome lint .` counted 2 errors here).
const ANT_CSS_VAR_PREFIX = ['var(', '--ant-'].join('');

// no-inline-style-prop's diagnostic, shared by its firing and silent specimens.
const INLINE_STYLE_MESSAGE =
  'Inline styles are not allowed. Use utility classes and the --color-* tokens; in the account portal only computed geometry (width, height, position, transform, grid tracks) may be inline.';

// One specimen per file in biome-plugins/. Adding a plugin without adding one here is caught below (missing/stale fixture check), the same discipline the
// ESLint-side MATRIX enforces against RULE_IDS.
const BIOME_PLUGIN_FIXTURES = [
  {
    plugin: 'no-d1-transaction',
    file: 'private/account/src/__biome_plugin_liveness_d1.ts',
    mode: 'create',
    code: 'export async function __biomePluginLivenessD1(db: any) {\n  await db.transaction(async () => {\n    return 1;\n  });\n}\n',
    message: 'db.transaction() is not supported on D1. Use sequential awaited operations instead.',
  },
  {
    plugin: 'no-route-db-dynamic-import',
    file: 'private/account/src/routes/__biome_plugin_liveness_route.ts',
    mode: 'create',
    code: "export async function __biomePluginLivenessRoute() {\n  return await import('../db/client');\n}\n",
    message: 'Dynamic imports from the database layer are not allowed in routes.',
  },
  {
    // This plugin's own `includes` names one file, not a directory glob, so the specimen is an append to the MIRROR's copy of the real file (the real file is only read): no other path is in this plugin's scope at all. Four arguments, the shape every real call site has.
    plugin: 'no-email-literal-copy',
    file: 'private/account/src/services/email.service.ts',
    mode: 'append',
    code: "\nexport function __biomePluginLivenessEmail(svc: any, to: string, r: any) {\n  svc.sendEmail(to, 'Subject line', r.html, r.text);\n}\n",
    message:
      'Do not hardcode email copy in EmailService. Render subject/html/text via translated email templates.',
  },
  {
    plugin: 'no-constant-alias',
    file: 'scripts/__biome_plugin_liveness_constant_alias.ts',
    mode: 'create',
    code: 'const LAYOUT = { HEADER_HEIGHT: 10 };\nexport const aliasVar = LAYOUT.HEADER_HEIGHT;\n',
    message:
      'Do not create local aliases from constants. Use the original property access directly (e.g. LAYOUT.HEADER_HEIGHT instead of const X = LAYOUT.HEADER_HEIGHT).',
  },
  {
    plugin: 'no-ant-css-var',
    file: 'scripts/__biome_plugin_liveness_ant_css_var.ts',
    mode: 'create',
    code: `export const cssVar = '${ANT_CSS_VAR_PREFIX}primary-color)';\n`,
    message: `Do not use CSS variables (${ANT_CSS_VAR_PREFIX}*)). Remove color styling or use Ant Design component props instead.`,
  },
  {
    plugin: 'no-t-default-value',
    file: 'scripts/__biome_plugin_liveness_t_default.ts',
    mode: 'create',
    code: "declare function t(key: string, opts?: unknown): string;\nt('k', { defaultValue: 'x' });\n",
    message:
      'Do not use defaultValue in translation calls. Add the key to English translation JSON files instead.',
  },
  {
    plugin: 'no-inline-style-prop',
    file: 'packages/cli/src/__biome_plugin_liveness_inline_style.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessInlineStyle = () => <div className="x" style={{ color: "red" }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // The geometry escape hatch is scoped to private/account/web/src by a `$filename` guard inside the plugin (review finding 6f270f65.1). OUTSIDE that scope a geometry-only style is still refused; if the guard is dropped and the hatch leaks to every surface the plugin runs on, this specimen goes silent and the plugin reads as dead here.
    plugin: 'no-inline-style-prop',
    file: 'packages/cli/src/__biome_plugin_liveness_inline_style_geometry.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessInlineGeometry = (p: { w: string }) => <div style={{ width: p.w }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // Inside the hatch's scope a non-geometry property still fires, so the SILENT geometry specimen below is silent because of the hatch, not because the plugin is off there.
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_inline_style.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessAccountInlineStyle = () => <div style={{ color: "red" }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // A valueless `style` (no `$value` to test against the hatch) is still refused inside the hatch's scope (review finding 6f270f65.2, probed 2026-12-11).
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_inline_style_bare.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessBareStyle = () => <span data-x style />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // The hatch admits an object only when EVERY property is geometry (review finding 6f270f65.3): one geometry key beside a color key is refused, and so are a non-literal value and a spread.
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_inline_style_mixed.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessMixedStyle = (p: { w: string }) => <div style={{ width: p.w, color: "red" }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_inline_style_var.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessVarStyle = (p: { s: object }) => <div style={p.s} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_inline_style_spread.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessSpreadStyle = (p: { s: object }) => <div style={{ ...p.s }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    plugin: 'no-raw-table',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_table.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessRawTable = () => <table />;\n',
    message:
      'Raw <table> in the account portal. Use DataTable (components/data-table/DataTable.tsx) or Table from components/ui/table.tsx.',
  },
  {
    plugin: 'no-raw-select',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_select.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessRawSelect = () => <select />;\n',
    message: 'Raw <select> in the account portal. Use Select from components/ui/select.tsx.',
  },
  {
    plugin: 'no-raw-checkbox',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_checkbox.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessRawCheckbox = () => <input type="checkbox" />;\n',
    message:
      'Raw checkbox in the account portal. Use the shared Checkbox primitive (components/ui/checkbox.tsx, PLAN-settings-ui-components.md SU4), or Switch from components/ui/switch.tsx for an on/off setting.',
  },
  {
    plugin: 'no-raw-button',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_button.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessRawButton = () => <button type="button">x</button>;\n',
    message: 'Raw <button> in the account portal. Use Button from components/ui/button.tsx.',
  },
  {
    // Deliberately wider than a literal `<input type="checkbox">` (review finding 6f270f65.4): a conditional that can render a native checkbox fires (the components/ai/chat/QuestionCard.tsx shape), and so does a wrapper element given type checkbox.
    plugin: 'no-raw-checkbox',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_checkbox_cond.tsx',
    mode: 'create',
    code: 'export const BiomePluginLivenessCondCheckbox = (p: { m: boolean }) => <input type={p.m ? "checkbox" : "radio"} />;\n',
    message:
      'Raw checkbox in the account portal. Use the shared Checkbox primitive (components/ui/checkbox.tsx, PLAN-settings-ui-components.md SU4), or Switch from components/ui/switch.tsx for an on/off setting.',
  },
  {
    plugin: 'no-raw-checkbox',
    file: 'private/account/web/src/pages/__biome_plugin_liveness_raw_checkbox_wrapper.tsx',
    mode: 'create',
    code: 'declare const Input: (p: { type: string }) => null;\nexport const BiomePluginLivenessWrapperCheckbox = () => <Input type="checkbox" />;\n',
    message:
      'Raw checkbox in the account portal. Use the shared Checkbox primitive (components/ui/checkbox.tsx, PLAN-settings-ui-components.md SU4), or Switch from components/ui/switch.tsx for an on/off setting.',
  },
  {
    plugin: 'no-exported-type-alias',
    file: 'scripts/__biome_plugin_liveness_exported_alias.ts',
    mode: 'create',
    code: 'type BiomePluginLivenessBase = { a: number };\nexport type BiomePluginLivenessAlias = BiomePluginLivenessBase;\n',
    message:
      'Do not create type aliases. Use the original type directly instead of creating an alias.',
  },
];

// The inline-style hatch admits ONLY the geometry properties the plugin names (worklist #ca53747d). The admitted list is read from the plugin itself, so a property added to the hatch gets its own silent specimen and a widened hatch (a color or a font property joining the list) turns the non-geometry specimens below silent, which fails this run. Each admitted property alone must stay silent; each non-geometry property beside an admitted one must still fire.
const HATCH_GEOMETRY_PROPS = (() => {
  const grit = fs.readFileSync(path.join(ROOT, 'biome-plugins/no-inline-style-prop.grit'), 'utf8');
  const m = grit.match(/\(\?:\(\?:((?:[A-Za-z]+\|)+[A-Za-z]+)\)/);
  const props = m ? m[1].split('|') : [];
  if (props.length < 10)
    throw new Error(
      'lint-rule-liveness: cannot read the inline-style hatch property list from no-inline-style-prop.grit'
    );
  return props;
})();
const HATCH_NON_GEOMETRY = ['color', 'background', 'fontSize', 'margin', 'padding', 'opacity'];
for (const prop of HATCH_NON_GEOMETRY) {
  BIOME_PLUGIN_FIXTURES.push({
    plugin: 'no-inline-style-prop',
    file: `private/account/web/src/pages/__biome_plugin_liveness_hatch_mixed_${prop}.tsx`,
    mode: 'create',
    code: `export const HatchMixed = (p: { v: string }) => <div style={{ ${HATCH_GEOMETRY_PROPS[0]}: p.v, ${prop}: p.v }} />;\n`,
    message: INLINE_STYLE_MESSAGE,
  });
  BIOME_PLUGIN_FIXTURES.push({
    plugin: 'no-inline-style-prop',
    file: `private/account/web/src/pages/__biome_plugin_liveness_hatch_alone_${prop}.tsx`,
    mode: 'create',
    code: `export const HatchAlone = (p: { v: string }) => <div style={{ ${prop}: p.v }} />;\n`,
    message: INLINE_STYLE_MESSAGE,
  });
}

// Specimens a plugin must stay SILENT on: IndexedDB's `IDBDatabase.transaction()` in the browser bundle is not a D1 transaction.
const BIOME_PLUGIN_SILENT_FIXTURES = [
  {
    plugin: 'no-d1-transaction',
    file: 'private/account/web/src/__biome_plugin_silent_idb.ts',
    mode: 'create',
    code: "export function __biomePluginSilentIdb(db: IDBDatabase) {\n  return db.transaction(['store'], 'readwrite');\n}\n",
    message: 'db.transaction() is not supported on D1. Use sequential awaited operations instead.',
  },
  {
    // The one escape hatch, inside its scope: a geometry-only literal under private/account/web/src is admitted (PLAN-settings-ui-gates.md SU8b).
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_silent_inline_geometry.tsx',
    mode: 'create',
    code: 'export const BiomePluginSilentInlineGeometry = (p: { w: string }) => <div style={{ width: p.w }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // Several geometry properties together are still the hatch (6f270f65.3).
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_silent_inline_geometry_multi.tsx',
    mode: 'create',
    code: 'export const BiomePluginSilentMultiGeometry = (p: { w: string }) => <div style={{ width: p.w, height: 4, transform: "none", gridColumn: "1 / 3" }} />;\n',
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // scrollbarGutter is layout geometry and admitted, with a conditional value (SettingsShell pane).
    plugin: 'no-inline-style-prop',
    file: 'private/account/web/src/pages/__biome_plugin_silent_inline_scrollbar_gutter.tsx',
    mode: 'create',
    code: "export const BiomePluginSilentScrollbarGutter = (p: { d: boolean }) => <div style={{ scrollbarGutter: p.d ? 'stable' : undefined }} />;\n",
    message: INLINE_STYLE_MESSAGE,
  },
  {
    // A non-checkbox `type` is not a raw checkbox (6f270f65.4).
    plugin: 'no-raw-checkbox',
    file: 'private/account/web/src/pages/__biome_plugin_silent_raw_radio.tsx',
    mode: 'create',
    code: 'export const BiomePluginSilentRadio = () => <input type="radio" />;\n',
    message:
      'Raw checkbox in the account portal. Use the shared Checkbox primitive (components/ui/checkbox.tsx, PLAN-settings-ui-components.md SU4), or Switch from components/ui/switch.tsx for an on/off setting.',
  },
  {
    // The raw-element plugins exclude the primitives themselves (components/ui/** in biome.json).
    plugin: 'no-raw-table',
    file: 'private/account/web/src/components/ui/__biome_plugin_silent_raw_table.tsx',
    mode: 'create',
    code: 'export const BiomePluginSilentRawTable = () => <table />;\n',
    message:
      'Raw <table> in the account portal. Use DataTable (components/data-table/DataTable.tsx) or Table from components/ui/table.tsx.',
  },
];
for (const prop of HATCH_GEOMETRY_PROPS) {
  BIOME_PLUGIN_SILENT_FIXTURES.push({
    plugin: 'no-inline-style-prop',
    file: `private/account/web/src/pages/__biome_plugin_silent_hatch_${prop}.tsx`,
    mode: 'create',
    code: `export const HatchSilent = (p: { v: string }) => <div style={{ ${prop}: p.v }} />;\n`,
    message: INLINE_STYLE_MESSAGE,
  });
}

/** What a catch block was handed, as text: its `message` when it has one, else the value itself (a throw can be anything). */
function thrownMessage(thrown) {
  return String(thrown?.message ?? thrown);
}

/** Run `biome lint .` and parse its (experimental) JSON reporter. Biome exits 1
 *  when diagnostics are present -- that is the expected, successful case here,
 *  not a launch failure -- so stdout is read off the error too. */
function biomeLintJson(cwd) {
  let stdout = '';
  try {
    stdout = execFileSync(BIOME_BIN, ['lint', '.', '--reporter=json', '--max-diagnostics=none'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 1024 * 1024 * 64,
    });
  } catch (e) {
    if (typeof e.stdout === 'string' && e.stdout.length > 0) {
      stdout = e.stdout;
    } else {
      throw new Error(`biome lint (cwd=${cwd}) did not run at all: ${e.message}`);
    }
  }
  try {
    return JSON.parse(stdout);
  } catch (parseErr) {
    throw new Error(
      `biome --reporter=json produced non-JSON stdout (cwd=${cwd}): ${parseErr.message}\n` +
        stdout.slice(0, 1000)
    );
  }
}

/** Every GritQL diagnostic reports category "plugin" regardless of which
 *  plugin fired it, so a fixture is identified by its (path, exact message)
 *  pair, not by category. */
function pluginFired(result, relFile, message) {
  const posixFile = relFile.split(path.sep).join('/');
  return (result.diagnostics ?? []).some(
    (d) => d.category === 'plugin' && d.location?.path === posixFile && d.message === message
  );
}

/** Write one fixture at its repo-relative path inside the mirror. Returns why it could not be planted, or null. The real tree is only READ: an `append` fixture starts from the real file's current content, and a fixture whose directory the real tree no longer has is refused rather than invented. */
async function plantInMirror(mirrorRoot, fx) {
  const realAbs = path.join(ROOT, fx.file);
  const mustExist = fx.mode === 'append' ? realAbs : path.dirname(realAbs);
  if (!fs.existsSync(mustExist))
    return `${fx.plugin}: ${path.relative(ROOT, mustExist)} does not exist in the real tree`;
  const mirrorAbs = path.join(mirrorRoot, fx.file);
  await fs.promises.mkdir(path.dirname(mirrorAbs), { recursive: true });
  const base = fx.mode === 'append' ? await fs.promises.readFile(realAbs, 'utf8') : '';
  await fs.promises.writeFile(mirrorAbs, base + fx.code, 'utf8');
  return null;
}

/** Every fixture planted in ONE temp mirror carrying the verbatim biome.json and every plugin, one `biome lint .` over it. */
async function probeBiomePlugins(gritPlugins) {
  const dead = [];
  const missingDirs = [];
  const mirrorRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'biome-plugin-liveness-'));
  try {
    await fs.promises.copyFile(path.join(ROOT, 'biome.json'), path.join(mirrorRoot, 'biome.json'));
    // The verbatim config turns on `vcs.useIgnoreFile` (biome then reads only what git does not ignore, the files CI judges), and biome refuses to run that config outside a repository, so the mirror is one. Nothing in it is ignored, so every planted fixture is still linted.
    execFileSync('git', ['init', '-q'], { cwd: mirrorRoot, stdio: 'ignore' });
    await fs.promises.mkdir(path.join(mirrorRoot, 'biome-plugins'), { recursive: true });
    for (const plugin of gritPlugins) {
      await fs.promises.copyFile(
        path.join(ROOT, 'biome-plugins', `${plugin}.grit`),
        path.join(mirrorRoot, 'biome-plugins', `${plugin}.grit`)
      );
    }
    const planted = [];
    for (const fx of BIOME_PLUGIN_FIXTURES) {
      const refusal = await plantInMirror(mirrorRoot, fx);
      if (refusal) missingDirs.push(refusal);
      else planted.push(fx);
    }
    const silent = [];
    for (const fx of BIOME_PLUGIN_SILENT_FIXTURES) {
      const refusal = await plantInMirror(mirrorRoot, fx);
      if (refusal) missingDirs.push(refusal);
      else silent.push(fx);
    }
    const result = biomeLintJson(mirrorRoot);
    for (const fx of planted) {
      if (!pluginFired(result, fx.file, fx.message))
        dead.push(`${fx.plugin}.grit did not fire on its specimen at ${fx.file}`);
    }
    for (const fx of silent) {
      if (pluginFired(result, fx.file, fx.message))
        dead.push(`${fx.plugin}.grit fired on a silent specimen at ${fx.file}`);
    }
  } finally {
    await fs.promises.rm(mirrorRoot, { recursive: true, force: true });
  }
  return { dead, missingDirs };
}

async function runBiomePluginLiveness() {
  const gritPlugins = fs
    .readdirSync(path.join(ROOT, 'biome-plugins'))
    .filter((f) => f.endsWith('.grit'))
    .map((f) => f.slice(0, -'.grit'.length))
    .sort();
  const fixturePlugins = BIOME_PLUGIN_FIXTURES.map((f) => f.plugin).sort(
    (a, b) => Number(a > b) - Number(a < b)
  );
  const missingFixtures = gritPlugins.filter((g) => !fixturePlugins.includes(g));
  const staleFixtures = fixturePlugins.filter((f) => !gritPlugins.includes(f));
  const complete = missingFixtures.length === 0 && staleFixtures.length === 0;
  const { dead, missingDirs } = complete
    ? await probeBiomePlugins(gritPlugins)
    : { dead: [], missingDirs: [] };
  const controlFailures = await runBiomeControl();
  return {
    missingFixtures,
    staleFixtures,
    missingDirs,
    dead,
    controlFailures,
    plugins: new Set(BIOME_PLUGIN_FIXTURES.map((f) => f.plugin)).size,
    total: BIOME_PLUGIN_FIXTURES.length,
    silent: BIOME_PLUGIN_SILENT_FIXTURES.length,
  };
}

async function runBiomeControl() {
  // ------------------------------------------------------------------------- CONTROL, inline on every run like the ESLint-half controls above: an
  // isolated mirror where one plugin's `includes` is broken so it cannot match any real path. The same fixture that fires above must stay silent here, or this checker cannot tell firing from dead, and every "fired" verdict above would be unfalsifiable. -------------------------------------------------------------------------
  const controlFailures = [];
  const control = BIOME_PLUGIN_FIXTURES[0]; // no-d1-transaction
  const mirrorRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'biome-plugin-control-'));
  try {
    await fs.promises.mkdir(path.join(mirrorRoot, 'biome-plugins'), { recursive: true });
    await fs.promises.copyFile(
      path.join(ROOT, 'biome-plugins', `${control.plugin}.grit`),
      path.join(mirrorRoot, 'biome-plugins', `${control.plugin}.grit`)
    );
    await fs.promises.writeFile(
      path.join(mirrorRoot, 'biome.json'),
      JSON.stringify({
        linter: { enabled: true },
        files: { includes: ['**/*.ts'], ignoreUnknown: true },
        plugins: [
          {
            path: `biome-plugins/${control.plugin}.grit`,
            // Deliberately broken: no real path under this mirror can ever match.
            includes: ['**/__biome-plugin-liveness-unreachable__/**'],
          },
        ],
      })
    );
    const fixtureAbs = path.join(mirrorRoot, control.file);
    await fs.promises.mkdir(path.dirname(fixtureAbs), { recursive: true });
    await fs.promises.writeFile(fixtureAbs, control.code, 'utf8');

    const controlResult = biomeLintJson(mirrorRoot);
    if (pluginFired(controlResult, control.file, control.message)) {
      controlFailures.push(
        `${control.plugin} fired in the control mirror despite an includes pattern that cannot ` +
          'match any real path. This checker cannot tell a firing plugin from a dead one, so ' +
          'every "fired" verdict above would be unfalsifiable.'
      );
    }
  } finally {
    await fs.promises.rm(mirrorRoot, { recursive: true, force: true });
  }

  return controlFailures;
}

/** Print every Biome-half failure; true when there was one. Each section: its findings, a header, how one finding prints, and an optional closing line. */
function reportBiomeHalf(biomeHalf) {
  const sections = [
    [
      biomeHalf.missingFixtures,
      `${biomeHalf.missingFixtures.length} GritQL plugin(s) under biome-plugins/ have no fixture in BIOME_PLUGIN_FIXTURES, so nothing proves they can fire:`,
      (plugin) => `    ${plugin}.grit`,
    ],
    [
      biomeHalf.staleFixtures,
      `${biomeHalf.staleFixtures.length} stale BIOME_PLUGIN_FIXTURES entry(ies): a fixture for a plugin no longer under biome-plugins/:`,
      (plugin) => `    ${plugin}`,
    ],
    [
      biomeHalf.dead,
      `${biomeHalf.dead.length} GritQL specimen(s) got the wrong verdict at their real repo-relative path under the real biome.json (in a temp mirror):`,
      (line) => `    ${line}`,
      '  Fix the plugin or its biome.json `includes` -- do not lower its scope to hide this.',
    ],
    [
      biomeHalf.missingDirs,
      `${biomeHalf.missingDirs.length} GritQL fixture(s) name a path the real tree no longer has:`,
      (line) => `    ${line}`,
      "  Move the fixture to where the plugin's `includes` now points, or fix the `includes`.",
    ],
    [
      biomeHalf.controlFailures,
      'BIOME CONTROL FAILED: this checker cannot distinguish a firing plugin from a dead one.',
      (line) => `    ${line}`,
      'Refusing a verdict. Every "fired" result above would be unfalsifiable.',
    ],
  ];
  let failed = false;
  for (const [items, header, format, footer] of sections) {
    if (items.length === 0) continue;
    failed = true;
    err(header);
    for (const item of items) err(format(item));
    if (footer) err(footer);
  }
  return failed;
}

// --------------------------------------------------------------------------- Main ---------------------------------------------------------------------------
async function main() {
  const started = Date.now();
  // Bare specifiers: this file lives inside the repo, so Node's resolver walks up to the repo's own node_modules. The launcher has already proven it exists.
  const { RULE_IDS, RULE_INSTANCES, matchesEslintGlob, isGloballyIgnored } =
    await sourceRulesUniverse();
  const host = await import(path.join(ROOT, 'scripts/lib/rule-host.ts'));

  const exportControl = await ruleExportControlFailures();
  if (exportControl.length > 0) {
    err(`CONTROL FAILED: assertRuleExport: ${exportControl.join('; ')}`);
    return 1;
  }

  if (!Array.isArray(RULE_IDS) || !Array.isArray(RULE_INSTANCES)) {
    err(
      'VACUOUS INPUT: scripts/data/source-rules.ts did not export RULE_IDS/RULE_INSTANCES arrays'
    );
    return 1;
  }

  const enabled = new Set(RULE_IDS);
  const registered = new Set([...enabled, ...Object.keys(KNOWN_OFF)]);

  // Is `ruleId` enabled at `relPath`, per source-rules.ts's OWN files/ignores -- not eslint.config.js's. This replaces `calculateConfigForFile` for the enablement check below: a rule this table lists never existed in eslint.config.js at all (both `custom/e2e-expect-expect` and `custom/no-unused-underscore-var` are net-new host-only ports), so asking the real ESLint config whether it is "on" always says no, regardless of path -- the wrong tool now that source-rules.ts is the universe.
  //
  // ONE ruleId CAN HAVE SEVERAL RuleInstance entries (source-rules.ts's own docstring: "one entry per (rule, effective scope, effective options) triple"), e.g. `custom/no-positional-cli-syntax-source` has a separate instance for the CLI tree, the account-web tree and the www tree. A path is enabled for the rule if it matches ANY of that rule's instances, so this groups by ruleId into an ARRAY rather than keeping only the last one -- a `Map` built straight from `[ruleId, instance]` pairs silently drops every instance but the last for a rule with more than one, which read as "not enabled" for every OTHER instance's own paths.
  const ruleInstancesById = new Map();
  for (const instance of RULE_INSTANCES) {
    const list = ruleInstancesById.get(instance.ruleId) ?? [];
    list.push(instance);
    ruleInstancesById.set(instance.ruleId, list);
  }
  const inScope = (info, posix) =>
    info.files.some((g) => matchesEslintGlob(posix, g)) &&
    !(info.ignores ?? []).some((g) => matchesEslintGlob(posix, g));
  function isEnabledAtPath(ruleId, relPath) {
    const instances = ruleInstancesById.get(ruleId);
    if (!instances || instances.length === 0) return false;
    const posix = relPath.split(path.sep).join('/');
    if (isGloballyIgnored(posix)) return false;
    return instances.some((info) => inScope(info, posix));
  }

  // The host-backed stand-in for the ESLint instance this gate used to drive. With no `overrides` it runs every table entry in scope for the file (the "in-config" mode); with `overrides` ({ruleId: options[]}) it runs exactly those rules, whether or not the table enables them -- how a parked rule, an option-dir probe and an isolated specimen are all reached.
  const loadRule = makeRuleLoader((modulePath) => import(path.join(ROOT, modulePath)));
  const camel = (name) => name.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
  const targetFor = async (ruleId, options) => {
    const info = ruleInstancesById.get(ruleId)?.[0];
    if (info) {
      return {
        ruleId,
        kind: info.kind,
        rule: await loadRule(info.modulePath, info.exportName),
        options,
      };
    }
    const parked = KNOWN_OFF_MODULES[ruleId];
    if (!parked) return null;
    return {
      ruleId,
      kind: 'json',
      rule: await loadRule(parked, camel(ruleId.split('/')[1])),
      options,
    };
  };
  class HostLinter {
    constructor(overrides = null) {
      this.overrides = overrides;
    }
    async lintText(code, { filePath }) {
      const posix = path.relative(ROOT, filePath).split(path.sep).join('/');
      const targets = [];
      if (this.overrides) {
        for (const [ruleId, options] of Object.entries(this.overrides)) {
          const target = await targetFor(ruleId, options);
          if (target) targets.push(target);
        }
      } else if (!isGloballyIgnored(posix)) {
        for (const info of RULE_INSTANCES.filter((i) => inScope(i, posix))) {
          targets.push({
            ruleId: info.ruleId,
            kind: info.kind,
            rule: await loadRule(info.modulePath, info.exportName),
            options: info.options ?? [],
          });
        }
      }
      const messages = [];
      for (const target of targets) {
        const run = { filename: filePath, cwd: ROOT, options: target.options };
        try {
          const found =
            target.kind === 'json'
              ? host.runJsonRule(target.rule, code, run)
              : host.runSourceRule(target.rule, code, run);
          for (const f of found) messages.push({ ruleId: target.ruleId, message: f.message });
        } catch (error) {
          messages.push({ fatal: true, message: thrownMessage(error) });
        }
      }
      return [{ messages }];
    }
  }

  if (registered.size < MIN_REGISTERED) {
    err(
      `VACUOUS INPUT: only ${registered.size} rule(s) known between scripts/data/source-rules.ts's\n` +
        `RULE_IDS and this file's KNOWN_OFF (floor ${MIN_REGISTERED}). A table that resolves to\n` +
        'nothing proves nothing and exits 0, which is exactly what a healthy repo looks like.'
    );
    return 1;
  }
  if (enabled.size < MIN_ENABLED) {
    err(
      `VACUOUS INPUT: only ${enabled.size} of ${registered.size} known rule(s) are enabled\n` +
        `(RULE_IDS, floor ${MIN_ENABLED}). Proving a handful of rules live while the rest are off\n` +
        'is not evidence the rule set works.'
    );
    return 1;
  }

  // DEAD-WIRING CONTROL, from disk rather than from an ESLint plugin walk: a
  // rule module that exists under eslint-rules/ but is wired into neither
  // RULE_INSTANCES (enabled) nor KNOWN_OFF_MODULES (parked, documented) is the
  // same defect the eslint.config.js walk used to catch -- an import behind a
  // rule nobody runs -- just found by scanning the files instead of the config.
  const wiredModules = new Set(RULE_INSTANCES.map((r) => r.modulePath));
  const ruleFiles = allRuleModuleFiles(path.join(ROOT, 'eslint-rules'));
  const knownOffModulePaths = new Set(Object.values(KNOWN_OFF_MODULES));
  const undocumented = ruleFiles.filter((f) => !wiredModules.has(f) && !knownOffModulePaths.has(f));
  const knownOff = Object.keys(KNOWN_OFF).sort((a, b) => Number(a > b) - Number(a < b));
  const staleKnownOffModules = Object.entries(KNOWN_OFF_MODULES)
    .filter(([ruleId]) => !(ruleId in KNOWN_OFF))
    .map(([ruleId]) => ruleId);
  const missingKnownOffFiles = Object.entries(KNOWN_OFF_MODULES).filter(
    ([, modulePath]) => !fs.existsSync(path.join(ROOT, modulePath))
  );
  // The sweep above reads disk-present files only, so a wired module deleted from disk would drop out of it silently: name it here.
  const missingWiredFiles = [...wiredModules].filter((m) => !fs.existsSync(path.join(ROOT, m)));
  if (missingWiredFiles.length > 0) {
    err(`${missingWiredFiles.length} RULE_INSTANCES module(s) name a file that no longer exists:`);
    for (const modulePath of missingWiredFiles) err(`    ${modulePath}`);
    err("  Restore the rule file, or drop it from scripts/data/source-rules.ts's RULE_INSTANCES.");
    return 1;
  }
  if (undocumented.length > 0) {
    err(
      `${undocumented.length} rule module file(s) under eslint-rules/ are wired into NEITHER\n` +
        "scripts/data/source-rules.ts's RULE_INSTANCES nor this file's KNOWN_OFF_MODULES. That is\n" +
        'dead wiring: a rule file nobody runs. Either add it to source-rules.ts (and a matrix\n' +
        'specimen here) or delete it; if it is deliberately parked, add it to KNOWN_OFF and\n' +
        'KNOWN_OFF_MODULES with the reason.'
    );
    for (const file of undocumented) err(`    ${file}`);
    return 1;
  }
  if (staleKnownOffModules.length > 0) {
    err(
      `${staleKnownOffModules.length} KNOWN_OFF_MODULES entry(ies) name a ruleId no longer in\n` +
        'KNOWN_OFF. Keep both maps in sync, or drop the entry if the rule was deleted.'
    );
    for (const rule of staleKnownOffModules) err(`    ${rule}`);
    return 1;
  }
  if (missingKnownOffFiles.length > 0) {
    err(
      `${missingKnownOffFiles.length} KNOWN_OFF_MODULES entry(ies) name a file that no longer exists:`
    );
    for (const [rule, modulePath] of missingKnownOffFiles) err(`    ${rule} -> ${modulePath}`);
    err('  The rule was deleted; drop it from both KNOWN_OFF and KNOWN_OFF_MODULES.');
    return 1;
  }

  // SET EQUALITY against the matrix, both directions.
  const matrixKeys = new Set(Object.keys(MATRIX));
  const unproven = [...enabled]
    .filter((r) => !matrixKeys.has(r))
    .sort((a, b) => Number(a > b) - Number(a < b));
  const stale = [...matrixKeys]
    .filter((r) => !enabled.has(r))
    .sort((a, b) => Number(a > b) - Number(a < b));
  if (unproven.length > 0) {
    err(
      `${unproven.length} enabled rule(s) have no specimen here, so nothing proves they can fire:`
    );
    for (const rule of unproven) err(`    ${rule}`);
    err('  Add one to MATRIX: a probe path inside the enabling glob, and input that MUST trip it.');
  }
  if (stale.length > 0) {
    err(
      `${stale.length} stale matrix entry(ies): a specimen for a rule no longer enabled anywhere:`
    );
    for (const rule of stale) err(`    ${rule}`);
    err('  Either re-enable the rule, or move it to KNOWN_OFF with a written reason.');
  }
  if (unproven.length > 0 || stale.length > 0) return 1;

  const inConfig = new HostLinter();

  // ------------------------------------------------------------------------- The temp fixture for the two cross-file locale rules. NEVER inside a locales tree: those rules enumerate languages by listing localesDir, so a directory planted there becomes a fourteenth language for every i18n rule and for the locale-set gates that read @rediacc/locales.
  // -------------------------------------------------------------------------
  const fixtureRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lint-liveness-'));
  try {
    const asymmetric = path.join(fixtureRoot, 'asymmetric');
    const symmetric = path.join(fixtureRoot, 'symmetric');
    for (const [dir, en, tr] of [
      // tr is MISSING "b" -> both rules must fire.
      [asymmetric, { a: 'x', b: 'y' }, { a: 'x' }],
      // Same key set, different values -> both rules must stay silent. The English side has to shrink too: leaving en at two keys here makes the "control" fixture asymmetric and the control fires, which is how the first draft of this file discovered its own bug.
      [symmetric, { a: 'x' }, { a: 'y' }],
    ]) {
      await fs.promises.mkdir(path.join(dir, 'en'), { recursive: true });
      await fs.promises.mkdir(path.join(dir, 'tr'), { recursive: true });
      await fs.promises.writeFile(path.join(dir, 'en', 'common.json'), JSON.stringify(en));
      await fs.promises.writeFile(path.join(dir, 'tr', 'common.json'), JSON.stringify(tr));
    }

    const optionRules = [...matrixKeys].filter((r) => MATRIX[r].mode === 'option-dir');
    const optionInstance = (dir) =>
      new HostLinter(Object.fromEntries(optionRules.map((r) => [r, [MATRIX[r].options(dir)]])));

    // --------------------------------------------------------------------- CONTROLS. One per execution mode, all inline on every run, none behind a flag: a mode nobody remembers to run is how a control stops controlling anything. If any of these FIRES, the harness cannot tell firing from not firing and every verdict below it is meaningless.
    // ---------------------------------------------------------------------
    const controlFailures = [];

    // 1. override path: sorted-keys on already-sorted input (severity forced on through an override, since the rule is off by documented decision).
    {
      const probe = new HostLinter({ 'i18n/sorted-keys': [] });
      const { fired } = firedRuleIds(
        await probe.lintText(JSON.stringify({ a: '1', b: '2' }, null, 2), {
          filePath: path.join(ROOT, 'packages/www/src/i18n/translations/tr.json'),
          warnIgnored: false,
        })
      );
      if (fired.has('i18n/sorted-keys')) {
        controlFailures.push("override: i18n/sorted-keys 'fired' on ALREADY-SORTED input");
      }
    }

    // 1b. in-config mode proper: the shared instance with NO overrides, which runs every table entry in scope for the file. Sorted JSON is clean for every rule the table runs there.
    {
      const { fired } = firedRuleIds(
        await inConfig.lintText(JSON.stringify({ a: '1', b: '2' }, null, 2), {
          filePath: path.join(ROOT, 'packages/www/src/i18n/translations/tr.json'),
          warnIgnored: false,
        })
      );
      for (const rule of fired) {
        controlFailures.push(
          `in-config: ${rule} 'fired' on ALREADY-SORTED input with no overrides`
        );
      }
    }

    // 2. option-override mode: a SYMMETRIC fixture must silence both.
    {
      const probe = optionInstance(symmetric);
      const { fired } = firedRuleIds(
        await probe.lintText(JSON.stringify({ a: 'x', b: 'y' }, null, 2), {
          filePath: path.join(ROOT, EN_CLI),
          warnIgnored: false,
        })
      );
      for (const rule of optionRules) {
        if (fired.has(rule)) {
          controlFailures.push(`option-override: ${rule} 'fired' on a SYMMETRIC locale fixture`);
        }
      }
    }

    // 3. isolated mode: a conforming/clean specimen must stay silent, for
    // EVERY isolated-mode rule. Originally just custom/e2e-test-naming-
    // convention; now also the two net-new host-only ports that never
    // existed in eslint.config.js at all (custom/e2e-expect-expect,
    // custom/no-unused-underscore-var), which is why this loop is generic
    // over `matrixKeys` rather than one hard-coded rule.
    const isolatedRuleIds = [...matrixKeys]
      .filter((r) => (MATRIX[r].mode ?? 'in-config') === 'isolated')
      .sort((a, b) => Number(a > b) - Number(a < b));
    for (const ruleId of isolatedRuleIds) {
      if (!ruleInstancesById.get(ruleId)?.[0]) {
        err(`${ruleId} has no RULE_INSTANCES entry, so the isolated probe has nothing to run.`);
        return 1;
      }
    }
    const isolated = new HostLinter(Object.fromEntries(isolatedRuleIds.map((r) => [r, []])));
    for (const ruleId of isolatedRuleIds) {
      const entry = MATRIX[ruleId];
      if (entry.controlCode === undefined) continue;
      const { fired } = firedRuleIds(
        await isolated.lintText(entry.controlCode, {
          filePath: path.join(ROOT, entry.enabledAt),
          warnIgnored: false,
        })
      );
      if (fired.has(ruleId)) {
        controlFailures.push(`isolated: ${ruleId} fired on a CONFORMING/clean specimen`);
      }
    }

    if (controlFailures.length > 0) {
      err('CONTROL FAILED: this harness cannot distinguish firing from not firing.');
      for (const line of controlFailures) err(`    ${line}`);
      err('Refusing a verdict. Every "the rule fired" below would be unfalsifiable.');
      return 1;
    }

    // --------------------------------------------------------------------- The matrix run. ---------------------------------------------------------------------
    const dead = [];
    const specimenStale = [];
    const didNotParse = [];
    const notEnabledAtProbe = [];

    const optionProbe = optionInstance(asymmetric);

    for (const ruleId of [...matrixKeys].sort((a, b) => Number(a > b) - Number(a < b))) {
      const entry = MATRIX[ruleId];
      const mode = entry.mode ?? 'in-config';

      // Precondition FIRST. A stale specimen going silent is indistinguishable
      // from a dead rule, and calling it dead is a false accusation.
      if (entry.precondition) {
        const problem = entry.precondition();
        if (problem) {
          specimenStale.push([ruleId, problem]);
          continue;
        }
      }

      // Is the rule actually on at the probe path, per source-rules.ts's own
      // files/ignores? "Enabled in some block" is a candidate, not a
      // verdict: two of these ruleIds have no eslint.config.js entry at all
      // to ask calculateConfigForFile instead.
      const enablementPath = mode === 'isolated' ? entry.enabledAt : entry.filePath;
      if (!isEnabledAtPath(ruleId, enablementPath)) {
        notEnabledAtProbe.push([ruleId, enablementPath]);
        continue;
      }

      // Every mode names its instance. A mode with no instance throws: falling back to the shared one would probe the rule with the wrong config and report a verdict about it.
      const instance = { 'in-config': inConfig, 'option-dir': optionProbe, isolated }[mode];
      if (instance === undefined)
        throw new Error(`${ruleId}: matrix mode '${mode}' has no probe instance`);
      const { fired, fatals } = firedRuleIds(
        await instance.lintText(entry.code, {
          filePath: path.join(ROOT, entry.filePath),
          warnIgnored: false,
        })
      );
      if (!fired.has(ruleId) && fatals.length > 0) {
        didNotParse.push([ruleId, entry.filePath, fatals[0]]);
        continue;
      }
      if (!fired.has(ruleId)) dead.push(ruleId);
    }

    // --------------------------------------------------------------------- Reachability. For a rule that can only report on JSX, "enabled" is not "can ever report": require-testid is 'error' repo-wide and protects zero files, because every tsx/jsx path in the tree turns it off. ---------------------------------------------------------------------
    const candidates = [...jsxCandidates(trackedFiles(), new Map()).values()];
    // A sweep over zero files declares every JSX rule unreachable, and one of them is SUPPOSED to be unreachable, so the degenerate case would look partly correct. Floor it. Today: ~30 directory representatives.
    if (candidates.length < MIN_JSX_DIRS) {
      err(
        `VACUOUS INPUT: the JSX sweep found only ${candidates.length} directory representative(s)\n` +
          `(floor ${MIN_JSX_DIRS}). Over an empty candidate set every JSX-only rule reads as\n` +
          'unreachable, which is the same answer a correct sweep gives for one of them.'
      );
      return 1;
    }
    const reach = new Map([...REQUIRES_JSX].map((r) => [r, 0]));
    for (const rel of candidates) {
      for (const rule of REQUIRES_JSX) {
        if (isEnabledAtPath(rule, rel)) reach.set(rule, reach.get(rule) + 1);
      }
    }
    const unreachable = [...reach].filter(([, n]) => n === 0).map(([r]) => r);
    const newlyUnreachable = unreachable.filter((r) => !(r in KNOWN_UNREACHABLE));
    const nowReachable = Object.keys(KNOWN_UNREACHABLE).filter((r) => !unreachable.includes(r));

    // --------------------------------------------------------------------- Verdicts. Each shape gets its OWN message, because "dead" is the one accusation that must never be made loosely. ---------------------------------------------------------------------
    if (specimenStale.length > 0) {
      for (const [ruleId, problem] of specimenStale) {
        err(
          `SPECIMEN STALE: ${ruleId}: ${problem}.\n` +
            '  Update the specimen; this is NOT evidence the rule is dead.'
        );
      }
    }
    if (didNotParse.length > 0) {
      for (const [ruleId, file, message] of didNotParse) {
        err(
          `SPECIMEN DID NOT PARSE: ${ruleId} at ${file}: ${message}\n` +
            '  A fatal parse error runs ZERO rules, so this says nothing about the rule.'
        );
      }
    }
    if (notEnabledAtProbe.length > 0) {
      for (const [ruleId, file] of notEnabledAtProbe) {
        err(
          `PROBE PATH DOES NOT ENABLE THIS RULE: ${ruleId} resolves to severity 0 at ${file}.\n` +
            '  The specimen would be silent no matter how broken or healthy the rule is.\n' +
            '  Move the probe inside a path the enabling glob actually matches.'
        );
      }
    }
    if (dead.length > 0) {
      err(`${dead.length} ENABLED rule(s) did NOT fire on a violation they are supposed to catch:`);
      for (const rule of dead) err(`    ${rule}`);
      err(
        '  That is the sorted-keys defect again: enabled, and structurally unable to report.\n' +
          '  Fix the rule -- do not lower its severity to hide this.'
      );
    }
    if (newlyUnreachable.length > 0) {
      for (const rule of newlyUnreachable) {
        err(
          `ENABLED BUT UNREACHABLE: ${rule} is enabled but resolves to severity 0 at every\n` +
            '  real .tsx/.jsx path in the tree, and it can only report on JSX. It protects no file.\n' +
            '  Enable it where JSX actually lives, or turn it off and say so.'
        );
      }
    }
    if (nowReachable.length > 0) {
      for (const rule of nowReachable) {
        err(
          `STALE KNOWN_UNREACHABLE: ${rule} now resolves above severity 0 in ${reach.get(rule)}\n` +
            '  real .tsx/.jsx directory(ies) in the tree, so it can reach a file.\n' +
            '  Drop it from KNOWN_UNREACHABLE; the documented exception no longer applies.'
        );
      }
    }
    const belowFloor = [];
    for (const [rule, floor] of Object.entries(REACH_FLOOR)) {
      const got = reach.get(rule) ?? 0;
      if (got >= floor) continue;
      belowFloor.push(rule);
      err(
        `REACH REGRESSED: ${rule} now reaches only ${got} .tsx/.jsx directory(ies), below its\n` +
          `  floor of ${floor}. The UNREACHABLE check above cannot catch this: switching a rule\n` +
          '  off for ONE tree drops its coverage while leaving the count above zero, so the rule\n' +
          '  keeps "protecting" a corner of the repo and reads as healthy. That is the exact state\n' +
          "  require-testid sat in until 2026-08-15 -- 'error' repo-wide, off in both trees that\n" +
          '  contain JSX, protecting ZERO files. Re-enable the tree that was switched off, or\n' +
          '  lower the floor DELIBERATELY and say why here.'
      );
    }

    // ------------------------------------------------------------------- The biome half. Independent of everything above (it needs no ESLint
    // instance and no eslint.config.js), run here so one invocation gives one
    // combined verdict instead of two gates to remember to run. -------------------------------------------------------------------------
    const biomeHalf = await runBiomePluginLiveness();
    const biomeFailed = reportBiomeHalf(biomeHalf);

    if (
      specimenStale.length > 0 ||
      didNotParse.length > 0 ||
      notEnabledAtProbe.length > 0 ||
      dead.length > 0 ||
      newlyUnreachable.length > 0 ||
      nowReachable.length > 0 ||
      belowFloor.length > 0 ||
      biomeFailed
    ) {
      return 1;
    }

    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    console.log(
      `${matrixKeys.size} enabled custom/i18n rule(s) each fired on a planted violation ` +
        `(${registered.size} registered, ${knownOff.length} off by documented decision, ` +
        `${Object.keys(KNOWN_UNREACHABLE).length} enabled-but-unreachable and recorded); ` +
        `${3 + isolatedRuleIds.length} negative controls stayed silent; ${elapsed}s`
    );
    // The reach counts are printed rather than merely asserted: a reader can see at a glance that the sweep resolved real files, instead of taking a silent pass as proof that it ran.
    console.log(
      `  JSX reachability over ${candidates.length} directory representative(s): ` +
        [...reach].map(([r, n]) => `${r.replace('custom/', '')}=${n}`).join(', ')
    );
    for (const [rule, reason] of Object.entries(KNOWN_UNREACHABLE)) {
      console.log(`  RECORDED, not fixed: ${rule} -- ${reason}`);
    }
    console.log(
      `${biomeHalf.plugins} GritQL plugin(s) under biome-plugins/ fired on all ${biomeHalf.total} planted violation(s) ` +
        'at their real repo-relative paths under the verbatim biome.json, in a temp mirror (nothing written to the ' +
        `tree); ${biomeHalf.silent} silent specimen(s) and 1 control (a broken \`includes\`) stayed silent.`
    );
    return 0;
  } finally {
    // ALWAYS, including on an exception: the fixture is outside the repo, but a leaked temp tree is still litter and the cleanup path must not depend on the happy path being taken.
    await fs.promises.rm(fixtureRoot, { recursive: true, force: true });
  }
}

process.exitCode = await main();
