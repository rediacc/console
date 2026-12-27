/**
 * The stand-in answers as renet does where a softer answer would hide a loss of data: `endLocked` (repository_delete_end.go),
 * `deleteByTheWeek` and `keepDeleted` (repository_delete_keep.go), `undelete` (repository_undelete.go).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { machines, OLD, onMachine, SHOP, type State, TEST } from './two-machines.js';

const place = (guid: string) => `${OLD}/${guid}`;

/** The code of the refusal, or undefined for a yes. */
async function ask(functionName: string, more: object = {}, guid = SHOP) {
  const params = { repository: guid, ...more };
  const result = await onMachine({ functionName, machineName: OLD, params });
  const { success, stderr } = result as { success: boolean; stderr?: string };
  return success ? undefined : (JSON.parse(stderr ?? '{}') as { code?: string }).code;
}
const has = (state: State | undefined, guid = SHOP) => {
  machines.disks.clear();
  if (state) machines.disks.set(place(guid), state);
};

beforeEach(() => machines.disks.clear());

describe('a delete', () => {
  it('keeps an original for the week, and takes it at once only with now', async () => {
    has('lives');
    expect(await ask('repository_delete')).toBeUndefined();
    expect(machines.disks.get(place(SHOP))).toBe('kept');
    has('lives');
    expect(await ask('repository_delete', { now: true })).toBeUndefined();
    expect(machines.disks.size).toBe(0);
  });

  it('takes a copy at once, and leaves what lies aside without now', async () => {
    has('lives', TEST);
    await ask('repository_delete', {}, TEST);
    expect(machines.disks.size).toBe(0);
    has('moved');
    await ask('repository_delete');
    expect(machines.disks.get(place(SHOP))).toBe('moved');
  });

  it('says of something that is not there that it cannot be kept', async () => {
    expect(await ask('repository_delete_keep')).toBe('not_found');
    has('waiting');
    expect(await ask('repository_delete_keep')).toBe('not_found');
  });
});

describe('the end of a disk that lies aside', () => {
  it.each<[State | undefined, object, string]>([
    ['lives', { now: true }, 'not_aside'],
    [undefined, { now: true }, 'not_aside'],
    ['decided', { now: true, by: 'person' }, 'unsettled'],
    ['bothEndless', { now: true }, 'old_disk_undecided'],
    ['kept', {}, 'not_over'],
  ])('%s with %j is refused with %s', async (state, params, code) => {
    has(state);
    expect(await ask('repository_delete_end', params)).toBe(code);
    expect(machines.disks.get(place(SHOP))).toBe(state);
  });

  it('control: with now it ends', async () => {
    has('kept');
    expect(await ask('repository_delete_end', { now: true })).toBeUndefined();
    expect(machines.disks.size).toBe(0);
  });
});

it.each<[State | undefined, string]>([
  ['lives', 'not_aside'],
  ['waiting', 'not_aside'],
  [undefined, 'not_aside'],
  ['both', 'guid_in_use'],
])('the way back of %s is refused with %s', async (state, code) => {
  has(state);
  expect(await ask('repository_undelete', { although_moved: true })).toBe(code);
  expect(machines.disks.get(place(SHOP))).toBe(state);
});
