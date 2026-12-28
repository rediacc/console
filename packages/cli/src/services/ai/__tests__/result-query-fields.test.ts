import { expect, it } from 'vitest';
import { runResultQuery } from '../result-query.js';

const PLAIN = { redact: (text: string) => text } as Parameters<typeof runResultQuery>[2];
const MANIFESTS = [
  { snapshotId: 's2', createdAt: '2026-12-06T03:00:00Z', disk: { used: 5 } },
  { snapshotId: 's1', createdAt: '2026-12-05T03:00:00Z', disk: { used: 4 } },
];
const results = {
  get: () => ({ handle: 'r1', raw: JSON.stringify(MANIFESTS), json: MANIFESTS }),
  list: () => [{ handle: 'r1' }],
} as unknown as Parameters<typeof runResultQuery>[0];
const ask = (input: object) =>
  runResultQuery(
    results,
    { handle: 'r1', ...input } as Parameters<typeof runResultQuery>[1],
    PLAIN
  );

it('names the fields there are when none of the asked ones exists, in place of blank rows', () => {
  const answer = ask({ select: ['snapshot_id', 'timestamp'] });
  expect(answer.ok).toBe(false);
  expect(answer.text).toContain('snapshot_id, timestamp');
  expect(answer.text).toContain('snapshotId, createdAt, disk.used');
});

it('shows the fields that exist and says which do not', () => {
  const answer = ask({ select: ['snapshotId', 'timestamp'] });
  expect(answer.ok).toBe(true);
  expect(answer.text).toContain('s1');
  expect(answer.text).toContain('No field timestamp');
  expect(answer.text).toContain('createdAt');
});

it.each([
  [{ where: [{ field: 'created', op: 'contains', value: '12-05' }] }],
  [{ where: [{ field: 'created', op: 'contains', value: '12-05' }], count: true }],
  [{ groupBy: 'day' }],
  [{ sort: { field: 'created' } }],
])('does not answer %j as if the field were there and empty', (input) => {
  const answer = ask(input);
  expect(answer.ok).toBe(false);
  expect(answer.text).toContain('createdAt');
});

it('control: a question whether a field is missing, a nested field and an empty list are answered', () => {
  expect(ask({ where: [{ field: 'gone', op: 'missing' }], count: true }).text).toContain('2');
  expect(ask({ select: ['disk.used'] })).toMatchObject({ ok: true, rows: 2 });
  const empty = {
    ...results,
    get: () => ({ handle: 'r1', raw: '[]', json: [] }),
  } as unknown as typeof results;
  const input = { handle: 'r1', select: ['x'] } as Parameters<typeof runResultQuery>[1];
  expect(runResultQuery(empty, input, PLAIN).ok).toBe(true);
});

it('answers with a result that is one record, whole or by its fields, and has no rows to count', () => {
  const json = { success: true, command: 'job status', data: { state: 'running', error: null } };
  const one = {
    ...results,
    get: () => ({ handle: 'r1', raw: JSON.stringify(json), json }),
  } as unknown as typeof results;
  const askOne = (input: object) =>
    runResultQuery(one, { handle: 'r1', ...input } as Parameters<typeof runResultQuery>[1], PLAIN);
  expect(askOne({})).toMatchObject({ ok: true });
  expect(askOne({}).text).toContain('running');
  expect(askOne({ select: ['state'] }).text).toContain('running');
  expect(askOne({ select: ['status'] })).toMatchObject({ ok: false });
  for (const input of [{ count: true }, { groupBy: 'state' }, { path: 'gone' }]) {
    expect(askOne(input).ok).toBe(false);
  }
});

it('reads a list of plain values as rows with one field, and never answers a blank row for them', () => {
  const json = { name: 'wiki2', addresses: ['wiki2.example.com', '10.0.0.7'] };
  const plain = {
    ...results,
    get: () => ({ handle: 'r3', raw: JSON.stringify(json), json }),
  } as unknown as typeof results;
  const askPlain = (input: object) =>
    runResultQuery(
      plain,
      { handle: 'r3', path: 'addresses', ...input } as Parameters<typeof runResultQuery>[1],
      PLAIN
    );
  // Asked for by a place in the list, or by any name: the values are what was meant (2026-12-28, request 4).
  for (const select of [undefined, ['addresses[0]'], ['value'], ['[0]']]) {
    const { ok, text } = askPlain({ select });
    expect(ok).toBe(true);
    expect(text).toContain('wiki2.example.com');
    expect(text).toContain('10.0.0.7');
    // What was asked for is not there, and the answer says so beside the values.
    const isWrong = select !== undefined && select[0] !== 'value';
    expect(text.includes('Its fields: value')).toBe(isWrong);
  }
  const where = [{ field: 'value', op: 'contains', value: 'example' }];
  expect(askPlain({ where, count: true }).text).toBe('count: 1');
  expect(askPlain({ where: [{ ...where[0], field: 'host' }] })).toMatchObject({ ok: false });
});
