import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { isReplayFamily } from '../family-replay-data';
import {
  type ChatFile,
  type ChatRefFile,
  type FixtureModule,
  loadSolutionChat,
  omitRunData,
  runOf,
  scenariosOf,
} from '../solution-chat-loader';

const dir = fileURLToPath(new URL('../../../data/sample-chats/solutions/', import.meta.url));
const SLUGS = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.replace(/\.json$/, ''));

const LABELS = { stepNames: { connect: 'Connect to the server' } };

/**
 * Names the shared package's fixtures report as run values; the site's invented ones replace them (a `result`
 * event's data keeps the fixture's, as in the hero chats' runs: the families draw from the run values).
 */
const FIXTURE_NAMES = ['mail:falcon', 'bench-1', 'hunter2', 'eu-1', 'eu-2', 'snap-0001'] as const;

/**
 * A drawn chat's one run: under the first row (`run`), or keyed by its own row when the chat first reads (`runs`,
 * the move), with the chat's invented names and none of the fixture's.
 */
function expectOwnRun(loaded: Awaited<ReturnType<typeof loadSolutionChat>>) {
  const run = loaded.run ?? Object.values(loaded.runs ?? {})[0];
  expect(run?.family).toBe(loaded.chat.family);
  expect(run?.events.length).toBeGreaterThan(1);
  expect(run?.stepMs).toBeGreaterThanOrEqual(120);
  const text = JSON.stringify(run?.events.filter((e) => e.type === 'run_data'));
  for (const name of FIXTURE_NAMES) expect(text).not.toContain(name);
}

describe('loadSolutionChat (the real files)', () => {
  it.each(SLUGS)('%s loads its chat, its intent and its run', async (slug) => {
    const loaded = await loadSolutionChat(slug, LABELS);
    expect(loaded.slug).toBe(slug);
    expect(loaded.chat.messages[0]?.role).toBe('user');
    expect(loaded.chat.intent?.worry).toBeTruthy();
    expect(loaded.chat.intent?.alsoWhen).toBeTruthy();
    if (loaded.chat.trunk) {
      // A chat with a question card: each answer's run and captions (asserted below), no single run.
      expect(loaded.run).toBeUndefined();
      const byName = (a: string, b: string) => a.localeCompare(b);
      expect(Object.keys(loaded.paths ?? {}).sort(byName)).toEqual(
        Object.keys(loaded.chat.branches ?? {}).sort(byName)
      );
    } else if (isReplayFamily(loaded.chat.family)) {
      expectOwnRun(loaded);
    } else {
      // A plain answer (no family) draws the row alone.
      expect(loaded.chat.family).toBeNull();
      expect(loaded.run).toBeUndefined();
    }
  });

  it('a ref plays the shared chat with the page its own intent', async () => {
    const loaded = await loadSolutionChat('vendor-lock-in', LABELS);
    expect(loaded.chat.id).toBe('move-a-repo');
    expect(loaded.chat.intent?.worry).toBe('Our cloud bill went up and I want to leave');
  });

  it("environment cloning forks the customer's own gitlab, not the home page's orders", async () => {
    const loaded = await loadSolutionChat('environment-cloning', LABELS);
    expect(loaded.chat.id).toBe('environment-cloning');
    expect(JSON.stringify(loaded.run?.events)).toContain('gitlab:upgrade');
  });

  it('failover testing is the restore drill of its page, not a cluster rehearsal', async () => {
    const loaded = await loadSolutionChat('failover-testing', LABELS);
    expect(loaded.chat.family).toBe('backup-vault');
    const rows = loaded.chat.messages.flatMap((m) => m.runs ?? []);
    // It reads hel-1 first (cards fix 2026-12-14), then restores the drill copy there.
    expect(rows.map((r) => r.commandLine)).toEqual([
      'rdc machine health hel-1',
      expect.stringMatching(
        /^rdc backup restore orders@fra-1 -m hel-1 --as orders-drill --at \S+ --up$/
      ),
    ]);
  });

  it('the cluster chat reads both clusters and shows no repo size or downtime', async () => {
    const loaded = await loadSolutionChat('kubernetes-cluster-mobility', LABELS);
    const keys = (loaded.run?.events ?? []).flatMap((e) => (e.type === 'run_data' ? [e.key] : []));
    expect(keys).not.toContain('bytes');
    expect(keys).not.toContain('downtimeMs');
    expect(loaded.chat.family).toBe('inspect');
    expect(keys).toContain('repo');
  });

  it('a ref to a chat with a question card carries its trunk, its answers, their runs and captions', async () => {
    const cve = await loadSolutionChat('vulnerability-management', LABELS);
    expect(cve.chat.id).toBe('fix-a-cve');
    expect(cve.story?.set).toBe('ai');
    // The trunk's check row plays its health picture; each answer that runs a drawn family plays its own.
    expect(cve.runs?.['fix-a-cve']).toMatchObject({ family: 'health-check', at: 'c1' });
    expect(cve.runs?.['fix-a-cve/rehearse']).toMatchObject({ family: 'health-check', at: 'c4' });
    expect(cve.runs?.['fix-a-cve/in-place']).toMatchObject({ family: 'health-check', at: 'c4' });
    // Traffic is not a family the site draws (family-replay-data.ts), and the skip runs nothing.
    expect(cve.runs?.['fix-a-cve/promote-copy']).toBeUndefined();
    expect(cve.runs?.['fix-a-cve/pause-and-promote']).toBeUndefined();
    expect(cve.runs?.['fix-a-cve/skip']).toBeUndefined();
    expect(cve.paths?.skip?.cues).toEqual([1, 2, 5]);
    // The move (no card) draws its transfer picture under the move, after the target check.
    const move = await loadSolutionChat('vendor-lock-in', LABELS);
    expect(move.chat.trunk).toBeUndefined();
    expect(move.run).toBeUndefined();
    expect(move.runs?.['move-a-repo/c2']).toMatchObject({ family: 'transfer', at: 'c2' });
    const names = JSON.stringify(move.runs?.['move-a-repo/c2']?.events);
    expect(names).toContain('{source}');
    expect(names).toContain('{target}');
  });

  it('labels the run steps from the page strings', async () => {
    const loaded = await loadSolutionChat('rapid-recovery', LABELS);
    // The backup read comes first, so the restore's picture is keyed by its own row (c1).
    expect(loaded.runs?.['rapid-recovery/c1']?.stepLabels).toEqual({
      ssh_connect: 'Connect to the server',
    });
  });

  it.each([
    'data-sovereignty',
    'immutable-backups',
    'retention-compliance',
    'infrastructure-costs',
  ])('%s draws its picture (inspect, destructive)', async (slug) => {
    const loaded = await loadSolutionChat(slug, LABELS);
    // A chat that reads first keys its picture by the row that plays it (infrastructure-costs: the delete, c1).
    const run = loaded.run ?? loaded.runs?.[`${slug}/c1`];
    expect(run?.family).toBe(loaded.chat.family);
    expect(run?.events.some((e) => e.type === 'result' || e.type === 'step_done')).toBe(true);
  });

  it.each([
    ['inspect', 'synthetic'],
    ['destructive', 'frames'],
  ] as const)('the %s family replays its %s fixture', async (family, fixture) => {
    const run = await runOf({ id: `demo-${family}`, family, fixture, messages: [] }, LABELS);
    expect(run?.family).toBe(family);
    expect(run?.events.length).toBeGreaterThan(1);
  });

  it('rejects an unknown slug', async () => {
    await expect(loadSolutionChat('no-such-page', LABELS)).rejects.toThrow(/no-such-page/);
  });
});

describe('loadSolutionChat (lazy)', () => {
  const full: ChatFile = {
    id: 'demo',
    family: 'cow-clone',
    fixture: 'repo-fork',
    intent: { worry: 'I want a copy', result: 'A copy.' },
    messages: [
      { role: 'user', text: 'Fork it' },
      { role: 'assistant', text: 'Done.' },
    ],
  };

  it('loads only the clicked chat and its own fixture', async () => {
    const solutions = {
      '/x/solutions/demo.json': vi.fn(async (): Promise<ChatFile | ChatRefFile> => full),
      '/x/solutions/other.json': vi.fn(async (): Promise<ChatFile | ChatRefFile> => full),
    };
    const fixtures = {
      '/f/cow-clone/repo-fork.json': vi.fn(
        async (): Promise<FixtureModule> => ({
          default: { scenarios: { succeeded: [{ type: 'run_planned', steps: ['a'] }] } },
        })
      ),
      '/f/transfer/migrate.json': vi.fn(async (): Promise<FixtureModule> => ({ default: {} })),
    };
    const loaded = await loadSolutionChat('demo', {}, { solutions, shared: {}, fixtures });
    expect(solutions['/x/solutions/demo.json']).toHaveBeenCalledOnce();
    expect(solutions['/x/solutions/other.json']).not.toHaveBeenCalled();
    expect(fixtures['/f/cow-clone/repo-fork.json']).toHaveBeenCalledOnce();
    expect(fixtures['/f/transfer/migrate.json']).not.toHaveBeenCalled();
    expect(loaded.run?.events[0]).toEqual({ type: 'run_planned', steps: ['a'] });
  });

  it('a ref to a missing chat rejects', async () => {
    const solutions = {
      '/x/solutions/demo.json': async (): Promise<ChatFile | ChatRefFile> => ({
        slug: 'demo',
        ref: 'gone',
        intent: { worry: 'I', result: 'R' },
      }),
    };
    await expect(loadSolutionChat('demo', {}, { solutions, shared: {} })).rejects.toThrow(/gone/);
  });

  it('a missing fixture draws the row alone', async () => {
    expect(await runOf(full, {}, {})).toBeUndefined();
    expect(
      await runOf({ ...full, family: 'inspect', fixture: 'synthetic' }, {}, {})
    ).toBeUndefined();
    expect(await runOf({ ...full, family: null, fixture: null }, {}, {})).toBeUndefined();
  });
});

describe('scenariosOf', () => {
  const ev = [{ type: 'run_planned' as const, steps: ['x'] }];

  it('reads a JSON map, a JSON list and a frames module', () => {
    expect(scenariosOf({ default: { scenarios: { ok: ev } } })).toEqual({ ok: ev });
    expect(scenariosOf({ default: { events: ev } })).toEqual({ default: ev });
    expect(scenariosOf({ succeededEvents: ev, frame: () => null, SYNTHETIC: true })).toEqual({
      succeeded: ev,
    });
  });
});

describe('omitRunData', () => {
  it('drops only the named run values', () => {
    const events = [
      { type: 'run_data' as const, key: 'bytes', value: 1 },
      { type: 'run_data' as const, key: 'repo', value: 'prod' },
      { type: 'step_start' as const, name: 'bytes' },
    ];
    expect(omitRunData(events, ['bytes'])).toEqual(events.slice(1));
    expect(omitRunData(events, [])).toEqual(events);
  });
});
