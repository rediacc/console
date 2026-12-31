/**
 * `machine remove` asks the machine what lives there, and a machine that cannot be asked is removed all the same. The served run
 * ends as the command does: with success, and with a word on what could not be checked and on what stays on the machine.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { HOST_KEY_UNPINNED_CODE } from '../../../remote/host-key-policy.js';
import { setExitCode } from '../../core/request-context.js';
import type { ExecuteOptions } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-unanswered',
  version: 1,
  resources: { machines: { m1: { ip: '10.9.9.9', user: 'u', port: 22 } }, repositories: {} },
} as unknown as RdcConfig;

const REFUSAL = `${HOST_KEY_UNPINNED_CODE}: refusing SSH to 10.9.9.9:22`;

async function remove(onProbe: () => void = () => undefined) {
  const asked: ExecuteOptions[] = [];
  const target = { storeId: 'store', configId: CONFIG.id, teamId: null };
  const saved = new SliceIntentRecorder(structuredClone(CONFIG), target, 1, {} as EffectivePolicy);
  const outcome = await dispatchCommand({
    prepared: prepareCommand('machine remove', {}, { name: 'm1' }),
    executor: {
      execute: (options) => {
        asked.push(options);
        onProbe();
        return Promise.resolve({ success: false, exitCode: 1, durationMs: 1, error: REFUSAL });
      },
    },
    config: saved.config,
    onEvent: () => undefined,
  });
  return { ...outcome, asked, machines: saved.config.resources?.machines };
}

describe('a question that the machine did not answer', () => {
  it('is no failure of a command that ends well without the answer', async () => {
    const { result, stderr, asked, machines } = await remove();
    expect(asked.map(({ functionName, probe }) => [functionName, probe])).toEqual([
      ['repository_list', true],
    ]);
    expect(machines ?? {}).toEqual({});
    expect(result).toMatchObject({ success: true, exitCode: 0 });
    expect(result.error).toBeUndefined();
    expect(stderr).toMatch(/could not be asked/);
    expect(stderr).toMatch(
      /"m1" is no longer in the config\. Nothing was changed on the machine itself/
    );
  });

  it('keeps its reason where the command ends with an exit code of its own', async () => {
    const { result } = await remove(() => setExitCode(6));
    expect(result).toMatchObject({ success: false, exitCode: 6, error: REFUSAL });
  });
});
