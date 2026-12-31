/**
 * `machine health` folds every mounted repo's Rediaccfile health() (G4, D-repohealth): renet
 * `repository health --all --strict`, the worst level joining the exit code with one finding per repo. A repo with no
 * check adds nothing, an older renet is one warning (`renet.repo-health.unsupported`), and a failed read is exit 2.
 */

import { describe, expect, it, vi } from 'vitest';
import type { CommandRequestContext } from '../../../services/core/request-context.js';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));
vi.mock('../../../i18n/index.js', () => ({
  t: (k: string, about?: object) => (about ? `${k}:${JSON.stringify(about)}` : k),
}));
const ai = vi.hoisted(() => ({ asks: false }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => ai.asks }));

const { fetchRepoHealth } = await import('../repo-health-read.js');
const { applyRepoHealth, foldRepoHealthResult, foldWithinLimits } = await import(
  '../health-folds.js'
);
const { leftDisksFields, leftDisksLines } = await import('../left-disks.js');
const { runInRequestContext } = await import('../../../services/core/request-context.js');
const { unownedUnitsFields, unownedUnitsLines } = await import('../unowned-units.js');

const clean = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};

const answer = (repositories: unknown[]) => ({
  success: true,
  stdout: `${JSON.stringify({ repositories })}\n`,
});

const repo = (name: string, level: string, files: unknown[] = []) => ({
  guid: `${name}-guid`,
  name,
  network_id: 2816,
  state: 'healthy',
  level,
  files,
});

describe('applyRepoHealth', () => {
  it('one repo warning turns a clean machine to exit 1 with one finding', () => {
    const h = applyRepoHealth(
      clean,
      foldRepoHealthResult(
        answer([
          repo('mail', 'warning', [
            { file: 'Rediaccfile', exit: 1, level: 'warning', detail: 'queue 812' },
          ]),
          repo('wiki', 'ok'),
        ])
      ),
      'm1'
    );
    expect(h.exitCode).toBe(1);
    expect(h.healthy).toBe(false);
    expect(h.findings).toEqual([
      expect.objectContaining({
        code: 'repo.health.warning',
        severity: 'warning',
        subject: 'mail',
      }),
    ]);
    expect(h.issues.join('\n')).toMatch(/mail/);
  });

  it('one repo error gives exit 2', () => {
    const h = applyRepoHealth(
      clean,
      foldRepoHealthResult(answer([repo('mail', 'error'), repo('wiki', 'warning')])),
      'm1'
    );
    expect(h.exitCode).toBe(2);
    expect(h.findings.map((f) => f.code).sort()).toEqual([
      'repo.health.error',
      'repo.health.warning',
    ]);
  });

  it('all repos without a check stay exit 0 and raise no finding', () => {
    const h = applyRepoHealth(
      clean,
      foldRepoHealthResult(answer([repo('mail', 'none'), repo('wiki', 'none')])),
      'm1'
    );
    expect(h.exitCode).toBe(0);
    expect(h.findings).toEqual([]);
    expect(h.issues).toEqual([]);
  });

  it('a copy that nobody has started there is no finding, and an older renet names none', () => {
    const waiting = { name: '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', status: 'never_started' };
    const stdout = JSON.stringify({ repositories: [], never_started: [waiting] });
    const fold = foldRepoHealthResult({ success: true, stdout });
    expect(fold).toEqual({ status: 'ok', repositories: [], neverStarted: [waiting.name] });
    expect(applyRepoHealth(clean, fold, 'm1')).toMatchObject({ exitCode: 0, findings: [] });
    expect(foldRepoHealthResult(answer([]))).toEqual({ status: 'ok', repositories: [] });
  });

  it('what a key reaches beside its app is in the words of the machine and changes no verdict', () => {
    const app_keys_text = ['/home/someone/.ssh/authorized_keys:2 has the key of an app'];
    const stdout = JSON.stringify({ repositories: [], app_keys_text });
    const fold = foldRepoHealthResult({ success: true, stdout });
    expect(fold).toMatchObject({ status: 'ok', appKeys: app_keys_text });
    expect(applyRepoHealth(clean, fold, 'm1')).toMatchObject({ exitCode: 0, findings: [] });
    const none = foldRepoHealthResult({
      success: true,
      stdout: JSON.stringify({ repositories: [], app_keys_text: [] }),
    });
    expect(none).not.toHaveProperty('appKeys');
  });

  it('disks that are no app change no verdict, and only a person hears what removes one', () => {
    const command = 'sudo renet repository delete --name g1';
    const left_disks = [
      { kind: 'unknown', guid: 'g1', bytes: 1024, command },
      { kind: 'waiting', guid: 'g2', bytes: 1024 },
      { kind: 'of a later engine', guid: 'g3' },
    ];
    const left_disks_text = [`one: ${command}`, 'two'];
    const stdout = JSON.stringify({ repositories: [], left_disks, left_disks_text });
    const fold = foldRepoHealthResult({ success: true, stdout });
    expect(applyRepoHealth(clean, fold, 'm1')).toMatchObject({ exitCode: 0, findings: [] });
    const { leftDisks } = fold as Extract<typeof fold, { status: 'ok' }>;
    if (!leftDisks) throw new Error('the disks are lost');
    expect(leftDisksLines(leftDisks)).toEqual(left_disks_text);
    expect(leftDisksFields(leftDisks)).toEqual({ left_disks, left_disks_text });
    ai.asks = true;
    try {
      const told = `${JSON.stringify(leftDisksFields(leftDisks))} ${leftDisksLines(leftDisks).join()}`;
      expect(told).not.toContain('delete');
      for (const guid of ['g1', 'g2', 'g3']) expect(told.split(guid)).toHaveLength(3);
      expect(told).toContain('"kind":"waiting"');
    } finally {
      ai.asks = false;
    }
  });

  it('services that no app can be told for change no verdict, and only a person hears the commands', () => {
    const unowned_unit_names = ['rediacc-web', 'rediacc-db'];
    const unowned_units_text = unowned_unit_names.map((unit) => `sudo systemctl stop ${unit}`);
    const stdout = JSON.stringify({ repositories: [], unowned_unit_names, unowned_units_text });
    const fold = foldRepoHealthResult({ success: true, stdout });
    expect(applyRepoHealth(clean, fold, 'm1')).toMatchObject({ exitCode: 0, findings: [] });
    const { unownedUnits } = fold as Extract<typeof fold, { status: 'ok' }>;
    if (!unownedUnits) throw new Error('the services are lost');
    const fields = { unowned_units: 2, unowned_unit_names };
    expect(unownedUnitsLines(unownedUnits)).toEqual(unowned_units_text);
    expect(unownedUnitsFields(unownedUnits)).toEqual({ ...fields, unowned_units_text });
    // Without limits the fold stays as it is, and within them it has the count.
    expect(foldWithinLimits(fold)).toBe(fold);
    const limited = { limits: { machines: ['m1'] } } as unknown as CommandRequestContext;
    expect(runInRequestContext(limited, () => foldWithinLimits(fold))).toEqual({
      ...fold,
      unownedUnits: { count: 2 },
    });
    ai.asks = true;
    try {
      expect(unownedUnitsFields(unownedUnits)).toEqual(fields);
      expect(unownedUnitsLines(unownedUnits)).toEqual([
        expect.stringMatching(/: rediacc-web, rediacc-db$/),
      ]);
    } finally {
      ai.asks = false;
    }
  });

  it.each([[undefined], [[]]])('of such services without lines the names are said: %j', (lines) => {
    const unowned_unit_names = ['rediacc-web'];
    const answered = { repositories: [], unowned_unit_names, unowned_units_text: lines };
    const fold = foldRepoHealthResult({ success: true, stdout: JSON.stringify(answered) });
    const { unownedUnits } = fold as Extract<typeof fold, { status: 'ok' }>;
    if (!unownedUnits) throw new Error('the services are lost');
    // A person gets no empty list in place of the lines.
    expect(unownedUnitsFields(unownedUnits)).toEqual({ unowned_units: 1, unowned_unit_names });
    expect(unownedUnitsLines(unownedUnits)).toEqual([expect.stringMatching(/: rediacc-web$/)]);
  });

  it.each([[undefined], [[]], ['rediacc-web']])(
    'no list of such services says nothing: %j',
    (names) => {
      const answered = {
        repositories: [],
        unowned_unit_names: names,
        unowned_units_text: ['line'],
      };
      const fold = foldRepoHealthResult({ success: true, stdout: JSON.stringify(answered) });
      expect(fold).toEqual({ status: 'ok', repositories: [] });
    }
  );

  it('the count alone, as a connection with limits has it, is a line too', () => {
    expect(unownedUnitsLines({ count: 2 })).toEqual([expect.stringMatching(/"count":2\}$/)]);
    expect(unownedUnitsFields({ count: 2 })).toEqual({ unowned_units: 2 });
  });

  it('a line of an app that sounds like an older renet changes nothing', () => {
    const failed = foldRepoHealthResult({
      success: false,
      error: 'command failed: exit status 1: Repository name is required, unknown flag: --all',
    });
    expect(failed.status).toBe('failed');
  });

  it('an older renet that ignores the all param and asks for a repository is unsupported too', () => {
    expect(
      foldRepoHealthResult({ success: false, error: 'Repository name is required' }).status
    ).toBe('unsupported');
    const h = applyRepoHealth(clean, { status: 'unsupported', repositories: [] }, 'm1');
    expect(h.exitCode).toBe(1);
    expect(h.findings).toEqual([
      expect.objectContaining({ code: 'renet.repo-health.unsupported', subject: 'm1' }),
    ]);
    // A single report (no list) is an older renet that ran without --all.
    expect(foldRepoHealthResult({ success: true, stdout: '{"state":"healthy"}' }).status).toBe(
      'unsupported'
    );
  });

  it('a failed repo-health read gives exit 2', () => {
    const fold = foldRepoHealthResult({ success: false, error: 'ssh: connection reset' });
    expect(fold.status).toBe('failed');
    const h = applyRepoHealth(clean, fold, 'm1');
    expect(h.exitCode).toBe(2);
    expect(h.findings[0]).toMatchObject({ code: 'repo.health.failed', severity: 'error' });
  });

  it('a repo whose evaluation failed on the machine counts as an error, not as healthy', () => {
    const h = applyRepoHealth(
      clean,
      foldRepoHealthResult(
        answer([{ guid: 'g1', level: 'error', error: 'find Rediaccfiles: broken' }])
      ),
      'm1'
    );
    expect(h.exitCode).toBe(2);
    expect(h.findings[0]).toMatchObject({ subject: 'g1', detail: 'find Rediaccfiles: broken' });
  });

  it('never lowers a worse machine verdict (control)', () => {
    const h = applyRepoHealth(
      { ...clean, healthy: false, exitCode: 2, message: 'System has errors' },
      foldRepoHealthResult(answer([repo('mail', 'warning')])),
      'm1'
    );
    expect(h.exitCode).toBe(2);
  });
});

describe('fetchRepoHealth', () => {
  it('folds an unreadable local config into repo.health.failed instead of rejecting', async () => {
    // The mocked configService has no getLocalConfig, so the read throws before any renet call.
    const fold = await fetchRepoHealth('m1');
    expect(fold.status).toBe('failed');
    expect(applyRepoHealth(clean, fold, 'm1').exitCode).toBe(2);
  });
});
