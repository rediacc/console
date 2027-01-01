import { describe, expect, it } from 'vitest';
import * as registry from '../security-levels.js';
import {
  getSecuritySetting,
  planLevel,
  type SecuritySetting,
  tightenOnly,
} from '../security-levels.js';
import { SecurityLevelError, stricterOrEqual } from '../setting-strictness.js';

/** The registered takeover entry, or a failure naming the key: never an empty stand-in. */
function takeover(): SecuritySetting {
  const s = getSecuritySetting('repository.takeover');
  if (!s) throw new Error('repository.takeover is not registered');
  return s;
}

describe('repository.takeover (PLAN-free-tier-org-binding FB9, ruling R15)', () => {
  it('is registered as an org-scoped preset entry on org_security_settings', () => {
    const s = takeover();
    expect(s.scope).toBe('org');
    expect(s.class).toBe('repository');
    expect(s.apply).toEqual({ mode: 'preset' });
    expect(s.storage).toEqual({
      table: 'org_security_settings',
      columns: ['repository_takeover'],
    });
    expect(s.tightenBy).toBe('none');
  });

  it('orders the paths strongest first: approval only, then a 30-day window, then a 7-day window', () => {
    expect(registry.REPOSITORY_TAKEOVER_POLICIES).toEqual([
      'approval-only',
      'possession-30d',
      'possession-7d',
    ]);
    expect(takeover().direction).toEqual({ order: registry.REPOSITORY_TAKEOVER_POLICIES });
  });

  it('holds the R15 value at each preset', () => {
    expect(takeover().levels).toEqual({
      standard: 'possession-7d',
      hardened: 'possession-30d',
      strict: 'approval-only',
    });
  });

  it('reads Strict toward Standard as loosening and the reverse as tightening', () => {
    const { direction } = takeover();
    expect(stricterOrEqual(direction, 'approval-only', 'possession-30d')).toBe(true);
    expect(stricterOrEqual(direction, 'possession-30d', 'possession-7d')).toBe(true);
    expect(stricterOrEqual(direction, 'possession-7d', 'possession-30d')).toBe(false);
    expect(stricterOrEqual(direction, 'possession-30d', 'approval-only')).toBe(false);

    const toStandard = planLevel({ 'repository.takeover': 'approval-only' }, 'standard');
    expect(toStandard.changes).toEqual([
      {
        key: 'repository.takeover',
        from: 'approval-only',
        to: 'possession-7d',
        direction: 'loosen',
      },
    ]);
    const toStrict = planLevel({ 'repository.takeover': 'possession-7d' }, 'strict');
    expect(toStrict.changes[0]?.direction).toBe('tighten');
    expect(planLevel({ 'repository.takeover': 'possession-30d' }, 'hardened').changes).toEqual([]);
  });

  it('refuses a looser request under a stricter floor', () => {
    expect(tightenOnly(takeover(), 'possession-30d', 'possession-7d')).toEqual({
      ok: false,
      code: 'FLOOR_LOOSER',
      key: 'repository.takeover',
      floor: 'possession-30d',
      requested: 'possession-7d',
    });
    expect(tightenOnly(takeover(), 'possession-30d', 'approval-only')).toEqual({
      ok: true,
      value: 'approval-only',
    });
  });

  it('refuses a value outside the order', () => {
    expect(() => stricterOrEqual(takeover().direction, 'possession-1d', 'possession-7d')).toThrow(
      SecurityLevelError
    );
  });
});

describe('resolveRepositoryTakeover', () => {
  it('resolves each preset value to its path and window', () => {
    expect(registry.resolveRepositoryTakeover({ 'repository.takeover': 'possession-7d' })).toEqual({
      policy: 'possession-7d',
      path: 'possession',
      windowDays: 7,
    });
    expect(registry.resolveRepositoryTakeover({ 'repository.takeover': 'possession-30d' })).toEqual(
      { policy: 'possession-30d', path: 'possession', windowDays: 30 }
    );
    expect(registry.resolveRepositoryTakeover({ 'repository.takeover': 'approval-only' })).toEqual({
      policy: 'approval-only',
      path: 'approval',
      windowDays: null,
    });
  });

  it('reads an org that never touched the knob as Standard', () => {
    expect(registry.resolveRepositoryTakeover({})).toEqual({
      policy: 'possession-7d',
      path: 'possession',
      windowDays: 7,
    });
    expect(registry.resolveRepositoryTakeover({ 'repository.takeover': null })).toEqual({
      policy: 'possession-7d',
      path: 'possession',
      windowDays: 7,
    });
  });

  it('refuses a stored value outside the order with INVALID_VALUE', () => {
    let caught: unknown;
    try {
      registry.resolveRepositoryTakeover({ 'repository.takeover': 'anyone' });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SecurityLevelError);
    expect((caught as SecurityLevelError).code).toBe('INVALID_VALUE');
  });

  it('agrees with the registry: each level resolves the value the preset writes', () => {
    const levels = takeover().levels;
    if (!levels) throw new Error('repository.takeover has no levels');
    expect(registry.resolveRepositoryTakeover({ 'repository.takeover': levels.strict }).path).toBe(
      'approval'
    );
    expect(
      registry.resolveRepositoryTakeover({ 'repository.takeover': levels.hardened }).windowDays
    ).toBe(30);
    expect(
      registry.resolveRepositoryTakeover({ 'repository.takeover': levels.standard }).windowDays
    ).toBe(7);
  });
});
