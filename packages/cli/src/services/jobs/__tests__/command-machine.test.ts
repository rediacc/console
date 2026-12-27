import { getCommand } from '@rediacc/shared/cli-contract';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCurrent, getRepository } = vi.hoisted(() => ({
  getCurrent: vi.fn(),
  getRepository: vi.fn(),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getCurrent, getRepository },
}));

const { machineOfCommand } = await import('../command-machine.js');

/** The command as the root parsed it: its path, its one argument and its -m. */
function parsed(path: string, argument?: string, machine?: string): Promise<string | undefined> {
  const command = new Command(path.split(' ').at(-1)).argument('[one]').option('-m, --machine <m>');
  command.action(() => undefined);
  const argv = [...(argument ? [argument] : []), ...(machine ? ['-m', machine] : [])];
  command.parse(argv, { from: 'user' });
  return machineOfCommand(getCommand(path), command);
}

describe('the machine of a command', () => {
  beforeEach(() => {
    getCurrent.mockResolvedValue({
      resources: { machines: { m1: {}, m2: {} } },
      state: { datastores: { tier1: { attachedTo: 'm2' } } },
    });
    getRepository.mockImplementation((name: string) =>
      Promise.resolve(name === 'shop' ? { placement: { machine: 'm1' } } : undefined)
    );
  });

  it.each([
    ['machine status', 'm1', undefined, 'm1'],
    ['term connect', 'm2', undefined, 'm2'],
    ['term connect', 'shop', undefined, 'm1'],
    ['repo status', 'shop', undefined, 'm1'],
    ['repo status', 'shop@m2', undefined, 'm2'],
    ['repo status', 'gone', undefined, undefined],
    ['datastore status', 'tier1', undefined, 'm2'],
    ['repo list', undefined, 'm2', 'm2'],
    ['repo list', undefined, undefined, undefined],
  ])('%s %s (-m %s) is about %s', async (path, argument, machine, expected) => {
    expect(await parsed(path, argument, machine)).toBe(expected);
  });

  it('is unknown when the config cannot be read', async () => {
    getCurrent.mockRejectedValue(new Error('sealed'));
    expect(await parsed('term connect', 'm1')).toBeUndefined();
  });
});
