import { RENET_FUNCTIONS } from '@rediacc/shared/renet-contract/data/functions.generated';
import { describe, expect, it, vi } from 'vitest';
import { provisionAndVerify } from '../../executor/local-executor-provision.js';
import { renetAccessFor } from '../../executor/renet-function-access.js';
import { verifyMachineSetup } from '../../renet/renet-execution.js';
import { DELETED_FUNCTIONS } from '../deleted-contract.js';

const acquired = vi.hoisted(() => [] as unknown[]);
vi.mock('../../renet/renet-execution.js', async (orig) => ({
  ...(await orig<object>()),
  acquireRemoteRenet: (access: unknown) => {
    acquired.push(access);
    return Promise.resolve({ remotePath: '/r', uploaded: false, routerRefreshDue: false });
  },
}));

describe('the hand-written contract of deleted repositories', () => {
  it('goes away once the generated contract has its functions', () => {
    const generated: ReadonlySet<string> = new Set(RENET_FUNCTIONS);
    const both = Object.keys(DELETED_FUNCTIONS).filter((name) => generated.has(name));
    // Red here: put the functions into RENET_FUNCTION_ACCESS, take the types from the generated contract, delete deleted-contract.ts.
    expect(both).toEqual([]);
  });

  it('every function brings the current renet, the list as well: an older one cannot answer', () => {
    for (const name of Object.keys(DELETED_FUNCTIONS))
      expect(renetAccessFor(name)).toBe('provision');
  });

  it('asks whether the machine was set up only for what works on a repository', async () => {
    const asked = async (functionName: string): Promise<number> => {
      let count = 0;
      const sftp = {
        exec: () => {
          count += 1;
          return Promise.resolve('MISSING');
        },
      };
      const machine = { ip: '192.0.2.7', user: 'u' };
      await verifyMachineSetup(machine, 'key', { functionName }, sftp as never).catch(() => {});
      return count;
    };
    expect(await asked('repository_delete_keep')).toBe(1);
    expect(await asked('repository_undelete')).toBe(1);
    expect(await asked('repository_deleted_list')).toBe(0);
  });

  it('a question that must change nothing takes the renet that the machine has', async () => {
    const asked = async (asIs: boolean): Promise<unknown> => {
      acquired.length = 0;
      const options = {
        functionName: 'repository_deleted_list',
        machineName: 'm1',
        params: {},
        asIs,
      };
      const machine = { ip: '192.0.2.8', user: 'u' };
      await provisionAndVerify({} as never, machine, 'key', options, {} as never, [], true);
      return acquired[0];
    };
    expect(await asked(true)).toBe('read-only');
    expect(await asked(false)).toBe('provision');
  });

  it('control: a name that nobody knows changes no machine', () => {
    expect(renetAccessFor('repository_deleted')).toBe('read-only');
    expect(renetAccessFor('toString')).toBe('read-only');
  });
});
