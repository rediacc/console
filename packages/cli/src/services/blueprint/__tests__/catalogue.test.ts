/** The app packages rdc carries: what a list, a card and a form may read of them. */

import { describe, expect, it, vi } from 'vitest';

// The source and not the build, as the other tests of the packages read it.
vi.mock('@rediacc/shared/blueprint', () => import('../../../../../shared/src/blueprint/index.js'));

import { BLUEPRINTS } from '../../../templates/embedded.generated.js';
import {
  catalogue,
  findApp,
  installAsks,
  listApps,
  offeredApp,
  offeredWords,
  readPackages,
  showApp,
} from '../catalogue.js';

/** The embedded packages as they are after a live test. */
const tested = readPackages(
  Object.fromEntries(
    Object.entries(BLUEPRINTS).map(([slug, { manifest, files }]) => {
      const source = JSON.parse(manifest);
      delete source.notOffered;
      const testedOn = { version: '5.0.0', date: '2026-12-27' };
      return [slug, { files, manifest: JSON.stringify({ ...source, testedOn }) }];
    })
  )
);

describe('the catalogue', () => {
  it('holds every embedded package and reads them once', () => {
    expect(catalogue().map((app) => app.slug)).toEqual(Object.keys(BLUEPRINTS));
    expect(catalogue()).toBe(catalogue());
  });

  it('lists name, use and needs of the apps on offer', () => {
    expect(listApps(tested).map((row) => row.name)).toEqual(
      expect.arrayContaining(['WordPress', 'Uptime Kuma'])
    );
    for (const row of listApps(tested)) expect(Object.keys(row)).toEqual(['name', 'does', 'needs']);
  });

  it('leaves out an app that is not offered, and says so when it is shown', () => {
    const [app, ...others] = tested;
    const closed = { ...app, blueprint: { ...app.blueprint, notOffered: 'Not yet.' } };
    const apps = [closed, ...others];
    expect(listApps(apps).map((row) => row.name)).not.toContain(app.blueprint.name);
    expect(offeredWords(apps)).not.toContain(app.slug);
    expect(installAsks(app.slug, apps)).toBeUndefined();
    expect(showApp(app.slug, apps)).toMatchObject({ notOffered: 'Not yet.' });
    expect(() => offeredApp(app.slug, apps)).toThrow(/Not yet\./);
  });

  it.each(['wordpress', 'WordPress', 'word press', 'WORD-PRESS', 'blog'])('finds %s', (word) => {
    expect(findApp(word, tested)?.slug).toBe('wordpress');
  });

  it('gives the words of the apps on offer', () => {
    expect(offeredWords(tested)).toEqual(['uptime-kuma', 'wordpress']);
  });

  it('gives the questions of an app in their order', () => {
    expect(installAsks('WordPress', tested)?.map((ask) => ask.id)).toEqual([
      'site_title',
      'admin_email',
    ]);
    expect(installAsks('uptime-kuma', tested)).toEqual([]);
    expect(installAsks('unknown', tested)).toBeUndefined();
  });

  it('refuses an unknown app with the words that exist, and does not repeat the word', () => {
    expect(() => offeredApp('planted-word', tested)).toThrow(/uptime-kuma, wordpress/);
    expect(() => offeredApp('planted-word', tested)).not.toThrow(/planted-word/);
  });

  it('shows no image, block, step or undo entry', () => {
    const text = JSON.stringify(showApp('wordpress', tested));
    expect(text).not.toMatch(/sha256|blocks|first-admin|remove-repository|mariadb/);
    expect(showApp('wordpress', tested)).toMatchObject({
      command: 'blueprint install',
      app: 'wordpress',
    });
  });
});

/** A second app and the test copy use the same port, which only works when the machine can lead each to its own address. */
describe('a web program of a package listens on IPv4 alone', () => {
  const app = (slug: string) =>
    JSON.parse(BLUEPRINTS[slug].manifest).blocks.find(({ id }: { id?: string }) => id === 'app');

  it('uptime-kuma by its setting', () => {
    expect(app('uptime-kuma').env.UPTIME_KUMA_HOST).toBe('0.0.0.0');
  });

  it('wordpress by a file of its web server', () => {
    expect(app('wordpress').files).toEqual([{ file: 'ports.conf', in: '/etc/apache2/ports.conf' }]);
    const lines = BLUEPRINTS.wordpress.files['ports.conf'].split('\n');
    expect(lines.filter((line) => /^\s*Listen/i.test(line))).toEqual(['Listen 0.0.0.0:80']);
  });
});
