#!/usr/bin/env node

/**
 * Control harness for scripts/lib/pending-cli-options.ts: a pending option excuses its own finding until its day, and nothing else.
 *
 * Run: npx tsx scripts/__tests__/pending-cli-options.control.ts
 */

import { settlePending } from '../lib/pending-cli-options';

let failed = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}

const entry = { file: 'a.go', detail: 'no --x', until: '2027-01-23', reason: 'BLOCKER: planted' };
const hit = { file: 'a.go', line: 3, command: 'rdc a --x', reason: 'option', detail: 'no --x' };

check(
  'the finding of an entry is excused on its last day',
  settlePending([hit], [entry], '2027-01-23').length === 0
);
check(
  'CONTROL: it is back on the day after',
  settlePending([hit], [entry], '2027-01-24').length === 1
);
check(
  'CONTROL: another option of the file is still reported',
  settlePending([hit, { ...hit, detail: 'no --y' }], [entry], '2027-01-01').length === 1
);
check(
  'CONTROL: the same option in another file is still reported',
  settlePending([hit, { ...hit, file: 'b.go' }], [entry], '2027-01-01').length === 1
);
const stale = settlePending([], [entry], '2027-01-01');
check(
  'CONTROL: an entry that excuses nothing is a finding',
  stale.length === 1 && stale[0].reason === 'stale-pending-option'
);

if (failed > 0) process.exit(1);
console.log('pending-cli-options control: all cases passed');
