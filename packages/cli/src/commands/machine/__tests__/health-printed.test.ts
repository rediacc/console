/** What a person and an AI read at the terminal in `machine health` of what the machine says beside its apps. */

import { describe, expect, it, vi } from 'vitest';

const w = vi.hoisted(() => ({
  asks: false,
  lines: [] as string[],
  steps: new Map<string, (params: object) => Promise<void>>(),
}));
const GUID = '11111111-1111-4111-8111-111111111111';

vi.mock('../../../utils/ai-asking.js', async (real) => ({
  ...(await real<object>()),
  isAiAsking: () => w.asks,
  andForPerson: (said: string, command: string) => (w.asks ? said : `${said} ${command}`),
}));
vi.mock('../../../utils/errors.js', async (real) => ({
  ...(await real<object>()),
  getOutputFormat: () => 'table',
}));
vi.mock('../../../utils/guid-resolver.js', () => ({
  loadGuidMap: () => Promise.resolve({ [GUID]: 'shop:latest' }),
}));
vi.mock('../../../services/core/output.js', () => {
  const say = (line: string) => w.lines.push(line);
  return {
    outputService: {
      info: say,
      warn: say,
      error: say,
      success: say,
      found: vi.fn(),
      notChecked: vi.fn(),
    },
  };
});
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () => Promise.resolve({ [GUID]: 'shop:latest' }),
    getLocalConfig: () => Promise.resolve({ machines: { m1: {} } }),
  },
}));
vi.mock('../../../services/backup/backup-schedule-drift.js', () => ({
  outdatedScheduleUnits: () => Promise.resolve([]),
}));
vi.mock('../../../services/jobs/steps.js', async (real) => ({
  ...(await real<object>()),
  bindStepHandler: (name: string, run: (params: object) => Promise<void>) => w.steps.set(name, run),
}));

const ANSWER = {
  repositories: [
    { guid: GUID, level: 'none', files: [], error: 'its containers cannot be listed' },
  ],
  exposure_text: 'the mark on /mnt/data is lost. Set its state',
  own_address6_text: 'no own address: no type data',
  containers_aside: [
    {
      guid: GUID,
      app: 'shop',
      bytes: 2 * 1024 ** 2,
      containers: [{ name: 'old', as: 'old-aside', at: '2026-12-28T01:02:03Z', bytes: 1 }],
    },
  ],
  containers_aside_text: ["old-aside: 'docker rm <name>' deletes one"],
  containers: [{ guid: GUID, app: GUID, text: [`${GUID}: rdc repo up ${GUID}`] }],
};
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName }: { functionName: string }) =>
      Promise.resolve({
        success: true,
        stdout: JSON.stringify(functionName === 'repository_health' ? ANSWER : {}),
      }),
  }),
}));

await import('../health.js');

async function printed(asks: boolean): Promise<string[]> {
  w.asks = asks;
  w.lines = [];
  const listing = {
    ...{ network: {}, services: [], containers: { containers: [] }, system_containers: [] },
    ...{ block_devices: [], repositories: [{ name: GUID, mounted: true, size: 16 * 1024 ** 2 }] },
  };
  await w.steps.get('renderMachineHealth')?.({ machine: 'm1', output: JSON.stringify(listing) });
  return w.lines;
}

describe('machine health at the terminal', () => {
  it('gives a person the lines of the machine, with the name of the config', async () => {
    const lines = await printed(false);
    expect(lines).toContain('  shop: its containers cannot be listed');
    expect(lines).toContain(ANSWER.exposure_text);
    expect(lines).toContain(ANSWER.own_address6_text);
    expect(lines).toContain(ANSWER.containers_aside_text[0]);
    // The size of the disk is in the listing, and a tenth of it lies aside.
    expect(lines.join('\n')).toMatch(/Much lies aside in "shop".*docker rm/);
    expect(lines).toContain('shop: rdc repo up shop');
  });

  it('gives an AI that each of them holds, and no command', async () => {
    const said = (await printed(true)).join('\n');
    expect(said).toContain('The machine lost the mark');
    expect(said).toContain('cannot give a program that listens on [::]');
    expect(said).toMatch(/Much lies aside in "shop".*old-aside/);
    expect(said).toContain('shop: the machine has something to say about its containers');
    expect(said).not.toMatch(/docker rm|rdc repo up|Set its state|type data/);
  });
});
