/** What a person reads in `machine health` about an app that is not there yet, and what a connection with limits reads of it. */

import { describe, expect, it, vi } from 'vitest';

const limits = vi.hoisted(() => ({ on: false }));
vi.mock('../../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  areNamesHidden: () => limits.on,
}));
vi.mock('../../../services/core/outside-names.js', async (original) => ({
  ...(await original<object>()),
  coverage: () => (guid: string) => guid === 'shop-guid',
  lineWithinLimits: (text: string) => text.replaceAll('wiki', 'another app'),
}));

const { applyRepoHealth, foldRepoHealthResult, foldWithinLimits } = await import(
  '../health-folds.js'
);
const { repoHealthLines } = await import('../repo-health-lines.js');

const WHAT =
  'the start of another Docker daemon on this machine, which holds /var/lock/rediacc-dockerd-start.lock';
const waits = (name: string) =>
  `${name} does not run yet. It has waited for its turn to start since 2026-03-04 05:06:07 UTC, for 1m10s until now. What it waits for: ${WHAT}`;

const clean = {
  healthy: true,
  exitCode: 0,
  message: '',
  details: {} as never,
  issues: [],
  findings: [],
};

const fold = (...repositories: object[]) => {
  const read = foldRepoHealthResult({ success: true, stdout: JSON.stringify({ repositories }) });
  if (read.status !== 'ok') throw new Error('the answer was not read');
  return read;
};
const app = (name: string, level: string, error?: string) => ({
  guid: `${name}-guid`,
  name,
  level,
  files: [],
  ...(error && { error }),
});
const linesOf = (read: ReturnType<typeof fold>) =>
  repoHealthLines(read.repositories, (r) => r.name ?? 'an app');

describe('repoHealthLines', () => {
  it('says why an app is not there yet, and that is no finding', () => {
    const read = fold(app('shop', 'none', waits('shop')), app('wiki', 'none'), app('mail', 'ok'));
    expect(linesOf(read)).toEqual([
      `  shop: ${waits('shop')}`,
      '  mail: ok',
      '  No check (no health() defined): wiki',
    ]);
    expect(applyRepoHealth(clean, read, 'm1')).toMatchObject({
      exitCode: 0,
      issues: [],
      findings: [],
    });
  });

  it('says what is known of an app whose own check is fine', () => {
    expect(linesOf(fold(app('shop', 'ok', 'it cannot be asked')))).toEqual([
      '  shop: ok',
      '  shop: it cannot be asked',
    ]);
  });

  it.each(['warning', 'error'])('leaves the reason of a %s to the issues', (level) => {
    const lines = linesOf(fold(app('shop', level, waits('shop'))));
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('waited');
  });

  it('keeps the place of the machine out of the issues of a connection with limits', () => {
    const read = fold(app('shop', 'warning', waits('shop')));
    limits.on = true;
    try {
      const { issues, findings } = applyRepoHealth(clean, foldWithinLimits(read), 'm1');
      expect(findings).toHaveLength(1);
      expect(JSON.stringify({ issues, findings })).toContain('not given to this connection');
      expect(JSON.stringify({ issues, findings })).not.toContain('/var/lock');
    } finally {
      limits.on = false;
    }
  });

  // What renet can say of an app, with a value in each place that holds a reason. It joins several of these to one text.
  const SECRET = 'wiki holds /mnt/data/x: exit 1';
  const NOTE = 'the reason is not given to this connection';
  const LAST = `its last start failed (${SECRET})`;
  const SENTENCES = [
    `shop does not run: ${LAST}. This starts it: rdc repo up shop`,
    `shop does not run: its Docker daemon has stopped, and ${LAST}. This starts it: rdc repo up shop`,
    `the containers of shop cannot be listed (${SECRET}), so nobody knows what runs of it.`,
    `nobody knows whether shop runs, since the repositories of this machine could not be listed (${SECRET}).`,
    `the next start of shop will fail, after a reboot as well: ${SECRET}.`,
    `shop has a service of the machine, shop-web.service, and it does not run (${SECRET}).`,
    `shop stays down: its disk lies aside on this machine, and the note that says why cannot be read (${SECRET}).`,
    `shop was stopped for its move to wiki-machine, and the move was cut off before it was decided.`,
    `renet itself has failed in the look at its health (${SECRET}).`,
    `a sentence that nobody knows yet: ${SECRET}`,
  ] as const;
  const PRINTED = 'cannot reach wiki at /srv/db';
  const HEARD = 'cannot reach another app at /srv/db';
  const own = { detail: PRINTED, not_public: SECRET, cut_move: { text: SECRET } };
  const files = [{ file: 'web', exit: 1, level: 'error', detail: PRINTED }];
  const withinLimits = (read: ReturnType<typeof fold>) => {
    limits.on = true;
    try {
      const within = foldWithinLimits(read) as typeof read;
      return { within, judged: applyRepoHealth(clean, within, 'm1'), lines: linesOf(within) };
    } finally {
      limits.on = false;
    }
  };

  it.each(
    [...SENTENCES, SENTENCES.join(' ')].flatMap(
      (text) =>
        [
          [text, 'warning', 1],
          [text, 'error', 2],
        ] as const
    )
  )('gives a connection with limits no reason: %s (%s)', (text, level, exitCode) => {
    const read = fold({ ...app('shop', level, text), ...own, files });
    const before = applyRepoHealth(clean, read, 'm1');
    expect(before.issues[0]).toContain(text);
    const { within, judged, lines } = withinLimits(read);
    const code = `repo.health.${level}`;
    const error = `shop needs a look (${code}): ${NOTE}`;
    expect(within.repositories).toEqual([
      {
        ...app('shop', level, error),
        detail: HEARD,
        files: [{ file: 'web', exit: 1, level: 'error', detail: HEARD }],
      },
    ]);
    expect(judged).toMatchObject({ exitCode, findings: [{ code, severity: level }] });
    expect(before).toMatchObject({ exitCode, findings: [{ code, severity: level }] });
    expect(JSON.stringify([within, judged, lines])).not.toMatch(/wiki|mnt/);
  });

  it.each(['none', 'ok'])('says that there is a note about an app of level %s', (level) => {
    const { within, judged } = withinLimits(fold(app('shop', level, SENTENCES[2])));
    expect(within.repositories[0].error).toBe(`the machine has a note about shop: ${NOTE}`);
    expect(judged).toMatchObject({ exitCode: 0, findings: [] });
  });

  it('gives a connection with limits no reason why the look failed', () => {
    const read = foldRepoHealthResult({ success: false, error: 'no route to /mnt/data' });
    expect(applyRepoHealth(clean, read, 'm1').issues.join()).toContain('/mnt/data');
    limits.on = true;
    try {
      const said = applyRepoHealth(clean, foldWithinLimits(read), 'm1');
      expect(said.exitCode).toBe(2);
      expect(said.issues).toEqual([`repository health checks could not run: ${NOTE}`]);
    } finally {
      limits.on = false;
    }
  });

  it('tells a connection with limits only about the apps it covers, and never what a start waits for', () => {
    const read = fold(app('shop', 'none', waits('shop')), app('wiki', 'none', waits('wiki')));
    limits.on = true;
    try {
      const within = foldWithinLimits(read) as typeof read;
      const said = linesOf(within).join('\n');
      expect(said).toContain(
        'the machine has a note about shop: the reason is not given to this connection'
      );
      expect(JSON.stringify(within)).not.toContain('/var/lock');
      expect(said).not.toContain('wiki');
      expect(applyRepoHealth(clean, within, 'm1').issues).toEqual([]);
    } finally {
      limits.on = false;
    }
  });
});
