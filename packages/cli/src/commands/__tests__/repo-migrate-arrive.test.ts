/** A fork at its new home: its licence is there before anything is asked of the machine for it, so its settings come along. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  order: [] as string[],
  licensed: false,
  licenceFails: false,
  said: [] as string[],
}));

/** As the machine does it: a policy is written, and an app started, only with a licence. */
function answer(fn: string): object {
  const needsLicence = fn === 'repository_policy_set' || fn === 'repository_up';
  if (needsLicence && !h.licensed) {
    return { success: false, exitCode: 10, error: 'LICENSE_REQUIRED: missing: no license data' };
  }
  const stdout = JSON.stringify(fn === 'repository_policy_set' ? { carried: ['egress'] } : {});
  return { success: true, exitCode: 0, stdout };
}

vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName }: { functionName: string }) => {
      h.order.push(functionName);
      return Promise.resolve(answer(functionName));
    },
  }),
}));
vi.mock('../../services/repo-migrate-license.js', () => ({
  ensureTargetRepoLicense: () => {
    h.order.push('licence');
    if (h.licenceFails) return Promise.reject(new Error('no slot is free'));
    h.licensed = true;
    return Promise.resolve();
  },
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../../services/repo/move.js', async (original) => ({
  ...(await original<object>()),
  askSource: () => Promise.resolve({ is: 'released', move: MOVE }),
  confirmMove: () => Promise.resolve({ failed: { success: false, exitCode: 1, error: 'later' } }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: () => Promise.resolve({ repositoryGuid: 'f', grandGuid: 'g' }),
    setRepositoryPlacement: () => Promise.resolve(),
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (line: string) => void h.said.push(line);
  return { outputService: { info: say, warn: say, success: say, error: say } };
});

const MOVE = { to: 'box2', step: 'released', keepSource: false, family: [], needs: [] };

import { arrive } from '../repo-migrate-finish.js';

const member = { guid: 'f', name: 'shop:test', from: 'box1', to: 'box2' };
const run = () =>
  arrive({
    move: { name: 'shop', from: 'box1', to: 'box2', keepSource: false, members: [member] },
    member,
    skipDns: true,
    person: true,
    settings: JSON.stringify({ allowed: { egress: { mode: 'open' } } }),
  });

beforeEach(() => void Object.assign(h, { order: [], licensed: false, licenceFails: false, said: [] }));

describe('a fork that has moved', () => {
  it('gets its licence, then its settings, and then it starts', async () => {
    await run();
    expect(h.order).toEqual(['licence', 'repository_policy_set', 'repository_up']);
    expect(h.said.join()).toContain('The settings of shop:test came along');
    expect(h.said.join()).not.toContain('could not be taken over');
  });

  it('without a licence nothing is asked for it, and the command that goes on is said', async () => {
    h.licenceFails = true;
    await expect(run()).rejects.toThrow('no slot is free');
    expect(h.order).toEqual(['licence']);
    expect(h.said.join()).toContain('rdc repo migrate shop --to box2');
  });
});
