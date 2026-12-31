/**
 * An older app gets its key in a run that a browser sent. The browser has saved the private half before the machine gets the public one; when it does not save it, the machine gets nothing, the app keeps no half of it, and the run goes on.
 */
import { runSlicePointers } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ order: [] as string[] }));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: () => {
      const sftp = {
        exec: (script: string) => {
          h.order.push(script.includes('KEY_LINE') ? 'line on the machine' : 'other call');
          return Promise.resolve('{"forwards":true}');
        },
      };
      return Promise.resolve({ ensure: () => Promise.resolve(sftp), release: () => {}, sftp });
    },
  },
}));

import type { ExecuteOptions, Executor } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../../serve/command-dispatch.js';
import { SliceIntentRecorder } from '../../serve/sliced-config.js';

const app = { repositoryGuid: '11111111-1111-4111-8111-111111111111', credential: 'c' };

function sliceOf(): SliceIntentRecorder {
  const base = {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c1',
    version: 4,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        shop: { grand: 'latest', placement: { machine: 'm1' }, tags: { latest: app } },
      },
    },
    state: { repos: { shop: { latest: { networkId: 133568 } } } },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
  const leaves = leafPointersOf(wireSections(base)).map((pointer) => ({ pointer }));
  return new SliceIntentRecorder(
    base,
    { storeId: 's', configId: base.id, teamId: null },
    4,
    {} as EffectivePolicy,
    runSlicePointers({ slice: { leaves } } as Parameters<typeof runSlicePointers>[0])
  );
}

const recordOf = (config: RdcConfig) => config.resources?.repositories?.shop.tags.latest;

function up(recorder: SliceIntentRecorder, save: () => Promise<void>) {
  const executor: Executor = {
    execute: (options: ExecuteOptions) => {
      h.order.push(`machine: ${options.functionName}`);
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: '' });
    },
  };
  return dispatchCommand({
    prepared: prepareCommand('repo up', {}, { ref: 'shop' }),
    executor,
    onEvent: () => {},
    config: recorder.config,
    beforeMachineCall: save,
  });
}

beforeEach(() => {
  h.order = [];
});

it('the browser saves the key, and then the machine gets its line', async () => {
  const recorder = sliceOf();
  await up(recorder, () => {
    const change = recorder.intents();
    if (change) {
      h.order.push('saved');
      recorder.markSaved(5, change);
    }
    return Promise.resolve();
  });
  expect(recordOf(recorder.config)?.sshPrivateKey).toContain('PRIVATE KEY');
  expect(h.order).toContain('line on the machine');
  expect(h.order.indexOf('saved')).toBeLessThan(h.order.indexOf('line on the machine'));
  expect(h.order).toContain('machine: repository_up');
});

it('the browser does not save it: no line, no half of a key, and the app starts all the same', async () => {
  const recorder = sliceOf();
  const outcome = await up(recorder, () =>
    recorder.intents() ? Promise.reject(new Error('the page was closed')) : Promise.resolve()
  );
  expect(h.order).not.toContain('line on the machine');
  expect(recordOf(recorder.config)).toEqual(app);
  expect(recorder.intents()).toBeUndefined();
  expect(h.order).toContain('machine: repository_up');
  expect(outcome.stderr).toMatch(/the new key was not saved/);
});
