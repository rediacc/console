import { describe, expect, it } from 'vitest';
import {
  ALL_CLUSTERS,
  apiProbe,
  createArgv,
  cutoverDowntimeSeconds,
  FLOOR_MIB,
  maxGapSeconds,
  memAvailableMiB,
  memoryRefusal,
  phaseNeedMiB,
  teardownTargets,
  windowStamp,
} from '../../../tests/multicluster/support';

/** The pure helpers of the local-only multi-cluster suite (agent/plans/PLAN-multicluster-local-suite.md D2, D3): the memory refusal and the parsers the proofs read. */
describe('multicluster memory refusal (D2)', () => {
  it('reads MemAvailable in MiB and nothing else', () => {
    expect(memAvailableMiB('MemTotal: 999 kB\nMemAvailable:   28311552 kB\n')).toBe(27648);
    expect(memAvailableMiB('MemTotal: 999 kB\n')).toBeUndefined();
  });

  it('sizes phase F as A plus D and phase X as A plus B, plus D when concurrent', () => {
    expect(phaseNeedMiB('F', false)).toBe(16 * 1024);
    expect(phaseNeedMiB('X', false)).toBe(24 * 1024);
    expect(phaseNeedMiB('X', true)).toBe(28 * 1024);
  });

  it('refuses a phase that would leave under the floor and names the figures', () => {
    const tight = phaseNeedMiB('X', false) + FLOOR_MIB - 1;
    const refusal = memoryRefusal('X', tight);
    expect(refusal).toContain(String(tight));
    expect(refusal).toContain('would leave');
  });

  it('admits the same phase with exactly the floor to spare', () => {
    expect(memoryRefusal('X', phaseNeedMiB('X', false) + FLOOR_MIB)).toBe('');
  });

  it('refuses when the host reports no reading (fail closed)', () => {
    expect(memoryRefusal('F', undefined)).toContain('unknown');
  });

  it('judges the concurrent mode against the larger figure', () => {
    const avail = phaseNeedMiB('X', false) + FLOOR_MIB;
    expect(memoryRefusal('X', avail, false)).toBe('');
    expect(memoryRefusal('X', avail, true)).not.toBe('');
  });
});

describe('multicluster proof parsers (D3)', () => {
  it('finds the largest gap between readyz samples', () => {
    expect(maxGapSeconds('10.0\n10.5\n11.0\n14.2\n14.7\n')).toBeCloseTo(3.2, 5);
    expect(maxGapSeconds('10.0\n')).toBe(0);
    expect(maxGapSeconds('junk\n\n')).toBe(0);
  });

  it('a stalled parent reads as a gap over 2 s and a live one does not', () => {
    const live = Array.from({ length: 40 }, (_v, i) => (100 + i * 0.5).toFixed(2)).join('\n');
    expect(maxGapSeconds(live)).toBeLessThanOrEqual(2);
    expect(maxGapSeconds(`${live}\n130.00`)).toBeGreaterThan(2);
  });

  it('counts an outage before the first sample or after the last one up to the window edge (86ea3e64.3)', () => {
    const live = Array.from({ length: 10 }, (_v, i) => (100 + i * 0.5).toFixed(2)).join('\n');
    expect(maxGapSeconds(live, { start: 99.8, end: 104.7 })).toBeLessThanOrEqual(2);
    expect(maxGapSeconds(live, { start: 99.8, end: 110 })).toBeGreaterThan(2);
    expect(maxGapSeconds(live, { start: 95, end: 104.7 })).toBeGreaterThan(2);
    expect(maxGapSeconds('', { start: 100, end: 110 })).toBe(10);
  });

  it('reads the START and END stamps of the readyz window', () => {
    expect(windowStamp('noise\nSTART 1700000000.123\n4242\n', 'START')).toBeCloseTo(
      1700000000.123,
      3
    );
    expect(windowStamp('100.0\nEND 1700000009.5\n', 'END')).toBeCloseTo(1700000009.5, 3);
    expect(windowStamp('100.0\n', 'END')).toBeUndefined();
  });

  it('parses the Cutover downtime line through a wrapped sentence', () => {
    expect(cutoverDowntimeSeconds('migrated (cross-site). Cutover\n   downtime: 12.5s. ok')).toBe(
      12.5
    );
    expect(cutoverDowntimeSeconds('no such line')).toBeUndefined();
  });
});

describe('multicluster credentials and teardown (review 86ea3e64)', () => {
  it('keeps the client key and certificate off the probe command; they ride stdin', () => {
    const cred = { cert: 'Q0VSVERBVEE=', key: 'S0VZREFUQVNFQ1JFVA==' };
    const probe = apiProbe('https://10.0.0.1:6443', cred);
    expect(probe.cmd).not.toContain(cred.key);
    expect(probe.cmd).not.toContain(cred.cert);
    expect(probe.cmd).toContain("'https://10.0.0.1:6443/api'");
    expect(probe.input).toBe(`${cred.cert}\n${cred.key}\n`);
  });

  it('destroys only the declared clusters when status answers', () => {
    const r = teardownTargets(0, [{ name: 'mc-a' }, { name: 'other' }], '');
    expect(r.targets).toEqual(['mc-a']);
    expect(r.warning).toBe('');
  });

  it('falls back to every mc-* name and says why when status fails', () => {
    const failed = teardownTargets(2, undefined, 'connection refused');
    expect(failed.targets).toEqual([...ALL_CLUSTERS]);
    expect(failed.warning).toContain('exited 2');
    expect(failed.warning).toContain('connection refused');
    expect(teardownTargets(0, undefined, '').targets).toEqual([...ALL_CLUSTERS]);
  });
});

describe('multicluster topology argv (D1)', () => {
  const pairs = (argv: string[], flag: string) =>
    argv.flatMap((a, i) => (a === flag ? [argv[i + 1]] : []));

  it('puts the fork destination on site A network at offset 40 and site B on its own', () => {
    const d = createArgv('mc-d');
    const a = createArgv('mc-a');
    const b = createArgv('mc-b');
    expect(pairs(d, '--net-name')).toEqual(pairs(a, '--net-name'));
    expect(pairs(d, '--net-offset')).toEqual(['40']);
    expect(pairs(a, '--net-offset')).toEqual([]);
    expect(pairs(b, '--net-name')).not.toEqual(pairs(a, '--net-name'));
    expect(pairs(b, '--net-base')).not.toEqual(pairs(a, '--net-base'));
  });

  it('gives the fork destination no Ceph pool and each site its own', () => {
    expect(pairs(createArgv('mc-d'), '--pool').some((p) => p.includes(':ceph:'))).toBe(false);
    expect(pairs(createArgv('mc-a'), '--pool').some((p) => p.includes(':ceph:'))).toBe(true);
    expect(pairs(createArgv('mc-b'), '--pool').some((p) => p.includes(':ceph:'))).toBe(true);
  });
});
