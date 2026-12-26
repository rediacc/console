/**
 * Controls for `treeChainBetween` (scripts/ci-runner/advance-carry.ts).
 *
 *   npx tsx scripts/ci-runner/advance-carry.test.ts
 *
 * A tsx harness, not vitest: the repository root's vitest.config.mjs refuses every root run by design.
 */
import { treeChainBetween } from './advance-carry';

const failures: string[] = [];
let controls = 0;
const expect = (name: string, got: string[] | undefined, want: string[] | undefined): void => {
  controls += 1;
  if (JSON.stringify(got) !== JSON.stringify(want))
    failures.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// Newest first: S is the start tree, W widens the carry file, S again is a revert of W, T is the head.
// The chain must start at the OLDEST S so the widening commit W is judged; the newest S would drop it.
expect(
  'revert to the start tree keeps the widening commit',
  treeChainBetween(['T', 'S', 'W', 'S'], 'S', 'T'),
  ['S', 'W', 'S', 'T']
);
// Silent control: a start tree that occurs once gives the plain chain.
expect('a start tree seen once is unchanged', treeChainBetween(['T', 'B', 'S', 'Z'], 'S', 'T'), [
  'S',
  'B',
  'T',
]);
// Silent control: an empty commit still collapses.
expect('an empty commit collapses', treeChainBetween(['T', 'T', 'B', 'S'], 'S', 'T'), [
  'S',
  'B',
  'T',
]);
expect('no start below the head is undefined', treeChainBetween(['T', 'B'], 'S', 'T'), undefined);
expect('no head is undefined', treeChainBetween(['B', 'S'], 'S', 'T'), undefined);

if (failures.length > 0) {
  console.error(`advance-carry.test: ${failures.length} failure(s)\n${failures.join('\n')}`);
  process.exit(1);
}
console.log(`advance-carry.test: ok (${controls} controls)`);
