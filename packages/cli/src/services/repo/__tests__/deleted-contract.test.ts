import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LICENSE_TIERS } from '@rediacc/shared/renet-contract';
import { RENET_FUNCTIONS } from '@rediacc/shared/renet-contract/data/functions.generated';
import { describe, expect, it, vi } from 'vitest';
import { provisionAndVerify } from '../../executor/local-executor-provision.js';
import { renetAccessFor } from '../../executor/renet-function-access.js';
import { SETTLES_REGISTRATION } from '../../jobs/executor-observation.js';
import { JOB_PLANS } from '../../jobs/plans.js';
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
  it('has no function that the generated contract has', () => {
    const generated: ReadonlySet<string> = new Set(RENET_FUNCTIONS);
    const both = Object.keys(DELETED_FUNCTIONS).filter((name) => generated.has(name));
    // Red here: put the functions into RENET_FUNCTION_ACCESS and take them out of deleted-contract.ts.
    expect(both).toEqual([]);
  });

  // The generated tiers list the internal functions too, which the generated contract leaves out.
  const known: ReadonlySet<string> = new Set(Object.keys(LICENSE_TIERS));
  // A name with a hyphen is a command kind and no function.
  const planned = Object.values(JOB_PLANS).flatMap(({ fn, orFn = [] }) => [fn ?? [], orFn].flat());
  it.each([
    ['the hand-written contract', Object.keys(DELETED_FUNCTIONS)],
    ['the job plans', planned.filter((name) => !name.includes('-'))],
    ['the steps that follow a job without a ticket', [...SETTLES_REGISTRATION.keys()]],
  ])('%s names only functions that the engine has', (_, names) => {
    expect(names.length).toBeGreaterThan(1);
    expect(names.filter((name) => !known.has(name))).toEqual([]);
  });

  it('every function brings the current renet, the list as well: an older one cannot answer', () => {
    const ofAWeek = ['check', 'end', 'keep'].map((verb) => `repository_delete_${verb}`);
    const all = [...ofAWeek, 'repository_deleted_list', 'repository_undelete'];
    for (const name of [...Object.keys(DELETED_FUNCTIONS), ...all])
      expect(renetAccessFor(name), name).toBe('provision');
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

  it('the examples of the answers are those of the engine', () => {
    const examplesIn = (folder: string): Record<string, unknown> => {
      const files = readdirSync(folder).filter((name) => name.endsWith('.json'));
      return Object.fromEntries(
        files.map((name) => [name, JSON.parse(readFileSync(join(folder, name), 'utf8'))])
      );
    };
    const engine = examplesIn(
      join(import.meta.dirname, '../../../../../../private/renet/pkg/deleted/testdata')
    );
    expect(Object.keys(engine).length).toBeGreaterThan(30);
    // Red here: copy the file that differs from the engine, and give the new field its place in deleted-contract.ts.
    expect(examplesIn(join(import.meta.dirname, 'fixtures/deleted-week'))).toEqual(engine);
  });

  it('control: a name that nobody knows changes no machine', () => {
    expect(renetAccessFor('repository_deleted')).toBe('read-only');
    expect(renetAccessFor('toString')).toBe('read-only');
  });
});
