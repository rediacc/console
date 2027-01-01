/** What goes to the engine for an install and what is read of its answers, against the limits that the engine sets itself. */

import { describe, expect, it, vi } from 'vitest';
import { BLUEPRINTS } from '../../../templates/embedded.generated.js';

// The source and not the build, as the other tests of the packages read it.
vi.mock('@rediacc/shared/blueprint', () => import('../../../../../shared/src/blueprint/index.js'));

import { type CatalogueEntry, readPackages } from '../catalogue.js';
import { failureIn, installedIn, installParams, planText } from '../install-engine.js';
import { appFiles, composeApp, keptFolders, plainAnswers, programsOf } from '../install-plan.js';

function planOf(app: CatalogueEntry) {
  const { asks } = app.blueprint;
  const given = Object.fromEntries(
    asks.filter((ask) => !ask.secret).map((ask) => [ask.id, ask.choices?.[0] ?? 'me@example.com'])
  );
  const input = { answers: plainAnswers(asks, given), given: {} };
  const composed = composeApp(app, input);
  return JSON.parse(
    planText(appFiles(app, composed, input), programsOf(composed.compose), keptFolders(app))
  );
}

describe('the plan of an install', () => {
  it.each(readPackages(BLUEPRINTS).map((app) => [app.slug, app] as const))(
    'of %s is one that the engine takes',
    (_slug, app) => {
      const plan = planOf(app);
      expect(new Set(Object.keys(plan))).toEqual(new Set(['files', 'kept', 'programs', 'version']));
      expect(plan.version).toBe(1);
      expect(plan.files['docker-compose.yml'].trim()).not.toBe('');
      expect(plan.files.Rediaccfile.trim()).not.toBe('');
      expect(plan.files).not.toHaveProperty('.env');
      expect(JSON.stringify(plan).length).toBeLessThan(1 << 20);
      let seconds = 0;
      for (const program of plan.programs) {
        expect(new Set(Object.keys(program))).toEqual(
          new Set(['has_check', 'idle', 'mounts', 'name', 'start_seconds'])
        );
        expect(program.name).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/);
        for (const mount of program.mounts) {
          expect(mount).toMatch(/^(?:\/[A-Za-z0-9._-]+)+$/);
        }
        expect(program.start_seconds).toBeLessThanOrEqual(45 * 60);
        seconds += program.start_seconds;
      }
      expect(seconds).toBeLessThanOrEqual(60 * 60);
      expect(plan.programs.some((program: { idle: boolean }) => !program.idle)).toBe(true);
      expect(new Set(plan.kept).size).toBe(plan.kept.length);
      for (const folder of plan.kept) expect(folder).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
    }
  );

  it('travels as text, and an app without secrets sends no settings', () => {
    const order = { repo: 'web', copyGuid: 'c', sizeGb: 5, plan: '{}', settings: '' };
    expect(installParams(order)).toEqual({
      repository: 'web',
      size: '5G',
      copy_guid: 'c',
      copy_network_id: 'auto',
      plan: '{}',
    });
    expect(installParams({ ...order, settings: 'A=1\n' })).toMatchObject({ settings: 'A=1\n' });
  });
});

describe('the answers of the engine', () => {
  const good = { installed: true, guid: 'g', network_id: 1, copy_network_id: 2, held: true };
  const failed = {
    code: 'install_copy_failed',
    message: 'planted',
    undone: true,
    left: [],
    app_disk: 'gone',
  };

  it('are read behind the prefix of a relayed line and between lines of a log', () => {
    const line = `time="x" level=info msg="{[}"\n[repository_install] ${JSON.stringify(good)}\n`;
    expect(installedIn(line)).toEqual({ held: true, unownedUnits: 0 });
    expect(installedIn(JSON.stringify({ ...good, unowned_units: 3 }))?.unownedUnits).toBe(3);
  });

  it('that are missing or of another form count as none', () => {
    for (const text of [undefined, '', 'words', '{"installed":true}', '{"installed":'])
      expect(installedIn(text)).toBeUndefined();
    expect(failureIn('words', undefined, JSON.stringify(good))).toBeUndefined();
  });

  it('name the step and the disk, and none of the words or the parts of the app', () => {
    const answer = failureIn('', `x\n${JSON.stringify({ ...failed, check: 'app' })}\nlast line`);
    expect(answer).toEqual({ code: 'install_copy_failed', disk: 'gone' });
    expect(failureIn(JSON.stringify({ ...failed, app_disk: 'perhaps' }))?.disk).toBe('unknown');
    expect(failureIn(JSON.stringify({ ...failed, output: '/var/lib/x.log' }))?.output).toBe(
      '/var/lib/x.log'
    );
  });

  it('with a path that is none lose it', () => {
    const planted = JSON.stringify({ ...failed, output: 'planted $(x)' });
    expect(failureIn(planted)).toEqual({ code: 'install_copy_failed', disk: 'gone' });
  });

  it('say when a license is missing', () => {
    const line = { code: 'LICENSE_REQUIRED', reason: 'missing', repository: 'g', part: 'copy' };
    expect(failureIn(JSON.stringify(line))).toEqual({ code: 'LICENSE_REQUIRED', disk: 'unknown' });
  });
});
