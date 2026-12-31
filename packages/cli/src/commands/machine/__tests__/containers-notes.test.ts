/** What the machine says of containers in `machine health`: a person gets its lines, an AI that there are some, and a limited connection its own apps. */

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));
const w = vi.hoisted(() => ({ asks: false, limited: false }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => w.asks }));
vi.mock('../../../services/core/request-context.js', async (real) => ({
  ...(await real<object>()),
  areNamesHidden: () => w.limited,
}));
vi.mock('../../../services/core/outside-names.js', async (real) => ({
  ...(await real<object>()),
  coverage: () => (guid: string) => guid === 'g1',
}));

const { applyRepoHealth, foldRepoHealthResult, foldWithinLimits, repoNamerOf } = await import(
  '../health-folds.js'
);
const { containersNotesFields, containersNotesLines, containersNotesNamed } = await import(
  '../containers-notes.js'
);

afterEach(() => {
  w.asks = false;
  w.limited = false;
});

const NOTES = [
  { guid: 'g1', app: 'mail', before_update: true, text: ['mail: one restart'] },
  { guid: 'g2', app: 'shop', text: ['shop: a note'] },
  { app: 'jane', text: ['jane, a user of the hub: a note'] },
];

function read(containers: unknown) {
  const stdout = JSON.stringify({ repositories: [], containers });
  const fold = foldWithinLimits(foldRepoHealthResult({ success: true, stdout }));
  if (fold.status !== 'ok') throw new Error(fold.status);
  return fold;
}

describe('what the machine says of containers', () => {
  it('is nothing in the answer of an older renet, or when there is nothing to say', () => {
    for (const none of [undefined, [], 'x', [null, 'x']]) {
      expect(read(none)).not.toHaveProperty('containersNotes');
    }
  });

  it('is what the other entries say when one is no object', () => {
    expect(read([null, NOTES[0], 7]).containersNotes).toEqual([NOTES[0]]);
  });

  it('reaches a person as it is, and changes no verdict', () => {
    const fold = read([...NOTES, { app: 'old' }]);
    const notes = fold.containersNotes ?? [];
    expect(containersNotesLines(notes.slice(0, 3))).toEqual(NOTES.flatMap(({ text }) => text));
    expect(containersNotesFields(notes)).toEqual({
      containers: [...NOTES, { app: 'old', text: [] }],
    });
    const clean = { exitCode: 0, healthy: true, issues: [], findings: [], message: 'ok' };
    const verdict = applyRepoHealth(clean as never, fold, 'm1');
    expect(verdict).toMatchObject({ exitCode: 0, findings: [], issues: [] });
  });

  it('names to a connection with limits its own apps alone', () => {
    w.limited = true;
    expect(read(NOTES).containersNotes).toEqual([{ guid: 'g1', app: 'mail', text: [] }]);
    expect(JSON.stringify(read(NOTES))).not.toMatch(/shop|jane|g2/);
    expect(read(NOTES.slice(1))).not.toHaveProperty('containersNotes');
  });

  it('gives such a connection no words of the machine, and says that there are some', () => {
    w.limited = true;
    const silent = {
      ...NOTES[0],
      silent: 'shop has the socket',
      text: ['mail: shop has the socket'],
    };
    const notes = read([silent]).containersNotes ?? [];
    expect(notes[0].silent).toBe('the reason is not given to this connection');
    const lines = containersNotesLines(notes);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('mail: the machine has something to say');
    expect(lines.join() + JSON.stringify(containersNotesFields(notes))).not.toMatch(/shop|socket/);
  });

  it('has the name of the config, in the sentence and in the command', () => {
    const guid = 'a42ec9f0-18fe-460c-b592-7875d58ebe92';
    const lines = (id: string, inCommand = id) => [
      `${id}: its Docker has been running since before the update. It is up to date after one restart: rdc machine restart-services <machine> --include-docker --repo ${inCommand}`,
      `${id}: these containers still run as they were started before an update: ${id}-db, shop. A new start of the app: rdc repo down ${inCommand}, then rdc repo up ${inCommand}`,
      `${id}: the mounts are not checked: rdc repo down ${inCommand} --unmount, then rdc repo up ${inCommand}`,
    ];
    const kept = (all: string[], from: string) => all.map((l) => l.replace(/\S+-db/, `${from}-db`));
    const said = (app: string, config: Record<string, string>, listed?: string) => {
      const inConfig = repoNamerOf(config, undefined);
      const nameOf = repoNamerOf(config, [{ name: guid, repo_name: listed }]);
      const found = containersNotesNamed([{ guid, app, text: lines(app) }], inConfig, nameOf);
      return found.containersNotes?.[0];
    };
    const config = { [guid]: 'hubapp' };
    // The machine knows no name, or the one of another config.
    for (const app of [guid, 'shop']) {
      expect(said(app, config)).toEqual({ guid, app: 'hubapp', text: kept(lines('hubapp'), app) });
    }
    // This config does not have it: a name is for reading alone.
    expect(said(guid, {}, 'shop')?.text).toEqual(kept(lines('shop', guid), guid));
    expect(said('shop', {})?.text).toEqual(lines('shop', guid));
    expect(said(guid, {})?.text).toEqual(lines(guid));
    const user = { app: 'jane', text: ['jane, a user of the hub: a note'] };
    expect(
      containersNotesNamed(
        [user],
        () => 'x',
        () => 'x'
      )
    ).toEqual({ containersNotes: [user] });
    expect(
      containersNotesNamed(
        undefined,
        () => 'x',
        () => 'x'
      )
    ).toEqual({});
  });

  it('says in one line at which apps nobody could look', () => {
    const quiet = (app: string, ...more: string[]) => ({
      ...{ guid: app, app, silent: 'no such socket' },
      text: [`${app}: not looked at: no such socket`, ...more],
    });
    const one = read([quiet('a'), NOTES[0]]).containersNotes ?? [];
    expect(containersNotesLines(one)).toEqual([...quiet('a').text, ...NOTES[0].text]);
    const some = [quiet('a'), quiet('b', 'b: a note'), quiet('c'), NOTES[0]];
    const notes = read(some).containersNotes ?? [];
    const lines = containersNotesLines(notes);
    expect(lines.slice(0, 2)).toEqual(['b: a note', ...NOTES[0].text]);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('a, b, c (3)');
    expect(containersNotesFields(notes)).toEqual({ containers: some });
    w.asks = true;
    expect(containersNotesLines(notes)).toHaveLength(2);
  });

  it('tells an AI that there is something, without the command of the machine', () => {
    w.asks = true;
    const notes = read(NOTES).containersNotes ?? [];
    const lines = containersNotesLines(notes);
    expect(lines).toHaveLength(NOTES.length);
    expect(lines[0]).toContain('mail: the machine has something to say');
    const fields = JSON.stringify(containersNotesFields(notes));
    expect(fields).toContain('before_update');
    expect(lines.join() + fields).not.toMatch(/restart|a note/);
  });
});
