/** The "Repository health" block names an app that the machine reports by its GUID only, when the config or the listing knows it. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const NAMELESS = '11111111-1111-4111-8111-111111111111';
const LISTED = '22222222-2222-4222-8222-222222222222';
const UNKNOWN = '33333333-3333-4333-8333-333333333333';
const NAMED = '44444444-4444-4444-8444-444444444444';

const seen = vi.hoisted(() => ({
  handlers: {} as Record<string, (step: { machine: string; output: string }) => Promise<void>>,
  lines: [] as string[],
  printed: [] as Record<string, unknown>[],
  format: 'table',
  level: 'error',
  isConfigRead: true,
}));

vi.mock('../../../services/jobs/steps.js', () => ({
  bindStepHandler: (name: string, run: (typeof seen.handlers)[string]) => {
    seen.handlers[name] = run;
  },
  planStep: vi.fn(),
}));
vi.mock('../../../services/core/output.js', () => {
  const line = (text: string) => seen.lines.push(text);
  const print = (data: Record<string, unknown>) => seen.printed.push(data);
  const ending = { found: vi.fn(), notChecked: vi.fn() };
  return {
    outputService: { info: line, warn: line, error: line, success: line, print, ...ending },
  };
});
vi.mock('../../../utils/errors.js', async (orig) => ({
  ...(await orig<typeof import('../../../utils/errors.js')>()),
  getOutputFormat: () => seen.format,
}));
vi.mock('../../../services/core/request-context.js', async (orig) => ({
  ...(await orig<typeof import('../../../services/core/request-context.js')>()),
  setExitCode: vi.fn(),
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve({ machines: {} }),
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () =>
      seen.isConfigRead
        ? Promise.resolve({ [NAMELESS]: 'shop:latest', [NAMED]: 'other:latest' })
        : Promise.reject(new Error('locked')),
  },
}));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: () => {
      const { level } = seen;
      const repositories = [
        { guid: NAMELESS, level },
        { guid: LISTED, level },
        { guid: UNKNOWN, level },
        { guid: NAMED, name: 'mail:latest', level },
      ];
      return Promise.resolve({ success: true, stdout: JSON.stringify({ repositories }) });
    },
  }),
}));
vi.mock('../status.js', () => ({
  fetchStaleBackups: () => Promise.resolve([]),
  fetchMissedTargets: () => Promise.resolve([]),
  staleBinariesOf: () => null,
}));
vi.mock('../../../services/backup/backup-schedule-drift.js', () => ({
  outdatedScheduleUnits: () => Promise.resolve([]),
}));

await import('../health.js');

const listing = JSON.stringify({
  network: {},
  services: [],
  containers: { containers: [] },
  system_containers: [],
  block_devices: [],
  repositories: [{ name: LISTED, repo_name: 'wiki:latest' }],
});

const run = () => seen.handlers.renderMachineHealth({ machine: 'm1', output: listing });

beforeEach(() => {
  Object.assign(seen, { lines: [], printed: [], format: 'table', level: 'error' });
  seen.isConfigRead = true;
});

describe('the block of the repositories in machine health', () => {
  it('names each app that is not well', async () => {
    await run();
    const at = seen.lines.findIndex((line) => line.includes('Repository health:'));
    expect(seen.lines.slice(at + 1, at + 5)).toEqual([
      '  shop: error',
      '  wiki: error',
      `  ${UNKNOWN} (not in the config): error`,
      '  mail:latest: error',
    ]);
  });

  it('names each app without a check', async () => {
    seen.level = 'none';
    await run();
    expect(seen.lines).toContain(
      `  No check (no health() defined): shop, wiki, ${UNKNOWN} (not in the config), mail:latest`
    );
  });

  it.each(['error', 'none'])(
    'says no more than the id when the config could not be read (%s)',
    async (level) => {
      Object.assign(seen, { isConfigRead: false, level });
      await run();
      const said = seen.lines.join('\n');
      expect(said).toContain(UNKNOWN);
      expect(said).toContain(NAMELESS);
      expect(said).not.toContain('not in the config');
    }
  );

  it('gives a name beside the GUID in JSON, and none where nothing knows it', async () => {
    seen.format = 'json';
    await run();
    const [{ repo_health: entries }] = seen.printed as { repo_health: object[] }[];
    expect(entries).toEqual([
      { guid: NAMELESS, name: 'shop', level: 'error' },
      { guid: LISTED, name: 'wiki', level: 'error' },
      { guid: UNKNOWN, level: 'error' },
      { guid: NAMED, name: 'mail:latest', level: 'error' },
    ]);
  });
});
