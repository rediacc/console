/** What a person signs to delete an original: every fact and every field counts, and only the executor can have asked. */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { approvalChallenge } from '../../config-crypto/exec-approval.js';
import {
  checkDeleteAsk,
  DELETE_APPROVAL_TTL_MS,
  type DeleteFacts,
  deleteChallenge,
  deleteFactsHash,
  sealDeleteAsk,
} from '../delete-approval.js';

const FACTS: DeleteFacts = {
  copies: ['shop:a', 'shop:b'],
  copiesPartial: false,
  backup: { snapshotId: 's1', provenAt: '2026-12-25T10:00:00Z' },
  keptDays: 7,
  connection: 'Claude',
  configTeam: null,
};
const NOW = 1_800_000_000_000;
const SECRET = randomBytes(32);

describe('the facts', () => {
  it('each one changes the hash, and a border between two never moves unseen', async () => {
    const tested = { snapshotId: 's1', provenAt: '2026-12-25T10:00:00Z' };
    const others: DeleteFacts[] = [
      { ...FACTS, copies: [] },
      { ...FACTS, copies: ['shop:a'] },
      { ...FACTS, copies: ['shop:b', 'shop:a'] },
      { ...FACTS, copies: ['shop:ashop:b'] },
      { ...FACTS, copiesPartial: true },
      { ...FACTS, backup: null },
      { ...FACTS, backup: { snapshotId: '', provenAt: '' } },
      { ...FACTS, backup: { ...tested, snapshotId: 's2' } },
      { ...FACTS, backup: { ...tested, provenAt: 'x' } },
      { ...FACTS, keptDays: 0 },
      { ...FACTS, connection: 'Claud' },
      { ...FACTS, configTeam: '' },
      { ...FACTS, configTeam: 'organization' },
    ];
    const hashes = await Promise.all([FACTS, ...others].map((facts) => deleteFactsHash(facts)));
    expect(new Set(hashes).size).toBe(others.length + 1);
    expect(await deleteFactsHash(structuredClone(FACTS))).toBe(hashes[0]);
  });
});

describe('the seal of the executor', () => {
  const ask = { digest: 'a'.repeat(64), guid: 'g-1', requestedAt: NOW, factsHash: 'facts' };
  const judged = async (change: Partial<typeof ask> = {}, now = NOW, secret = SECRET) => {
    const seal = await sealDeleteAsk(ask, SECRET);
    const result = await checkDeleteAsk({ ...ask, ...change }, seal, secret, now);
    return result.ok ? 'ok' : result.why;
  };

  it('holds for ten minutes, and not for a time in the future', async () => {
    expect(await judged()).toBe('ok');
    expect(await judged({}, NOW + DELETE_APPROVAL_TTL_MS)).toBe('ok');
    expect(await judged({}, NOW + DELETE_APPROVAL_TTL_MS + 1)).toBe('too-old');
    expect(await judged({}, NOW - 1)).toBe('in-the-future');
  });

  it.each([
    [{ digest: 'b'.repeat(64) }],
    [{ guid: 'g-2' }],
    [{ requestedAt: NOW + 1 }],
    [{ factsHash: 'x' }],
    [{ digest: `${'a'.repeat(64)}g`, guid: '-1' }],
  ])('covers every field: %j', async (change) => {
    expect(await judged(change)).toBe('seal');
  });

  it('is made by the secret of this connection alone', async () => {
    expect(await judged({}, NOW, randomBytes(32))).toBe('seal');
    const seal = await sealDeleteAsk(ask, SECRET);
    for (const broken of ['', '%%', seal.slice(1), `${seal}A`]) {
      expect(await checkDeleteAsk(ask, broken, SECRET, NOW)).toEqual({ ok: false, why: 'seal' });
    }
  });

  it('every field changes the challenge, which is never the one of an ordinary yes', async () => {
    const seal = await sealDeleteAsk(ask, SECRET);
    const nonce = randomBytes(32).toString('base64url');
    const challenges = await Promise.all([
      deleteChallenge(ask, seal, nonce),
      deleteChallenge({ ...ask, guid: 'g-2' }, seal, nonce),
      deleteChallenge({ ...ask, requestedAt: NOW + 1 }, seal, nonce),
      deleteChallenge({ ...ask, factsHash: 'y' }, seal, nonce),
      deleteChallenge(ask, `${seal}x`, nonce),
      deleteChallenge(ask, seal, 'other'),
    ]);
    expect(new Set(challenges).size).toBe(6);
    expect(challenges[0]).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const ordinary = Buffer.from(await approvalChallenge(ask.digest, nonce)).toString('base64url');
    expect(challenges).not.toContain(ordinary);
  });
});
