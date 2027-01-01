/**
 * Controls for scripts/ci-runner/verify-changed.ts planSteps (run with `npx tsx`).
 *
 * Each case plans a change set against a fake file system, so no real file is read. The cases: a `.ts` file with a sibling test, a `.py` file, a file with no test, a package-less file, a www file, a scripts file, a tsconfig or package.json edit, and the closing summary (FAILED, PARTIAL for a skipped or bounded step, NOTHING RAN when every step skipped, NOT FINISHED past the bound, OK).
 * Then the pytest step: the narrow selection over a fake import graph (one hop, never the transitive closure; the cap; TOO BROAD), the repo pytest command (no system-python fallback, the repo's addopts kept, `-n` workers), the run bound, the one-run-per-tree lock, and the lease base a fixture repo resolves.
 * The style step is also driven end to end: the CLI runs against a fixture repo (`VERIFY_CHANGED_ROOT`) holding a NodeNext project, and an unordered import, a `.js`-less relative import and an unformatted file each exit non-zero while an ordered, typed, formatted file exits 0.
 * Wired into `npm run check:ci-runner-selftest`, which runs this file after the runner's own selftest.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { cacheDirFor } from '../typecheck-cache-dir';
import {
  budgetCut,
  changedFiles,
  checkMarkdown,
  classifyBound,
  DOC_RE,
  docGateReaders,
  docOnlyReason,
  exactGateReaders,
  exactRunsFor,
  expectOf,
  fileClass,
  floorGateReaders,
  floorReadersFor,
  floorReceipt,
  gateReaders,
  goStepCommand,
  leaseBase,
  literalNames,
  lockDir,
  lockFile,
  type ModuleFacts,
  markdownFindings,
  NOT_FINISHED_RC,
  narrowPytest,
  type PytestIo,
  patternGateReaders,
  planSteps,
  proseCorpus,
  pytestCommand,
  pytestIoFor,
  pytestRanFiles,
  pytestReach,
  QUEUE_DEFER_THRESHOLD,
  readLaneDurations,
  readVitestRan,
  receiptToWrite,
  releaseLock,
  resolveBase,
  resultLine,
  ruffBin,
  ruffFiles,
  runBounded,
  runGoStep,
  runHookScripts,
  runLanes,
  runPytest,
  runRuff,
  runTsxTests,
  type Step,
  secureLockDir,
  siblingTest,
  stepDeadline,
  summarize,
  TSX_TEST_CAP,
  tagOnlyPackages,
  takeLock,
  tsxTestsFor,
  unmappedFiles,
  unmappedReport,
  vacuousLine,
  vitestPlan,
  vitestRanFiles,
  WWW_DOC_GATES,
  WWW_DOCS_PREFIX,
  wrapperGateReaders,
  wrapperModules,
  writeDeferral,
} from '../verify-changed';

/** The repository root, from this file's own path, never the launch directory (review a0b74b14.2). */
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
/** The real gate lock, from the repo root, so the file runs from any launch directory. */
const REAL_LOCK = path.join(REPO_ROOT, 'scripts/ci-runner/gates.lock.json');

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

// The fake tree's paths are composed from real directories: written whole they read as claims about this repository to check:ci-paths-exist, which reports every one as dead.
const PKG_CLI = 'packages/cli';
const SCRIPTS = 'scripts';
const CLI = `${PKG_CLI}/src`;
const WWW = 'packages/www/src';
const FS = new Set([
  `${CLI}/a.ts`,
  `${CLI}/__tests__/a.test.ts`,
  `${CLI}/b.ts`,
  `${WWW}/w.ts`,
  'tools/x.ts',
  'tools/x.txt',
  'scripts/ci-runner/c.ts',
]);
const exists = (p: string): boolean => FS.has(p);
const kinds = (files: string[]): string[] => planSteps(files, exists).map((s) => s.kind);
const labels = (files: string[]): string[] => planSteps(files, exists).map((s) => s.label);

check(
  'sibling lookup finds __tests__/<name>.test.ts',
  siblingTest(`${CLI}/a.ts`, exists) === `${CLI}/__tests__/a.test.ts`
);

const ts = planSteps([`${CLI}/a.ts`], exists);
check(
  'ts with sibling: vitest runs the sibling, then one typecheck, then the style step',
  ts.length === 3 &&
    ts[0].kind === 'vitest' &&
    ts[0].label.includes('src/__tests__/a.test.ts') &&
    !ts[0].label.includes('related') &&
    ts[1].kind === 'typecheck' &&
    ts[1].label === 'typecheck packages/cli/tsconfig.test.json' &&
    ts[2].kind === 'style'
);

// A renet Go file runs `go test` on its own package, never reads as NOTHING RAN (lease d778be9d-1753).
const goFs = new Set([
  'private/renet/pkg/rehearse/kube/rehearse.go',
  'private/renet/pkg/rehearse/kube/rehearse_test.go',
  'private/renet/cmd/renet/a_test.go',
  'private/renet/pkg/rehearse/kube/testdata/fixture.go',
]);
const goPlan = planSteps([...goFs], (p) => goFs.has(p));
check(
  'renet Go files: one go step over each changed package (testdata maps to its package), no pytest step, an argv and no shell string',
  goPlan.length === 1 &&
    goPlan[0].kind === 'go' &&
    goPlan[0].label === 'go test private/renet (./cmd/renet ./pkg/rehearse/kube)' &&
    goPlan[0].cwd === 'private/renet' &&
    goPlan[0].pkgs.join(' ') === './cmd/renet ./pkg/rehearse/kube' &&
    !('run' in goPlan[0])
);

// A deleted Go file still plans its package (review 072c885a.2); a hostile directory name stays one argv element (072c885a.1).
const hostile = 'private/renet/pkg/$(touch pwned);x/a.go';
const delPlan = planSteps(['private/renet/pkg/gone/a.go', hostile], () => false);
check(
  'a deleted renet Go file plans its package, and a hostile directory name is one argv element, never a shell string',
  delPlan.length === 1 &&
    delPlan[0].kind === 'go' &&
    delPlan[0].pkgs.includes('./pkg/gone') &&
    delPlan[0].pkgs.includes('./pkg/$(touch pwned);x') &&
    !('run' in delPlan[0])
);

// A config file only a gate reads maps to that gate's step (lease d778be9d-1474, land floor VACUOUS).
const GATE_CFG = '.ci/config/settings-ui-lint-exclusions.json';
const readers = new Map([[GATE_CFG, ['npm run check:ci-settings-ui-lint-exclusions']]]);
const gateOnly = planSteps([GATE_CFG], (p) => p === GATE_CFG, readers);
check(
  "a .ci/config file a gate reads plans that gate's run command",
  gateOnly.length === 1 &&
    gateOnly[0].kind === 'gate' &&
    gateOnly[0].label === 'gate npm run check:ci-settings-ui-lint-exclusions'
);
check(
  'control: the same file with no reader plans no gate, only the pytest literal selection (vacuous unless a test names it)',
  JSON.stringify(planSteps([GATE_CFG], (p) => p === GATE_CFG).map((s) => s.kind)) ===
    JSON.stringify(['pytest'])
);
// Review 8ad4bc29.2: a lease that deletes a config its gate reads must run that gate, which proves nothing still needs the file; the reader list comes from the lock, never from the file's existence.
const deleted = planSteps([GATE_CFG], () => false, readers);
check(
  "a deleted .ci/config file a gate reads plans that gate's run command",
  deleted.length === 1 &&
    deleted[0].kind === 'gate' &&
    deleted[0].label === 'gate npm run check:ci-settings-ui-lint-exclusions'
);
check(
  'control: a deleted config with no reader plans nothing',
  planSteps([GATE_CFG], () => false).length === 0
);
check(
  'control: a file outside .ci/config never maps to a config-reader gate',
  !planSteps(['biome.json'], () => true, new Map([['biome.json', ['x']]])).some(
    (s) => s.kind === 'gate'
  )
);
const realReaders = gateReaders(REAL_LOCK);
check(
  'the real lock maps settings-ui-lint-exclusions.json to its gate',
  realReaders.get(GATE_CFG)?.includes('npm run check:ci-settings-ui-lint-exclusions') === true
);

const locale = planSteps(['private/account/web/src/i18n/locales/de/common.json'], exists);
check(
  'an account locale catalog plans the i18n vitest step instead of nothing (control: it was VACUOUS)',
  locale.length === 1 && locale[0].kind === 'vitest' && locale[0].label.includes('src/i18n')
);
check(
  'a www or cli json is still not a locale catalog step',
  planSteps(['packages/www/src/i18n/translations/en.json'], exists).length === 0
);
check(
  'a cli locale json is not an account locale catalog step either',
  planSteps(['packages/cli/src/i18n/locales/en/common.json'], exists).filter(
    (s) => s.kind === 'vitest' && s.label.includes('src/i18n')
  ).length === 0
);

check(
  'py file: one pytest step and one ruff step, no typecheck',
  JSON.stringify(kinds(['.ci/rediacc_ci/x.py'])) === JSON.stringify(['pytest', 'ruff'])
);
// #a9525646: the ruff step lints check:ci-python-lint's set, the changed `.py` outside `private/` (submodules carry their own CI).
check(
  "ruff step: the changed console .py files, never a submodule's, never a non-.py file",
  JSON.stringify(ruffFiles(['.ci/b.py', 'private/account/x.py', 'a.ts', '.claude/a.py'])) ===
    JSON.stringify(['.ci/b.py', '.claude/a.py']) &&
    planSteps(['private/account/x.py'], () => true).every((s) => s.kind !== 'ruff')
);

const none = planSteps([`${CLI}/b.ts`], exists);
check(
  'ts with no test: vitest related fallback, never a bare run',
  none[0]?.kind === 'vitest' && none[0].label.startsWith('vitest related packages/cli')
);

check(
  'package with no vitest and no project (www): only the pytest literal selection and the style step',
  JSON.stringify(kinds([`${WWW}/w.ts`])) === JSON.stringify(['pytest', 'style'])
);

check(
  'package-less file: only the pytest literal selection and the style step, no typecheck or vitest',
  JSON.stringify(kinds(['tools/x.ts', 'tools/x.txt'])) === JSON.stringify(['pytest', 'style'])
);
check(
  'style step names only the changed JS/TS files that exist',
  JSON.stringify(
    (
      planSteps(['tools/x.ts', 'tools/x.txt', 'tools/gone.ts'], exists).find(
        (s) => s.kind === 'style'
      ) as { files: string[] } | undefined
    )?.files
  ) === JSON.stringify(['tools/x.ts'])
);

check('control: a file that does not exist joins no step', kinds(['tools/gone.txt']).length === 0);

check(
  'scripts file: typecheck of scripts/tsconfig.json then style, no vitest',
  JSON.stringify(kinds(['scripts/ci-runner/c.ts'])) === JSON.stringify(['typecheck', 'style']) &&
    labels(['scripts/ci-runner/c.ts'])[0] === 'typecheck scripts/tsconfig.json'
);

check(
  'tsconfig edit in a project: typecheck of that project, no vitest',
  JSON.stringify(labels([`${PKG_CLI}/tsconfig.test.json`])) ===
    JSON.stringify(['typecheck packages/cli/tsconfig.test.json'])
);

check(
  'package.json edit in a project: typecheck of that project',
  JSON.stringify(labels([`${SCRIPTS}/package.json`])) ===
    JSON.stringify(['typecheck scripts/tsconfig.json'])
);

check('summary: all ran and passed is OK rc 0', summarize([{ rc: 0 }]).line === 'verify: OK');
check(
  'summary: a skipped step is PARTIAL, never OK',
  summarize([{ rc: 0 }, { rc: 0, skipped: true }]).line.startsWith('verify: PARTIAL') &&
    summarize([{ rc: 0 }, { rc: 0, skipped: true }]).rc === 0
);
{
  // Review f1eaa9ab.3: a bounded pytest selection ran only part of what it selected, so the run is PARTIAL with rc 1 (land_queue reads any rc other than 0 as a red floor and defers the lease), and the closing line never matches land_queue's step-line shape `verify: rc=<n> ...`.
  const part = summarize([{ rc: 0 }, { rc: 0, partial: true }]);
  check(
    'summary: a bounded (partial) step is PARTIAL rc 1, never OK and never rc 0',
    part.line.startsWith('verify: PARTIAL') && part.rc === 1
  );
  check(
    'summary: the PARTIAL line is no step line, so the land floor parser skips it',
    !/^verify: rc=-?\d+ /.test(part.line)
  );
  check(
    'summary: a failed step still outranks a partial one',
    summarize([{ rc: 1 }, { rc: 0, partial: true }]).line === 'verify: FAILED (1 step(s))'
  );
}
{
  // Operator ruling 2026-12-17 ("Uncap in queue, defer huge ones"): a writer's bounded run and a queue floor's deferral both close green, and neither closing line has the step-line shape land_queue parses.
  type Rows = Parameters<typeof summarize>[0];
  const bounded = summarize([{ rc: 0 }, { rc: 0, partial: true, bounded: 30 }] as Rows);
  check(
    'summary: a bounded writer run closes OK (bounded: N files left to the landing floor) rc 0',
    bounded.line === 'verify: OK (bounded: 30 files left to the landing floor)' && bounded.rc === 0
  );
  const deferred = summarize([{ rc: 0 }, { rc: 0, deferred: ['a.py', 'b.py'] }] as Rows);
  check(
    'summary: a queue floor with deferred files closes OK, N deferred to the batch gate rc 0',
    deferred.line === 'verify: OK, 2 deferred to the batch gate' && deferred.rc === 0
  );
  check(
    'summary: the bounded and deferred lines are no step lines',
    !/^verify: rc=-?\d+ /.test(bounded.line) && !/^verify: rc=-?\d+ /.test(deferred.line)
  );
  check(
    'summary: a failed step outranks a bounded or deferred one',
    summarize([{ rc: 1 }, { rc: 0, partial: true, bounded: 5 }] as Rows).rc === 1 &&
      summarize([{ rc: 1 }, { rc: 0, deferred: ['a.py'] }] as Rows).rc === 1
  );
}
check(
  'summary: every step skipped ran nothing, so NOTHING RAN rc 1, never green',
  summarize([{ rc: 0, skipped: true }]).line.startsWith('verify: NOTHING RAN') &&
    summarize([{ rc: 0, skipped: true }]).rc === 1 &&
    summarize([
      { rc: 0, skipped: true },
      { rc: 0, skipped: true },
    ]).rc === 1
);
// A doc-only change set (lease d778be9d-1717, #881a09a6): one account doc and the www locale pages of one doc planned only the pytest literal selection, which skipped, so the floor read NOTHING RAN rc 1 and the land queue deferred the lease for ever. A doc now plans the steps that judge it.
{
  const ACCOUNT_DOC = 'private/account/docs/security/on-call.md';
  const WWW_PAGE = `${WWW_DOCS_PREFIX}en/sheet.md`;
  const AGENT_DOC = 'docs/agent-reference/x.md';
  const docFs = new Set([ACCOUNT_DOC, WWW_PAGE, `${WWW_DOCS_PREFIX}de/sheet.md`, AGENT_DOC]);
  const docExists = (p: string): boolean => docFs.has(p);
  const realLock = REAL_LOCK;
  const docs = { prose: proseCorpus(REPO_ROOT), gates: docGateReaders(realLock) };
  const plan = planSteps(
    [ACCOUNT_DOC, WWW_PAGE, `${WWW_DOCS_PREFIX}de/sheet.md`],
    docExists,
    new Map(),
    undefined,
    new Map(),
    undefined,
    docs
  );
  const ran = plan.filter((st) => st.kind !== 'pytest');
  check(
    'doc-only change: the www pages and the account doc plan the markdown step, prose style on the corpus pages and every www doc gate, never only the pytest selection',
    ran.length > 0 &&
      plan.some(
        (st) => st.kind === 'markdown' && st.files.length === 3 && st.files.includes(ACCOUNT_DOC)
      ) &&
      plan.some(
        (st) => st.kind === 'prose' && st.files.length === 2 && !st.files.includes(ACCOUNT_DOC)
      ) &&
      plan.filter((st) => st.kind === 'gate').length === WWW_DOC_GATES.length
  );
  // The summary of that run: the pytest step skipped, the doc steps ran, so PARTIAL rc 0, not NOTHING RAN.
  check(
    'doc-only change: a skipped pytest selection beside the doc steps is PARTIAL rc 0, never NOTHING RAN',
    summarize([{ rc: 0, skipped: true }, ...ran.map(() => ({ rc: 0 }))]).rc === 0
  );
  check(
    'doc-only change: an account doc alone (outside the prose corpus, no gate) still runs the markdown step',
    planSteps([ACCOUNT_DOC], docExists, new Map(), undefined, new Map(), undefined, docs).some(
      (st) => st.kind === 'markdown'
    )
  );
  check(
    'doc gates: a deleted www page still plans its gates (structure parity notices the lost page), and nothing else',
    JSON.stringify(
      planSteps(
        [`${WWW_DOCS_PREFIX}fr/gone.md`],
        docExists,
        new Map(),
        undefined,
        new Map(),
        undefined,
        docs
      ).map((st) => st.kind)
    ) === JSON.stringify([...WWW_DOC_GATES.map(() => 'gate')])
  );
  // CONTROL: the rule NOTHING RAN rc 1 exists for code; an unmapped code file still plans only the pytest selection, which then reads NOTHING RAN rc 1.
  const codeOnly = planSteps(
    ['tools/x.txt'],
    exists,
    new Map(),
    undefined,
    new Map(),
    undefined,
    docs
  );
  check(
    'control: a code change no step maps still plans only the pytest selection, and an empty selection is NOTHING RAN rc 1',
    JSON.stringify(codeOnly.map((st) => st.kind)) === JSON.stringify(['pytest']) &&
      summarize([{ rc: 0, skipped: true }]).rc === 1
  );
  check(
    'DOC_RE takes .md and .mdx, not .txt',
    DOC_RE.test('a.md') && DOC_RE.test('a.mdx') && !DOC_RE.test('a.txt')
  );
  // The gate ids are read from the real lock by id: a renamed or expensive gate would drop a judge silently.
  const lock = JSON.parse(fs.readFileSync(realLock, 'utf8')) as ({
    id: string;
    run?: string;
  } & Record<string, unknown>)[];
  const costly = ['slow', 'heavy', 'needs', 'writesTree', 'mutex', 'env', 'when', 'ciOnly'];
  check(
    'every www doc gate is registered with a run command and is floor-cheap, or slow with a budget of a minute at most',
    WWW_DOC_GATES.every((id) => {
      const g = lock.find((x) => x.id === id);
      const brief =
        id === 'check:ci-docs-proofs' && typeof g?.budgetS === 'number' && g.budgetS <= 60;
      return (
        g?.run !== undefined && costly.every((k) => g[k] === undefined || (k === 'slow' && brief))
      );
    }) && docs.gates.get(WWW_DOCS_PREFIX)?.length === WWW_DOC_GATES.length
  );
  check(
    'prose corpus: a www page and an agent-reference doc are in, a private/account doc and a .txt are out',
    docs.prose(WWW_PAGE) &&
      docs.prose(AGENT_DOC) &&
      !docs.prose(ACCOUNT_DOC) &&
      !docs.prose('docs/x.txt')
  );
  check(
    'prose corpus: no rules file admits nothing',
    !proseCorpus(path.join(os.tmpdir(), 'no-such-root'))('docs/a.md')
  );
  const badRules = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-badrules-'));
  try {
    fs.mkdirSync(path.join(badRules, '.ci/config'), { recursive: true });
    fs.writeFileSync(path.join(badRules, '.ci/config/prose-style-rules.json'), '{ not json');
    let msg = '';
    try {
      proseCorpus(badRules);
    } catch (e) {
      msg = String(e);
    }
    check(
      'prose corpus: a malformed rules file fails loudly, naming the file',
      msg.includes('prose-style-rules.json')
    );
  } finally {
    fs.rmSync(badRules, { recursive: true, force: true });
  }
  check(
    'markdownFindings: a malformed percent escape in a link does not throw',
    (() => {
      try {
        return markdownFindings('docs/a.md', '[x](report-50%.md)\n', () => true).length === 0;
      } catch {
        return false;
      }
    })()
  );
  const md = (text: string, have: string[] = []): string[] =>
    markdownFindings('docs/a/page.md', text, (p) => have.includes(p));
  check(
    'markdown: an unclosed fence is a finding; a closed one, a longer closer and ~~~ are not',
    md('x\n```bash\necho\n').length === 1 &&
      md('```bash\necho\n```\n').length === 0 &&
      md('````\n```\ninner\n```\n`````\n').length === 0 &&
      md('~~~\nx\n~~~\n').length === 0
  );
  check(
    'markdown: a relative link to a missing file is a finding; present files, anchors, URLs, site routes, mailto and links in code are not',
    JSON.stringify(md('see [b](./b.md) and [c](../c.md#top)', ['docs/a/b.md'])) ===
      JSON.stringify(['docs/a/page.md: relative link ../c.md#top names no file']) &&
      md(
        '[a](https://x.y) [b](/en/docs/x) [c](#here) [d](mailto:a@b.c) ![i](gone.png) `[e](gone.md)`\n```\n[f](gone.md)\n```\n[g](../c.md)',
        ['docs/c.md']
      ).length === 0
  );
  const mdRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-markdown-'));
  try {
    fs.writeFileSync(path.join(mdRoot, 'ok.md'), '# t\n\n[x](./ok.md)\n');
    fs.writeFileSync(path.join(mdRoot, 'bad.md'), '```\nopen\n');
    const ok = checkMarkdown(['ok.md'], mdRoot);
    const bad = checkMarkdown(['ok.md', 'bad.md'], mdRoot);
    check(
      'checkMarkdown: rc 0 naming the files read, rc 1 with the finding printed',
      ok.rc === 0 &&
        !ok.skipped &&
        bad.rc === 1 &&
        (bad.output ?? '').includes('bad.md:1: code fence')
    );
  } finally {
    fs.rmSync(mdRoot, { recursive: true, force: true });
  }
}
{
  const present = pytestCommand(['t.py'], REPO_ROOT, () => true, 4);
  const absent = pytestCommand(['t.py'], REPO_ROOT, () => false, 4);
  check(
    'pytest command: the repo uv-tools pytest when present, NO system-python fallback when absent',
    present?.cmd.endsWith('uv-tools/bin/pytest') === true && absent === undefined
  );
  // The repo's addopts carry `--dist loadgroup`, which XDIST_GROUP needs; clearing them (`-o addopts=`) also dropped -ra and the strict flags (review b4a5d570.1).
  check(
    'pytest command: the repo addopts are kept and xdist runs -n <workers>, capped by the file count',
    present !== undefined &&
      !present.args.includes('addopts=') &&
      !present.args.includes('-o') &&
      JSON.stringify(present.args) === JSON.stringify(['-q', '-n', '1', 't.py']) &&
      JSON.stringify(
        pytestCommand(
          ['a.py', 'b.py', 'c.py', 'd.py', 'e.py', 'f.py'],
          REPO_ROOT,
          () => true,
          4
        )?.args.slice(0, 3)
      ) === JSON.stringify(['-q', '-n', '4'])
  );
}
check(
  'summary: a step past the bound is NOT FINISHED rc 124, ahead of FAILED and NOTHING RAN',
  summarize([{ rc: 1 }, { rc: NOT_FINISHED_RC, notFinished: true }], 600).rc === 124 &&
    summarize([{ rc: NOT_FINISHED_RC, notFinished: true }], 600).line.startsWith(
      'verify: NOT FINISHED (1 step(s) passed the 600s bound'
    )
);

// The narrow selection, on a graph shaped like the one that made a one-line `.claude/hooks/stop` edit select 545 of 1292 test files: `wl_core` imports the changed `wl_wake` transitively through `wl_checks`, and every hook test imports `wl_core`.
{
  const HOOKS = '.claude/hooks/stop';
  const T = `${HOOKS}/tests`;
  const wake = `${HOOKS}/wl_wake.py`;
  const checks = `${HOOKS}/wl_checks.py`;
  const core = `${HOOKS}/wl_core.py`;
  const facts: Record<string, ModuleFacts> = {
    [wake]: { imports: [], literals: [] },
    [checks]: { imports: [wake], literals: [] },
    [core]: { imports: [checks], literals: [] },
    [`${T}/test_wake.py`]: { imports: [wake], literals: [] },
    [`${T}/test_checks.py`]: { imports: [checks], literals: [] },
    [`${T}/test_named.py`]: { imports: [], literals: ['wl_wake'] },
  };
  const tests = [`${T}/test_wake.py`, `${T}/test_checks.py`, `${T}/test_named.py`];
  for (let i = 0; i < 500; i++) {
    const t = `${T}/test_far_${i}.py`;
    facts[t] = { imports: [core], literals: [] };
    tests.push(t);
  }
  const got = narrowPytest([wake], tests, facts, 60);
  check(
    'narrow pytest: a one-file change selects its importers and their importers and the tests naming it, never the 500 transitive ones',
    got.kind === 'files' &&
      JSON.stringify(got.files) ===
        JSON.stringify([`${T}/test_checks.py`, `${T}/test_named.py`, `${T}/test_wake.py`]) &&
      got.why[`${T}/test_checks.py`] === `imports ${checks}, which imports ${wake}`
  );
  const wide = narrowPytest([core], tests, facts, 60);
  check(
    "narrow pytest: past the cap it runs a bounded selection (the cap's worth, sorted) and counts what it skipped",
    wide.kind === 'files' &&
      wide.files.length === 60 &&
      wide.skipped === 440 &&
      JSON.stringify(wide.files) ===
        JSON.stringify([...wide.files].sort((a, b) => a.localeCompare(b)))
  );
  const deepFacts: Record<string, ModuleFacts> = {
    'pkg/deep.py': { imports: [], literals: [] },
    'pkg/mid.py': { imports: ['pkg/deep.py'], literals: [] },
  };
  const deepTests: string[] = [];
  for (let i = 0; i < 5; i++) {
    deepFacts[`t/test_h${i}.py`] = { imports: ['pkg/mid.py'], literals: [] };
    deepTests.push(`t/test_h${i}.py`);
  }
  const oneHop = narrowPytest(['pkg/deep.py'], deepTests, deepFacts, 2);
  check(
    'narrow pytest: a file with only one-hop importers past the cap runs a bounded selection of them and counts the rest',
    oneHop.kind === 'files' &&
      JSON.stringify(oneHop.files) === JSON.stringify(['t/test_h0.py', 't/test_h1.py']) &&
      oneHop.skipped === 3 &&
      oneHop.why['t/test_h0.py'] === 'imports pkg/mid.py, which imports pkg/deep.py'
  );
  const oneHopMixed = narrowPytest(['pkg/deep.py'], [...deepTests, 't/test_deep.py'], deepFacts, 2);
  check(
    'narrow pytest: control, a direct importer or own test that fits the cap still runs alone, the one-hop ones dropped and nothing skipped',
    oneHopMixed.kind === 'files' &&
      JSON.stringify(oneHopMixed.files) === JSON.stringify(['t/test_deep.py']) &&
      !oneHopMixed.skipped
  );
  check(
    'narrow pytest: an empty bounded selection (cap 0) is TOO BROAD, never a files pick of nothing',
    narrowPytest(['pkg/deep.py'], deepTests, deepFacts, 0).kind === 'too-broad'
  );
  const hubM = 'pkg/hub.py';
  const hubTests = Array.from({ length: 5 }, (_, i) => `tests/test_u_${i}.py`);
  const hubOwnH = 'tests/test-hub_x.py';
  const hubFacts: Record<string, { imports: string[]; literals: string[] }> = Object.fromEntries(
    hubTests.map((t) => [t, { imports: [hubM], literals: [] }])
  );
  hubFacts[hubOwnH] = { imports: [], literals: [] };
  const hubGot = narrowPytest([hubM], [...hubTests, hubOwnH], hubFacts, 3);
  check(
    'narrow pytest: a test-<stem>_x.py own test outside the importers is is selected first and labelled as named after the changed module',
    hubGot.kind === 'files' &&
      hubGot.files[0] === hubOwnH &&
      hubGot.why[hubOwnH] === `named after ${hubM}`
  );
  const dropHop = narrowPytest([wake], tests, facts, 2);
  check(
    'narrow pytest: past the cap with importers-of-importers, the direct level alone runs',
    dropHop.kind === 'files' &&
      JSON.stringify(dropHop.files) === JSON.stringify([`${T}/test_named.py`, `${T}/test_wake.py`])
  );
  check(
    'narrow pytest: a changed test runs itself; an orphan module selects nothing',
    JSON.stringify(
      (
        narrowPytest([`${T}/test_far_3.py`], tests, facts) as {
          files?: string[];
        }
      ).files
    ) === JSON.stringify([`${T}/test_far_3.py`]) &&
      narrowPytest([`${HOOKS}/orphan.py`], tests, facts).kind === 'none'
  );
  check(
    'literal names: path, suffix and name-shaped stem cover; a plain short word does not',
    literalNames(wake, wake) &&
      literalNames('stop/wl_wake.py', wake) &&
      literalNames('wl_wake', wake) &&
      !literalNames('core', `${HOOKS}/core.py`) &&
      !literalNames('wake', wake)
  );
}

// The colocated hook control scripts (`test-*.py` beside the hooks and guards). They are run as subprocesses by test_hooks_delegates.py and the guard-mutations gate, never imported, so the pytest-impact map never lists them: a change confined to `.claude/hooks/stop` once planned a pytest step that selected nothing or skipped as TOO BROAD, and the floor read NOTHING RAN (lease d778be9d-1536).
{
  const HOOKS = '.claude/hooks/stop';
  const GUARDS = '.claude/rediacc_hooks/guards';
  const texts: Record<string, string> = {
    [`${HOOKS}/test-starve.py`]: 'import wl_landqueue as LQ\nimport wl_starve as S\n',
    [`${HOOKS}/test-roster.py`]: 'from wl_roster import fold\n',
    [`${HOOKS}/test-other.py`]: 'import wl_core\n',
    [`${HOOKS}/test-loader.py`]: 'T = _by_file("wl_cli_named")\n',
    [`${GUARDS}/test-block_alpha.py`]: 'STEM = "block_alpha"\n',
    [`${GUARDS}/test-block_beta.py`]: 'STEM = "block_beta"\n',
  };
  const hooks = {
    scripts: Object.keys(texts),
    read: (p: string): string => texts[p] ?? '',
    tests: ['.claude/rediacc_hooks/tests/test_wl_named_elsewhere.py'],
  };
  const hookFs = (p: string): boolean => p in texts || p.endsWith('.py');
  const scriptStep = (files: string[]) =>
    planSteps(files, hookFs, new Map(), hooks).find((s) => s.kind === 'script') as
      | { kind: 'script'; scripts: string[]; label: string }
      | undefined;
  const starve = planSteps([`${HOOKS}/wl_starve.py`], hookFs, new Map(), hooks);
  check(
    'hook scripts: a lone .claude/hooks/stop module plans a pytest step and the colocated script that imports it',
    starve.some((s) => s.kind === 'pytest') &&
      JSON.stringify(scriptStep([`${HOOKS}/wl_starve.py`])?.scripts) ===
        JSON.stringify([`${HOOKS}/test-starve.py`])
  );
  check(
    'hook scripts: `from X import` and a quoted stem both reach their module',
    JSON.stringify(scriptStep([`${HOOKS}/wl_roster.py`])?.scripts) ===
      JSON.stringify([`${HOOKS}/test-roster.py`]) &&
      JSON.stringify(scriptStep([`${HOOKS}/wl_cli_named.py`])?.scripts) ===
        JSON.stringify([`${HOOKS}/test-loader.py`])
  );
  check(
    'hook scripts: a changed control script runs itself',
    JSON.stringify(scriptStep([`${HOOKS}/test-other.py`])?.scripts) ===
      JSON.stringify([`${HOOKS}/test-other.py`])
  );
  check(
    "hook scripts: a guard runs its own test-<stem>.py, not its neighbour's",
    JSON.stringify(scriptStep([`${GUARDS}/block_alpha.py`])?.scripts) ===
      JSON.stringify([`${GUARDS}/test-block_alpha.py`])
  );
  const orphan = scriptStep([`${GUARDS}/_shared_helper.py`]);
  check(
    "hook scripts: a hook module nothing reaches falls back to its directory's scripts rather than skipping",
    orphan !== undefined &&
      JSON.stringify(orphan.scripts) ===
        JSON.stringify([`${GUARDS}/test-block_alpha.py`, `${GUARDS}/test-block_beta.py`]) &&
      orphan.label.includes('directory')
  );
  check(
    'hook scripts: a module with a pytest-root test named after it takes no directory fallback (the pytest step runs that test)',
    scriptStep([`${HOOKS}/wl_named_elsewhere.py`]) === undefined
  );
  check(
    'hook scripts: a file outside the hook trees, a pytest-root test and a non-Python file plan no script',
    scriptStep(['.ci/rediacc_ci/dev/land_queue.py']) === undefined &&
      scriptStep(['.claude/rediacc_hooks/tests/test_wl_starve.py']) === undefined &&
      scriptStep([`${HOOKS}/README.md`]) === undefined
  );
}

// A `.ci/rediacc_ci/<pkg>/<stem>.py` module runs the tests named after it (`test_<pkg>_<stem>*.py`, `test_<stem>*.py`) even when they reach it only through a subprocess or a path literal the map cannot see.
{
  const T = '.ci/rediacc_ci/tests';
  const mod = '.ci/rediacc_ci/dev/land_queue.py';
  const tests = [
    `${T}/test_dev_land_queue.py`,
    `${T}/test_dev_land_queue_drain.py`,
    `${T}/test_other.py`,
  ];
  const facts: Record<string, ModuleFacts> = Object.fromEntries(
    tests.map((t) => [t, { imports: [], literals: [] }])
  );
  const got = narrowPytest([mod], tests, facts, 60);
  check(
    'narrow pytest: .ci/rediacc_ci/dev/<stem>.py runs test_dev_<stem>*.py by name',
    got.kind === 'files' &&
      JSON.stringify([...got.files].sort((a, b) => Number(a > b) - Number(a < b))) ===
        JSON.stringify([`${T}/test_dev_land_queue.py`, `${T}/test_dev_land_queue_drain.py`]) &&
      got.why[`${T}/test_dev_land_queue.py`] === `named after ${mod}`
  );
}

{
  // Review d00fab4c.2: runPytest's verdicts, driven through a fake outside world (no map, no pytest, no git).
  const C = 'tools/changed.py';
  const T = 'tests/test_changed.py';
  const ranWith: string[][] = [];
  const mkIo = (over: Partial<PytestIo> = {}): PytestIo => ({
    select: () => ({
      status: 0,
      stdout: JSON.stringify({
        pytestScope: 'narrow',
        reason: '',
        selected: 1,
      }),
    }),
    cacheDir: '/cache',
    readJson: (file) =>
      file.endsWith('map.json')
        ? { tests: { [T]: {} } }
        : { entries: { [T]: { imports: [C], literals: [] } } },
    command: (files) => ({ cmd: 'pytest', args: [...files] }),
    run: (cmd, args) => {
      ranWith.push([cmd, ...args]);
      return { rc: 0, timedOut: false };
    },
    ...over,
  });
  const soon = () => Date.now() + 60_000;
  const stderrWrite = process.stderr.write.bind(process.stderr);
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    const ok = await runPytest([C], soon(), 'HEAD', mkIo());
    check(
      'runPytest: a selected test runs under the repo pytest with the narrow note',
      ok.rc === 0 &&
        !ok.skipped &&
        !ok.notFinished &&
        ranWith.length === 1 &&
        ranWith[0].includes(T) &&
        (ok.note ?? '').includes('1 file(s)')
    );
    ranWith.length = 0;
    // Debt 3c99b074: the junit XML names what pytest ran; a selected file absent from it fails the floor.
    const xmlOf = (f: string): string =>
      `<testsuite><testcase classname="x" name="t" file="${f}" line="1"/></testsuite>`;
    const missed = await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({ readText: () => xmlOf('tests/test_other.py') })
    );
    const missedSum = summarize([{ ...missed }]);
    check(
      'runPytest: a selected test the junit XML does not list fails the floor and names it',
      missedSum.rc === 1 && missedSum.line.includes(T)
    );
    const hit = await runPytest([C], soon(), 'HEAD', mkIo({ readText: () => xmlOf(T) }));
    check(
      'runPytest: a selected test the junit XML lists keeps the floor OK',
      summarize([{ ...hit }]).line === 'verify: OK'
    );
    ranWith.length = 0;
    // Review e195d26b.2: the pytest run executes in the root it was given, not in the checkout holding this file.
    let ranIn = '';
    await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({
        run: (_c, _a, cwd) => {
          ranIn = cwd;
          return { rc: 0, timedOut: false };
        },
      }),
      '/other/root'
    );
    check('runPytest: the pytest run executes in the given root', ranIn === '/other/root');
    const late = await runPytest([C], Date.now() - 1, 'HEAD', mkIo());
    check(
      'runPytest: a passed deadline is NOT FINISHED before the selector starts',
      late.notFinished === true && late.rc === NOT_FINISHED_RC
    );
    const slow = await runPytest([C], soon(), 'HEAD', mkIo({ select: () => ({ status: 124 }) }));
    check(
      'runPytest: a selector past the bound is NOT FINISHED, named as the map build',
      slow.notFinished === true &&
        slow.rc === NOT_FINISHED_RC &&
        (slow.note ?? '').includes('map build')
    );
    const bad = await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({ select: () => ({ status: 2, stderr: 'boom' }) })
    );
    check(
      'runPytest: a failing selector keeps its rc',
      bad.rc === 2 && !bad.notFinished && bad.note === 'selector failed'
    );
    const gone = await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({
        select: () => ({
          status: null,
          error: { code: 'ENOENT', message: 'spawn timeout ENOENT' },
        }),
      })
    );
    check(
      'runPytest: a selector that could not spawn is rc 1 with the cause, not NOT FINISHED',
      gone.rc === 1 && !gone.notFinished && (gone.note ?? '').includes('ENOENT')
    );
    const noCache = await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({
        readJson: () => {
          throw new Error('no map');
        },
      })
    );
    check(
      'runPytest: an unreadable pytest-impact cache is rc 1 naming the cause',
      noCache.rc === 1 && (noCache.note ?? '').includes('no map')
    );
    ranWith.length = 0;
    const none = await runPytest(['tools/orphan.py'], soon(), 'HEAD', mkIo());
    check(
      'runPytest: a change no test imports or names is SKIPPED rc 0 and runs nothing',
      none.rc === 0 && none.skipped === true && ranWith.length === 0
    );
    const many = Array.from({ length: 70 }, (_, i) => `tests/test_x_${i}.py`);
    const broad = await runPytest(
      [C],
      soon(),
      'HEAD',
      mkIo({
        readJson: (file) =>
          file.endsWith('map.json')
            ? { tests: Object.fromEntries(many.map((t) => [t, {}])) }
            : {
                entries: Object.fromEntries(many.map((t) => [t, { imports: [C], literals: [] }])),
              },
      })
    );
    check(
      "runPytest: past the cap it runs the cap's worth and says what it skipped, never NOTHING RAN",
      broad.rc === 0 &&
        broad.skipped !== true &&
        (broad.note ?? '').includes('SKIPPED 10 test file(s)') &&
        ranWith.length === 1
    );
    // One-hop importers only (no test imports C directly), past the cap.
    const MID = 'tools/mid.py';
    const hopIo = (cap: number) =>
      mkIo({
        cap,
        readJson: (file) =>
          file.endsWith('map.json')
            ? { tests: Object.fromEntries(many.map((t) => [t, {}])) }
            : {
                entries: {
                  [MID]: { imports: [C], literals: [] },
                  ...Object.fromEntries(many.map((t) => [t, { imports: [MID], literals: [] }])),
                },
              },
      });
    ranWith.length = 0;
    const hop = await runPytest([C], soon(), 'HEAD', hopIo(60));
    check(
      "runPytest: one-hop importers past the cap run the cap's worth, rc 0 not skipped, and the note counts the rest",
      hop.rc === 0 &&
        !hop.skipped &&
        ranWith.length === 1 &&
        ranWith[0]?.length === 61 + 3 &&
        (hop.note ?? '').includes('SKIPPED 10 test file(s) past the cap')
    );
    check(
      'runPytest: a bounded selection is partial (review f1eaa9ab.3), a full level is not',
      hop.partial === true && !(await runPytest([C], soon(), 'HEAD', mkIo())).partial
    );
    ranWith.length = 0;
    const empty = await runPytest([C], soon(), 'HEAD', hopIo(0));
    check(
      'runPytest: an empty selection is rc 1 naming the file, never a skipped pass, and runs nothing',
      empty.rc === 1 && !empty.skipped && (empty.note ?? '').includes(C) && ranWith.length === 0
    );
    const hubOwn = ['tests/test_changed_a.py', 'tests/test-changed_b.py'];
    const lookalike = 'tests/test-changedkeys.py';
    const hubAll = [...many, ...hubOwn, lookalike];
    const hubIo = () =>
      mkIo({
        readJson: (file) =>
          file.endsWith('map.json')
            ? { tests: Object.fromEntries(hubAll.map((t) => [t, {}])) }
            : {
                entries: Object.fromEntries(
                  hubAll.map((t) => [t, { imports: t === lookalike ? [] : [C], literals: [] }])
                ),
              },
      });
    ranWith.length = 0;
    const hub = await runPytest([C], soon(), 'HEAD', hubIo());
    check(
      'runPytest: past the cap, the tests named after the changed module run first, within the cap, and a pass is rc 0 not skipped',
      hub.rc === 0 &&
        !hub.skipped &&
        ranWith.length === 1 &&
        JSON.stringify(ranWith[0]?.slice(1, 3)) === JSON.stringify(hubOwn) &&
        ranWith[0]?.length === 61 + 3 &&
        !ranWith[0].includes(lookalike) &&
        (hub.note ?? '').includes('60 file(s)') &&
        (hub.note ?? '').includes('SKIPPED 12 test file(s) past the cap')
    );
    ranWith.length = 0;
    const hubBad = await runPytest([C], soon(), 'HEAD', {
      ...hubIo(),
      run: () => ({ rc: 1, timedOut: false }),
    });
    check(
      'runPytest: a failing named-after subset keeps its rc 1',
      hubBad.rc === 1 && !hubBad.skipped
    );
    // Operator ruling 2026-12-17: the queue floor lifts the cap to QUEUE_DEFER_THRESHOLD and defers past it (or under a FULL verdict); a writer's bounded run closes rc 0.
    const directIo = (n: number, over: Partial<PytestIo> = {}, extra: string[] = []) => {
      const ts_ = Array.from(
        { length: n },
        (_, i) => `tests/test_q_${String(i).padStart(4, '0')}.py`
      );
      return mkIo({
        readJson: (file) =>
          file.endsWith('map.json')
            ? {
                tests: Object.fromEntries([...ts_, ...extra].map((t) => [t, {}])),
              }
            : {
                entries: Object.fromEntries([
                  ...ts_.map((t) => [t, { imports: [C], literals: [] }]),
                  ...extra.map((t) => [t, { imports: [], literals: [] }]),
                ]),
              },
        // The junit XML lists every selected file, so the required-ran check reads the run as whole.
        readText: () =>
          `<testsuite>${ts_.map((f) => xmlOf(f).slice(11, -12)).join('')}</testsuite>`,
        ...over,
      });
    };
    ranWith.length = 0;
    const q133 = await runPytest([C], soon(), 'HEAD', directIo(133, { queueFloor: true }));
    const q133Sum = summarize([{ ...q133 }]);
    check(
      'queue floor: 133 selected test files all run, nothing deferred, OK rc 0 (no PARTIAL)',
      q133.rc === 0 &&
        ranWith.length === 1 &&
        ranWith[0]?.length === 1 + 133 + 3 &&
        (q133.deferred ?? []).length === 0 &&
        q133Sum.line === 'verify: OK' &&
        q133Sum.rc === 0
    );
    ranWith.length = 0;
    const q572 = await runPytest([C], soon(), 'HEAD', directIo(572, { queueFloor: true }));
    const q572Sum = summarize([{ ...q572 }]);
    check(
      'queue floor: 572 selected test files run the nearest 200 and defer 372, OK rc 0',
      QUEUE_DEFER_THRESHOLD === 200 &&
        q572.rc === 0 &&
        ranWith[0]?.length === 1 + 200 + 3 &&
        (q572.deferred ?? []).length === 372 &&
        q572.ciFull === false &&
        q572Sum.line === 'verify: OK, 372 deferred to the batch gate' &&
        q572Sum.rc === 0
    );
    // Duration-aware cut (land-queue throughput): a small-count slow set defers, a fast one runs, the 200-file rule still defers, an unreadable record falls back and says so.
    const slowMs = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        `tests/test_q_${String(i).padStart(4, '0')}.py`,
        400_000,
      ])
    );
    const timed = (ms: Record<string, number>) => ({
      ok: true as const,
      perFileMs: ms,
      defaultMs: 1000,
    });
    ranWith.length = 0;
    const slowCut = await runPytest(
      [C],
      soon(),
      'HEAD',
      directIo(10, {
        queueFloor: true,
        budgetSeconds: 600,
        durations: timed(slowMs),
        workers: 4,
      })
    );
    check(
      'queue budget: 10 files of 400 s each (1000 s over 4 workers) run the 6 that fit 600 s and defer 4',
      slowCut.rc === 0 &&
        ranWith[0]?.length === 1 + 6 + 3 &&
        (slowCut.deferred ?? []).length === 4 &&
        (slowCut.note ?? '').includes('4 file(s) cut by the 600 s time budget')
    );
    ranWith.length = 0;
    const fastRun = await runPytest(
      [C],
      soon(),
      'HEAD',
      directIo(10, {
        queueFloor: true,
        budgetSeconds: 600,
        durations: timed({}),
        workers: 4,
      })
    );
    check(
      'queue budget: control, a fast set (default 1 s a file) runs whole and defers nothing',
      fastRun.rc === 0 &&
        ranWith[0]?.length === 1 + 10 + 3 &&
        (fastRun.deferred ?? []).length === 0 &&
        !(fastRun.note ?? '').includes('time budget')
    );
    ranWith.length = 0;
    const bigRun = await runPytest(
      [C],
      soon(),
      'HEAD',
      directIo(572, {
        queueFloor: true,
        budgetSeconds: 600,
        durations: timed({}),
        workers: 4,
      })
    );
    check(
      'queue budget: control, the 200-file rule still defers 372 when every file is fast',
      bigRun.rc === 0 &&
        ranWith[0]?.length === 1 + 200 + 3 &&
        (bigRun.deferred ?? []).length === 372
    );
    ranWith.length = 0;
    const blindRun = await runPytest(
      [C],
      soon(),
      'HEAD',
      directIo(572, {
        queueFloor: true,
        budgetSeconds: 600,
        durations: { ok: false, problem: 'planted: unreadable' },
        workers: 4,
      })
    );
    check(
      'queue budget: an unreadable duration record keeps the 200-file rule and names why in the note',
      blindRun.rc === 0 &&
        (blindRun.deferred ?? []).length === 372 &&
        (blindRun.note ?? '').includes('time budget not applied') &&
        (blindRun.note ?? '').includes('planted: unreadable')
    );
    const cutNear = budgetCut(
      ['t/far.py', 't/own.py', 't/near.py'],
      {
        't/far.py': 'imports a, which imports b',
        't/own.py': 'changed test',
        't/near.py': 'imports b',
      },
      timed({ 't/own.py': 500_000, 't/near.py': 500_000, 't/far.py': 500_000 }),
      1,
      1000
    );
    check(
      'budgetCut: nearest tier first, the farthest is cut; and the nearest file runs even alone over budget',
      cutNear.files.join() === 't/near.py,t/own.py' &&
        cutNear.cut.join() === 't/far.py' &&
        budgetCut(['t/a.py'], { 't/a.py': 'changed test' }, timed({ 't/a.py': 9e9 }), 1, 1).files
          .length === 1
    );
    const missingRec = readLaneDurations('/nonexistent-root');
    check(
      'readLaneDurations: a missing record is a named problem, not a guess',
      !missingRec.ok && missingRec.problem.includes('lane-durations.json cannot be read')
    );
    const realRec = readLaneDurations(process.cwd());
    check(
      'readLaneDurations: the tracked record reads, with per-file entries and a default',
      realRec.ok && Object.keys(realRec.perFileMs).length > 100 && realRec.defaultMs > 0
    );
    ranWith.length = 0;
    const others = Array.from({ length: 50 }, (_, i) => `tests/test_far_${i}.py`);
    const qFull = await runPytest(
      [C],
      soon(),
      'HEAD',
      directIo(
        133,
        {
          queueFloor: true,
          select: () => ({
            status: 0,
            stdout: JSON.stringify({
              pytestScope: 'full',
              reason: 'conftest',
              selected: 183,
            }),
          }),
        },
        others
      )
    );
    check(
      'queue floor: a FULL verdict runs the narrow selection and defers every other test file to the batch gate',
      qFull.rc === 0 &&
        ranWith[0]?.length === 1 + 133 + 3 &&
        qFull.ciFull === true &&
        JSON.stringify(qFull.deferred) ===
          JSON.stringify([...others].sort((a, b) => a.localeCompare(b))) &&
        summarize([{ ...qFull }]).line === 'verify: OK, 50 deferred to the batch gate'
    );
    ranWith.length = 0;
    const w90 = await runPytest([C], soon(), 'HEAD', directIo(90));
    const w90Sum = summarize([{ ...w90 }]);
    check(
      "writer run: a 90-file selection runs the cap's 60 and closes OK (bounded: 30 files left to the landing floor) rc 0",
      w90.rc === 0 &&
        ranWith[0]?.length === 1 + 60 + 3 &&
        w90.bounded === 30 &&
        w90Sum.line === 'verify: OK (bounded: 30 files left to the landing floor)' &&
        w90Sum.rc === 0
    );
    const deferDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-defer-'));
    try {
      const file = writeDeferral(deferDir, {
        lease: 'agent-x',
        sha: 'abc123',
        files: ['tests/test_a.py'],
        ciFull: false,
        at: '2026-12-17T00:00:00Z',
      });
      const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as {
        lease: string;
        files: string[];
      };
      check(
        'queue floor: the deferral record lands in the git dir as floor-deferred.json with the lease and files',
        path.basename(file) === 'floor-deferred.json' &&
          path.dirname(file) === deferDir &&
          doc.lease === 'agent-x' &&
          doc.files[0] === 'tests/test_a.py'
      );
    } finally {
      fs.rmSync(deferDir, { recursive: true, force: true });
    }
    const noBin = await runPytest([C], soon(), 'HEAD', mkIo({ command: () => undefined }));
    check(
      'runPytest: no repo pytest is rc 1 naming the bootstrap',
      noBin.rc === 1 && (noBin.note ?? '').includes('bootstrap.sh')
    );
    let seenDeadline = 0;
    const dl = soon();
    await runPytest(
      [C],
      dl,
      'HEAD',
      mkIo({
        run: (_c, _a, _cwd, deadline) => {
          seenDeadline = deadline;
          return { rc: 1, timedOut: true };
        },
      })
    );
    const cut = await runPytest(
      [C],
      dl,
      'HEAD',
      mkIo({ run: () => ({ rc: NOT_FINISHED_RC, timedOut: true }) })
    );
    check(
      "runPytest: the run's own deadline reaches the pytest step, and its bound verdict is NOT FINISHED",
      seenDeadline === dl && cut.notFinished === true && cut.rc === NOT_FINISHED_RC
    );
  } finally {
    process.stderr.write = stderrWrite;
  }
}

{
  const t0 = Date.now();
  const r = await runBounded('sleep', ['30'], REPO_ROOT, Date.now() + 1500);
  check(
    'run bound: a step past the deadline is killed and reads NOT FINISHED rc 124',
    r.timedOut && r.rc === NOT_FINISHED_RC && Date.now() - t0 < 10_000
  );
  const ok = await runBounded('true', [], REPO_ROOT, Date.now() + 10_000);
  check('run bound: a step inside the deadline keeps its own rc', !ok.timedOut && ok.rc === 0);
  // Review d00fab4c.1: a spawn failure and a kill from outside the bound are failures, never "passed the bound".
  const noTimeout = await runBounded('true', [], REPO_ROOT, Date.now() + 10_000, {
    PATH: '/nonexistent-dir',
  });
  check(
    'run bound: a missing `timeout` binary is a failed step (rc 1), not NOT FINISHED',
    !noTimeout.timedOut && noTimeout.rc === 1
  );
  // `timeout` re-raises a child's fatal signal on itself, so a SIGKILL from outside reaches spawnSync as a null status with a signal.
  const killed = await runBounded('sh', ['-c', 'kill -9 $$'], REPO_ROOT, Date.now() + 60_000);
  check(
    'run bound: a SIGKILL from outside the bound is a failed step (rc 1), not NOT FINISHED',
    !killed.timedOut && killed.rc === 1
  );
  const exit137 = await runBounded('sh', ['-c', 'exit 137'], REPO_ROOT, Date.now() + 60_000);
  check(
    'run bound: an exit 137 well inside the bound keeps its own rc, not NOT FINISHED',
    !exit137.timedOut && exit137.rc === 137
  );
  check(
    'run bound: a child exiting 137 on its own late in the bound (before the TERM, so no -k KILL) keeps its own rc',
    !classifyBound({ status: 137 }, 4_500, 5).timedOut &&
      classifyBound({ status: 137 }, 4_500, 5).rc === 137 &&
      !classifyBound({ status: 137 }, 5_500, 5).timedOut
  );
  check(
    'run bound: a step that outlives the bound and needs the -k KILL still reads NOT FINISHED',
    classifyBound({ status: 137 }, 15_000, 5).timedOut &&
      classifyBound({ status: 124 }, 10, 5).timedOut &&
      classifyBound({ status: null, error: { code: 'ETIMEDOUT' } }, 40_000, 5).timedOut &&
      !classifyBound({ status: null, signal: 'SIGKILL' }, 10, 5).timedOut &&
      classifyBound({ status: null, signal: 'SIGKILL' }, 10, 5).rc === 1
  );
}

// #a9525646: the ruff step, its verdicts through a fake runner, then the real pinned ruff on planted files under the repo's own config.
{
  const calls: string[][] = [];
  const fake = (rcFor: (args: string[]) => number) => (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    return { rc: rcFor(args), timedOut: false, output: '' };
  };
  const soon = Date.now() + 60_000;
  const clean = await runRuff(
    ['a.py'],
    soon,
    REPO_ROOT,
    'ruff',
    fake(() => 0)
  );
  check(
    'ruff: both ruff check and ruff format --check run over the files, and clean is rc 0',
    clean.rc === 0 &&
      calls.some((c) => c[1] === 'check' && c.includes('a.py')) &&
      calls.some((c) => c[1] === 'format' && c[2] === '--check' && c.includes('a.py'))
  );
  const lint = await runRuff(
    ['a.py'],
    soon,
    REPO_ROOT,
    'ruff',
    fake((a) => (a[0] === 'check' ? 1 : 0))
  );
  const fmt = await runRuff(
    ['a.py'],
    soon,
    REPO_ROOT,
    'ruff',
    fake((a) => (a[0] === 'format' ? 1 : 0))
  );
  check(
    'ruff: a lint finding fails the step naming ruff check; a format diff fails it naming ruff format --check',
    lint.rc === 1 &&
      (lint.note ?? '').includes('ruff check rc=1') &&
      fmt.rc === 1 &&
      (fmt.note ?? '').includes('ruff format --check rc=1') &&
      !(fmt.note ?? '').includes('ruff check rc=')
  );
  const none = await runRuff(['a.py'], soon, REPO_ROOT, null);
  check(
    'ruff: no ruff is a failed step naming the bootstrap, never a pass',
    none.rc === 1 && (none.note ?? '').includes('bootstrap.sh')
  );
  const late = await runRuff(['a.py'], soon, REPO_ROOT, 'ruff', () => ({
    rc: NOT_FINISHED_RC,
    timedOut: true,
  }));
  check(
    'ruff: past the bound is NOT FINISHED',
    late.notFinished === true && late.rc === NOT_FINISHED_RC
  );
  check(
    'ruff: RUFF_BIN alone when set; an unusable one resolves nothing',
    ruffBin(REPO_ROOT, { RUFF_BIN: '/x/ruff' }, (p) => p === '/x/ruff') === '/x/ruff' &&
      ruffBin(REPO_ROOT, { RUFF_BIN: '/x/ruff' }, () => false) === undefined
  );
  check(
    'ruff: the bootstrap install wins over PATH; PATH is the last rung',
    ruffBin(REPO_ROOT, { PATH: '/p' }, () => true) ===
      path.join(REPO_ROOT, '.ci/cache/toolchain/uv-tools/bin/ruff') &&
      ruffBin(REPO_ROOT, { PATH: '/p' }, (p) => p === '/p/ruff') === '/p/ruff'
  );
  // The real ruff under a copy of the repo's pyproject.toml, so the planted files are judged by this repo's rules (select ALL), not ruff's defaults.
  const real = ruffBin();
  check('ruff: a ruff resolves here (RUFF_BIN, bootstrap, PATH)', real !== undefined);
  if (real) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-ruff-'));
    try {
      fs.copyFileSync(path.join(REPO_ROOT, 'pyproject.toml'), path.join(dir, 'pyproject.toml'));
      fs.mkdirSync(path.join(dir, 'pkg'));
      const put = (name: string, text: string): string => {
        fs.writeFileSync(path.join(dir, 'pkg', name), text);
        return `pkg/${name}`;
      };
      put('__init__.py', '"""A package."""\n');
      const ok = put('clean.py', '"""A clean module."""\n\nVALUE = 1\n');
      const unused = put('unused.py', '"""An unused import."""\n\nimport os\n\nVALUE = 1\n');
      const spaced = put('spaced.py', '"""A format diff."""\n\nVALUE=1\n');
      const dl = Date.now() + 120_000;
      const a = await runRuff([ok], dl, dir, real);
      const b = await runRuff([unused], dl, dir, real);
      const c = await runRuff([spaced], dl, dir, real);
      check('ruff (real): a clean file passes', a.rc === 0 && !a.notFinished);
      check(
        'ruff (real): a planted lint finding (F401) fails the step and the finding is in its output',
        b.rc !== 0 && (b.output ?? '').includes('F401')
      );
      check(
        'ruff (real): a planted format diff fails the step naming ruff format --check',
        c.rc !== 0 && (c.note ?? '').includes('ruff format --check')
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}

// #99bb9b17: the lanes. Steps of different kinds overlap in time; two of one kind run one after another; results keep the plan order.
{
  const steps: Step[] = [
    { kind: 'pytest', label: 'p' },
    { kind: 'script', label: 's', scripts: [] },
    { kind: 'typecheck', label: 't1', config: 'a' },
    { kind: 'typecheck', label: 't2', config: 'b' },
    { kind: 'ruff', label: 'r', files: [] },
  ];
  const t0 = Date.now();
  const ran = await runLanes(steps, async (s) => {
    await new Promise((r) => setTimeout(r, 300));
    return { label: s.label };
  });
  const by = (l: string) => ran[steps.findIndex((s) => s.label === l)];
  const wall = Date.now() - t0;
  check(
    'lanes: pytest, the hook scripts and ruff start together and overlap in time',
    by('s').startMs < by('p').endMs &&
      by('r').startMs < by('p').endMs &&
      by('p').startMs < by('s').endMs
  );
  check('lanes: two steps of one kind run one after another', by('t2').startMs >= by('t1').endMs);
  check(
    'lanes: the run takes the longest lane, not the sum (5 steps of 300 ms, 2 in one lane)',
    wall < 1100 && wall >= 590
  );
  check(
    'lanes: results keep the plan order',
    JSON.stringify(ran.map((r) => r.label)) === JSON.stringify(steps.map((s) => s.label))
  );
  const after: Record<string, number> = {};
  await runLanes(steps, async (s, n) => {
    after[s.label] = n;
    return {};
  });
  check(
    'lanes: each step is told how many steps of its own lane follow it (the other lanes run beside it)',
    after.p === 0 && after.s === 0 && after.t1 === 1 && after.t2 === 0 && after.r === 0
  );
}

// A first step may not consume the whole bound: later steps keep their minimum share, and the run's own deadline stays the hard cap.
{
  const now = 1_000_000;
  const end = now + 600_000;
  check('first of 3 steps leaves 2 minimum shares', stepDeadline(now, end, 2) === end - 120_000);
  check('last step gets the whole remainder', stepDeadline(now, end, 0) === end);
  check(
    'short bound never passes the run deadline',
    stepDeadline(now, now + 30_000, 3) === now + 30_000
  );
  check(
    'starved remainder still gives one minimum',
    stepDeadline(now, now + 100_000, 5) === now + 60_000
  );
}

// Measured gate walls bound a gate, and the reserve for later steps is their expected walls (batches 2875, 2910).
{
  const durations: Record<string, { ewma: number; recent: number[] }> = {};
  const steps: Step[] = [];
  for (let i = 0; i < 30; i++) {
    durations[`check:g${i}`] = { ewma: 10_000, recent: [10_000] };
    steps.push({ kind: 'gate', label: `gate g${i}`, run: `npm run check:g${i}` });
  }
  durations['check:g7'] = { ewma: 117_000, recent: [117_000, 80_000] };
  // Simulated lane: virtual clock, each step takes its real wall; judged means no step passed its own deadline.
  const lane = (bound: number, wall: (i: number) => number) => {
    const deadline = bound * 1000;
    let now = 0;
    for (const [i, s] of steps.entries()) {
      const laterMs = steps
        .slice(i + 1)
        .reduce((a, x) => a + (expectOf(x, durations)?.typicalMs ?? 0), 0);
      const dl = stepDeadline(now, deadline, steps.length - 1 - i, {
        laterMs,
        ownMs: expectOf(s, durations)?.ownMs,
      });
      if (now + wall(i) > dl) return { judged: false, at: i };
      now += wall(i);
    }
    return { judged: true, at: steps.length };
  };
  const real = (i: number) => (i === 7 ? 120_000 : 10_000);
  check(
    'lane of 30 gates with one 120 s gate finishes judged under 1200 s',
    lane(1200, real).judged
  );
  check(
    'CONTROL: without measured walls the same lane is cut at the 120 s gate',
    (() => {
      let now = 0;
      for (const [i] of steps.entries()) {
        const dl = stepDeadline(now, 1_200_000, steps.length - 1 - i);
        if (now + real(i) > dl) return true;
        now += real(i);
      }
      return false;
    })()
  );
  check(
    'CONTROL: a lane whose sum exceeds the timeout is still cut, unjudged',
    !lane(200, real).judged
  );
  check(
    'expectOf: non-gate has no expectation',
    expectOf({ kind: 'pytest', label: 'p' }, durations) === undefined
  );
  check('expectOf: own cap is 1.5 x recent max', expectOf(steps[7], durations)?.ownMs === 175_500);
}

// #99bb9b17: the hook scripts run side by side, each in its own TMPDIR; a script past the bound is named and the rest still report.
{
  let inFlight = 0;
  let peak = 0;
  const tmpdirs = new Set<string>();
  const run = async (
    _c: string,
    args: string[],
    _cwd: string,
    _dl: number,
    env?: NodeJS.ProcessEnv
  ) => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    tmpdirs.add(env?.TMPDIR ?? '');
    await new Promise((r) => setTimeout(r, 150));
    inFlight--;
    if (args[0] === 'late.py') return { rc: NOT_FINISHED_RC, timedOut: true, output: '' };
    if (args[0] === 'bad.py') return { rc: 3, timedOut: false, output: 'bad said why\n' };
    return { rc: 0, timedOut: false, output: 'fine\n' };
  };
  const scripts = ['a.py', 'b.py', 'c.py', 'd.py', 'e.py', 'f.py'];
  const t0 = Date.now();
  const ok = await runHookScripts(scripts, Date.now() + 60_000, REPO_ROOT, 'python', run, 3);
  const wall = Date.now() - t0;
  check(
    'hook scripts: WIDTH run at once (3 of 6), each in its own TMPDIR, in about two rounds rather than six',
    peak === 3 && tmpdirs.size === 6 && ok.rc === 0 && wall < 700
  );
  const bad = await runHookScripts(
    ['a.py', 'bad.py', 'late.py'],
    Date.now() + 60_000,
    REPO_ROOT,
    'python',
    run,
    3
  );
  check(
    'hook scripts: a script past the bound is NOT FINISHED and named, the failure beside it is named and its output kept',
    bad.notFinished === true &&
      bad.rc === NOT_FINISHED_RC &&
      (bad.note ?? '').includes('late.py passed the bound') &&
      (bad.note ?? '').includes('failed: bad.py') &&
      (bad.output ?? '').includes('bad said why') &&
      (bad.output ?? '').includes('script rc=0 a.py')
  );
  const failed = await runHookScripts(
    ['a.py', 'bad.py'],
    Date.now() + 60_000,
    REPO_ROOT,
    'python',
    run,
    3
  );
  check(
    "hook scripts: a failing script's rc is the step's",
    failed.rc === 3 && !failed.notFinished
  );
}

{
  // A git dir no tree has, so the lock it keys is this test's alone.
  const gitDir = path.join(os.tmpdir(), `verify-lock-${process.pid}-${Date.now()}`, '.git');
  const lock = lockFile(gitDir);
  try {
    const first = takeLock(gitDir, 111, () => true);
    const second = takeLock(gitDir, 222, () => true);
    const stale = takeLock(gitDir, 333, () => false);
    check(
      "lock: a second run in one tree is refused with the live holder's pid; a dead holder's lock is taken over",
      first === true &&
        second === 111 &&
        stale === true &&
        fs.readFileSync(lock, 'utf8').trim() === '333'
    );
    check(
      'lock: in the per-user lock dir, never the tree or the temp dir, and one per git dir',
      path.dirname(lock) === lockDir() &&
        path.dirname(lock) !== os.tmpdir() &&
        lockFile(`${gitDir}-other`) !== lock
    );
    // Review c048d222.2: TMPDIR must not move the lock, or two runs of one tree stop excluding each other.
    check(
      "lock: the dir ignores TMPDIR (XDG_RUNTIME_DIR, else the cache dir) and follows the user's own dir",
      lockDir({ TMPDIR: '/a', XDG_RUNTIME_DIR: '/run/u1' }, '/h') ===
        '/run/u1/rediacc/verify-changed' &&
        lockDir({ TMPDIR: '/b', XDG_RUNTIME_DIR: '/run/u1' }, '/h') ===
          '/run/u1/rediacc/verify-changed' &&
        lockDir({ TMPDIR: '/a' }, '/h') === '/h/.cache/rediacc/verify-changed' &&
        lockDir({ XDG_CACHE_HOME: '/c', TMPDIR: '/b' }, '/h') === '/c/rediacc/verify-changed' &&
        lockDir({ XDG_RUNTIME_DIR: 'relative' }, '/h') === '/h/.cache/rediacc/verify-changed'
    );
    // Review c048d222.1: a lock dir another user could write is refused, never used.
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-lockdir-'));
    try {
      const mine = path.join(base, 'rediacc', 'verify-changed');
      secureLockDir(mine);
      const mode = fs.statSync(mine).mode & 0o777;
      check('lock dir: created 0700', mode === 0o700);
      let again = true;
      try {
        secureLockDir(mine);
      } catch {
        again = false;
      }
      check('lock dir: a second call accepts the same dir', again);
      fs.chmodSync(mine, 0o777);
      let loose = '';
      try {
        secureLockDir(mine);
      } catch (err) {
        loose = (err as Error).message;
      }
      check(
        'lock dir: a group- or world-writable dir is refused with its path',
        loose.includes(mine) && loose.includes('mode')
      );
      const link = path.join(base, 'linked');
      fs.mkdirSync(path.join(base, 'elsewhere'), { mode: 0o700 });
      fs.symlinkSync(path.join(base, 'elsewhere'), link);
      let viaLink = '';
      try {
        secureLockDir(link);
      } catch (err) {
        viaLink = (err as Error).message;
      }
      check('lock dir: a symlink in its place is refused', viaLink.includes(link));
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
    releaseLock(gitDir);
    check('lock: released, the file is gone', !fs.existsSync(lock));
  } finally {
    releaseLock(gitDir);
  }
}
check(
  'summary: a failed step is FAILED rc 1 even beside a skipped one',
  summarize([{ rc: 1 }, { rc: 0, skipped: true }]).line === 'verify: FAILED (1 step(s))' &&
    summarize([{ rc: 1 }]).rc === 1
);

// A fixture repo with a real submodule at private/account: the change set must name the files changed inside it, not the gitlink.
const SUB = 'private/account';
const SUB_FILE = `${SUB}/src/x.ts`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-changed-'));
const sh = (cwd: string, ...args: string[]): void => {
  const r = spawnSync('git', ['-c', 'protocol.file.allow=always', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    },
  });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
};
try {
  const subSrc = path.join(tmp, 'subsrc');
  const parent = path.join(tmp, 'parent');
  fs.mkdirSync(path.join(subSrc, 'src'), { recursive: true });
  sh(subSrc, 'init', '-q');
  fs.writeFileSync(path.join(subSrc, 'src', 'x.ts'), 'export const a = 1;\n');
  sh(subSrc, 'add', '.');
  sh(subSrc, 'commit', '-q', '-m', 'init');
  fs.mkdirSync(parent);
  sh(parent, 'init', '-q');
  fs.writeFileSync(path.join(parent, 'README'), 'x\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'init');
  sh(parent, 'submodule', 'add', '-q', subSrc, SUB);
  sh(parent, 'commit', '-q', '-m', 'add submodule');
  const subDir = path.join(parent, SUB);

  check('submodule untouched: no changed file', changedFiles(undefined, parent).length === 0);

  fs.writeFileSync(path.join(subDir, 'src', 'x.ts'), 'export const a = 2;\n');
  check(
    'submodule dirty: the changed file inside it is named, not the gitlink',
    JSON.stringify(changedFiles(undefined, parent)) === JSON.stringify([SUB_FILE])
  );
  check(
    'submodule dirty: the file maps to a typecheck step (not VACUOUS)',
    planSteps(changedFiles(undefined, parent), () => true).length > 0
  );
  check(
    'control: the bare gitlink path maps to no deterministic step (the old VACUOUS shape)',
    planSteps([SUB], () => true).every((s) => s.kind === 'pytest')
  );

  sh(subDir, 'commit', '-q', '-am', 'sub change');
  fs.writeFileSync(path.join(subDir, 'src', 'y.ts'), 'export const b = 1;\n');
  check(
    'submodule committed plus untracked: both files named',
    JSON.stringify(changedFiles(undefined, parent)) ===
      JSON.stringify([SUB_FILE, `${SUB}/src/y.ts`])
  );

  // A lease whose main checkout was reset onto a different line: the lease's own change set must not include what the main checkout moved on from.
  fs.writeFileSync(path.join(parent, 'policy.json'), '1\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'policy');
  const leaseTip = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: parent,
    encoding: 'utf8',
  }).stdout.trim();
  const lease = path.join(tmp, 'agent-leasetest');
  sh(parent, 'worktree', 'add', '-q', '--detach', lease, leaseTip);
  sh(parent, 'reset', '-q', '--hard', 'HEAD~1');
  fs.writeFileSync(path.join(parent, 'other.txt'), 'y\n');
  sh(parent, 'add', '.');
  sh(parent, 'commit', '-q', '-m', 'main moved on');
  fs.writeFileSync(path.join(lease, 'mine.txt'), 'z\n');
  check(
    'control: without a lease record the diverged main checkout makes an unchanged file read as changed',
    changedFiles(undefined, lease).includes('policy.json')
  );
  const records = path.join(parent, '.git', 'rediacc-worktrees');
  fs.mkdirSync(records, { recursive: true });
  fs.writeFileSync(
    path.join(records, 'agent-leasetest.json'),
    JSON.stringify({ id: 'agent-leasetest', base: { '.': leaseTip } })
  );
  check(
    'lease with a record: only the lease own change counts, the base is the commit it was cut at',
    JSON.stringify(changedFiles(undefined, lease)) === JSON.stringify(['mine.txt'])
  );
  // The pytest selector gets the same base, so resolveBase itself is pinned (review a0b74b14.1).
  check(
    'resolveBase: a lease with no --base resolves its record base; an explicit --base wins; the main checkout has none',
    resolveBase(undefined, lease) === leaseTip &&
      resolveBase('HEAD~1', lease) === 'HEAD~1' &&
      resolveBase(undefined, parent) === undefined
  );
  // Reviews e609e670.2 and 55313fc8.1: a record that exists but is corrupt, or names no commit, stops the run instead of falling back to the merge-base.
  // `pattern` scopes the throw to the lease-record error, so an unrelated failure (a git error) does not pass (review fdafb2f5.2, fdafb2f5.3).
  const throws = (fn: () => unknown, pattern: RegExp): boolean => {
    try {
      fn();
      return false;
    } catch (err) {
      return pattern.test((err as Error).message);
    }
  };
  const record = path.join(records, 'agent-leasetest.json');
  fs.writeFileSync(record, '{not json');
  check(
    'a corrupt lease record throws, never falls back to the merge-base',
    throws(
      () => changedFiles(undefined, lease),
      /lease record .*agent-leasetest\.json cannot be read/
    )
  );
  fs.writeFileSync(record, JSON.stringify({ id: 'agent-leasetest', base: { '.': 'not-a-sha' } }));
  check(
    'a lease record whose base is no object name throws',
    throws(
      () => changedFiles(undefined, lease),
      /lease record .*agent-leasetest\.json holds no base commit/
    )
  );
  // A dangling symlink is a record that cannot be read, not an absent one (review fdafb2f5.1).
  fs.rmSync(record);
  fs.symlinkSync(path.join(tmp, 'nowhere.json'), record);
  check(
    'a dangling-symlink lease record throws, never reads as absent',
    throws(() => leaseBase(path.join(parent, '.git'), lease), /cannot be read/)
  );
  fs.rmSync(record);
  check('an absent lease record reads no base', leaseBase(path.join(parent, '.git'), lease) === '');
  const sha256 = 'a'.repeat(64);
  fs.writeFileSync(record, JSON.stringify({ id: 'agent-leasetest', base: { '.': sha256 } }));
  check('a SHA-256 object name is a base', leaseBase(path.join(parent, '.git'), lease) === sha256);
  // A regular file where the records directory belongs (ENOTDIR) is a broken layout, not an absent record (review 9a91e5dd.1).
  const flatCommon = path.join(tmp, 'flat-common');
  fs.mkdirSync(flatCommon);
  fs.writeFileSync(path.join(flatCommon, 'rediacc-worktrees'), 'not a directory');
  check(
    'a records path that is a regular file throws, never reads as absent',
    throws(() => leaseBase(flatCommon, lease), /cannot be read: .*ENOTDIR/)
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// The style step end to end: a fixture repo with one NodeNext project, the real CLI pointed at it.
// biome.json, biome-plugins and node_modules come from this checkout (node_modules as a symlink, removed before the fixture directory is); the fixture's own files are the only change set.
const FIXTURE_PROJECT = 'packages/e2e-tests';
const fixtureTsconfig = JSON.stringify({
  compilerOptions: {
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    target: 'ES2022',
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
  },
  include: ['src/**/*.ts'],
});
const ORDERED_B = 'export const b = 1;\n';
const ORDERED_A = "import { b } from './b.js';\n\nexport const a: number = b + 1;\n";
const fixtureCases: {
  name: string;
  file: string;
  source: string;
  wantRc: 0 | 1;
  want: RegExp[];
}[] = [
  {
    name: 'an ordered, typed, formatted file stays green',
    file: 'a.ts',
    source: ORDERED_A,
    wantRc: 0,
    want: [/verify: OK/],
  },
  {
    name: 'an unordered import exits non-zero',
    file: 'a.ts',
    source:
      "import { z } from './z.js';\nimport { b } from './b.js';\n\nexport const a: number = b + z;\n",
    wantRc: 1,
    want: [/rc=1 .*style biome import order/, /organizeImports/],
  },
  {
    // `wantRc` is the exit code of verify-changed itself, 1 for any red step; the `rc=[12]` below is the typecheck step's own (TypeScript 7.1 exits 2).
    name: 'a relative import without .js under NodeNext exits non-zero',
    file: 'a.ts',
    source: "import { b } from './b';\n\nexport const a: number = b + 1;\n",
    wantRc: 1,
    want: [/rc=[12] .*typecheck packages\/e2e-tests\/tsconfig\.json/, /TS2835/],
  },
  {
    name: 'an unformatted file exits non-zero',
    file: 'a.ts',
    source: "import { b } from './b.js';\nexport const a: number = b+1\n",
    wantRc: 1,
    want: [/rc=1 .*style biome import order/, /Formatter would have printed/],
  },
];
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-changed-style-'));
try {
  const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
  sh(fixtureRoot, 'init', '-q');
  fs.mkdirSync(path.join(fixtureRoot, FIXTURE_PROJECT, 'src'), {
    recursive: true,
  });
  fs.copyFileSync(path.join(repoRoot, 'biome.json'), path.join(fixtureRoot, 'biome.json'));
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(fixtureRoot, 'node_modules'));
  fs.writeFileSync(path.join(fixtureRoot, '.gitignore'), 'node_modules\n');
  // biome.json names its plugins by relative path, and NodeNext reads a `.ts` file as CommonJS (extensionless imports pass) unless the package says `type: module`.
  fs.cpSync(path.join(repoRoot, 'biome-plugins'), path.join(fixtureRoot, 'biome-plugins'), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(fixtureRoot, FIXTURE_PROJECT, 'package.json'),
    JSON.stringify({ type: 'module' })
  );
  fs.writeFileSync(path.join(fixtureRoot, FIXTURE_PROJECT, 'tsconfig.json'), fixtureTsconfig);
  // The fixture's own gate lock: its `run` command differs from any gate of this checkout, so a plan that read this checkout's lock cannot name it.
  fs.mkdirSync(path.join(fixtureRoot, 'scripts/ci-runner'), {
    recursive: true,
  });
  fs.mkdirSync(path.join(fixtureRoot, '.ci/config'), { recursive: true });
  fs.writeFileSync(
    path.join(fixtureRoot, 'scripts/ci-runner/gates.lock.json'),
    JSON.stringify([
      {
        id: 'fixture-gate',
        gate: true,
        run: 'echo FIXTURE-GATE',
        paths: ['.ci/config/fixture.json'],
      },
    ])
  );
  sh(fixtureRoot, 'add', '.');
  sh(fixtureRoot, 'commit', '-q', '-m', 'base');
  const src = path.join(fixtureRoot, FIXTURE_PROJECT, 'src');
  fs.writeFileSync(path.join(src, 'b.ts'), ORDERED_B);
  fs.writeFileSync(path.join(src, 'z.ts'), 'export const z = 2;\n');
  for (const c of fixtureCases) {
    fs.writeFileSync(path.join(src, c.file), c.source);
    const r = spawnSync(
      'npx',
      ['tsx', path.join(repoRoot, 'scripts/ci-runner/verify-changed.ts'), '--changed'],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        env: { ...process.env, VERIFY_CHANGED_ROOT: fixtureRoot },
      }
    );
    // The fixture's own file must be in the change set: a run that ignored the fixture root verifies this checkout instead and proves nothing.
    const out = `${r.stdout}${r.stderr}`;
    const sawFixture = r.stdout.includes(`changed ${FIXTURE_PROJECT}/src/${c.file}`);
    check(
      `style fixture: ${c.name}`,
      sawFixture && r.status === c.wantRc && c.want.every((w) => w.test(out))
    );
    if (!(sawFixture && r.status === c.wantRc && c.want.every((w) => w.test(out))))
      console.log(`  rc=${r.status} fixture-seen=${sawFixture}\n${r.stdout}${r.stderr}`);
  }
  // Review e195d26b.1: a gate's `run` and the tree it executes in come from one checkout, so the lock is read from the root, never from this checkout.
  fs.writeFileSync(path.join(fixtureRoot, '.ci/config/fixture.json'), '{}\n');
  const gated = spawnSync(
    'npx',
    ['tsx', path.join(repoRoot, 'scripts/ci-runner/verify-changed.ts'), '--changed', '--dry-run'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, VERIFY_CHANGED_ROOT: fixtureRoot },
    }
  );
  check(
    "gate step: a VERIFY_CHANGED_ROOT run plans the root's own gate lock",
    gated.status === 0 && /gate echo FIXTURE-GATE/.test(gated.stdout)
  );
  // Review 8ad4bc29.2: a committed config the lease deletes stays in the change set and plans its reader gate.
  fs.writeFileSync(path.join(fixtureRoot, 'notes.txt'), 'gone\n');
  sh(fixtureRoot, 'add', '.ci/config/fixture.json', 'notes.txt');
  sh(fixtureRoot, 'commit', '-q', '-m', 'config');
  fs.rmSync(path.join(fixtureRoot, '.ci/config/fixture.json'));
  fs.rmSync(path.join(fixtureRoot, 'notes.txt'));
  const removed = spawnSync(
    'npx',
    ['tsx', path.join(repoRoot, 'scripts/ci-runner/verify-changed.ts'), '--changed', '--dry-run'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, VERIFY_CHANGED_ROOT: fixtureRoot },
    }
  );
  check(
    'gate step: a deleted gate-read config plans its reader gate',
    removed.status === 0 &&
      removed.stdout.includes('changed .ci/config/fixture.json') &&
      /gate echo FIXTURE-GATE/.test(removed.stdout)
  );
  // Review 287645c9.1: only a deleted .ci/config path joins the change set; any other deleted file stays out.
  check(
    'change set: a deleted file outside .ci/config stays out',
    removed.status === 0 && !removed.stdout.includes('changed notes.txt')
  );
  if (!/gate echo FIXTURE-GATE/.test(removed.stdout))
    console.log(`  rc=${removed.status}\n${removed.stdout}${removed.stderr}`);
  // Review 8291d65b.1: a renamed config leaves its old path, so the old path's reader gate runs; git's rename detection would report only the new path.
  fs.writeFileSync(path.join(fixtureRoot, '.ci/config/fixture.json'), '{}\n');
  sh(fixtureRoot, 'mv', '.ci/config/fixture.json', '.ci/config/renamed.json');
  const renamed = spawnSync(
    'npx',
    ['tsx', path.join(repoRoot, 'scripts/ci-runner/verify-changed.ts'), '--changed', '--dry-run'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, VERIFY_CHANGED_ROOT: fixtureRoot },
    }
  );
  check(
    "gate step: a renamed gate-read config plans the old path's reader gate",
    renamed.status === 0 &&
      renamed.stdout.includes('changed .ci/config/fixture.json') &&
      /gate echo FIXTURE-GATE/.test(renamed.stdout)
  );
  if (!/gate echo FIXTURE-GATE/.test(renamed.stdout))
    console.log(`  rc=${renamed.status}\n${renamed.stdout}${renamed.stderr}`);
  // Review ca73a422.1: the hook scripts are listed in the root verified, so a control script only that root holds is planned as a changed script.
  fs.mkdirSync(path.join(fixtureRoot, '.claude/hooks'), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, '.claude/hooks/test-fixture-root.py'), 'pass\n');
  const hooked = spawnSync(
    'npx',
    ['tsx', path.join(repoRoot, 'scripts/ci-runner/verify-changed.ts'), '--changed', '--dry-run'],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, VERIFY_CHANGED_ROOT: fixtureRoot },
    }
  );
  check(
    "hook step: a VERIFY_CHANGED_ROOT run lists the root's own hook scripts",
    hooked.status === 0 &&
      /hook scripts \(1\): \.claude\/hooks\/test-fixture-root\.py \(changed script\)/.test(
        hooked.stdout
      )
  );
  if (!/test-fixture-root\.py \(changed script\)/.test(hooked.stdout))
    console.log(`  rc=${hooked.status}\n${hooked.stdout}${hooked.stderr}`);
} finally {
  fs.rmSync(path.join(fixtureRoot, 'node_modules'), { force: true });
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
  // tree-write: safe cacheDirFor puts the fixture checkout's cache under ~/.cache/rediacc-typecheck, outside every repository
  fs.rmSync(cacheDirFor(fixtureRoot), { recursive: true, force: true });
}

{
  // Review a0d25df9.1: the runPytest cases pass their own io, so the default io of a root is driven here itself; a regression to REPO_ROOT in the selector's cwd, the cache dir or the pytest binary fails this case.
  const ioRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-pytest-io-'));
  try {
    const bin = path.join(ioRoot, '.ci', 'cache', 'toolchain', 'uv-tools', 'bin', 'pytest');
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    fs.writeFileSync(bin, '');
    const io = pytestIoFor(ioRoot);
    const sel = await io.select(['-c', 'import os; print(os.getcwd())'], 30);
    check(
      'pytest io: the selector runs in the root, and the cache and the pytest binary are taken from the root',
      sel.status === 0 &&
        sel.stdout?.trim() === fs.realpathSync(ioRoot) &&
        io.cacheDir === path.join(ioRoot, '.ci', 'cache', 'pytest-impact') &&
        io.command(['t.py'])?.cmd === bin
    );
  } finally {
    fs.rmSync(ioRoot, { recursive: true, force: true });
  }
}

{
  // Review 463aba8b.1: a root with no toolchain python refuses the script step; it never falls back to this checkout's python.
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-hook-python-'));
  try {
    let ran = 0;
    const fakeRun = (() => {
      ran++;
      return { rc: 0, timedOut: false };
    }) as unknown as typeof runBounded;
    const r = await runHookScripts(
      ['.claude/hooks/test-x.py'],
      Date.now() + 60_000,
      bare,
      undefined,
      fakeRun
    );
    check(
      'hook scripts: a root with no repo python is refused (rc 1), never run under this checkout python',
      r.rc === 1 && ran === 0 && /no repo python/.test(r.note ?? '')
    );
  } finally {
    fs.rmSync(bare, { recursive: true, force: true });
  }
}

// A file no deterministic step covers (floor defect #01b826c4: leases 1482 and 1572 read NOTHING RAN / VACUOUS though each file has a real check).
{
  const HOOK_SUITE = ['.claude', 'hooks', 'stop', 'test-landwait.py'].join('/');
  const CJS = ['.ci', 'scripts', 'ci', 'scope-map.cjs'].join('/');
  const all = (): boolean => true;
  const exact = new Map([[CJS, ['npm run check:reach']]]);
  const cjs = planSteps([CJS], all, new Map(), undefined, exact);
  check(
    'an uncovered file runs the gates that name it exactly, and the pytest literal selection',
    JSON.stringify(cjs.map((st) => st.kind).sort((a, b) => a.localeCompare(b))) ===
      JSON.stringify(['gate', 'pytest', 'style']) &&
      cjs.some((st) => st.label === 'gate npm run check:reach')
  );
  check(
    'an uncovered file with no exact gate still joins the pytest step',
    JSON.stringify(planSteps([CJS], all).map((st) => st.kind)) ===
      JSON.stringify(['pytest', 'style'])
  );
  check(
    'control: a covered TS file never takes its exact gates',
    !planSteps(
      [`${CLI}/a.ts`],
      exists,
      new Map(),
      undefined,
      new Map([[`${CLI}/a.ts`, ['npm run check:x']]])
    ).some((st) => st.kind === 'gate')
  );
  const realExact = exactGateReaders(REAL_LOCK);
  check(
    'the real lock maps scope-map.cjs to the scope-scripts-reachability gate',
    (realExact.get(CJS) ?? []).some((r) => r.includes('scope_scripts_reachability'))
  );
  check(
    'control: package.json, which hundreds of gates read, maps to no exact gate',
    !realExact.has('package.json')
  );
  check(
    'control: no .ci/config file enters the exact map (its own rule covers it)',
    ![...realExact.keys()].some((k) => k.startsWith('.ci/config/'))
  );
  const tmpLock = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-lock-'));
  try {
    const lockFile_ = path.join(tmpLock, 'gates.lock.json');
    const g = (id: string, paths: string[], extra = {}) => ({
      id,
      run: `run ${id}`,
      gate: true,
      paths,
      ...extra,
    });
    fs.writeFileSync(
      lockFile_,
      JSON.stringify([
        g('a', ['one.cjs', 'many.cjs', 'glob/**']),
        g('b', ['many.cjs']),
        g('c', ['many.cjs']),
        g('d', ['many.cjs']),
        g('slow', ['one.cjs'], { slow: true }),
        g('built', ['one.cjs'], { needs: ['build:www'] }),
        g('e', ['twice.cjs', 'twice.cjs']),
        g('f', ['twice.cjs']),
        g('g', ['twice.cjs']),
      ])
    );
    const m = exactGateReaders(lockFile_);
    check(
      'exact readers keep the cheap gates only, and drop a file above the cap',
      JSON.stringify(m.get('one.cjs')) === JSON.stringify(['run a']) &&
        !m.has('many.cjs') &&
        !m.has('glob/**')
    );
    check(
      'a gate listing a path twice counts once toward the cap (review 28532d65.1)',
      JSON.stringify(m.get('twice.cjs')) === JSON.stringify(['run e', 'run f', 'run g'])
    );
  } finally {
    fs.rmSync(tmpLock, { recursive: true, force: true });
  }

  // A docs page and a thumbnail SVG reach the gates that read them through a glob and a directory listing (PLAN-land-queue-speed.md LS4).
  const tmpPat = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-pat-'));
  try {
    const lockPat = path.join(tmpPat, 'gates.lock.json');
    const g = (id: string, extra: Record<string, unknown>) => ({
      id,
      run: `run ${id}`,
      gate: true,
      ...extra,
    });
    const wide = Array.from({ length: 30 }, (_, i) => `wide/d${i}`);
    fs.writeFileSync(
      lockPat,
      JSON.stringify([
        g('proofs', { paths: ['site/docs/en/**'] }),
        g('broad1', { paths: ['site/**'] }),
        g('broad2', { paths: ['site/**'] }),
        g('broad3', { paths: ['site/**'] }),
        g('broad4', { paths: ['site/**'] }),
        g('thumbs', {
          paths: ['x.ts'],
          lists: ['site/thumbs', 'site/docs/en'],
        }),
        g('scanner', { paths: ['y.ts'], lists: ['site/thumbs', ...wide] }),
        g('slowdoc', { paths: ['site/docs/en/**'], slow: true }),
        g('crowd1', { paths: ['crowd/a/**'] }),
        g('crowd2', { paths: ['crowd/a/**'] }),
        g('crowd3', { paths: ['crowd/a/**'] }),
        g('crowd4', { paths: ['crowd/a/**'] }),
        g('braces', { paths: ['alt/{one,two}/*.md'] }),
        g('klass', { paths: ['cls/[ab].ts'] }),
        g('mixed1', { paths: ['mix/**'] }),
        g('mixed2', { paths: ['mix/**'] }),
        g('mixslow1', { paths: ['mix/**'], slow: true }),
        g('mixslow2', { paths: ['mix/**'], needs: ['build:www'] }),
        g('nest', { paths: ['nest/{a,{b,c}}.md'] }),
        g('deepslow', { paths: ['deep/x/**'], slow: true }),
        g('shallowcheap', { paths: ['deep/**'] }),
      ])
    );
    const pm = patternGateReaders(lockPat, [
      'site/docs/en/page.md',
      'site/thumbs/page.svg',
      'site/other.css',
      'crowd/a/b.txt',
    ]);
    check(
      'a docs page maps to its most specific glob reader and the gate listing its directory, not the broad globs or a slow gate',
      JSON.stringify(
        [...(pm.get('site/docs/en/page.md') ?? [])].sort((a, b) => a.localeCompare(b))
      ) === JSON.stringify(['run proofs', 'run thumbs'])
    );
    check(
      'a thumbnail maps to the narrow lister, not the whole-tree scanner that also lists its directory',
      JSON.stringify(pm.get('site/thumbs/page.svg')) === JSON.stringify(['run thumbs'])
    );
    check(
      'control: a file only the four broad globs reach maps to nothing (above the cap)',
      !pm.has('site/other.css')
    );
    check(
      'control: four gates sharing the most specific glob are above the cap, so the file maps to nothing',
      !pm.has('crowd/a/b.txt')
    );
    const pm2 = patternGateReaders(lockPat, [
      'alt/two/x.md',
      'alt/three/x.md',
      'cls/a.ts',
      'cls/c.ts',
      'mix/f.txt',
      'nest/c.md',
      'nest/d.md',
      'deep/x/f.txt',
    ]);
    check(
      'a brace list and a character class match the files they name (review 852b5c2c.2)',
      JSON.stringify(pm2.get('alt/two/x.md')) === JSON.stringify(['run braces']) &&
        JSON.stringify(pm2.get('cls/a.ts')) === JSON.stringify(['run klass'])
    );
    check(
      'control: a brace list and a character class do not match the files they leave out',
      !pm2.has('alt/three/x.md') && !pm2.has('cls/c.ts')
    );
    check(
      'the cap counts the floor-cheap readers only: two cheap beside two slow ones still run (review 852b5c2c.1)',
      JSON.stringify([...(pm2.get('mix/f.txt') ?? [])].sort((a, b) => a.localeCompare(b))) ===
        JSON.stringify(['run mixed1', 'run mixed2'])
    );
    check(
      'a nested brace list matches each name it holds and nothing else (review 5f1999ed.3)',
      JSON.stringify(pm2.get('nest/c.md')) === JSON.stringify(['run nest']) && !pm2.has('nest/d.md')
    );
    check(
      'a deeper slow reader does not hide the cheap reader of a shallower glob (review 5f1999ed.1)',
      JSON.stringify(pm2.get('deep/x/f.txt')) === JSON.stringify(['run shallowcheap'])
    );
    const fixtureGates = (exact: ReadonlyMap<string, readonly string[]>): string[] =>
      planSteps(['site/docs/en/page.md'], () => true, new Map(), undefined, exact).flatMap((st) =>
        st.kind === 'gate' ? [st.run] : []
      );
    check(
      'control: the exact-name readers of a lock whose docs readers are globs plan no gate for a docs page (review 852b5c2c.3)',
      fixtureGates(exactGateReaders(lockPat)).length === 0
    );
  } finally {
    fs.rmSync(tmpPat, { recursive: true, force: true });
  }
  const judged = {
    tree: 't1',
    base: 'b1',
    form: 'queue-floor',
    rc: 0 as const,
    at: 'x',
  };
  check(
    'a receipt is written when the tree and base did not move while the floor ran',
    receiptToWrite(judged, { ...judged, at: 'y' })?.at === 'y'
  );
  check(
    'control: a tree that moved while the floor ran gets no receipt (review 638dea87.2)',
    receiptToWrite(judged, { ...judged, tree: 't2' }) === undefined &&
      receiptToWrite(undefined, judged) === undefined
  );
  const DOC = 'packages/www/src/content/docs/en/dora-provider-sheet.md';
  const THUMB = 'packages/www/public/img/docs-thumbs/checkpoints-and-history.svg';
  const realLock = 'scripts/ci-runner/gates.lock.json';
  const docGates = (exact: ReadonlyMap<string, readonly string[]>): string[] =>
    planSteps([DOC, THUMB], () => true, new Map(), undefined, exact).flatMap((st) =>
      st.kind === 'gate' ? [st.run] : []
    );
  const planned = docGates(floorReadersFor(realLock, [DOC, THUMB], REPO_ROOT)).join(' ');
  // The docs proofs are slow by their CI step, so only the list of docs gates plans them: read from the plan, not from the list.
  const withDocs = planSteps([DOC], () => true, new Map(), undefined, new Map(), undefined, {
    prose: () => false,
    gates: docGateReaders(realLock),
  })
    .flatMap((st) => (st.kind === 'gate' ? [st.run] : []))
    .join(' ');
  check(
    'the real lock plans the docs proofs and the thumbnail coverage gates for a docs page and a thumbnail',
    withDocs.includes('check:ci-docs-proofs') && planned.includes('check:ci-docs-thumb-coverage')
  );

  // The floor receipt (PLAN-land-queue-speed.md LS2): written only for a clean tree with a base, naming its HEAD tree and that base.
  const repoR = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-receipt-'));
  try {
    const g = (...args: string[]): string =>
      spawnSync('git', ['-C', repoR, ...args], {
        encoding: 'utf8',
      }).stdout.trim();
    g('init', '-q');
    g('config', 'user.email', 'r@example.invalid');
    g('config', 'user.name', 'r');
    fs.writeFileSync(path.join(repoR, 'a.txt'), 'one\n');
    g('add', 'a.txt');
    g('commit', '-qm', 'one');
    const first = g('rev-parse', 'HEAD');
    fs.writeFileSync(path.join(repoR, 'a.txt'), 'two\n');
    g('commit', '-qam', 'two');
    const r = floorReceipt(repoR, first);
    check(
      'a clean tree with a base gets a receipt naming its HEAD tree and that base',
      r !== undefined &&
        r.tree === g('rev-parse', 'HEAD^{tree}') &&
        r.base === first &&
        r.form === 'queue-floor'
    );
    fs.writeFileSync(path.join(repoR, 'a.txt'), 'three\n');
    check(
      'control: an uncommitted change gets no receipt',
      floorReceipt(repoR, first) === undefined
    );
    g('checkout', '-q', '--', 'a.txt');
    fs.writeFileSync(path.join(repoR, 'new.txt'), 'x\n');
    check('control: an untracked file gets no receipt', floorReceipt(repoR, first) === undefined);
    fs.rmSync(path.join(repoR, 'new.txt'));
    check(
      'control: a run passing no lease base gets no receipt',
      floorReceipt(repoR, undefined) === undefined
    );
  } finally {
    fs.rmSync(repoR, { recursive: true, force: true });
  }

  // The listing's index agrees with narrowPytest file by file.
  const T1 = 't/test_a.py';
  const T2 = 't/test_b.py';
  const facts: Record<string, ModuleFacts> = {
    [T1]: {
      imports: ['lib/m.py'],
      literals: ['ci/scope-map.cjs', 'my_stem_name'],
    },
    [T2]: { imports: [], literals: ['./data/'] },
    'lib/m.py': { imports: ['lib/deep.py'], literals: [] },
    'lib/deep.py': { imports: ['lib/deeper.py'], literals: [] },
  };
  const T3 = 't/test_widget_extra.py';
  const T4 = 't/test_dev_land.py';
  const reach = pytestReach([T1, T2, T3, T4], facts);
  const probe = [
    T1,
    'lib/m.py',
    'lib/deep.py',
    'lib/deeper.py',
    '.ci/scripts/ci/scope-map.cjs',
    'x/my_stem_name.json',
    'data',
    'data/inner.json',
    't/conftest.py',
    'elsewhere/conftest.py',
    'unrelated.cjs',
    'lib/widget.py',
    'lib/gadget.py',
    '.ci/rediacc_ci/dev/land.py',
    '.ci/rediacc_ci/dev/lan.py',
    'lib/test_dev.py',
  ];
  const disagree = probe.filter(
    (f) => reach(f) !== (narrowPytest([f], [T1, T2, T3, T4], facts).kind !== 'none')
  );
  check(
    `pytestReach agrees with narrowPytest on every probe (disagree: ${disagree.join(' ') || 'none'})`,
    disagree.length === 0
  );
  check(
    'unmappedFiles keeps only the file no step and no test reaches (a hook script is reached by its script step)',
    JSON.stringify(
      unmappedFiles(
        ['unrelated.cjs', 'x/my_stem_name.json', HOOK_SUITE],
        all,
        new Map(),
        new Map(),
        reach,
        { scripts: [HOOK_SUITE], read: () => '' }
      )
    ) === JSON.stringify(['unrelated.cjs'])
  );
  const report = unmappedReport(['a/b/x.md', 'a/b/y.md', 'c.json'], 10, false);
  check(
    'unmappedReport counts, then lists classes largest first',
    report ===
      'verify: 3 of 10 tracked file(s) map to no step, in 2 class(es)\n     2  a/b/*.md\n     1  ./*.json\n'
  );
  check(
    "--verbose lists each class's files under it",
    unmappedReport(['c.json'], 1, true).endsWith('     1  ./*.json\n          c.json\n')
  );
  check(
    'control: an empty listing says zero and lists no class',
    unmappedReport([], 5, true) ===
      'verify: 0 of 5 tracked file(s) map to no step, in 0 class(es)\n'
  );
  check(
    'fileClass groups by two directories and the extension',
    fileClass(HOOK_SUITE) === '.claude/hooks/*.py' && fileClass('README') === './*(none)'
  );
}

// The wrappers `.ci/scripts/quality/check_*.py` import the module their gate runs: a changed wrapper runs that gate.
{
  const WRAP = '.ci/scripts/quality/check_widget.py';
  const WRAP_BARE = '.ci/scripts/quality/check_bare.py';
  const WRAP_SLOW = '.ci/scripts/quality/check_slow.py';
  const texts: Record<string, string> = {
    [WRAP]: 'import sys\n\nimport _cipath\nfrom rediacc_ci.quality import widget\n',
    [WRAP_BARE]: 'import rediacc_ci.core.bare\n',
    [WRAP_SLOW]: 'from rediacc_ci.quality import slowpoke\n',
  };
  const lockDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-wrapper-'));
  const lockPath = path.join(lockDir2, 'gates.lock.json');
  fs.writeFileSync(
    lockPath,
    JSON.stringify([
      {
        id: 'a',
        gate: true,
        run: 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.widget',
      },
      { id: 'b', gate: true, run: 'python3 .ci/rediacc_ci/core/bare.py' },
      {
        id: 'c',
        gate: true,
        slow: true,
        run: 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.slowpoke',
      },
      {
        id: 'd',
        gate: true,
        run: 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.widget_other',
      },
    ])
  );
  const read = (p: string): string => texts[p] ?? '';
  check(
    'wrapperModules: a from-import and a plain import both name their dotted module',
    JSON.stringify(wrapperModules(texts[WRAP])) === JSON.stringify(['rediacc_ci.quality.widget']) &&
      JSON.stringify(wrapperModules(texts[WRAP_BARE])) === JSON.stringify(['rediacc_ci.core.bare'])
  );
  const m = wrapperGateReaders(lockPath, [WRAP, WRAP_BARE, WRAP_SLOW, 'x/check_other.py'], read);
  check(
    'a wrapper maps to the gate that runs its module with -m, not to a gate whose module only shares a prefix',
    JSON.stringify(m.get(WRAP)) ===
      JSON.stringify(['PYTHONPATH=.ci python3 -m rediacc_ci.quality.widget'])
  );
  check(
    'a wrapper maps to the gate that runs its module file by path',
    JSON.stringify(m.get(WRAP_BARE)) === JSON.stringify(['python3 .ci/rediacc_ci/core/bare.py'])
  );
  check(
    'control: a wrapper whose only gate is slow, and a path outside the wrapper dir, map to nothing',
    !m.has(WRAP_SLOW) && !m.has('x/check_other.py')
  );
  const steps = planSteps([WRAP], () => true, new Map(), undefined, m);
  check(
    'a changed wrapper plans the pytest step and its module gate (it ran nothing before)',
    JSON.stringify(steps.map((st) => st.kind)) === JSON.stringify(['pytest', 'ruff', 'gate']) &&
      steps.some((st) => st.kind === 'gate' && st.run.endsWith('quality.widget'))
  );
  check(
    'control: with no wrapper readers a changed wrapper plans only pytest and ruff',
    JSON.stringify(planSteps([WRAP], () => true).map((st) => st.kind)) ===
      JSON.stringify(['pytest', 'ruff'])
  );
  const real = floorGateReaders(REAL_LOCK, REPO_ROOT);
  check(
    'the real tree: check_npmrc.py maps to the gate that runs rediacc_ci.quality.npmrc',
    (real.get('.ci/scripts/quality/check_npmrc.py') ?? []).some((r) =>
      r.includes('rediacc_ci.quality.npmrc')
    )
  );
  const cardFiles = [
    'packages/ai-knowledge/cards/auth.json',
    'packages/ai-knowledge/generated/command-cards.generated.json',
  ];
  check(
    'a changed AI command card or its generated bundle plans the command-cards gate (it was VACUOUS)',
    cardFiles.every((f) =>
      planSteps([f], () => true, new Map(), undefined, real).some(
        (x) => x.kind === 'gate' && x.run.includes('check-ai-command-cards.ts')
      )
    )
  );
  check(
    'a directory key maps the files under it and not a sibling directory',
    exactRunsFor(new Map([['a/cards/', ['g']]]), 'a/cards/x.json').length === 1 &&
      exactRunsFor(new Map([['a/cards/', ['g']]]), 'a/cards2/x.json').length === 0
  );
  check(
    'control: with no card readers the same card plans no gate',
    planSteps([cardFiles[0]], () => true).every((x) => x.kind !== 'gate')
  );
  fs.rmSync(lockDir2, { recursive: true, force: true });
}

// Tests under scripts/ that run as `tsx <file>`: a changed file runs the tests related to it.
{
  const T = 'scripts/__tests__/alpha.test.ts';
  const T2 = 'scripts/__tests__/alpha.control.test.ts';
  const T3 = 'scripts/gates/__tests__/importer.test.ts';
  const T4 = 'scripts/gates/__tests__/beta-extra.test.ts';
  const T5 = 'scripts/gates/__tests__/unrelated.test.ts';
  const texts: Record<string, string> = {
    [T3]: "import { x } from '../alpha.js';\n",
    [T5]: "import { y } from '../gamma';\n",
  };
  const tsx = {
    tests: [T, T2, T3, T4, T5],
    read: (p: string): string => texts[p] ?? '',
  };
  const names = (files: string[]): string[] => tsxTestsFor(files, tsx).tests;
  check(
    'a changed source runs the tests named after it and the tests that import it',
    JSON.stringify(names(['scripts/gates/alpha.ts'])) ===
      JSON.stringify([T2, T, T3].sort((a, b) => a.localeCompare(b)))
  );
  check(
    'a hyphen-suffixed test belongs to its stem, and an unrelated test does not run',
    JSON.stringify(names(['scripts/beta.ts'])) === JSON.stringify([T4])
  );
  check('a changed test runs itself only', JSON.stringify(names([T5])) === JSON.stringify([T5]));
  check(
    'control: a file outside scripts/, a .d.ts and a source with no related test run nothing',
    names(['packages/cli/src/alpha.ts', 'scripts/alpha.d.ts', 'scripts/zzz.ts']).length === 0
  );
  const files = new Set(['scripts/gates/alpha.ts', T, T2, T3]);
  const planned = planSteps(
    ['scripts/gates/alpha.ts'],
    (p) => files.has(p),
    new Map(),
    undefined,
    new Map(),
    tsx
  );
  check(
    'planSteps adds a tsx step before the typecheck for a changed scripts source',
    JSON.stringify(planned.map((st) => st.kind)) ===
      JSON.stringify(['tsx', 'typecheck', 'style']) &&
      planned.some((st) => st.kind === 'tsx' && st.tests.length === 3)
  );
  check(
    'control: without tsx tests the same change plans only the typecheck',
    JSON.stringify(
      planSteps(['scripts/gates/alpha.ts'], (p) => files.has(p)).map((st) => st.kind)
    ) === JSON.stringify(['typecheck', 'style'])
  );
  const many = Array.from(
    { length: TSX_TEST_CAP + 3 },
    (_, i) => `scripts/__tests__/mm.n${i}.test.ts`
  );
  const capped = tsxTestsFor(['scripts/mm.ts'], {
    tests: many,
    read: () => '',
  });
  check(
    'the cap holds and the skipped count is reported',
    capped.tests.length === TSX_TEST_CAP && capped.skipped === 3
  );
  const calls: string[] = [];
  const fake = (_c: string, args: string[]): { rc: number; timedOut: boolean } => {
    calls.push(args.join(' '));
    return { rc: args[1] === T2 ? 3 : 0, timedOut: false };
  };
  const r = await runTsxTests([T, T2, T3], Date.now() + 60_000, fake as never);
  check(
    'runTsxTests runs every test through tsx and reports the first failing rc and the failed names',
    calls.length === 3 && calls[0] === `tsx ${T}` && r.rc === 3 && (r.note ?? '').includes(T2)
  );
  const cut: string[] = [];
  const timed = await runTsxTests([T, T2, T3], Date.now() + 60_000, ((
    _c: string,
    args: string[]
  ) => {
    cut.push(args[1]);
    return { rc: 124, timedOut: true };
  }) as never);
  check(
    'runTsxTests stops at a test that passes the bound and reads NOT FINISHED',
    cut.length === 1 &&
      timed.rc === NOT_FINISHED_RC &&
      timed.notFinished === true &&
      (timed.note ?? '').includes(T)
  );
  const real = tsxTestsFor(['scripts/ci-runner/verify-changed.ts'], {
    tests: ['scripts/ci-runner/__tests__/verify-changed.test.ts'],
    read: () => '',
  });
  check('verify-changed.ts runs its own test', real.tests.length === 1);
}

// Debt 3c99b074: the floor compares the set that ran against the set required; a declared set with no ran set fails closed.
{
  const short = summarize([{ rc: 0, required: ['a.test.ts', 'b.test.ts'], ran: ['a.test.ts'] }]);
  check(
    'a required file missing from the ran set fails the floor and names it',
    short.rc === 1 && short.line.includes('b.test.ts')
  );
  check(
    'a ran set that covers the required set stays OK',
    summarize([{ rc: 0, required: ['a.test.ts'], ran: ['a.test.ts', 'x.test.ts'] }]).line ===
      'verify: OK'
  );
  const none = summarize([{ rc: 0, required: ['F.test.ts'] }]);
  check(
    'a required set with no ran set fails the floor and names the file',
    none.rc === 1 && none.line.includes('F.test.ts')
  );
  const cwd = path.join(REPO_ROOT, 'packages/cli');
  check(
    'vitest: the JSON report names become package-relative',
    JSON.stringify(
      vitestRanFiles(
        JSON.stringify({
          testResults: [{ name: path.join(cwd, 'src/a.test.ts') }],
        }),
        cwd
      )
    ) === JSON.stringify(['src/a.test.ts'])
  );
  check(
    'pytest: the junit parser reads each testcase file once',
    JSON.stringify(
      pytestRanFiles(
        '<testcase classname="a" name="t" file="tests/x.py" line="1"/><testcase classname="a" name="u" file="tests/x.py" line="2"/>'
      )
    ) === JSON.stringify(['tests/x.py'])
  );
  const vdir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-vitest-'));
  try {
    const rep = path.join(vdir, 'r.json');
    check('readVitestRan: a missing file is undefined', readVitestRan(rep, vdir) === undefined);
    fs.writeFileSync(rep, '');
    check('readVitestRan: an empty file is undefined', readVitestRan(rep, vdir) === undefined);
    fs.writeFileSync(rep, '{"testResults":[{"name":');
    check('readVitestRan: truncated JSON is undefined', readVitestRan(rep, vdir) === undefined);
    fs.writeFileSync(
      rep,
      JSON.stringify({ testResults: [{ name: path.join(vdir, 'a.test.ts') }] })
    );
    check(
      'readVitestRan: a valid report gives the relative names',
      JSON.stringify(readVitestRan(rep, vdir)) === JSON.stringify(['a.test.ts'])
    );
    check(
      'readVitestRan: a timed-out run is undefined',
      readVitestRan(rep, vdir, true) === undefined
    );
  } finally {
    fs.rmSync(vdir, { recursive: true, force: true });
  }
  const hook = await runHookScripts(['s.py'], Date.now() + 60_000, REPO_ROOT, 'py', () => ({
    rc: 0,
    timedOut: false,
  }));
  check(
    'hook scripts: no required/ran pair (both would come from one loop and never differ)',
    hook.rc === 0 && hook.required === undefined && hook.ran === undefined
  );
}

// Review 3117d8b3.1/.2: how a vitest step derives its required set and keeps its reporters.
{
  const run = vitestPlan(['vitest', 'run', '--reporter=dot', 'src/a.test.ts', 'src/b.test.ts']);
  check(
    'vitestPlan: the named .ts files are the required set',
    JSON.stringify(run.required) === JSON.stringify(['src/a.test.ts', 'src/b.test.ts'])
  );
  check(
    'vitestPlan: the dot reporter stays beside the JSON one',
    run.args.includes('--reporter=dot') && run.args.includes('--reporter=json')
  );
  const related = vitestPlan(['vitest', 'related', '--run', 'src/a.ts']);
  check(
    'vitestPlan: a related step has no required set and an unchanged argv',
    related.required.length === 0 && !related.args.includes('--reporter=json')
  );
  const dir = vitestPlan(['vitest', 'run', '--reporter=dot', 'src/i18n']);
  check('vitestPlan: a directory filter has no required set', dir.required.length === 0);
}

// Lease d778be9d-1705, deferred twice: a start offset between the seconds and the label made the land queue read the pytest step as "a non-pytest step is red ((+0.0s) pytest ...)". The line is read with the queue's own regex, taken from land_queue.py, so a drift on either side fails here.
{
  const src = fs.readFileSync(path.join(REPO_ROOT, '.ci/rediacc_ci/dev/land_queue.py'), 'utf8');
  const m = /^FLOOR_STEP_RE = re\.compile\(\s*r"(.+)"\s*\)$/m.exec(src);
  check('result line: land_queue.py still defines FLOOR_STEP_RE', m !== null);
  const re = new RegExp(m ? m[1] : '$^');
  const label = 'pytest (pytest_impact selection)';
  const red = re.exec(resultLine({ rc: 1, ms: 12_300, label, note: '3 file(s), one-hop' }));
  check(
    'result line: the land queue reads the pytest label and the rc',
    red !== null && red[1] === '1' && red[2] === label && red[3] === undefined
  );
  const cut = re.exec(resultLine({ rc: NOT_FINISHED_RC, ms: 600_000, label, notFinished: true }));
  check(
    'result line: the land queue reads NOT-FINISHED apart from the label',
    cut !== null && cut[2] === label && cut[3] === ' NOT-FINISHED'
  );
}

// Review 072c885a.1, behaviour: the go step spawns `go` with the hostile package directory as ONE argv element and no shell. First the command builder, then a real spawn against a stub `go` on PATH that writes its argv to a file.
{
  const HOSTILE = './pkg/$(touch pwned);x';
  const cmd = goStepCommand({ cwd: 'private/renet', pkgs: [HOSTILE] }, '/r', () => true);
  check(
    'go step command: program go, the hostile dir is exactly one argv element, no shell',
    cmd.cmd === 'go' &&
      cmd.args.join('\n') === `test\n${HOSTILE}` &&
      !cmd.args.includes('--') &&
      !['sh', 'bash', 'dash'].includes(path.basename(cmd.cmd)) &&
      !cmd.args.includes('-c')
  );
  // `go test -- ./pkg` tests the package `.` instead ("no Go files"), so the argv carries no `--` and every package is `./`-prefixed, which also keeps a name from reading as a flag.
  const bare = goStepCommand(
    { cwd: 'private/renet', pkgs: ['pkg/approval', '-count=1'] },
    '/r',
    () => true
  );
  check(
    'go step command: no -- separator, and every package is ./-prefixed so none reads as a flag',
    bare.args.join(' ') === 'test ./pkg/approval ./-count=1'
  );
  const gone = goStepCommand({ cwd: 'private/renet', pkgs: ['./pkg/gone'] }, '/r', () => false);
  check(
    'go step command: with every package gone it builds ./...',
    gone.args.join(' ') === 'build ./...'
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-gostep-'));
  try {
    const bin = path.join(tmp, 'bin');
    const cwd = path.join(tmp, 'root', 'private', 'renet');
    fs.mkdirSync(bin, { recursive: true });
    fs.mkdirSync(path.join(cwd, 'pkg', '$(touch pwned);x'), {
      recursive: true,
    });
    const out = path.join(tmp, 'argv.txt');
    fs.writeFileSync(
      path.join(bin, 'go'),
      `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${out}"\n`,
      {
        mode: 0o755,
      }
    );
    const r = await runGoStep(
      { cwd: 'private/renet', pkgs: [HOSTILE] },
      path.join(tmp, 'root'),
      Date.now() + 60_000,
      { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` }
    );
    const seen = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean) : [];
    check(
      'go step spawn: the stub go got the hostile dir as one argument',
      r.rc === 0 && seen.join('|') === `test|${HOSTILE}`
    );
    check(
      'go step spawn: nothing ran the hostile name as shell (no pwned file)',
      !fs.existsSync(path.join(cwd, 'pwned')) && !fs.existsSync(path.join(tmp, 'pwned'))
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Tag-only packages (every file behind a build tag this run does not set) are dropped from the go step, each named; a normal or unreadable one stays.
{
  const cwd = '/r/private/renet';
  const out = [
    '/r/private/renet/pkg/ok\t3\t0\t2\t0',
    '/r/private/renet/tests/system\t0\t0\t0\t0',
    'garbage line',
  ].join('\n');
  const dropped = tagOnlyPackages(out, cwd, ['./pkg/ok', './tests/system', './pkg/broken']);
  check(
    'go step tag-only: the all-excluded package is dropped, a normal one and a missing one stay',
    dropped.join('|') === './tests/system'
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-gotag-'));
  try {
    const bin = path.join(tmp, 'bin');
    const root = path.join(tmp, 'root');
    fs.mkdirSync(bin, { recursive: true });
    for (const d of ['sys', 'ok', 'bad'])
      fs.mkdirSync(path.join(root, 'r', d), { recursive: true });
    const argv = path.join(tmp, 'argv.txt');
    const cwdR = path.join(root, 'r');
    const list = `${cwdR}/sys\t0\t0\t0\t0\n${cwdR}/ok\t1\t0\t1\t0\n${cwdR}/bad\t1\t0\t0\t0\n`;
    fs.writeFileSync(path.join(tmp, 'list.txt'), list);
    fs.writeFileSync(
      path.join(bin, 'go'),
      `#!/bin/sh\nif [ "$1" = list ]; then printf '${list.replace(/\n/g, '\\n').replace(/\t/g, '\\t')}'; exit 0; fi\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${argv}"\n[ "$GO_FAIL" = 1 ] && { echo 'compile error'; exit 2; }\nexit 0\n`,
      { mode: 0o755 }
    );
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` };
    const r = await runGoStep(
      { cwd: 'r', pkgs: ['./sys', './ok'] },
      root,
      Date.now() + 60_000,
      env
    );
    const seen = fs.readFileSync(argv, 'utf8').split('\n').filter(Boolean).join('|');
    check(
      'go step tag-only: the tag-only package is not passed to go test, and its skip is named',
      r.rc === 0 &&
        seen === 'test|./ok' &&
        r.output.includes('go: ./sys skipped: every file needs a build tag')
    );
    fs.rmSync(argv);
    const only = await runGoStep({ cwd: 'r', pkgs: ['./sys'] }, root, Date.now() + 60_000, env);
    check(
      'go step tag-only: when every package is dropped the step passes without running go test',
      only.rc === 0 && !fs.existsSync(argv) && only.output.includes('./sys skipped')
    );
    const bad = await runGoStep({ cwd: 'r', pkgs: ['./bad'] }, root, Date.now() + 60_000, {
      ...env,
      GO_FAIL: '1',
    });
    check(
      'go step tag-only: a package with files and a genuine compile error is kept and fails',
      bad.rc !== 0 && bad.output.includes('compile error') && !bad.output.includes('skipped')
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Regression-gate debt 1f24a3b8: the planned step set is compared with the changed-file set, so a selection that runs nothing is judged, not only its exit code.
{
  const fsAll = (): boolean => true;
  const table: { name: string; files: string[]; kinds: string[] }[] = [
    {
      name: 'a .py change plans a pytest step',
      files: ['.ci/rediacc_ci/x.py'],
      kinds: ['pytest', 'ruff'],
    },
    {
      name: 'a renet .go change plans one go step',
      files: ['private/renet/pkg/a/a.go', 'private/renet/pkg/a/b.go'],
      kinds: ['go'],
    },
  ];
  for (const row of table) {
    const got = planSteps(row.files, fsAll).map((s) => s.kind);
    check(
      `selection table: ${row.name}`,
      JSON.stringify(got.sort((a, b) => a.localeCompare(b))) ===
        JSON.stringify([...row.kinds].sort((a, b) => a.localeCompare(b)))
    );
  }
  const tsPlan = planSteps([`${CLI}/a.ts`], exists).map((s) => s.kind);
  check(
    'selection table: a .ts change plans a vitest and a typecheck step',
    tsPlan.includes('vitest') && tsPlan.includes('typecheck')
  );
  const goPlans = planSteps(['private/renet/pkg/a/a.go', 'private/renet/pkg/a/b.go'], fsAll).filter(
    (s) => s.kind === 'go'
  );
  check(
    'selection table: two files of one renet package plan exactly one go step',
    goPlans.length === 1
  );

  const docs = ['docs/agent-reference/cli.md'];
  const docSteps = planSteps(docs, fsAll);
  check(
    'doc-only: the plan holds nothing but the pytest selection, so it has a doc verdict',
    docOnlyReason(docs, docSteps) !== undefined
  );
  const docVerdict = summarize([{ rc: 0, skipped: true }], undefined, {
    changed: docs,
    docOnly: docOnlyReason(docs, docSteps),
  });
  check(
    'doc-only: an empty pytest selection is NOTHING TO VERIFY rc 0, not NOTHING RAN rc 1',
    docVerdict.rc === 0 && docVerdict.line.startsWith('verify: NOTHING TO VERIFY')
  );
  check(
    'doc-only: a deleted doc (no step at all) also has the doc verdict',
    docOnlyReason(
      docs,
      planSteps(docs, () => false)
    ) !== undefined
  );
  check(
    'doc-only control: a doc beside a .ts file has no doc verdict',
    docOnlyReason([...docs, `${CLI}/a.ts`], planSteps([...docs, `${CLI}/a.ts`], exists)) ===
      undefined
  );
  check(
    'doc-only control: a .py file is not prose, so its empty selection stays NOTHING RAN rc 1',
    (() => {
      const f = ['.ci/rediacc_ci/x.py'];
      const v = summarize([{ rc: 0, skipped: true }], undefined, {
        changed: f,
        docOnly: docOnlyReason(f, planSteps(f, fsAll)),
      });
      return v.rc === 1 && v.line.startsWith('verify: NOTHING RAN') && v.line.includes(f[0]);
    })()
  );
  check(
    'mapped file with an empty selection: the refusal is rc 1 and names the file',
    (() => {
      const v = summarize([{ rc: 0, skipped: true }], undefined, {
        changed: ['tools/x.txt'],
      });
      return v.rc === 1 && v.line.includes('tools/x.txt');
    })()
  );
  check(
    'no step at all: the VACUOUS line names the changed file',
    vacuousLine(['tools/x.txt']).includes('tools/x.txt') &&
      vacuousLine([]).includes('no changed file')
  );
}

process.exit(failed === 0 ? 0 : 1);
