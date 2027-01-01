/**
 * `machine health` reports a copy that a transfer put aside, and transfers this machine refuses, with exit code 1 until
 * a person has decided: neither ends by itself, and nothing else says that a standby is not refreshed any more.
 */

import { isKnownFindingCode, operatorCommand } from '@rediacc/shared/services/machine/findings';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));

const ai = vi.hoisted(() => ({ isAsking: false }));
vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isAgentEnvironment: () => ai.isAsking,
}));

import { applyTransfers, nameRepoGuids, transfersOf } from '../health-folds.js';

const GUID = '11111111-1111-4111-8111-111111111111';
const healthy = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};
const copy = {
  name: GUID,
  written: '2026-12-24T22:10:00Z',
  allocated: 41 * 1024 ** 3,
  at: '2026-12-25T02:00:00Z',
  from: 'm1',
  datastore: '/mnt/pg',
};
const refusal = {
  name: GUID,
  since: '2026-12-20T02:00:00Z',
  last: '2026-12-25T02:00:00Z',
  why: 'used',
  from: 'm1',
  datastore: '/mnt/pg',
};

const judge = (transfers: unknown, before = healthy) =>
  nameRepoGuids(applyTransfers(before, transfersOf({ transfers }), 'm2'), () => 'shop');

describe('machine health', () => {
  it('warns of a copy put aside, by the name of its repository', () => {
    const health = judge({ put_aside: [copy], push_refused: [] });
    expect([health.exitCode, health.healthy, health.message]).toEqual([
      1,
      false,
      'System has warnings',
    ]);
    expect(health.issues).toEqual([
      'Repository shop: a copy is put aside (41.0 GB, last written 2026-12-24T22:10:00Z, put aside 2026-12-25T02:00:00Z ' +
        'when m1 sent another one), and it may be the newer one. A person decides. On the machine: sudo renet repository ' +
        'put-aside --list --datastore /mnt/pg',
    ]);
    expect(health.findings).toMatchObject([
      { code: 'transfer.copy.put-aside', severity: 'warning', subject: 'shop' },
    ]);
  });

  it.each([
    [
      'used',
      /have been refused since 2026-12-20T02:00:00Z, the last one 2026-12-25T02:00:00Z, because its copy here was used\. The copy here is not refreshed/,
    ],
    [
      'slot',
      /because nothing proves that its copy here is older, and one copy is put aside already/,
    ],
  ])('warns of refused transfers: %s', (why, sentence) => {
    const health = judge({ put_aside: [], push_refused: [{ ...refusal, why }] });
    expect(health.exitCode).toBe(1);
    expect(health.issues).toEqual([expect.stringMatching(sentence)]);
    expect(health.issues[0]).toContain('transfers from m1');
  });

  it('names one that a person put aside, and one without a sender', () => {
    const byHand = { name: GUID, written: copy.written, allocated: copy.allocated };
    const health = judge({ put_aside: [byHand], push_refused: [{ ...refusal, from: undefined }] });
    expect(health.issues.join()).not.toMatch(/undefined|Invalid/);
    expect(health.issues).toHaveLength(2);
  });

  it('gives the command for a person, and every code is in the table', () => {
    const { findings } = judge({ put_aside: [copy], push_refused: [refusal] });
    for (const finding of findings) {
      expect(isKnownFindingCode(finding.code)).toBe(true);
      expect(finding.fix?.class).toBe('operator-only');
      expect(operatorCommand(finding, 'm2')).toBe(
        "rdc term connect m2 -c 'sudo renet repository put-aside --list --datastore /mnt/pg'"
      );
    }
  });

  it.each([
    ['renet could not read them', { put_aside: [], push_refused: [], error: 'EACCES' }, /EACCES/],
    ['the lists are missing', {}, /no list/],
    ['one list is null', { put_aside: [], push_refused: null }, /no list/],
    ['the other one is', { put_aside: null, push_refused: [] }, /no list/],
  ])('never takes it for "nothing" that %s', (_what, transfers, why) => {
    const health = judge(transfers);
    expect(health.exitCode).toBe(1);
    expect(health.findings).toMatchObject([
      { code: 'transfer.unreadable', detail: expect.stringMatching(why) },
    ]);
  });

  it('tells what it could read, and that it is not all', () => {
    const health = judge({ put_aside: [copy], push_refused: [], error: 'EACCES' });
    expect(health.findings.map((f) => f.code)).toEqual([
      'transfer.copy.put-aside',
      'transfer.unreadable',
    ]);
  });

  it('names a whole copy that a push has left as a notice, one line for each, with both ways', () => {
    const sent = {
      ...{ name: GUID, datastore: '/mnt/pg' },
      ...{ since: '2026-12-27T02:00:00Z', allocated: 41 * 1024 ** 3 },
    };
    const health = judge({ put_aside: [], push_refused: [], sent_whole: [sent, sent] });
    expect([health.exitCode, health.healthy, health.message]).toEqual([0, true, healthy.message]);
    expect(health.issues).toHaveLength(2);
    expect(health.issues[0]).toBe(
      'Repository shop: a push has sent a whole copy of it (41.0 GB) that could not be put in its place, and it has been waiting since ' +
        '2026-12-27T02:00:00Z. The next push of the repository to this machine takes its place. To delete it: rdc machine ' +
        'prune m2, which shows a list of everything that goes, other leftovers too, and asks first'
    );
    expect(health.findings[0]).toMatchObject({
      ...{ code: 'transfer.copy.sent-whole', severity: 'info', subject: 'shop' },
    });
    expect(isKnownFindingCode(health.findings[0].code)).toBe(true);
    const busy = judge({
      ...{ put_aside: [], push_refused: [] },
      sent_whole: [{ ...sent, in_use: true }],
    });
    expect(busy.exitCode).toBe(0);
    expect(busy.issues[0]).toMatch(/could not be looked at now$/);
    expect(busy.issues[0]).not.toContain('machine prune');
    const more = judge({ put_aside: [], push_refused: [], sent_whole: [sent], error: 'EACCES' });
    expect(more.findings.map((f) => f.code)).toEqual([
      'transfer.copy.sent-whole',
      'transfer.unreadable',
    ]);
  });

  it('tells an AI of a whole copy without the command that deletes it', () => {
    const sent = { name: GUID, datastore: '/mnt/pg', since: '2026-12-27T02:00:00Z', allocated: 1 };
    ai.isAsking = true;
    const [said] = judge({ put_aside: [], push_refused: [], sent_whole: [sent] }).issues;
    ai.isAsking = false;
    expect(said).toMatch(/takes its place\.$/);
    expect(said).not.toContain('prune');
  });

  it('says that an older renet cannot tell, without raising the exit code', () => {
    const health = applyTransfers(healthy, transfersOf({}), 'm2');
    expect([health.exitCode, health.healthy]).toEqual([0, true]);
    expect(health.findings).toMatchObject([{ code: 'transfer.unsupported', severity: 'info' }]);
  });

  it('control: nothing aside changes nothing, and a worse verdict stays', () => {
    expect(judge({ put_aside: [], push_refused: [] })).toEqual(healthy);
    const worse = { ...healthy, healthy: false, exitCode: 2, message: 'System has errors' };
    const health = judge({ put_aside: [copy], push_refused: [] }, worse);
    expect([health.exitCode, health.message]).toEqual([2, 'System has errors']);
  });
});
