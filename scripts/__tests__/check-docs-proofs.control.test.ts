/**
 * Planted controls for check:ci-docs-proofs (scripts/gates/check-docs-proofs.ts, PLAN-ui-findings-docs-proof.md B2, D3).
 *
 *   npx tsx scripts/__tests__/check-docs-proofs.control.test.ts
 *
 * Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every root run by design (the sibling
 * check-docs-proofs-resolve.test.ts is a tsx harness for the same reason).
 *
 * Every case builds a real git repository in a temp directory (a `main` branch holding the base, a `work` branch on
 * top), runs the REAL gate CLI on it with `--root`, and asserts both the exit code and the exact set of failing finding
 * kinds in the report it writes, so a case cannot pass by failing for some other reason. Each failing plant has a
 * passing twin that differs by the one planted change, so the plant is what turns it red:
 *   changed hash, no approval (red)          vs the clean tree (green)
 *   APPROVE with a 39-character reason (red) vs a 40-character reason (green)
 *   moved stamp over unchanged prose (red)   vs moved stamp with edited prose (green)
 *   missing symbol with an approval (red)    vs the clean tree (green)
 *   unproven H2 on a portal page (red)       vs the same H2 proven (green)
 *   zero parsed docs (77)                    vs the clean tree (green)
 *   the comment of the other page kind (red) vs each kind's own comment (green), in .mdx and in .md
 * plus the coverage baseline in both directions, an unresolvable base, and a refused baseline growth.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { resolveProof } from '../docs-proof/resolve.ts';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GATE = path.join(REPO, 'scripts/gates/check-docs-proofs.ts');
const TSX = path.join(REPO, 'node_modules/.bin/tsx');
const DOCS = 'packages/www/src/content/docs/en';
const LEDGER = '.ci/config/docs-proof-approvals.jsonl';
const COVERAGE = '.ci/config/docs-proof-coverage.json';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : `\n     ${detail}`}`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-proof-gate-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const CODE = `export function f(x: number): number {\n  return x + 1;\n}\n\nexport function g(): string {\n  return 'g';\n}\n`;
const CODE_F2 = CODE.replace('x + 1', 'x + 2');
const CODE_GONE = CODE.replace('function f(', 'function h(');

/** The hash the resolver gives `ref` over a one-file tree holding `code` at src/a.ts. */
function hashFor(code: string, ref: string): string {
  const r = resolveProof(ref, (rel) => (rel === 'src/a.ts' ? code : undefined));
  if (r.status !== 'ok') throw new Error(`fixture ref ${ref} does not resolve: ${r.detail}`);
  return r.hash;
}
const HF1 = hashFor(CODE, 'src/a.ts#f');
const HF2 = hashFor(CODE_F2, 'src/a.ts#f');
const HG = hashFor(CODE, 'src/a.ts#g');

const guide = (hash: string, adds = 'Each call adds one to its argument.', extra = '') =>
  `---\ntitle: Guide\ndescription: A guide.\nproofs:\n  - id: p\n    ref: src/a.ts#f\n    hash: '${hash}'\n---\n\n# Guide\n\n## Adds one\n<!-- proof: p -->\n${adds}\n\n## Other\nUnproven prose.\n${extra}`;
const portal = (extra = '') =>
  `---\ntitle: Runs\ndescription: The runs page.\nproofs:\n  - id: q\n    ref: src/a.ts#g\n    hash: '${HG}'\n---\n\n# Runs\n\n## The list\n<!-- proof: q -->\nEvery run is listed.\n${extra}`;
const approve = (oldHash: string, newHash: string, reason: string, section = 'Adds one') =>
  `${JSON.stringify({ verdict: 'APPROVE', doc: 'guide.md', section, proof: 'p', oldHash, newHash, reason, at: '2026-12-03T00:00:00Z', by: 'control' })}\n`;
const reason = (n: number) => 'r'.repeat(n);

type Files = Record<string, string | null>;
const BASE: Files = {
  'src/a.ts': CODE,
  [`${DOCS}/guide.md`]: guide(HF1),
  [`${DOCS}/portal-runs.md`]: portal(),
  // The page PORTAL_PENDING exempts by name: present with an unproven H2, so its exemption is live (it fails when stale).
  [`${DOCS}/portal-notifications.md`]:
    '---\ntitle: Notifications\ndescription: Notices.\n---\n\n# Notifications\n\n## Notices\nNot proven yet.\n',
  [LEDGER]: '',
  [COVERAGE]: `${JSON.stringify({ note: 'control', unproven: ['guide.md:Other'] }, null, 2)}\n`,
};

function write(dir: string, files: Files): void {
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    if (body === null) fs.rmSync(abs, { recursive: true, force: true });
    else {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, body);
    }
  }
}

function sh(dir: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

/** A repo whose `main` holds `base` and whose `work` branch commits `head` on top. Returns the dir and the base sha. */
function repo(head: Files, base: Files = BASE, branch = 'main'): { dir: string; base: string } {
  const dir = fs.mkdtempSync(path.join(tmp, 'r-'));
  sh(dir, 'init', '-q', '-b', branch);
  sh(dir, 'config', 'user.email', 'control@example.invalid');
  sh(dir, 'config', 'user.name', 'control');
  sh(dir, 'config', 'commit.gpgsign', 'false');
  write(dir, base);
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '--no-verify', '-m', 'base');
  const sha = sh(dir, 'rev-parse', 'HEAD');
  sh(dir, 'switch', '-q', '-c', 'work');
  write(dir, head);
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'head');
  return { dir, base: sha };
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

interface Run {
  rc: number | null;
  out: string;
  failing: string[];
  findings: {
    kind: string;
    fail: boolean;
    doc: string;
    section?: string;
    detail: string;
  }[];
}
function gate(dir: string, ...args: string[]): Run {
  const env = { ...process.env };
  delete env.GITHUB_ACTIONS;
  delete env.DOCS_PROOF_BASE;
  const r = spawnSync(TSX, [GATE, '--root', dir, ...args], {
    cwd: REPO,
    encoding: 'utf8',
    env,
  });
  const reportPath = path.join(dir, '.ci/cache/docs-proof/report.json');
  const findings = fs.existsSync(reportPath)
    ? (JSON.parse(fs.readFileSync(reportPath, 'utf8')).findings as Run['findings'])
    : [];
  return {
    rc: r.status,
    out: `${r.stdout}${r.stderr}`,
    findings,
    failing: findings
      .filter((f) => f.fail)
      .map((f) => `${f.doc}:${f.kind}`)
      .sort(byCodeUnit),
  };
}

/** Assert the exit code and the exact failing `<doc>:<kind>` list. */
function expect(name: string, run: Run, rc: number, failing: string[]): void {
  const ok =
    run.rc === rc && JSON.stringify(run.failing) === JSON.stringify([...failing].sort(byCodeUnit));
  check(
    name,
    ok,
    `rc ${run.rc} (want ${rc}); failing ${JSON.stringify(run.failing)} (want ${JSON.stringify(failing)})\n${run.out.slice(-1500)}`
  );
}

// ---- the clean twin -----------------------------------------------------------------------------------------------

const clean = gate(repo({}).dir);
expect('clean: every proof matches, the baseline matches, rc 0', clean, 0, []);
check(
  'clean: the success line prints the shape (3 pages, 2 proofs, base resolved)',
  /3 docs page\(s\).*2 proof\(s\) in 2 page\(s\).*base [0-9a-f]{12} \(merge base of HEAD and main\)/.test(
    clean.out
  ),
  clean.out
);

// ---- changed hashes and approvals ---------------------------------------------------------------------------------

expect(
  'CONTROL: a changed hash with no approval fails',
  gate(repo({ 'src/a.ts': CODE_F2 }).dir),
  1,
  ['guide.md:changed']
);
const short = gate(repo({ 'src/a.ts': CODE_F2, [LEDGER]: approve(HF1, HF2, reason(39)) }).dir);
expect('CONTROL: the same with an APPROVE row of a 39-character reason fails', short, 1, [
  'guide.md:changed',
]);
check(
  'CONTROL: ...and says the reason is 39 characters',
  short.findings.some((f) => f.fail && /39-character reason/.test(f.detail))
);
const long = gate(repo({ 'src/a.ts': CODE_F2, [LEDGER]: approve(HF1, HF2, reason(40)) }).dir);
expect('twin: the same with a 40-character reason passes', long, 0, []);
check(
  'twin: ...and the approved change is still reported, not hidden',
  long.findings.some((f) => !f.fail && f.kind === 'changed')
);

// ---- moved stamps (the EDIT path) ---------------------------------------------------------------------------------

expect(
  'CONTROL: a moved frontmatter hash with unchanged section text and no row fails',
  gate(repo({ 'src/a.ts': CODE_F2, [`${DOCS}/guide.md`]: guide(HF2) }).dir),
  1,
  ['guide.md:restamped']
);
expect(
  'twin: a moved hash with a changed section passes',
  gate(
    repo({
      'src/a.ts': CODE_F2,
      [`${DOCS}/guide.md`]: guide(HF2, 'Each call adds two to its argument.'),
    }).dir
  ),
  0,
  []
);
// A renamed heading is not an edit: the section is matched to the base section that bound the same proof, and only its
// body (the heading line dropped) is compared (finding 5bb98cb6.1).
const renamed = (hash: string, adds?: string) =>
  guide(hash, adds).replace('## Adds one\n', '## Adds one, renamed\n');
expect(
  'CONTROL: a moved stamp under a renamed heading with unchanged prose and no row fails',
  gate(repo({ 'src/a.ts': CODE_F2, [`${DOCS}/guide.md`]: renamed(HF2) }).dir),
  1,
  ['guide.md:restamped']
);
expect(
  'twin: the same rename with an APPROVE row for the new heading passes',
  gate(
    repo({
      'src/a.ts': CODE_F2,
      [`${DOCS}/guide.md`]: renamed(HF2),
      [LEDGER]: approve(HF1, HF2, reason(40), 'Adds one, renamed'),
    }).dir
  ),
  0,
  []
);
expect(
  'twin: the same rename with edited prose passes (the EDIT path)',
  gate(
    repo({
      'src/a.ts': CODE_F2,
      [`${DOCS}/guide.md`]: renamed(HF2, 'Each call adds two to its argument.'),
    }).dir
  ),
  0,
  []
);
expect(
  'twin: a pure rename with no code change and no stamp move passes',
  gate(repo({ [`${DOCS}/guide.md`]: renamed(HF1) }).dir),
  0,
  []
);
// Two base sections bind one proof (finding ee370a0c.2). The counterpart set of each section is both base sections, and the section counts as edited only when its body differs from every one of them: the section whose prose changed takes the EDIT path, while the unchanged sibling still needs an APPROVE row. Loosening `every` to `some` would let the sibling pass because the other base section's body differs from it.
{
  const twoSections = (hash: string, first: string) =>
    `---\ntitle: Guide\ndescription: A guide.\nproofs:\n  - id: p\n    ref: src/a.ts#f\n    hash: '${hash}'\n---\n\n# Guide\n\n## Adds one\n<!-- proof: p -->\n${first}\n\n## Adds again\n<!-- proof: p -->\nThe same call also adds one elsewhere.\n\n## Other\nUnproven prose.\n`;
  const twoBase = {
    ...BASE,
    [`${DOCS}/guide.md`]: twoSections(HF1, 'Each call adds one to its argument.'),
  };
  const edited = twoSections(HF2, 'Each call adds two to its argument.');
  const r = gate(repo({ 'src/a.ts': CODE_F2, [`${DOCS}/guide.md`]: edited }, twoBase).dir);
  expect(
    'CONTROL: two sections bound to one proof, one edited: the unchanged sibling still fails',
    r,
    1,
    ['guide.md:restamped']
  );
  const restamped = r.findings.filter((f) => f.kind === 'restamped');
  check(
    'CONTROL: ...the edited section passes on the EDIT path and only the sibling fails',
    restamped.length === 2 &&
      restamped.some((f) => !f.fail && f.section === 'Adds one') &&
      restamped.some((f) => f.fail && f.section === 'Adds again'),
    JSON.stringify(restamped)
  );
  expect(
    'twin: the same with an APPROVE row for the unchanged sibling passes',
    gate(
      repo(
        {
          'src/a.ts': CODE_F2,
          [`${DOCS}/guide.md`]: edited,
          [LEDGER]: approve(HF1, HF2, reason(40), 'Adds again'),
        },
        twoBase
      ).dir
    ),
    0,
    []
  );
}
{
  const r = repo({ 'src/a.ts': CODE_F2, [`${DOCS}/guide.md`]: guide(HF2) });
  expect('CONTROL: a named --base judges the same restamp', gate(r.dir, '--base', r.base), 1, [
    'guide.md:restamped',
  ]);
  expect(
    'twin: a named --base equal to HEAD sees no move and passes',
    gate(r.dir, '--base', 'HEAD'),
    0,
    []
  );
}

// ---- missing refs -------------------------------------------------------------------------------------------------

expect(
  'CONTROL: a missing symbol fails even with an approval row',
  gate(repo({ 'src/a.ts': CODE_GONE, [LEDGER]: approve(HF1, HF2, reason(80)) }).dir),
  1,
  ['guide.md:missing']
);

// ---- portal coverage ----------------------------------------------------------------------------------------------

expect(
  'CONTROL: an unproven H2 on a portal page fails',
  gate(
    repo({
      [`${DOCS}/portal-runs.md`]: portal('\n## Filters\nFilter the list.\n'),
    }).dir
  ),
  1,
  ['portal-runs.md:unproven']
);
expect(
  'twin: the same H2 proven passes',
  gate(
    repo({
      [`${DOCS}/portal-runs.md`]: portal('\n## Filters\n<!-- proof: q -->\nFilter the list.\n'),
    }).dir
  ),
  0,
  []
);

// ---- the proof comment of an .mdx page ----------------------------------------------------------------------------

{
  const asMdx = (text: string) => text.replace('<!-- proof: p -->', '{/* proof: p */}');
  const withMdx = (hash: string, adds?: string): Files => ({
    [`${DOCS}/guide.md`]: null,
    [`${DOCS}/guide.mdx`]: asMdx(guide(hash, adds)),
    [COVERAGE]: `${JSON.stringify({ note: 'control', unproven: ['guide.mdx:Other'] }, null, 2)}\n`,
  });
  const mdxBase = { ...BASE, ...withMdx(HF1) };
  delete mdxBase[`${DOCS}/guide.md`];
  expect('mdx: a section bound by {/* proof: p */} is proven', gate(repo({}, mdxBase).dir), 0, []);
  expect(
    'CONTROL: a changed hash under that binding fails',
    gate(repo({ 'src/a.ts': CODE_F2 }, mdxBase).dir),
    1,
    ['guide.mdx:changed']
  );
  expect(
    'CONTROL: a moved stamp over unchanged prose fails there too, so the base page is read as .mdx',
    gate(repo({ 'src/a.ts': CODE_F2, ...withMdx(HF2) }, mdxBase).dir),
    1,
    ['guide.mdx:restamped']
  );
  expect(
    'twin: the same with edited prose passes',
    gate(
      repo({ 'src/a.ts': CODE_F2, ...withMdx(HF2, 'Each call adds two to its argument.') }, mdxBase)
        .dir
    ),
    0,
    []
  );
  expect(
    'CONTROL: the HTML comment in an .mdx page fails, and its section is unproven',
    gate(repo({ [`${DOCS}/guide.mdx`]: guide(HF1) }, mdxBase).dir),
    1,
    ['guide.mdx:malformed', 'guide.mdx:unbound', 'guide.mdx:unproven']
  );
  expect(
    'CONTROL: the MDX comment in a .md page fails, and its section is unproven',
    gate(repo({ [`${DOCS}/guide.md`]: asMdx(guide(HF1)) }).dir),
    1,
    ['guide.md:malformed', 'guide.md:unbound', 'guide.md:unproven']
  );
}

// ---- zero docs ----------------------------------------------------------------------------------------------------

{
  const z = gate(repo({ [DOCS]: null }).dir);
  check('CONTROL: zero parsed docs is CANNOT RUN (exit 77)', z.rc === 77, z.out);
  check('CONTROL: ...and says why', /CANNOT RUN/.test(z.out), z.out);
}

// ---- the shrink-only baseline -------------------------------------------------------------------------------------

expect(
  'CONTROL: a new unproven H2 outside the baseline fails',
  gate(
    repo({
      [`${DOCS}/guide.md`]: guide(HF1, undefined, '\n## Extra\nMore prose.\n'),
    }).dir
  ),
  1,
  ['guide.md:unproven']
);
expect(
  'CONTROL: a baselined H2 that is now proven fails until drained',
  gate(
    repo({
      [`${DOCS}/guide.md`]: guide(HF1).replace('## Other\n', '## Other\n<!-- proof: p -->\n'),
    }).dir
  ),
  1,
  ['guide.md:unproven']
);
{
  const r = repo({
    [`${DOCS}/guide.md`]: guide(HF1, undefined, '\n## Extra\nMore prose.\n'),
  });
  const before = fs.readFileSync(path.join(r.dir, COVERAGE), 'utf8');
  const w = gate(r.dir, '--write-baseline');
  check(
    'CONTROL: --write-baseline refuses to absorb a new unproven H2 and leaves the file alone',
    w.rc === 1 &&
      /GAIN 1/.test(w.out) &&
      fs.readFileSync(path.join(r.dir, COVERAGE), 'utf8') === before,
    w.out
  );
}
expect('CONTROL: a missing coverage baseline fails', gate(repo({ [COVERAGE]: null }).dir), 1, [
  `${COVERAGE}:ledger`,
]);

{
  const r = repo({ [`${DOCS}/portal-notifications.md`]: null });
  expect(
    'CONTROL: a PORTAL_PENDING entry whose page is gone is a stale exemption',
    gate(r.dir),
    1,
    ['portal-notifications.md:unproven']
  );
  check(
    'CONTROL: ...while a live exemption is printed on every run',
    /EXEMPT portal-notifications\.md: 1 unproven H2 \(Notices\)/.test(clean.out),
    clean.out
  );
}

// ---- base and ledger ----------------------------------------------------------------------------------------------

expect(
  'CONTROL: with proofs declared and no base resolvable, the gate fails instead of skipping the restamp rule',
  gate(repo({}, BASE, 'trunk').dir),
  1,
  ['(base):base']
);
expect(
  'CONTROL: a malformed ledger row fails',
  gate(repo({ [LEDGER]: '{"verdict":"APPROVE"}\n' }).dir),
  1,
  [`${LEDGER}:ledger`]
);

const total = passed + failed;
if (total === 0) {
  console.error('FAIL no case ran, so this harness proved nothing');
  process.exit(1);
}
console.log(
  `${failed === 0 ? 'ok' : 'FAILED'}: ${passed} of ${total} docs-proof gate control(s) passed`
);
process.exit(failed === 0 ? 0 : 1);
