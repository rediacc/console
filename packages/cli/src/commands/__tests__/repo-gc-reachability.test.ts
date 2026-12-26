/**
 * `repo gc` must never list a repository the config names as unreachable.
 *
 * On hostinger (2026-12-17) the dry run listed the four CVE rollback copies made
 * on 2026-11-20 with `repo fork --immutable` (`erpnext:pre-cve-20261120` and its
 * three siblings) as "4 unreachable commit(s) would be deleted": the reachability
 * closure started only at branch tips and HEADs, and an immutable fork tag has
 * neither, so `--apply` would have deleted live data. A named repository is a
 * root, its lineage is reachable, and only a commit object (the record
 * `repo commit` registers under its own GUID) that nothing reaches is collected.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockListRepositories = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: mockGetCurrent,
    listRepositories: mockListRepositories,
  },
}));

const mockExecute = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
}));
vi.mock('../repo-list-parser.js', () => ({
  parseRepositoryListOutput: (raw: string) => JSON.parse(raw),
}));

const mockInfo = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: mockInfo,
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: vi.fn(),
  },
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const { registerRepoMaintenanceCommands } = await import('../repo-maintenance.js');

type Entry = { name: string; config: Record<string, unknown> };

/** The hostinger shape: four families, each a grand at `latest` plus an immutable `pre-cve-20261120` fork of it. */
const FAMILIES = [
  ['erpnext', '6c7ee0e9-9d81-4ac7-8cbb-8a0097a85bac', 'e0001197-f0d3-4d6b-a8a6-8bac372b58d4'],
  ['mail', '24effd58-fbcf-4fad-b535-8eeddd1f7b7b', '126af1c9-4f6b-4e52-8a81-692267984815'],
  ['mautic', '03ee0999-48ae-4069-aca9-0d9fdb01aa8b', '85d888fb-8980-4286-b091-2306fee6f0f0'],
  ['nextcloud', 'af3978a0-9c9a-4608-ab28-766e6dfe1fb5', '0f88e788-361e-4336-8d69-b63167439328'],
] as const;
const PRE_CVE = FAMILIES.map(([name, , fork]) => ({
  name: `${name}:pre-cve-20261120`,
  guid: fork,
}));

/** A real orphan: a commit object (`repo commit` keys it by its own GUID) that no ref reaches. */
const ORPHAN = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
/** A commit object a working fork's HEAD reaches through commitParent. */
const KEPT_PARENT = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const KEPT_HEAD = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

function hostingerShape(): Entry[] {
  const entries: Entry[] = [];
  for (const [name, grand, fork] of FAMILIES) {
    entries.push({
      name: `${name}:latest`,
      config: { repositoryGuid: grand, tag: 'latest' },
    });
    entries.push({
      name: `${name}:pre-cve-20261120`,
      config: {
        repositoryGuid: fork,
        tag: 'pre-cve-20261120',
        immutable: true,
        parentGuid: grand,
        grandGuid: grand,
      },
    });
  }
  return entries;
}

function commitObject(guid: string, extra: Record<string, unknown> = {}): Entry {
  return {
    name: `${guid}:latest`,
    config: { repositoryGuid: guid, tag: 'latest', immutable: true, ...extra },
  };
}

let repos: Entry[] = [];

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  const repo = program.command('repo');
  registerRepoMaintenanceCommands(repo, repo.command('admin'));
  await program.parseAsync(['node', 'rdc', 'repo', ...argv]);
}

function gcCandidatesSent(): string[] {
  const gc = mockExecute.mock.calls.find((c) => c[0].functionName === 'repository_gc');
  return gc ? String(gc[0].params.candidates).split(',') : [];
}

function dryRunLines(): string {
  return mockInfo.mock.calls.map((c) => String(c[0])).join('\n');
}

beforeEach(() => {
  vi.clearAllMocks();
  repos = hostingerShape();
  mockGetCurrent.mockResolvedValue({ resources: { repositories: {} } });
  mockListRepositories.mockImplementation(() => Promise.resolve(repos));
  // Every object is present on the machine and unmounted, the worst case for gc.
  mockExecute.mockImplementation(({ functionName }) =>
    Promise.resolve({
      success: true,
      stdout:
        functionName === 'repository_list'
          ? JSON.stringify(
              repos.map((r) => ({
                name: r.config.repositoryGuid,
                mounted: false,
              }))
            )
          : '',
    })
  );
});

describe('repo gc never lists a named repository as unreachable', () => {
  it('the dry run lists none of the four pre-cve forks', async () => {
    await run(['gc', '-m', 'hostinger']);

    for (const { name, guid } of PRE_CVE) {
      expect(dryRunLines(), `${name} was listed for deletion`).not.toContain(guid);
    }
    expect(dryRunLines()).not.toContain('dryRunHeader');
  });

  it('--apply sends no repository_gc job for the four pre-cve forks', async () => {
    await run(['gc', '-m', 'hostinger', '--apply']);

    expect(mockExecute.mock.calls.some((c) => c[0].functionName === 'repository_gc')).toBe(false);
  });

  it('control: an unreachable commit object is still collected, the pre-cve forks are not', async () => {
    repos = [...hostingerShape(), commitObject(ORPHAN)];

    await run(['gc', '-m', 'hostinger', '--apply']);

    expect(gcCandidatesSent()).toEqual([ORPHAN]);
  });

  it('a commit object reached through a HEAD and its commitParent lineage is kept', async () => {
    repos = [
      ...hostingerShape(),
      {
        name: 'app:latest',
        config: { repositoryGuid: 'guid-app', headCommit: KEPT_HEAD },
      },
      commitObject(KEPT_HEAD, { commitParent: KEPT_PARENT }),
      commitObject(KEPT_PARENT),
      commitObject(ORPHAN),
    ];

    await run(['gc', '-m', 'hostinger', '--apply']);

    expect(gcCandidatesSent()).toEqual([ORPHAN]);
  });

  it('a commit object a named fork descends from (parentGuid) is kept', async () => {
    repos = [
      ...hostingerShape(),
      commitObject(KEPT_PARENT),
      {
        name: 'app:checkout',
        config: { repositoryGuid: 'guid-checkout', parentGuid: KEPT_PARENT },
      },
    ];

    await run(['gc', '-m', 'hostinger', '--apply']);

    expect(mockExecute.mock.calls.some((c) => c[0].functionName === 'repository_gc')).toBe(false);
  });

  it('fsck reports none of the four pre-cve forks as an orphan', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      stdout: `{"fsck_present":{"guids":${JSON.stringify(repos.map((r) => r.config.repositoryGuid))}}}\n`,
    });

    await run(['admin', 'fsck', '-m', 'hostinger']).catch(() => undefined);

    for (const { guid } of PRE_CVE) expect(dryRunLines()).not.toContain(guid.slice(0, 12));
  });
});

/**
 * A promoted commit keeps its GUID as family name and its immutable mark, and holds what production held before. Its new
 * tag is all that tells it from a commit.
 */
describe('what a promote has replaced is no commit', () => {
  const OLD_DATA = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const NAME = `${OLD_DATA}:pre-promote-20261120`;
  const promoted = (): Entry => ({
    name: NAME,
    config: {
      repositoryGuid: OLD_DATA,
      immutable: true,
      parentGuid: FAMILIES[0][1],
      grandGuid: FAMILIES[0][1],
      commitParent: KEPT_PARENT,
    },
  });
  beforeEach(() => {
    repos = [...hostingerShape(), promoted(), commitObject(KEPT_PARENT), commitObject(ORPHAN)];
  });

  it('gc collects neither it nor the commit it comes from', async () => {
    await run(['gc', '-m', 'hostinger', '--apply']);
    expect(gcCandidatesSent()).toEqual([ORPHAN]);
  });

  it('fsck does not call it an orphan', async () => {
    const guids = JSON.stringify(repos.map((r) => r.config.repositoryGuid));
    const stdout = `{"fsck_present":{"guids":${guids}}}\n`;
    mockExecute.mockResolvedValue({ success: true, stdout });
    await run(['admin', 'fsck', '-m', 'hostinger']);
    expect(dryRunLines()).toContain(ORPHAN.slice(0, 12));
    expect(dryRunLines()).not.toContain(OLD_DATA.slice(0, 12));
  });

  it.each([
    ['a dry run', []],
    ['a delete', ['--apply']],
  ])(
    '%s names it with the command that deletes one, also when there is nothing to collect',
    async (_n, args) => {
      const named = {
        name: 'shop:pre-promote-20261201',
        config: { repositoryGuid: 'guid-shop-old' },
      };
      repos = [...hostingerShape(), promoted(), named];
      await run(['gc', '-m', 'hostinger', ...args]);
      const lines = mockInfo.mock.calls
        .map(([line]) => String(line))
        .filter((l) => l.includes(NAME));
      expect(lines).toHaveLength(1);
      // The whole name each time: `rdc repo delete shop` would delete the live app.
      const commands = lines[0].split('\n').filter((l) => l.includes('repo delete'));
      expect(commands).toEqual([`  rdc repo delete ${NAME}`, `  rdc repo delete ${named.name}`]);
      expect(lines[0]).not.toContain('<name>');
    }
  );

  it('says nothing where there is none on this machine', async () => {
    const list = JSON.stringify([{ name: ORPHAN, mounted: false }]);
    mockExecute.mockResolvedValue({ success: true, stdout: list });
    await run(['gc', '-m', 'hostinger']);
    expect(dryRunLines()).not.toContain('pre-promote-');
  });
});

describe('gc fails closed when its view and the repository list disagree', () => {
  it('names every listed repository a candidate set would delete', async () => {
    const { gcViewDisagreement } = await import('../repo-maintenance.js');
    const shape = hostingerShape();
    const fork = shape.find((e) => e.name === 'mail:pre-cve-20261120');
    // A commit object that shares its GUID with a named repository, and a named fork, both as candidates.
    const twin = commitObject(PRE_CVE[0].guid);

    const clash = gcViewDisagreement(
      [fork, twin] as Parameters<typeof gcViewDisagreement>[0],
      [...shape, twin] as Parameters<typeof gcViewDisagreement>[1]
    );

    expect(clash).toEqual(['erpnext:pre-cve-20261120', 'mail:pre-cve-20261120']);
  });

  it('control: a commit object no named repository shares is no disagreement', async () => {
    const { gcViewDisagreement } = await import('../repo-maintenance.js');
    const orphan = commitObject(ORPHAN);

    expect(
      gcViewDisagreement(
        [orphan] as Parameters<typeof gcViewDisagreement>[0],
        [...hostingerShape(), orphan] as Parameters<typeof gcViewDisagreement>[1]
      )
    ).toEqual([]);
  });

  it('a GUID a named repository carries is never a candidate, and the check names that repository', async () => {
    const { gcCandidates, gcViewDisagreement } = await import('../repo-maintenance.js');
    const twin = commitObject(ORPHAN);
    const all = [
      ...hostingerShape(),
      twin,
      { name: 'other:x', config: { repositoryGuid: ORPHAN, immutable: true } },
    ];
    const present = new Map(all.map((e) => [String(e.config.repositoryGuid), { mounted: false }]));

    const candidates = gcCandidates(all as Parameters<typeof gcCandidates>[0], present);

    expect(candidates).toEqual([]);
    expect(
      gcViewDisagreement(
        [twin] as Parameters<typeof gcViewDisagreement>[0],
        all as Parameters<typeof gcViewDisagreement>[1]
      )
    ).toEqual(['other:x']);
  });
});
