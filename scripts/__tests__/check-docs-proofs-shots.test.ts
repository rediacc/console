/**
 * Controls for the screenshot proofs (scripts/docs-proof/shots.ts, PLAN-ui-findings-docs-proof.md S3, design D5).
 *
 *   npx tsx scripts/__tests__/check-docs-proofs-shots.test.ts
 *
 * Run with tsx, not vitest, like the sibling docs-proof harnesses: the repository root's vitest.config.mjs refuses
 * every root run by design. Files are real, in a temp directory.
 *   declare    a spec's DOCS_SHOT block names the page, the components and the images
 *   flag       changing RunBlock.tsx flags portal-runs.md and its image
 *   clean      an unchanged tree flags and regenerates nothing
 *   missing    a declared component that is gone is a `missing` finding
 *   diff       a changed image's pixel diff from the capture report is attached to the triage input
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { readerAt } from '../docs-proof/resolve.ts';
import {
  attachDiffs,
  parseShotDeclaration,
  planShots,
  recordShotState,
  type ShotSpec,
  shotFindings,
} from '../docs-proof/shots.ts';
import type { StaleSection } from '../docs-proof/triage.ts';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failed++;
  if (!ok) console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
}

const RUN_BLOCK = 'private/account/web/src/components/console/runs/RunBlock.tsx';
const RUNS_DIR = 'private/account/web/src/components/console/runs';
const SPEC_FILE = 'private/account/e2e/docs-shots/portal-runs.spec.ts';
const SPEC = `import { shoot } from './shoot';
export const DOCS_SHOT = {
  page: 'portal-runs',
  components: ['${RUN_BLOCK}', '${RUNS_DIR}/RunList.tsx'],
  images: ['portal-runs/list', 'portal-runs/failed-run'],
} as const;
`;

function tree(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-shots-proof-'));
  const put = (rel: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
  put(SPEC_FILE, SPEC);
  put(RUN_BLOCK, 'export const RunBlock = () => <b>Run now</b>;\n');
  put(
    `${RUNS_DIR}/RunList.tsx`,
    'export const RunList = () => null;\n'
  );
  return root;
}
const specsOf = (root: string): ShotSpec[] => [
  { file: SPEC_FILE, source: fs.readFileSync(path.join(root, SPEC_FILE), 'utf8') },
];

{
  const d = parseShotDeclaration(SPEC);
  check(
    'declare: page, components and images are read from the spec',
    'page' in d &&
      d.page === 'portal-runs' &&
      d.components.length === 2 &&
      d.images.length === 2 &&
      d.components[0] === RUN_BLOCK,
    JSON.stringify(d)
  );
  check(
    'declare: a spec with no DOCS_SHOT block is an error',
    'error' in parseShotDeclaration('export const x = 1;')
  );
  check(
    'declare: an absolute component path is an error',
    'error' in
      parseShotDeclaration(
        "export const DOCS_SHOT = { page: 'a', components: ['/etc/passwd'], images: [] };"
      )
  );
}

{
  const root = tree();
  const read = readerAt(root);
  recordShotState(root, planShots(specsOf(root), read, {}));
  const state = JSON.parse(
    fs.readFileSync(path.join(root, '.ci/config/docs-shots-state.json'), 'utf8')
  );
  const clean = planShots(specsOf(root), read, state);
  check(
    'clean: an unchanged tree flags nothing',
    clean.flagged.length === 0 && clean.regenerate.length === 0,
    JSON.stringify(clean)
  );
  check(
    'clean: and yields no findings',
    shotFindings(clean).every((f) => f.kind === 'ok')
  );

  fs.writeFileSync(path.join(root, RUN_BLOCK), 'export const RunBlock = () => <b>Run again</b>;\n');
  const plan = planShots(specsOf(root), readerAt(root), state);
  check(
    'flag: changing RunBlock.tsx flags portal-runs.md and its images',
    plan.flagged.length === 1 &&
      plan.flagged.at(0)?.doc === 'portal-runs.md' &&
      plan.flagged.at(0)?.components.join() === RUN_BLOCK &&
      plan.flagged.at(0)?.images.join() === 'portal-runs/list,portal-runs/failed-run',
    JSON.stringify(plan.flagged)
  );
  check('flag: only that page spec is regenerated', plan.regenerate.join() === SPEC_FILE);
  const f = shotFindings(plan).find((x) => x.kind === 'changed');
  check(
    'flag: the proof finding is `changed` with both hashes',
    !!f && !!f.oldHash && !!f.newHash && f.oldHash !== f.newHash
  );

  fs.writeFileSync(path.join(root, RUN_BLOCK), 'export const RunBlock = () => <b>Run now</b>;\n');
  check(
    'flag: restoring the component clears the flag',
    planShots(specsOf(root), readerAt(root), state).flagged.length === 0
  );

  fs.rmSync(path.join(root, RUN_BLOCK));
  const gone = planShots(specsOf(root), readerAt(root), state);
  check(
    'missing: a removed component is a missing finding',
    shotFindings(gone).some((x) => x.kind === 'missing')
  );
}

// d71770c9.1: a component that is gone keeps its stamp, so the file coming back with other content flags the page instead of reading as a first capture.
{
  const root = tree();
  const stateFile = path.join(root, '.ci/config/docs-shots-state.json');
  recordShotState(root, planShots(specsOf(root), readerAt(root), {}));
  const stamped = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  fs.rmSync(path.join(root, RUN_BLOCK));
  recordShotState(root, planShots(specsOf(root), readerAt(root), stamped));
  const kept = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  check(
    'gone: recording state while a component is missing keeps its stamp',
    kept['portal-runs']?.[RUN_BLOCK] === stamped['portal-runs']?.[RUN_BLOCK] &&
      kept['portal-runs']?.[RUN_BLOCK] !== undefined,
    JSON.stringify(kept)
  );
  fs.writeFileSync(path.join(root, RUN_BLOCK), 'export const RunBlock = () => <b>Other</b>;\n');
  const back = planShots(specsOf(root), readerAt(root), kept);
  check(
    'gone: the component reappearing with other content flags the page',
    back.flagged.length === 1 && back.flagged[0]?.components.join() === RUN_BLOCK,
    JSON.stringify(back.flagged)
  );
  // CONTROL: a component that was never stamped stays unstamped, and the first capture flags nothing.
  const fresh = tree();
  fs.rmSync(path.join(fresh, RUN_BLOCK));
  recordShotState(fresh, planShots(specsOf(fresh), readerAt(fresh), {}));
  const none = JSON.parse(
    fs.readFileSync(path.join(fresh, '.ci/config/docs-shots-state.json'), 'utf8')
  );
  check(
    'gone: CONTROL: a component never stamped gets no stamp from a missing file',
    none['portal-runs']?.[RUN_BLOCK] === undefined
  );
}

{
  const root = tree();
  const reportDir = path.join(root, 'report');
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, 'diff.png'), 'x');
  fs.writeFileSync(
    path.join(reportDir, 'report.json'),
    JSON.stringify([
      {
        name: 'portal-runs/list',
        changedPixels: 120,
        totalPixels: 1000,
        diffImage: path.join(reportDir, 'diff.png'),
      },
      { name: 'portal-runs/failed-run', changedPixels: 0, totalPixels: 1000 },
      { name: 'portal-audit/list', changedPixels: 5, totalPixels: 1000 },
    ])
  );
  const s: StaleSection = {
    doc: 'portal-runs.md',
    section: 'Runs',
    proofId: 'shots-portal-runs',
    ref: SPEC_FILE,
    oldHash: 'a'.repeat(12),
    newHash: 'b'.repeat(12),
    sectionText: '## Runs\nText.',
  };
  const [out] = attachDiffs([s], planShots(specsOf(root), readerAt(root), {}), reportDir);
  check(
    'diff: the changed image reaches the triage input, the unchanged and foreign ones do not',
    !!out &&
      out.sectionText.includes('portal-runs/list') &&
      out.sectionText.includes('120 of 1000') &&
      !out.sectionText.includes('failed-run') &&
      !out.sectionText.includes('portal-audit'),
    out?.sectionText
  );
  check(
    'diff: no report leaves the section as it was',
    attachDiffs([s], planShots(specsOf(root), readerAt(root), {}), path.join(root, 'none'))[0]
      ?.sectionText === s.sectionText
  );
}

const total = passed + failed;
if (total === 0) {
  console.error('FAIL no case ran, so this harness proved nothing');
  process.exit(1);
}
console.log(
  `${failed === 0 ? 'ok' : 'FAILED'}: ${passed} of ${total} docs-proof screenshot case(s) passed`
);
process.exit(failed === 0 ? 0 : 1);
