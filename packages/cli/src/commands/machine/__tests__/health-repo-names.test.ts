/**
 * `machine health` names the repositories its findings and issues carry (worklist 3b7bc3fd): a
 * finding that named a repo only by its GUID resolves to the config's name, then to the name the
 * machine listing reports, and a GUID neither knows reads "(not in the config)".
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));
vi.mock('../../../i18n/index.js', () => ({ t: (k: string) => k }));

const { nameRepoGuids, repoNamerOf } = await import('../health-folds.js');

const CONFIGURED = '11111111-1111-4111-8111-111111111111';
const LISTED = '22222222-2222-4222-8222-222222222222';
const UNKNOWN = '33333333-3333-4333-8333-333333333333';

const verdict = {
  healthy: false,
  exitCode: 1,
  message: 'System has warnings',
  details: {} as never,
  issues: [
    `2 repository(ies) last backed up more than twice their schedule interval ago: ${CONFIGURED}, ${UNKNOWN}`,
  ],
  findings: [
    {
      code: 'backup.schedule.behind',
      severity: 'warning' as const,
      subject: `${CONFIGURED}, ${LISTED}`,
      detail: `Repository ${LISTED.toUpperCase()} health warning`,
    },
  ],
};

describe('nameRepoGuids', () => {
  const namer = repoNamerOf({ [CONFIGURED]: 'shop:latest' }, [
    { name: LISTED, repo_name: 'mail:latest' },
    { name: CONFIGURED, repo_name: 'server-name' },
  ]);

  it('names a GUID from the config first, then from the machine listing, without :latest', () => {
    const named = nameRepoGuids(verdict, namer);
    expect(named.findings[0]?.subject).toBe('shop, mail');
    expect(named.findings[0]?.detail).toBe('Repository mail health warning');
  });

  it('says "not in the config" for a GUID nothing names', () => {
    const named = nameRepoGuids(verdict, namer);
    expect(named.issues[0]).toBe(
      `2 repository(ies) last backed up more than twice their schedule interval ago: shop, ${UNKNOWN} (not in the config)`
    );
  });

  it.each([
    ['in the config', CONFIGURED, 'shop'],
    ['that nothing names', UNKNOWN, `${UNKNOWN} (not in the config)`],
  ])(
    'an app %s: the sentence has the name, its path and its command the GUID',
    (_name, guid, said) => {
      const text = (id: string) =>
        `${id} is not started: its disk can be half changed. The disk from before is whole at ${WK_DATASTORE_PATH}/.snapshots/${guid}-resize. To put it back, run on the machine: sudo renet repository resize --undo --name ${guid} --datastore '${WK_DATASTORE_PATH}'`;
      const finding = { code: 'repo.interrupted', severity: 'error' as const };
      const cut = {
        ...verdict,
        issues: [text(guid)],
        findings: [{ ...finding, subject: guid, detail: text(guid) }],
      };
      const named = nameRepoGuids(cut, namer);
      expect(named.issues).toEqual([text(said)]);
      expect(named.findings).toEqual([{ ...finding, subject: said, detail: text(said) }]);
    }
  );

  it('control: with nothing that knows the GUIDs, the real naming leaves each one marked unknown', () => {
    const before = JSON.stringify(verdict);
    const named = nameRepoGuids(verdict, repoNamerOf({}, []));
    expect(named.findings[0]?.subject).toBe(
      `${CONFIGURED} (not in the config), ${LISTED} (not in the config)`
    );
    expect(named.issues[0]).not.toContain('shop');
    // The fold names a copy: the verdict it was given is left as folded.
    expect(JSON.stringify(verdict)).toBe(before);
  });
});
