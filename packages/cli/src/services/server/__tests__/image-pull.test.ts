/** The image of the server is pulled into the network that the machine names for the app, never into the number of the config. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ networksOf: vi.fn() }));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalMachine: () => Promise.resolve({ ip: '203.0.113.10', user: 'admin' }),
    getRepository: () => Promise.resolve({ repositoryGuid: 'guid-1', networkId: 2816 }),
  },
}));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));
vi.mock('../../repo/networks-on.js', () => ({ networksOf: m.networksOf }));

import { locateRepo } from '../box.js';
import { placeImage } from '../common.js';
import { makeFake } from './fakes.js';

const REF = 'registry.example.com/server:1.2';

/** Pulls on m1 and answers with what was sent there. */
async function pull(): Promise<string[]> {
  const fake = makeFake({});
  const { ssh } = fake.deps;
  const sent: string[] = [];
  fake.deps.ssh = (machine, command, stdin) => {
    sent.push(command);
    return ssh(machine, command, stdin);
  };
  await placeImage(fake.deps, await locateRepo('elite', 'm1'), REF).catch((error: Error) => {
    sent.push(`refused: ${error.message}`);
  });
  return sent;
}

beforeEach(() => {
  m.networksOf.mockReset();
});

describe('the pull of the server image', () => {
  it('goes to the number of the machine, at the socket of today and else at the older one', async () => {
    m.networksOf.mockResolvedValue([3008]);
    const [command, ...more] = await pull();
    expect(m.networksOf).toHaveBeenCalledWith('guid-1', 'm1');
    expect(more).toEqual([]);
    expect(command).toContain('/net-3008/docker-3008.sock');
    expect(command).toContain('rediacc/docker-3008.sock');
    expect(command).toContain(REF);
    expect(command).not.toContain('2816');
  });

  it.each([
    ['the machine names no network', () => Promise.resolve([])],
    ['the machine names two', () => Promise.resolve([2816, 3008])],
    ['the list cannot be read', () => Promise.reject(new Error('no answer'))],
  ])('sends nothing when %s', async (_name, answer) => {
    m.networksOf.mockImplementation(answer);
    const sent = await pull();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('refused: commands.server.errors.noDaemon');
    expect(sent[0]).toContain('"repo":"elite","machine":"m1"');
  });
});
