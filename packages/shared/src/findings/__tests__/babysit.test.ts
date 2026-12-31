import { describe, expect, it } from 'vitest';
import { importNonExtractableCek } from '../../config-crypto/cek-companions.js';
import {
  collectBabysitFindings,
  dedupeFindings,
  deriveSubjectKey,
  findingsFromAdvisoryScan,
  findingsFromBackupStreams,
  findingsFromContainers,
  findingsFromHealth,
  firstMessageText,
  subjectHash,
  toBabysitReport,
} from '../index.js';

const CEK = new Uint8Array(32).fill(7);

describe('babysitter producers and subject HMAC', () => {
  it('hashes one subject the same within an org and differently across orgs', async () => {
    const a = await deriveSubjectKey(CEK, 'org-a');
    const b = await deriveSubjectKey(CEK, 'org-b');
    const f = { subject: 'm1: shop/web', target: { container: 'web' } };
    const ha = await subjectHash(a, f);
    expect(ha).toMatch(/^[0-9a-f]{64}$/);
    expect(await subjectHash(await deriveSubjectKey(CEK, 'org-a'), f)).toBe(ha);
    expect(await subjectHash(b, f)).not.toBe(ha);
    expect(await subjectHash(a, { ...f, subject: 'm1: shop/db' })).not.toBe(ha);
  });

  it('maps machine health findings by their code, dropping unknown codes', () => {
    const out = findingsFromHealth(
      {
        findings: [
          { code: 'container.restart-loop', severity: 'error', subject: 'shop/web', detail: 'x' },
          { code: 'backup.stale', severity: 'warning', subject: 'shop', detail: '' },
          { code: 'not.a.code', severity: 'error', subject: 's', detail: '' },
        ],
      },
      'm1'
    );
    expect(out.map((f) => [f.source, f.code, f.subject])).toEqual([
      ['health', 'container.restart-loop', 'm1: shop/web'],
      ['health', 'backup.stale', 'm1: shop'],
    ]);
    expect(out[0]?.fix?.class).toBe('auto-safe');
    // A result with no findings list is not a clean machine (review f83754e5.1).
    expect(() => findingsFromHealth('garbage', 'm1')).toThrow(/without a findings list/);
    expect(() => findingsFromHealth({ status: 'ok' }, 'm1')).toThrow(/without a findings list/);
    expect(findingsFromHealth({ findings: [] }, 'm1')).toEqual([]);
  });

  it('counts health unchecked when machine health answers an unexpected shape', async () => {
    const out = await collectBabysitFindings({
      machines: async () => ['m1'],
      health: async () => 'garbage',
      containers: async () => ({ containers: [] }),
    } as unknown as Parameters<typeof collectBabysitFindings>[0]);
    expect(out.failures).toEqual([expect.objectContaining({ source: 'health', machine: 'm1' })]);
    // Failed means unread: health is not among the sources that resolve open findings (review 1011e1cc.1).
    expect(out.sources).not.toContain('health');
    expect(out.sources).toContain('forensics');
  });

  it('counts forensics unchecked when a container listing cannot be read (review f83754e5.2, .3)', async () => {
    for (const listing of [
      {},
      'garbage',
      { containers: ['web'] },
      { containers: [{ name: 'web', state: 'exited', status: 'Exited' }] },
    ]) {
      expect(() => findingsFromContainers(listing, 'm1')).toThrow(/machine status for m1/);
      const out = await collectBabysitFindings({
        machines: async () => ['m1'],
        health: async () => ({ findings: [] }),
        containers: async () => listing,
      } as unknown as Parameters<typeof collectBabysitFindings>[0]);
      expect(out.failures).toEqual([
        expect.objectContaining({ source: 'forensics', machine: 'm1' }),
      ]);
      expect(out.sources).toEqual(['health']);
    }
    // Control: a readable, empty listing counts forensics as checked.
    const clean = await collectBabysitFindings({
      machines: async () => ['m1'],
      health: async () => ({ findings: [] }),
      containers: async () => ({ containers: [] }),
    } as unknown as Parameters<typeof collectBabysitFindings>[0]);
    expect(clean.sources).toEqual(['health', 'forensics']);
    expect(clean.failures).toEqual([]);
  });

  it('derives a pinned subject hash, the same from raw CEK bytes and from the session key (review 0ea2ded1.2)', async () => {
    const f = { subject: 'm1: shop/web', target: { container: 'web' } };
    const fromBytes = await subjectHash(await deriveSubjectKey(CEK, 'org-a'), f);
    expect(fromBytes).toBe('48d980d5aefe5503c6ad1f9ec8f370529e28a4d5e7d49d6862512a73806900b8');
    const sessionKey = await importNonExtractableCek(CEK.slice());
    expect(sessionKey.extractable).toBe(false);
    expect(await subjectHash(await deriveSubjectKey(sessionKey, 'org-a'), f)).toBe(fromBytes);
  });

  it('reads exited and OOM-killed containers from a listing', () => {
    const out = findingsFromContainers(
      {
        containers: [
          {
            name: 'web',
            repository: 'shop',
            state: 'exited',
            status: 'Exited (137) 2 minutes ago',
          },
          { name: 'job', repository: 'shop', state: 'exited', status: 'Exited (0) 1 hour ago' },
          { name: 'db', repository: 'shop', state: 'running', status: 'Up 3 days' },
          { name: 'cache', state: 'exited', status: 'Exited (137)', oom_killed: true },
        ],
      },
      'm1'
    );
    expect(out.map((f) => [f.code, f.subject])).toEqual([
      ['container.exited', 'm1: shop/web'],
      ['container.oom-killed', 'm1: cache'],
    ]);
    expect(out[0]?.detail).toContain('exit code 137');
  });

  it('leaves a container that was put aside down: it is no finding, so nothing starts it', () => {
    const row = { repository: 'shop', state: 'exited', status: 'Exited (255) 19 minutes ago' };
    const codes = (name: string, more: object = {}) =>
      findingsFromContainers({ containers: [{ ...row, name, ...more }] }, 'm1').map((f) => f.code);
    expect(codes('job-aside-20261201')).toEqual([]);
    expect(codes('job-aside-20261201-2', { oom_killed: true })).toEqual([]);
    // Control: a container of the app itself that only looks alike.
    expect(codes('job-aside')).toEqual(['container.exited']);
  });

  it('tells an ended container once: from its own listing where that has it, else from machine health', async () => {
    const ended = (container: string) => ({
      code: 'container.ended',
      severity: 'warning',
      subject: `shop/${container}`,
      detail: 'Exited (1)',
      target: { container, repository: 'g1' },
    });
    const number = { ...ended('x'), subject: 'm1', target: undefined };
    const row = { repository: 'shop', repository_guid: 'g1', state: 'exited' };
    const read = async (containers: () => Promise<unknown>) => {
      const out = await collectBabysitFindings({
        machines: async () => ['m1'],
        health: async () => ({ findings: [ended('web'), ended('gone'), ended('back'), number] }),
        containers,
      } as unknown as Parameters<typeof collectBabysitFindings>[0]);
      return out.findings.map((f) => [f.source, f.code, f.subject]);
    };
    const listed = await read(async () => ({
      containers: [
        { ...row, name: 'web', status: 'Exited (1) 1 minute ago' },
        { ...row, name: 'back', state: 'running', status: 'Up 1 second' },
      ],
    }));
    expect(listed).toEqual([
      ['health', 'container.ended', 'm1: shop/gone'],
      ['health', 'container.ended', 'm1: shop/back'],
      ['forensics', 'container.exited', 'm1: shop/web'],
    ]);
    // Control: a listing that cannot be read takes nothing away.
    const unread = await read(() => Promise.reject(new Error('unreachable')));
    expect(unread).toHaveLength(4);
    expect(unread.every(([source]) => source === 'health')).toBe(true);
  });

  it('reads failed and missed backup streams', () => {
    const now = new Date('2026-12-01T12:00:00Z');
    const out = findingsFromBackupStreams(
      [
        {
          streamId: 's1',
          label: 'shop',
          lastRunStatus: 'failed',
          lastRunReasonCode: 'quota-exceeded',
        },
        { streamId: 's2', lastRunStatus: 'ok', nextExpectedAt: '2026-12-01T10:00:00Z' },
        { streamId: 's3', lastRunStatus: 'ok', nextExpectedAt: '2026-12-01T13:00:00Z' },
      ],
      now
    );
    expect(out.map((f) => [f.code, f.subject])).toEqual([
      ['backup.failed', 'shop (s1)'],
      ['backup.missed', 's2'],
    ]);
  });

  it('keeps the most severe of duplicates, and reports codes and a hash only', async () => {
    const health = findingsFromHealth(
      {
        findings: [
          { code: 'container.unhealthy', severity: 'warning', subject: 'a', detail: '' },
          { code: 'container.unhealthy', severity: 'critical', subject: 'a', detail: '' },
        ],
      },
      'm'
    );
    const [kept] = dedupeFindings(health);
    expect(kept?.severity).toBe('critical');
    if (!kept) throw new Error('none kept');
    const report = await toBabysitReport(await deriveSubjectKey(CEK, 'o'), kept);
    expect(Object.keys(report).sort((a, b) => a.localeCompare(b))).toEqual([
      'code',
      'severity',
      'source',
      'subjectHash',
    ]);
  });

  it('builds a deterministic first message naming the subject and the fix class', () => {
    const [f] = findingsFromContainers(
      { containers: [{ name: 'web', repository: 'shop', state: 'exited', status: 'Exited (1)' }] },
      'm1'
    );
    if (!f) throw new Error('no finding');
    const text = firstMessageText(f);
    expect(text).toBe(firstMessageText(f));
    expect(text).toContain('m1: shop/web');
    expect(text).toContain('auto-safe');
  });
});

describe('babysitter advisory producer (DT9)', () => {
  const scan = {
    verdicts: [
      {
        repo: 'shop',
        container: 'web',
        advisoryId: 'CVE-1',
        component: 'nginx',
        verdict: 'exposed',
      },
      {
        repo: 'shop',
        container: 'db',
        advisoryId: 'CVE-1',
        component: 'postgres',
        verdict: 'vulnerable-unreachable',
      },
      {
        repo: 'shop',
        container: 'cache',
        advisoryId: 'CVE-2',
        component: 'redis',
        verdict: 'unknown',
      },
      {
        repo: 'shop',
        container: 'app',
        advisoryId: 'CVE-2',
        component: 'node',
        verdict: 'unaffected',
      },
    ],
  };

  it('emits advisory.* codes from scan verdicts and nothing for unaffected', () => {
    const out = findingsFromAdvisoryScan(scan, 'm1');
    expect(out.map((f) => [f.source, f.code, f.severity, f.subject])).toEqual([
      ['advisory', 'advisory.exposed', 'error', 'm1: shop/web: CVE-1'],
      ['advisory', 'advisory.vulnerable-unreachable', 'warning', 'm1: shop/db: CVE-1'],
      ['advisory', 'advisory.unknown', 'warning', 'm1: shop/cache: CVE-2'],
    ]);
    expect(out.every((f) => f.fix === undefined)).toBe(true);
    expect(() => findingsFromAdvisoryScan('garbage', 'm1')).toThrow(/without a verdicts list/);
    expect(() =>
      findingsFromAdvisoryScan(
        { verdicts: [{ repo: 'a', container: 'b', verdict: 'bogus' }] },
        'm1'
      )
    ).toThrow(/verdict/);
  });

  it('collects the advisory source only when the producer is wired, and not when a read fails', async () => {
    const base = {
      machines: async () => ['m1'],
      health: async () => ({ findings: [] }),
      containers: async () => ({ containers: [] }),
    };
    const none = await collectBabysitFindings(base);
    expect(none.sources).not.toContain('advisory');

    const ok = await collectBabysitFindings({ ...base, advisoryScan: async () => scan });
    expect(ok.sources).toContain('advisory');
    expect(ok.findings.filter((f) => f.source === 'advisory')).toHaveLength(3);

    const bad = await collectBabysitFindings({
      ...base,
      advisoryScan: () => Promise.reject(new Error('scan unavailable')),
    });
    expect(bad.sources).not.toContain('advisory');
    expect(bad.failures).toEqual([
      { source: 'advisory', machine: 'm1', error: 'scan unavailable' },
    ]);
  });
});
