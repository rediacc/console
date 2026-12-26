// REFERENCE ONLY. Run with: node --test reference/code/timeline-reducer.test.ts  (Node 22.18+ strips types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { replay, reduce, initialFrame } from './timeline-reducer.ts';
import type { RunEvent } from './types.ts';

const fixture = JSON.parse(fs.readFileSync(new URL('../../data/fixtures/repo-fork-real-run.json', import.meta.url), 'utf8'));
const events: RunEvent[] = fixture.events;

test('real fork run ends succeeded with 4 done steps and real timings', () => {
  const f = replay('fixture-fork-1', events);
  assert.equal(f.status, 'succeeded');
  assert.deepEqual(f.steps.map((s) => s.state), ['done', 'done', 'done', 'done']);
  assert.equal(f.steps[2].ms, 1700);
  assert.equal(f.data.guid, '87fed63a-2f6f-53ed-9440-ecedd2c0afd4');
});

test('every prefix of the stream is a valid frame (live view = replay)', () => {
  for (let n = 1; n <= events.length; n++) {
    const f = replay('fixture-fork-1', events.slice(0, n));
    const active = f.steps.filter((s) => s.state === 'active').length;
    assert.ok(active <= 1, `at most one active step after ${n} events`);
  }
});

test('duplicate and out-of-order events do not change the result', () => {
  const shuffled = [...events].reverse().concat(events);
  assert.deepEqual(replay('fixture-fork-1', shuffled), replay('fixture-fork-1', events));
});

test('failure freezes the step and marks the rest not run', () => {
  const head = events.slice(0, 6);
  const fail: RunEvent = { runId: 'fixture-fork-1', seq: 6, ts: head[5].ts, type: 'step.failed', stepId: 'reflink', internal: 'Cow reflink', error: { message: 'reflink failed' }, resumable: false };
  const f = [...head, fail].reduce(reduce, initialFrame('fixture-fork-1'));
  assert.equal(f.status, 'failed');
  assert.deepEqual(f.steps.map((s) => s.state), ['done', 'done', 'failed', 'not-run']);
  assert.equal(f.steps[2].error?.resumable, false);
});

test('no progress events means no invented numbers', () => {
  const f = replay('fixture-fork-1', events);
  assert.ok(f.steps.every((s) => s.progress === undefined));
});
