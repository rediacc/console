/** Controls for scripts/ci-runner/trace-honest-lane.ts (run with `npx tsx`): which selected gates one CI job traces, and which it names as not judged. */
import process from 'node:process';
import { LONG_TRACE_S, listedIds, splitForLane } from '../trace-honest-lane';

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

console.log(
  failed === 0 ? 'trace-honest-lane tests: OK' : `trace-honest-lane tests: ${failed} FAILED`
);
process.exitCode = failed === 0 ? 0 : 1;
