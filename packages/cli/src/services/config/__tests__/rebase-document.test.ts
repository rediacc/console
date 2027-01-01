/**
 * An edit of a config on the config as it is now: what this process changed, and everything others have written since.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { outputService } from '../../core/output.js';
import { EntryTakenError } from '../entry-taken.js';
import { rebaseDocument } from '../rebase-document.js';

const app = (n: number, more: Record<string, unknown> = {}) => ({
  repositoryGuid: `00000000-0000-4000-8000-00000000000${n}`,
  credential: `key-${n}`,
  ...more,
});
const family = (n: number, more: Record<string, unknown> = {}) => ({
  ...{ placement: { machine: 'm1' }, grand: 'latest', tags: { latest: app(n) } },
  ...more,
});
const config = (repositories: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  ({
    ...{ schemaVersion: 3, id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', version: 7 },
    resources: { machines: { m1: { ip: '192.0.2.1', user: 'root' } }, repositories },
    ...more,
  }) as unknown as RdcConfig;

const READ = config({ mail: family(1) });
const warned = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
beforeEach(() => void warned.mockClear());

describe('an edit that others have written beside', () => {
  const newest = {
    ...config({ mail: family(1), shop: family(2) }),
    ...{ version: 9, state: { repos: { shop: { latest: { networkId: 2816 } } } } },
  } as unknown as RdcConfig;

  it('keeps an app that was made meanwhile, whatever part of the document it changed', () => {
    const settings = { ...READ, defaults: { pruneGraceDays: 9 } } as RdcConfig;
    expect(rebaseDocument('c', { read: READ, mine: settings, newest })).toEqual({
      ...newest,
      defaults: { pruneGraceDays: 9 },
    });
    const port = structuredClone(READ);
    Object.assign(port.resources?.machines?.m1 ?? {}, { port: 2222 });
    const merged = rebaseDocument('c', { read: READ, mine: port, newest });
    expect(merged.resources?.machines?.m1).toMatchObject({ ip: '192.0.2.1', port: 2222 });
    expect(merged.resources?.repositories).toEqual(newest.resources?.repositories);
    expect(merged.version).toBe(9);
    expect(warned).not.toHaveBeenCalled();
  });

  it('is written as it is when nobody else wrote, a new disk key included', () => {
    const mine = config({ mail: family(1, { tags: { latest: app(1, { credential: 'new' }) } }) });
    expect(rebaseDocument('c', { read: READ, mine, newest: READ })).toEqual(mine);
  });

  it('keeps its own value where the two contradict, and names the pointer', () => {
    const withSecret = (value: string) =>
      config({ mail: family(1, { tags: { latest: app(1, { secrets: { A: { value } } }) } }) });
    const versions = { read: READ, mine: withSecret('mine'), newest: withSecret('theirs') };
    expect(rebaseDocument('c', versions)).toEqual(withSecret('mine'));
    expect(warned.mock.calls.flat()).toEqual([
      expect.stringContaining('/resources/repositories/mail/tags/latest/secrets/A'),
    ]);
  });

  it('writes a question mark where the version is not known', () => {
    const at = (port: number, version?: number) => {
      const doc = { ...config({}), version } as RdcConfig;
      Object.assign(doc.resources?.machines?.m1 ?? {}, { port });
      return doc;
    };
    rebaseDocument('c', { read: at(1), mine: at(2), newest: at(3) });
    expect(warned.mock.calls.flat()).toEqual([expect.stringContaining('v?')]);
  });

  it('gives no new app the name of a live one, and says what the config does not say', () => {
    const versions = { read: config({}), mine: config({ mail: family(2) }), newest: READ };
    const write = () => rebaseDocument('c', versions);
    expect(write).toThrow(EntryTakenError);
    expect(write).toThrow(/"mail:latest" is new on machine m1/);
    expect(write).not.toThrow(/key-/);
  });

  it('says that an app stays whose name it took, when others have renamed it', () => {
    const versions = {
      read: READ,
      mine: config({ mail: family(2) }),
      newest: config({ shop: family(1) }),
    };
    const { resources } = rebaseDocument('c', versions);
    expect(new Set(Object.keys(resources?.repositories ?? {}))).toEqual(new Set(['mail', 'shop']));
    expect(warned.mock.calls.flat()).toEqual([
      expect.stringMatching(/"mail:latest" to "shop:latest"/),
    ]);
  });

  it('leaves the note on a deleted app out, and says so', () => {
    const noted = config(
      { mail: family(1) },
      { state: { repos: { mail: { latest: { networkId: 7 } } } } }
    );
    const without = config({});
    expect(rebaseDocument('c', { read: READ, mine: noted, newest: without }).state).toBeUndefined();
    expect(warned.mock.calls.flat()).toEqual([expect.stringContaining('mail:latest')]);
  });
});
