/**
 * Held calls and the configs an unattended slice opens (PLAN-ai-security-fixes-mobile Design C2, C5;
 * PLAN-config-unlock-security E7):
 *
 * - a run holds every held call (an `auto-with-backup` fix, a data-loss call) in the executor's hold store, while an
 *   `auto-safe` fix runs and is not held (the question card a held call becomes is in unattended-question.test.ts);
 * - each config the account serves for the slice opens with the payload's slice for that config only: its approved
 *   machines and nothing else, its policy bound from the records with the payload's policy keys, its writes kept as
 *   intents; a config the payload carries no slice for is never opened, and a slice whose policy keys are missing
 *   cannot be judged.
 */

import { describe, expect, it } from 'vitest';
import { AI_HOLD_DATA_LOSS } from '../../ai/autonomy.js';
import { boundEffectivePolicy } from '../../config/policy-record.js';
import { sliceRecorderOf } from '../sliced-config.js';
import {
  type HeartbeatAnswer,
  UNATTENDED_HOLD_NOT_AUTO_SAFE,
  type UnattendedCall,
  UnattendedRun,
} from '../unattended.js';
import { openSliceConfigs, SlicePolicyKeyMissing } from '../unattended-slice.js';
import {
  ACCOUNT,
  fakeSliceAccount,
  ORG_CONFIG,
  sliceStore,
  TEAM_CONFIG,
  x25519,
} from './unattended-slice-fixture.js';

const HOUR = 60 * 60_000;

function call(
  code: string,
  cls: string | undefined,
  dataLoss: UnattendedCall['dataLoss'] = 'none'
): UnattendedCall {
  return {
    finding: {
      source: 'health',
      code: code as UnattendedCall['finding']['code'],
      severity: 'error',
      subject: 'm1: web',
      detail: 'container exited',
      ...(cls ? { fix: { class: cls } as UnattendedCall['finding']['fix'] } : {}),
    },
    dataLoss,
    machine: 'm1',
  };
}

const open: HeartbeatAnswer = {
  state: 'open',
  endChoice: null,
  endsAt: new Date(Date.now() + 8 * HOUR).toISOString(),
  removeBy: new Date(Date.now() + 10 * HOUR).toISOString(),
  stopNewWork: false,
  dropKey: false,
};

describe('held calls in a slice run', () => {
  it('holds every held call in the store and never an admitted auto-safe fix', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({ recipientSpki: (await x25519()).publicKeySpki });
    const held: [string, string][] = [];
    const applied: string[] = [];
    const run = new UnattendedRun({
      mode: 'window',
      payload,
      checkIntervalMs: HOUR,
      deps: {
        heartbeat: () => Promise.resolve(open),
        runChecks: () =>
          Promise.resolve([
            call('container.exited', 'auto-safe'),
            call('backup.failed', 'auto-with-backup'),
            call('repo.data', 'auto-safe', 'certain'),
          ]),
        applyFix: (c) => {
          applied.push(c.finding.code);
          return Promise.resolve();
        },
        holds: {
          hold: (e) => {
            held.push([e.finding, e.code]);
            return Promise.resolve();
          },
        },
        taskRunning: () => false,
        removeContainer: () => Promise.resolve(),
      },
    });
    await run.tick();
    expect(applied).toEqual(['container.exited']);
    expect(held).toEqual([
      ['backup.failed', UNATTENDED_HOLD_NOT_AUTO_SAFE],
      ['repo.data', AI_HOLD_DATA_LOSS],
    ]);
    expect(run.state()).toBe('running');
  });
});

describe('openSliceConfigs', () => {
  it('opens the sliced config on its approved machines only, with its policy bound and its writes kept', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({ recipientSpki: (await x25519()).publicKeySpki });
    const account = fakeSliceAccount({ store });
    const opened = await openSliceConfigs(
      { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
      'slice-1',
      payload
    );
    expect(account.calls).toEqual(['/portal/executor-slices/slice-1/configs']);
    // The org-level config rode for its policy record; the payload carries no slice for it, so it is not opened.
    expect(opened.map((o) => o.configId)).toEqual([TEAM_CONFIG]);
    const config = opened[0]?.config;
    expect(Object.keys(config?.resources?.machines ?? {})).toEqual(['m1']);
    expect(config?.credentials?.ssh?.privateKey).toBe(`KEY-${TEAM_CONFIG}`);
    expect(config && boundEffectivePolicy(config)).toBeDefined();
    expect(config && sliceRecorderOf(config)).toBeDefined();
  });

  it('opens the org-level config too when the payload carries a slice for it (control)', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({
      recipientSpki: (await x25519()).publicKeySpki,
      withOrgSlice: true,
    });
    const account = fakeSliceAccount({ store });
    const opened = await openSliceConfigs(
      { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
      'slice-1',
      payload
    );
    expect(opened.map((o) => o.configId)).toEqual([TEAM_CONFIG, ORG_CONFIG]);
  });

  it('refuses a slice that carries no policy key for a record that applies', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({ recipientSpki: (await x25519()).publicKeySpki });
    const entry = payload.configs[0];
    if (entry) entry.policy = entry.policy.filter((k) => k.configId !== ORG_CONFIG);
    const account = fakeSliceAccount({ store });
    await expect(
      openSliceConfigs(
        { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
        'slice-1',
        payload
      )
    ).rejects.toBeInstanceOf(SlicePolicyKeyMissing);
  });

  it('answers the account 410 for a revoked slice', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({ recipientSpki: (await x25519()).publicKeySpki });
    const account = fakeSliceAccount({ store });
    account.gone.add('slice-1');
    await expect(
      openSliceConfigs(
        { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
        'slice-1',
        payload
      )
    ).rejects.toMatchObject({ status: 410 });
  });
});
