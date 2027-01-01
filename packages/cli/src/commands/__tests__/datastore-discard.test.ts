/** A discard destroys what was deleted in the fork, so it goes on only with the names that a person has seen. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteResult } from '../../services/executor/types.js';

const h = vi.hoisted(() => ({ own: [] as string[], asked: [] as string[], answer: true }));
vi.mock('../../services/config/config-datastores.js', () => ({
  reposInDatastore: () => Promise.resolve(h.own),
}));
vi.mock('../../utils/prompt.js', () => ({
  askInPerson: (question: string) => Promise.resolve(h.asked.push(question) > 0 && h.answer),
}));

import { DatastoreStepError, discardSeen, sayOnlyThere } from '../datastore-discard.js';

const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const NAMELESS = '33333333-3333-4333-8333-333333333333';
const MESSAGE = 'The words of the machine.';
const refused = (unknown: object[], code = 'deleted_apps_there') => {
  const refusal = { code, message: MESSAGE, guid: '', appStopped: false, unknown };
  const result = { success: false, exitCode: 1, stderr: JSON.stringify(refusal) };
  return new DatastoreStepError('Datastore step failed', result as unknown as ExecuteResult);
};
const THERE = [
  { guid: SHOP, name: 'shop' },
  { guid: NAMELESS, name: '' },
];

/** The machine, which refuses with each of `errors` in turn and then does it. */
function machine(...errors: Error[]) {
  const calls: object[] = [];
  const run = (seen: object) => {
    calls.push(seen);
    const error = errors.shift();
    return error ? Promise.reject(error) : Promise.resolve('done');
  };
  return { calls, go: () => discardSeen({ ref: 'pg:t1', machine: 'box1' }, run) };
}

beforeEach(() => void Object.assign(h, { own: [], asked: [], answer: true }));

describe('discard of a datastore fork', () => {
  it('without anything deleted in it, nothing more is asked', async () => {
    const { calls, go } = machine();
    await expect(go()).resolves.toBe('done');
    expect([calls, h.asked]).toEqual([[{}], []]);
  });

  it('names what was deleted there, and hands over exactly those', async () => {
    const { calls, go } = machine(refused(THERE));
    await expect(go()).resolves.toBe('done');
    expect(h.asked).toEqual([expect.stringMatching(/deleted in "pg:t1".*: shop, 33333333-/)]);
    expect(calls).toEqual([{}, { discard_deleted: `${SHOP},${NAMELESS}` }]);
  });

  it('a no ends it', async () => {
    h.answer = false;
    const { calls, go } = machine(refused(THERE));
    await expect(go()).resolves.toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it('one that was deleted after the question refuses again', async () => {
    const { calls, go } = machine(refused(THERE), refused([{ guid: 'later', name: 'later' }]));
    await expect(go()).rejects.toBeInstanceOf(DatastoreStepError);
    expect(calls).toHaveLength(2);
  });

  it('when nobody can tell, nothing is asked and only looking is offered', async () => {
    const { calls, go } = machine(refused([]));
    await expect(go()).rejects.toMatchObject({
      message: MESSAGE,
      next: { options: [{ run: 'rdc repo deleted list -m box1' }] },
    });
    expect([calls.length, h.asked]).toEqual([1, []]);
  });

  it('control: another failure goes through untouched', async () => {
    const other = refused(THERE, 'busy');
    await expect(machine(other).go()).rejects.toBe(other);
    expect(h.asked).toEqual([]);
  });

  it('every app that only this datastore has is named, however many there are', async () => {
    await expect(sayOnlyThere('pg:t1')).resolves.toBe('');
    h.own = ['a', 'b', 'c', 'd', 'e', 'f'];
    await expect(sayOnlyThere('pg:t1')).resolves.toContain('a, b, c, d, e, f');
  });
});
