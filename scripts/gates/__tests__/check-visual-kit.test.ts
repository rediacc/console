/**
 * scripts/gates/check-visual-kit.ts end to end over a fixture tree: the gate's real run (runGate) with its real
 * scanner, baseline comparison and scene check, against files planted in a temporary root.
 *
 *   npx tsx scripts/gates/__tests__/check-visual-kit.test.ts
 *
 * Folded into the gate's `--selftest`. Run with tsx, not vitest: the repository root's vitest.config.mjs refuses
 * every root run by design.
 *
 *   planted   a hex fill in a live component, no baseline entry: rc 1, the finding named
 *   var()     the same picture painting from var(--vk-live) and STROKE.object: rc 0
 *   baseline  the planted literal with its id in the baseline: rc 0
 *   stale     a baseline entry no finding matches: rc 1, STALE and the --write-baseline drain named
 *   scene     a scene file whose Scene breaks a kit rule (four legend items): rc 1, the validate() issue named;
 *             the same scene with a legal legend: rc 0
 *   drain     --write-baseline drops the stale entry and refuses to add a new one
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { runGate } from '../check-visual-kit.ts';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const KIT = path.join(REPO, 'private/account/ui/src/visual-kit');
// Fixture paths built from parts: they name planted files, which a path-existence linter would read as dead literals.
const WWW = ['packages', 'www'].join('/');
const LIVE = `${WWW}/src/components/live/Probe.tsx`;
const SCENE = `${WWW}/src/scenes/probe.ts`;

let failures = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (ok) passed++;
  else {
    failures++;
    console.log(
      detail
        .split('\n')
        .slice(-15)
        .map((l) => `        ${l}`)
        .join('\n')
    );
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-kit-gate-'));
const baselineFile = path.join(tmp, 'baseline.json');
const put = (rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
  fs.writeFileSync(path.join(tmp, rel), body);
};
const baseline = (ids: string[]) =>
  fs.writeFileSync(baselineFile, `${JSON.stringify({ note: 'fixture', findings: ids })}\n`);

async function run(args: { write?: boolean } = {}): Promise<{ rc: number; out: string }> {
  const lines: string[] = [];
  const rc = await runGate({
    root: tmp,
    baselineFile,
    kitDir: KIT,
    minFiles: 1,
    write: args.write,
    log: (l) => lines.push(l),
    err: (l) => lines.push(l),
  });
  return { rc, out: lines.join('\n') };
}

/** A scene the kit accepts: one live card with its name inside, on the grid and padded. */
const sceneSource = (legend: string) => `export const probe = {
  id: 'probe',
  w: 240,
  h: 120,
  nodes: [{ id: 'src', kind: 'card', x: 16, y: 16, role: 'live' }],
  edges: [],
  labels: [{ id: 'n-src', for: 'src', text: 'billing-api', style: 'name', x: 16, y: 32, w: 160, h: 16 }],
  legend: ${legend},
  timeline: [{ beat: 'draw', do: 'enter', id: 'src' }],
  description: 'A running server.',
};
`;

try {
  put(LIVE, 'export const P = () => <rect fill="#0f8" />;\n');
  baseline([]);
  const planted = await run();
  check(
    'a planted colour literal fails with its finding named',
    planted.rc === 1 && planted.out.includes(`${LIVE}:1: [colour] #0f8`),
    `rc=${planted.rc}\n${planted.out}`
  );

  put(
    LIVE,
    'export const P = () => <rect fill="var(--vk-live)" strokeWidth={STROKE.object} rx={RADIUS.card} />;\n'
  );
  const tokens = await run();
  check('var() and kit constants pass', tokens.rc === 0, `rc=${tokens.rc}\n${tokens.out}`);

  put(LIVE, 'export const P = () => <rect fill="#0f8" />;\n');
  baseline([`${LIVE}:colour:#0f8`]);
  const tolerated = await run();
  check(
    'a baselined finding is tolerated, even after its line moves',
    tolerated.rc === 0,
    `rc=${tolerated.rc}\n${tolerated.out}`
  );
  put(LIVE, '\n\nexport const P = () => <rect fill="#0f8" />;\n');
  const moved = await run();
  check('a moved line keeps its id', moved.rc === 0, `rc=${moved.rc}\n${moved.out}`);

  baseline([`${LIVE}:colour:#0f8`, `${LIVE}:radius:rx=6`]);
  const stale = await run();
  check(
    'a stale baseline entry fails and names the --write-baseline drain',
    stale.rc === 1 &&
      stale.out.includes(`STALE baseline entry ${LIVE}:radius:rx=6`) &&
      /--write-baseline/.test(stale.out),
    `rc=${stale.rc}\n${stale.out}`
  );

  const drained = await run({ write: true });
  const after = JSON.parse(fs.readFileSync(baselineFile, 'utf8')).findings as string[];
  check(
    '--write-baseline drains the stale entry',
    drained.rc === 0 && after.join() === `${LIVE}:colour:#0f8`,
    `rc=${drained.rc} ${JSON.stringify(after)}\n${drained.out}`
  );
  put(LIVE, 'export const P = () => <rect fill="#0f8" stroke="red" />;\n');
  const grow = await run({ write: true });
  const kept = JSON.parse(fs.readFileSync(baselineFile, 'utf8')).findings as string[];
  check(
    '--write-baseline refuses to add a new finding',
    grow.rc === 1 && kept.join() === `${LIVE}:colour:#0f8`,
    `rc=${grow.rc} ${JSON.stringify(kept)}\n${grow.out}`
  );
  put(LIVE, 'export const P = () => <rect fill="#0f8" />;\n');

  const four = Array.from({ length: 4 }, (_, i) => `{ role: 'live', text: 'item ${i}' }`);
  put(SCENE, sceneSource(`[${four.join(', ')}]`));
  const bad = await run();
  check(
    'a scene with a validate() issue fails, naming the rule',
    bad.rc === 1 && bad.out.includes(`SCENE ${SCENE}: export probe, scene "probe": [legend]`),
    `rc=${bad.rc}\n${bad.out}`
  );

  fs.rmSync(path.join(tmp, SCENE));
  put(
    SCENE.replace('probe.ts', 'malformed.ts'),
    "export const probe = { id: 'probe', w: '640', h: 480, nodes: [], edges: [], labels: [], legend: [], timeline: [] };\n"
  );
  const malformed = await run();
  fs.rmSync(path.join(tmp, SCENE.replace('probe.ts', 'malformed.ts')));
  check(
    'a scene-shaped export that fails the shape check is reported, not skipped',
    malformed.rc === 1 && malformed.out.includes('malformed Scene'),
    `rc=${malformed.rc}\n${malformed.out}`
  );

  put(
    SCENE.replace('probe.ts', 'good.ts'),
    sceneSource("[{ role: 'live', text: 'The running server' }]")
  );
  const good = await run();
  check(
    'a scene the kit accepts passes and is counted',
    good.rc === 0 && good.out.includes('1 scene(s) in 1 scene file(s) validated'),
    `rc=${good.rc}\n${good.out}`
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ncheck-visual-kit: ${passed} passed, ${failures} failed`);
process.exitCode = failures === 0 ? 0 : 1;
