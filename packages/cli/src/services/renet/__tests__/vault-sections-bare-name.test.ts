import { describe, expect, it } from 'vitest';
import { buildRepositories, type RepoEntryConfig } from '../renet-vault-sections.js';

const entry = (guid: string, name: string, grandGuid?: string): RepoEntryConfig => ({
  guid,
  name,
  networkId: 2816,
  ...(grandGuid ? { grandGuid } : {}),
});

describe('buildRepositories bare-name addressing', () => {
  it('resolves a restored repo (stored as <name>:latest under a foreign lineage grand)', () => {
    const configs = { 'restored:latest': entry('guid-restored', 'restored', 'guid-lineage') };
    const result = buildRepositories({ repository: 'restored' }, configs);
    expect(result.repoGuid).toBe('guid-restored');
  });

  it('never resolves a bare name to a lone fork stored under another tag', () => {
    const configs = { 'app:dev': entry('guid-dev', 'app', 'guid-grand') };
    expect(() => buildRepositories({ repository: 'app' }, configs)).toThrow(/has no GUID/);
    expect(buildRepositories({ repository: 'app:dev' }, configs).repoGuid).toBe('guid-dev');
  });

  it('prefers the grand over its forks', () => {
    const configs = {
      'app:fork1': entry('guid-fork', 'app', 'guid-grand'),
      'app:latest': entry('guid-grand', 'app'),
    };
    expect(buildRepositories({ repository: 'app' }, configs).repoGuid).toBe('guid-grand');
  });

  it('refuses to pick a fork when the grand is missing and several forks exist', () => {
    const configs = {
      'app:a': entry('guid-a', 'app', 'guid-grand'),
      'app:b': entry('guid-b', 'app', 'guid-grand'),
    };
    expect(() => buildRepositories({ repository: 'app' }, configs)).toThrow(/has no GUID/);
  });

  it('runs the repository that the command was judged by', () => {
    const configs = {
      'app:latest': entry('guid-grand', 'app'),
      'app:copy': entry('guid-copy', 'app', 'guid-grand'),
      'app:second': entry('guid-second', 'app'),
    };
    const run = (repository: string, judged?: string) =>
      buildRepositories({ repository }, configs, judged).repoGuid;
    expect(run('app')).toBe('guid-grand');
    for (const [key, { guid }] of Object.entries(configs)) expect(run('app', key)).toBe(guid);
    // A name that says which one it means is not judged by another key.
    expect(run('app:copy', 'app:latest')).toBe('guid-copy');
    expect(() => run('app', 'app:gone')).toThrow(/has no GUID/);
  });
});

describe('buildRepositories network ID', () => {
  const configs = { 'app:copy': entry('guid-copy', 'app', 'guid-grand') };
  const idOf = (functionName: string, networkId?: number) => {
    const params = { repository: 'guid-copy', network_id: networkId };
    const { repositories } = buildRepositories(params, configs, undefined, functionName);
    return (repositories['guid-copy'] as { network_id?: number }).network_id;
  };

  it.each(['repository_delete', 'repository_delete_keep', 'repository_down'])(
    '%s takes the one that its caller states, and none for 0',
    (functionName) => {
      expect(idOf(functionName, 3008)).toBe(3008);
      expect(idOf(functionName, 0)).toBeUndefined();
      expect(idOf(functionName)).toBe(2816);
    }
  );

  it('on a machine that is not its own place it goes by the caller alone, whatever the function', () => {
    const at = (networkId?: number) => {
      const params = { repository: 'app:copy', network_id: networkId };
      const built = buildRepositories(params, configs, undefined, 'repository_status', true);
      return (built.repositories['guid-copy'] as { network_id?: number }).network_id;
    };
    expect(at()).toBeUndefined();
    expect(at(0)).toBeUndefined();
    expect(at(3008)).toBe(3008);
  });

  it('any other function takes the one in the config: a fork states the one of its new copy', () => {
    expect(idOf('repository_fork', 3008)).toBe(2816);
  });
});
