/** A served run that was given no app of the config says what it leaves out. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { expect, it } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { warnWithoutApps } from '../apps-at-hand.js';
import { SliceIntentRecorder } from '../sliced-config.js';

/** What the run says, on a config with these apps and a slice that names these pointers. */
async function said(repositories: object | undefined, pointers?: string[]): Promise<string> {
  const base = { resources: { repositories } } as unknown as RdcConfig;
  const target = { storeId: 's', configId: 'c', teamId: null };
  const config = pointers
    ? new SliceIntentRecorder(base, target, 1, {} as never, new Set(pointers)).config
    : base;
  const context = {
    ...{ output: createOutputState(), stdout: [] as string[], stderr: [] as string[] },
    config: createRequestConfigScope(config),
  };
  await runInRequestContext(context, () => {
    for (const command of ['backupStatus', 'machineSetup', 'planRefresh'] as const) {
      warnWithoutApps(command, 'm1');
    }
    return Promise.resolve();
  });
  return context.stderr.join('\n');
}

it('a run without an app says what each command leaves out', async () => {
  const all = await said(undefined, ['/machines/m1']);
  expect(all).toContain('rdc backup status -m m1');
  expect(all).toContain('rdc machine setup m1');
  expect(all).toContain('rdc plan refresh -m m1');
});

it.each([
  ['an app', { shop: {} }, ['/repositories/shop']],
  ['an app of a connection, which names no pointers', { shop: {} }, []],
  ['the word that the config has none', undefined, ['/repositories']],
])('a run with %s says nothing of it', async (_what, repositories, pointers) => {
  expect(await said(repositories, pointers)).toBe('');
});

it('rdc in a terminal holds the whole config', () => {
  expect(() => warnWithoutApps('planRefresh', 'm1')).not.toThrow();
});
