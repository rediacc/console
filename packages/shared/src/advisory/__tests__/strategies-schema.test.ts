import { describe, expect, it } from 'vitest';
import {
  advisoryPassesPreferences,
  advisoryPreferencesSchema,
  advisorySourceRecordSchema,
  DEFAULT_ADVISORY_PREFERENCES,
} from '../schema.js';
import {
  eligibleStrategies,
  FIX_STRATEGIES,
  STRATEGY_IDS,
  type StrategyPrecondition,
  strategyById,
} from '../strategies.js';

describe('FIX_STRATEGIES', () => {
  it('carries every strategy id once, S1 the one recommended default', () => {
    expect(FIX_STRATEGIES.map((s) => s.id)).toEqual([...STRATEGY_IDS]);
    expect(FIX_STRATEGIES.filter((s) => s.recommended).map((s) => s.id)).toEqual(['S1']);
  });

  it('states the data-loss level the catalogue table gives', () => {
    const level = (id: (typeof STRATEGY_IDS)[number]) => strategyById(id).dataLoss.level;
    expect(level('S3')).toBe('certain');
    expect(level('S4')).toBe('certain');
    expect(level('S3a')).toBe('none');
    expect(level('S5')).toBe('none');
    expect(level('S3b')).toBe('possible');
    expect(level('S6')).toBe('possible');
    for (const s of FIX_STRATEGIES) {
      expect(s.dataLoss.reason.length, s.id).toBeGreaterThan(10);
      expect(s.rollback.length, s.id).toBeGreaterThan(5);
    }
  });

  it('filters by preconditions, recommended first', () => {
    const holds = new Set<StrategyPrecondition>(['fixed-image-available']);
    const ids = eligibleStrategies(holds).map((s) => s.id);
    expect(ids[0]).toBe('S1');
    expect(ids).not.toContain('S5');
    expect(ids).not.toContain('S6');
    expect(ids).not.toContain('S3b');
    expect(ids).not.toContain('S7');
    expect(ids).toContain('S8');
    const cluster = eligibleStrategies(new Set(['fixed-image-available', 'cluster-repo']));
    expect(cluster.map((s) => s.id)).toContain('S5');
    const noImage = eligibleStrategies(new Set(['no-fixed-image'])).map((s) => s.id);
    expect(noImage).toEqual(['S7', 'S8']);
  });

  it('throws on an unknown id', () => {
    expect(() => strategyById('S9' as never)).toThrow();
  });
});

describe('advisory preferences', () => {
  it('defaults to a high floor and parses', () => {
    expect(DEFAULT_ADVISORY_PREFERENCES.severityFloor).toBe('high');
    expect(advisoryPreferencesSchema.safeParse(DEFAULT_ADVISORY_PREFERENCES).success).toBe(true);
    expect(
      advisoryPreferencesSchema.safeParse({ ...DEFAULT_ADVISORY_PREFERENCES, severityFloor: 'x' })
        .success
    ).toBe(false);
  });

  it('applies the floor, exploited-only and component filters', () => {
    const p = DEFAULT_ADVISORY_PREFERENCES;
    const adv = { severity: 'medium' as const, kev: false, components: ['nginx'] };
    expect(advisoryPassesPreferences(adv, p)).toBe(false);
    expect(advisoryPassesPreferences({ ...adv, severity: 'critical' }, p)).toBe(true);
    expect(
      advisoryPassesPreferences({ ...adv, severity: 'critical' }, { ...p, exploitedOnly: true })
    ).toBe(false);
    const excl = { ...p, components: { include: [], exclude: ['nginx'] } };
    expect(advisoryPassesPreferences({ ...adv, severity: 'critical' }, excl)).toBe(false);
    const incl = { ...p, components: { include: ['redis'], exclude: [] } };
    expect(advisoryPassesPreferences({ ...adv, severity: 'critical' }, incl)).toBe(false);
  });
});

describe('advisory source record', () => {
  it('parses a KEV record and an OSV record', () => {
    expect(
      advisorySourceRecordSchema.safeParse({
        source: 'kev',
        sourceId: 'CVE-2024-6387',
        aliases: [],
        modified: '2026-11-30T00:00:00Z',
        summary: 'OpenSSH signal handler race',
        severity: null,
        kevDateAdded: '2026-11-30',
        affected: [],
      }).success
    ).toBe(true);
    expect(
      advisorySourceRecordSchema.safeParse({
        source: 'osv',
        sourceId: 'DEBIAN-CVE-2024-6387',
        aliases: ['CVE-2024-6387'],
        modified: '2026-11-30T00:00:00.000Z',
        summary: '',
        severity: 'critical',
        kevDateAdded: null,
        affected: [
          {
            package: { ecosystem: 'Debian:12', name: 'openssh' },
            ranges: [
              { type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1:9.2p1-2+deb12u3' }] },
            ],
          },
        ],
      }).success
    ).toBe(true);
  });
});

describe('strategy verbs', () => {
  it('lists each verb of a strategy once (review 3b02c517.3)', () => {
    for (const s of FIX_STRATEGIES) expect(new Set(s.verbs).size, s.id).toBe(s.verbs.length);
  });
});
