/**
 * The names of a request: a slice cut from them alone is the slice of the whole request, for every command of the contract,
 * and nothing else that the request carries is among them.
 */

import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import { requestNames, resolveSlice } from '../index.js';

const SECTIONS = {
  account: { email: 'a@b.test' },
  defaults: { machine: 'm1' },
  ssh: { privateKey: 'KEY' },
  machines: { m1: { ip: '10.1.1.1' }, m2: { ip: '10.1.1.2' } },
  repositories: { shop: { placement: { machine: 'm1' } }, mail: { placement: { machine: 'm2' } } },
  datastores: { d1: { machine: 'm2' } },
  clusters: { c1: { controlNode: 'm1' } },
  backupStrategies: { s1: {} },
  cloudProviders: { p1: {} },
};
/** A value for each kind of name, and one that stands for everything else that a request can carry. */
const NAMES: Record<string, string> = {
  ...{ machine: 'm1', repo: 'shop', 'repo-ref': 'shop@m1', 'artifact-ref': 'mail', target: 'm2' },
  ...{ datastore: 'd1', 'datastore-ref': 'd1', cluster: 'c1', provider: 'p1', strategy: 's1' },
};
const VALUE = 'no-name-of-anything';

const commands = CLI_CONTRACT.commands.filter(({ plane }) => plane === 'machine');

describe('requestNames', () => {
  it.each(commands.map((entry) => [entry.pathKey, entry] as const))('%s', (pathKey, entry) => {
    const request = {
      pathKey,
      params: Object.fromEntries(
        entry.options.map(({ long, kinds, valueTaking }) => [
          long,
          valueTaking ? (NAMES[kinds?.[0] ?? ''] ?? VALUE) : true,
        ])
      ),
      positionals: Object.fromEntries(
        entry.positionals.map(({ name, kind }) => [name, NAMES[kind] ?? VALUE])
      ),
    };
    for (const asked of [request, { ...request, params: {} }, { pathKey, params: {} }]) {
      const names = requestNames(entry, asked);
      expect(resolveSlice(entry, { pathKey, ...names }, SECTIONS)).toEqual(
        resolveSlice(entry, asked, SECTIONS)
      );
    }
  });

  it('keeps no value but a name and the switch that needs a section', () => {
    const entry = (path: string) => {
      const found = commands.find(({ pathKey }) => pathKey === path);
      if (!found) throw new Error(`${path} is gone`);
      return found;
    };
    const kept = (pathKey: string, params: object, positionals: object) =>
      requestNames(entry(pathKey), {
        pathKey,
        params: { ...params },
        positionals: { ...positionals },
      });
    expect(kept('repo create', { machine: 'm1', size: '1G' }, { name: 'shop' })).toEqual({
      params: { machine: 'm1' },
      positionals: { name: 'shop' },
    });
    expect(kept('repo up', { all: true, 'skip-router-restart': true }, {})).toEqual({
      params: { all: true },
      positionals: {},
    });
  });
});
