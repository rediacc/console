/** Controls for scripts/ci-runner/trace-honest-lane.ts (run with `npx tsx`): which selected gates one CI job traces, and which it names as not judged. */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { REPO_ROOT } from '../../lib/repo-root';
import { LONG_TRACE_S } from '../quick-drift';
import { rotation } from '../trace-honest';
import { listedIds, partOfSelection, splitForLane } from '../trace-honest-lane';

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}

const entries = new Map(
  [
    { id: 'plain', paths: ['packages/cli/**'] },
    { id: 'renet', paths: ['package.json', 'private/renet/pkg/**'] },
    { id: 'gitlink', paths: ['private/renet'] },
    { id: 'lookalike', paths: ['private/renet-notes.md'] },
    { id: 'suite', paths: ['packages/cli/**'] },
    { id: 'names-only' },
    { id: 'check:test-shared-pq-node', paths: ['packages/shared/**'] },
  ].map((e) => [e.id, e])
);
const seconds = (id: string): number | undefined =>
  id === 'suite' ? LONG_TRACE_S + 1 : id === 'plain' ? LONG_TRACE_S : undefined;
const ids = [...entries.keys(), 'unknown'];

const split = splitForLane(ids, entries, ['private/renet'], seconds);
check(
  `a gate of an absent submodule, a long suite and a gate of another runtime are named, everything else is traced (${split.here.join()})`,
  split.here.join() === 'plain,lookalike,names-only,unknown' &&
    split.elsewhere.map((e) => e.id).join() === 'renet,gitlink,suite,check:test-shared-pq-node'
);
check(
  'each gate left out carries its own reason',
  split.elsewhere[0].why.includes('private/renet') && split.elsewhere[2].why.includes('301 s')
);
check(
  'CONTROL: with every submodule present and no long trace, only the other runtime is left out',
  splitForLane(ids, entries, [], () => undefined).elsewhere.length === 1
);
check(
  'the selection is read from the id column, and a line with no reason column is no gate',
  listedIds('a:b\twhy, with words\nnoise\nc:d\tx\n').join() === 'a:b,c:d'
);

const cost = (id: string): number => ({ a: 50, b: 40, c: 30, d: 20, e: 10 })[id] ?? 60;
const candidates = ['a', 'b', 'c', 'd', 'e'];
const parts = (selected: string[], of: number): string[][] =>
  Array.from({ length: of }, (_, k) => partOfSelection(selected, candidates, cost, k + 1, of));
check(
  'the parts hold every selected gate exactly once, dealt by cost',
  parts(candidates, 2)
    .map((p) => p.join(''))
    .join('|') === 'ade|bc' &&
    parts(candidates, 3).flat().sort().join('') === 'abcde' &&
    parts(candidates, 1)[0].join('') === 'abcde'
);
check(
  'a gate keeps its part when the selection shrinks, so two legs cannot disagree on it',
  parts(['b', 'e'], 2)
    .map((p) => p.join(''))
    .join('|') === 'e|b'
);
check(
  'a selected id that is no candidate is in part 1 only, where trace-honest refuses it by name',
  parts(['zzz', 'b'], 2)
    .map((p) => p.join(''))
    .join('|') === 'zzz|b'
);
const refused = (deal: typeof rotation): string => {
  try {
    partOfSelection(candidates, candidates, cost, 1, 2, deal);
    return '';
  } catch (err) {
    return (err as Error).message;
  }
};
check(
  'CONTROL: a deal that loses a gate, or gives one to two parts, is refused by every part',
  refused((ids, c, i, n) => rotation(ids, c, i, n).filter((id) => id !== 'c')).includes('hold 4') &&
    refused((ids, c, i, n) => [...rotation(ids, c, i, n), 'c']).includes('hold 6') &&
    refused(rotation) === ''
);

/** Why the legs of the job do not run every part of its step, '' when they do. */
function legGap(workflow: string): string {
  const job = /^ {2}quality-i18n:\n([\s\S]*?)(?=^ {2}[A-Za-z0-9_-]+:\n)/m.exec(workflow)?.[1];
  if (job === undefined) return 'no quality-i18n job';
  const legs = /^ {8}part: \[([^\]]*)\]$/m
    .exec(job)?.[1]
    .split(',')
    .map((s) => s.trim());
  const calls = [
    ...job.matchAll(
      /^\s+npx tsx \S*trace-honest-lane\.ts .*--part "\$\{\{ matrix\.part \}\}\/(\d+)"$/gm
    ),
  ];
  if (legs === undefined || calls.length !== 1)
    return 'no part matrix, or not one step that runs a part';
  const want = ['gates', ...Array.from({ length: Number(calls[0][1]) }, (_, k) => String(k + 1))];
  return legs.join() === want.join() ? '' : `legs ${legs.join()} for parts ${want.join()}`;
}
const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/ci-quality.yml'), 'utf8');
check(
  `ci-quality.yml has one leg for every part (${legGap(workflow) || 'ok'})`,
  legGap(workflow) === ''
);
check(
  'CONTROL: a missing leg and a changed part count are both found',
  legGap(workflow.replaceAll('part: [gates, 1, 2, 3]', 'part: [gates, 1, 2]')) ===
    'legs gates,1,2 for parts gates,1,2,3' &&
    legGap(workflow.replaceAll('matrix.part }}/3"', 'matrix.part }}/4"')) ===
      'legs gates,1,2,3 for parts gates,1,2,3,4'
);

console.log(
  failed === 0 ? 'trace-honest-lane tests: OK' : `trace-honest-lane tests: ${failed} FAILED`
);
process.exitCode = failed === 0 ? 0 : 1;
