import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ execute: vi.fn(), named: vi.fn(), format: vi.fn() }));

vi.mock('../../services/core/output.js', () => ({
  outputService: { print: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock('../../services/executor/executor-factory.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getExecutor: () => ({ execute: m.execute }),
}));
vi.mock('../../services/repo/repo-location.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  machineNamedDatastores: m.named,
}));
vi.mock('../../utils/guid-resolver.js', () => ({
  createGuidResolver: () => (name: string) => `name-of-${name}`,
  loadGuidMap: vi.fn(async () => ({})),
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOutputFormat: m.format,
}));

import { outputService } from '../../services/core/output.js';
import { resolveStepHandler } from '../../services/jobs/steps.js';
import '../repo-autostart-list.js';

const listing = (...names: string[]) =>
  JSON.stringify({
    service_installed: true,
    service_enabled: true,
    repositories: names.map((name) => ({ name, enabled: true, on_disk: true })),
  });

async function render(): Promise<void> {
  const handler = await resolveStepHandler('renderAutostartList');
  const context = { jobId: 'job-1', machine: 'm1', params: { machine: 'm1' }, state: 'succeeded' };
  await handler({ ...context, output: listing('g0') } as Parameters<typeof handler>[0]);
}

beforeEach(() => {
  vi.clearAllMocks();
  m.format.mockReturnValue('json');
  m.named.mockResolvedValue({
    attached: [
      { name: 'ds-a', path: '/mnt/rediacc-ds/ds-a' },
      { name: 'ds-b', path: '/mnt/rediacc-ds/ds-b' },
    ],
    detached: [],
  });
  m.execute.mockImplementation(async ({ datastore }: { datastore: string }) => ({
    success: true,
    exitCode: 0,
    stdout: listing(datastore.endsWith('ds-a') ? 'ga' : 'gb'),
  }));
});

describe('a machine that does not say which datastores it has', () => {
  it.each(['json', 'table'])(
    'still gets the apps of the default one, and the gap is named (%s)',
    async (format) => {
      m.format.mockReturnValue(format);
      m.named.mockRejectedValue(new Error('no answer'));
      await render();
      const printed = JSON.stringify(vi.mocked(outputService.print).mock.calls);
      expect(printed).toContain('g0');
      const said = printed + JSON.stringify(vi.mocked(outputService.warn).mock.calls);
      expect(said).toContain('no answer');
      expect(m.execute).not.toHaveBeenCalled();
    }
  );
});

describe('repo admin autostart list on a machine with named datastores', () => {
  it('lists the apps of every datastore and names the datastore of each', async () => {
    await render();
    const [payload] = vi.mocked(outputService.print).mock.calls[0];
    expect(payload).toEqual({
      service_installed: true,
      service_enabled: true,
      repositories: [
        { name: 'g0', enabled: true, on_disk: true, datastore: 'default' },
        { name: 'ga', enabled: true, on_disk: true, datastore: 'ds-a' },
        { name: 'gb', enabled: true, on_disk: true, datastore: 'ds-b' },
      ],
    });
    expect(m.execute.mock.calls.map(([options]) => options.machineName)).toEqual(['m1', 'm1']);
  });

  it('reports a datastore it could not read instead of leaving its apps out silently', async () => {
    m.named.mockResolvedValue({
      attached: [{ name: 'ds-a', path: '/mnt/rediacc-ds/ds-a' }],
      detached: ['ds-c'],
    });
    m.execute.mockResolvedValue({ success: false, exitCode: 1, error: 'renet said no' });
    await render();
    expect(vi.mocked(outputService.print).mock.calls[0][0]).toMatchObject({
      repositories: [{ name: 'g0' }],
      unread_datastores: [
        { datastore: 'ds-c', reason: 'it is not attached' },
        { datastore: 'ds-a', reason: 'renet said no' },
      ],
    });
    expect(m.execute).toHaveBeenCalledTimes(1);

    m.format.mockReturnValue('table');
    await render();
    const warnings = vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
    expect(warnings).toEqual([
      'Datastore "ds-c" is not included: it is not attached',
      'Datastore "ds-a" is not included: renet said no',
    ]);
    const rows = vi.mocked(outputService.print).mock.calls[1][0] as Record<string, string>[];
    expect(rows.map((r) => r.datastore)).toEqual(['default']);
  });

  it('control: a machine with one datastore is asked no second time after the job itself', async () => {
    m.named.mockResolvedValue({ attached: [], detached: [] });
    await render();
    expect(m.execute).not.toHaveBeenCalled();
  });
});
