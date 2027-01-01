/** On which machines the base copies of an entry are: the one that it was pushed to, and the one that has its disk now. */

import { expect, it } from 'vitest';
import { basesInRecords, basesNamedBy, keepBaseNames } from '../left-push-bases.js';

const state = { datastores: { pool: { attachedTo: 'm3' } } };
const pushState = { m2: { verifiedBase: 'b1' } };
const machinesOf = (placement: object, of: object = state) =>
  basesNamedBy({ state: of } as never, 'shop:latest', {
    repositoryGuid: 'g1',
    placement,
    pushState,
  } as never).map(({ base, machines }) => [base, machines]);

it('an app on a machine', () => {
  expect(machinesOf({ machine: 'm1' })).toEqual([['b1', ['m1', 'm2']]]);
});

it('an app on a datastore: the machine that it is attached to', () => {
  expect(machinesOf({ datastore: 'pool' })).toEqual([['b1', ['m3', 'm2']]]);
});

it('an app on a datastore that no machine has: the target alone', () => {
  expect(machinesOf({ datastore: 'pool' }, {})).toEqual([['b1', ['m2']]]);
});

it('a push record without an entry has the GUID and the place of the archived app with its name', () => {
  const config = {
    resources: {
      deletedRepositories: [
        { name: 'shop', tag: 'latest', repositoryGuid: 'g1', placement: { machine: 'm1' } },
      ],
    },
    state: { repos: { shop: { latest: { pushState } }, lost: { latest: { pushState } } } },
  } as never;
  expect(basesInRecords(config)).toEqual([
    { base: 'b1', repository: 'shop:latest', guid: 'g1', machines: ['m1', 'm2'] },
    { base: 'b1', repository: 'lost:latest', guid: '', machines: ['m2'] },
  ]);
});

it('a name that a record still has does not come to the list', () => {
  const config = { state: { repos: { shop: { latest: { pushState } } } } } as never;
  const before = basesInRecords(config);
  keepBaseNames(config, before);
  expect(config).not.toHaveProperty('leftCopies');
});
