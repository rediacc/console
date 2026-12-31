/** What `machine health` says of containers that lie aside, in the words of the catalog. */

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));
const ai = vi.hoisted(() => ({ asks: false }));
vi.mock('../../../utils/ai-asking.js', () => ({
  isAiAsking: () => ai.asks,
  andForPerson: (said: string, command: string) => (ai.asks ? said : `${said} ${command}`),
}));

const { applyContainersAside, applyRepoHealth, foldRepoHealthResult } = await import(
  '../health-folds.js'
);
const { asideFindings, containersAsideFields, containersAsideLines } = await import(
  '../../containers-aside.js'
);

const clean = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};

describe('containers that lie aside', () => {
  it('change no verdict, and only a person hears what deletes one', () => {
    const at = '2026-12-28T01:02:03Z';
    const old = { name: 'old', as: 'old-aside', at, bytes: 2048 };
    const containers_aside = [
      { guid: 'g1', app: 'shop', bytes: 2048, containers: [old] },
      { guid: 'g2', app: 'bank', bytes: 0, containers: [{ ...old, name: 'x', as: 'x' }] },
    ];
    const containers_aside_text = ['the line of the machine'];
    const stdout = JSON.stringify({ repositories: [], containers_aside, containers_aside_text });
    const fold = foldRepoHealthResult({ success: true, stdout });
    expect(applyRepoHealth(clean, fold, 'm1')).toMatchObject({ exitCode: 0, findings: [] });
    const said = { apps: containers_aside, text: containers_aside_text };
    expect(fold).toEqual({ status: 'ok', repositories: [], containersAside: said });
    // A person gets the lines of the machine, which know the networks that a container misses.
    expect(containersAsideLines(said)).toEqual(containers_aside_text);
    expect(containersAsideFields(said)).toEqual({ containers_aside, containers_aside_text });
    const lines = containersAsideLines({ ...said, text: [] });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/"shop".*old-aside \(.*, since 2026-12-28\).*docker rm/);
    ai.asks = true;
    try {
      expect(containersAsideLines(said)[0]).toMatch(/old-aside.*by itself\.$/);
      expect(containersAsideFields(said)).toEqual({ containers_aside });
      const large = { ...containers_aside[0], bytes: 1024 ** 3 };
      const [{ detail }] = asideFindings([large], () => 1024 ** 3);
      expect(detail).toContain('old-aside');
      expect(detail).not.toContain('docker');
    } finally {
      ai.asks = false;
    }
  });

  const MB = 1024 ** 2;
  it.each<[what: string, count: number, bytes: number, disk: number | undefined, warned: boolean]>([
    ['nine', 9, 0, 1000 * MB, false],
    ['ten', 10, 0, 1000 * MB, true],
    ['twelve without a byte, and no size of a disk', 12, 0, undefined, true],
    ['just below a tenth of the disk', 1, 100 * MB - 1, 1000 * MB, false],
    ['just a tenth of it', 1, 100 * MB, 1000 * MB, true],
    ['much, and no size of a disk', 1, 100 * MB, undefined, false],
    ['much, beside a folder in the place of an image', 1, 100 * MB, 4096, false],
  ])(
    'are a warning from ten on, or from a tenth of the disk on: %s',
    (_what, count, bytes, size, warned) => {
      const containers = Array.from({ length: count }, (_, n) => ({
        ...{ name: `c${n}`, as: `aside-${n}`, at: '2026-12-28T01:02:03Z', bytes: 0 },
      }));
      const containers_aside = [{ guid: 'g1', app: 'shop', bytes, containers }];
      const stdout = JSON.stringify({ repositories: [], containers_aside });
      const fold = foldRepoHealthResult({ success: true, stdout });
      const health = applyContainersAside(clean, fold, [{ name: 'g1', size }, { name: 'g2' }]);
      expect(health.exitCode).toBe(warned ? 1 : 0);
      expect(health.findings.map(({ code, subject }) => [code, subject])).toEqual(
        warned ? [['repo.containers.aside', 'shop']] : []
      );
      if (!warned) return;
      expect(health.findings[0]).toMatchObject({
        severity: 'warning',
        target: { repository: 'g1' },
      });
      expect(health.issues[0]).toContain('aside-0');
      expect(health.issues[0].includes('aside-5')).toBe(false);
      expect(health.issues[0].includes(`${count - 5} more`)).toBe(count > 5);
      expect(health.issues[0]).toContain('docker rm');
      // What is wrong already stays: an error is no less for a warning beside it.
      const worse = { ...clean, exitCode: 2, healthy: false };
      expect(applyContainersAside(worse, fold, []).exitCode).toBe(2);
    }
  );

  it('are none in an answer without them, or with something else in their place', () => {
    for (const containers_aside of [undefined, null, [], 'shop', [null]]) {
      const stdout = JSON.stringify({ repositories: [], containers_aside });
      const fold = foldRepoHealthResult({ success: true, stdout });
      expect(fold).toEqual({ status: 'ok', repositories: [] });
    }
  });
});
