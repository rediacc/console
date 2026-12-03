import { describe, expect, it } from 'vitest';
import {
  createArgv,
  cutoverDowntimeSeconds,
  FLOOR_MIB,
  maxGapSeconds,
  memAvailableMiB,
  memoryRefusal,
  phaseNeedMiB,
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

  it('parses the Cutover downtime line through a wrapped sentence', () => {
    expect(cutoverDowntimeSeconds('migrated (cross-site). Cutover\n   downtime: 12.5s. ok')).toBe(
      12.5
    );
    expect(cutoverDowntimeSeconds('no such line')).toBeUndefined();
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
