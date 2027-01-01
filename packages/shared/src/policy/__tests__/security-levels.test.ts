import { describe, expect, it } from 'vitest';
import { STEP_UP_METHODS } from '../../auth/step-up.js';
import { AI_DISABLEABLE_MODES } from '../schema.js';
import { ISO27001_CONTROLS, SOC2_CONTROLS } from '../security-controls.js';
import {
  computePosture,
  getSecuritySetting,
  planLevel,
  SECURITY_LEVELS,
  SECURITY_SETTINGS,
  type SecuritySetting,
  type SecuritySettingKey,
  tightenOnly,
} from '../security-levels.js';
import {
  SecurityLevelError,
  type SettingDirection,
  stricterOrEqual,
} from '../setting-strictness.js';

/** The registry at its declared element type, so `levels` reads on every entry (a ceremony has none). */
const SETTINGS: readonly SecuritySetting[] = SECURITY_SETTINGS;

/** Every preset entry at its Standard value: an org on today's defaults. */
const standardValues = (): Partial<Record<SecuritySettingKey, unknown>> =>
  Object.fromEntries(
    SETTINGS.filter((s) => s.apply.mode === 'preset').map((s) => [s.key, s.levels?.standard])
  );

const levelValues = (level: 'standard' | 'hardened' | 'strict') =>
  Object.fromEntries(
    SETTINGS.filter((s) => s.apply.mode === 'preset').map((s) => [s.key, s.levels?.[level]])
  ) as Partial<Record<SecuritySettingKey, unknown>>;

describe('stricterOrEqual, per direction', () => {
  const cases: Array<{ direction: SettingDirection; strict: unknown; loose: unknown }> = [
    { direction: 'lower-stricter', strict: 15, loose: 240 },
    { direction: 'lower-stricter', strict: 60, loose: null }, // null is off, the loosest
    { direction: 'lower-stricter', strict: 0, loose: 8 }, // 0 is off, the strictest
    { direction: 'higher-stricter', strict: 12, loose: 8 },
    { direction: 'true-stricter', strict: true, loose: false },
    { direction: 'superset-stricter', strict: ['auto', 'skip'], loose: ['skip'] },
    { direction: { order: STEP_UP_METHODS }, strict: 'passkey', loose: 'password' },
    {
      direction: 'off-or-lower-cap',
      strict: { enabled: true, maxMinutes: 60 },
      loose: { enabled: true, maxMinutes: 480 },
    },
    {
      direction: 'off-or-lower-cap',
      strict: { enabled: false, maxMinutes: null },
      loose: { enabled: true, maxMinutes: 15 },
    },
  ];

  for (const { direction, strict, loose } of cases) {
    const name = typeof direction === 'string' ? direction : 'order';
    it(`${name}: ${JSON.stringify(strict)} is at least as strict as ${JSON.stringify(loose)}, not the reverse`, () => {
      expect(stricterOrEqual(direction, strict, loose)).toBe(true);
      expect(stricterOrEqual(direction, loose, strict)).toBe(false);
      expect(stricterOrEqual(direction, strict, strict)).toBe(true);
    });
  }

  it('a superset is order-insensitive and an equal set is equal', () => {
    expect(stricterOrEqual('superset-stricter', ['skip', 'auto'], ['auto', 'skip'])).toBe(true);
    expect(stricterOrEqual('superset-stricter', [], [])).toBe(true);
  });

  it('refuses a value of the wrong shape rather than guessing', () => {
    expect(() => stricterOrEqual('lower-stricter', '15', 240)).toThrow(SecurityLevelError);
    expect(() => stricterOrEqual({ order: STEP_UP_METHODS }, 'sms', 'password')).toThrow(
      SecurityLevelError
    );
    expect(() => stricterOrEqual('true-stricter', 1, false)).toThrow(SecurityLevelError);
  });
});

describe('tightenOnly', () => {
  const pick = (key: SecuritySettingKey) => {
    const s = getSecuritySetting(key);
    if (!s) throw new Error(`no entry ${key}`);
    return s;
  };

  const rows: Array<{
    key: SecuritySettingKey;
    floor: unknown;
    tighter: unknown;
    looser: unknown;
  }> = [
    { key: 'config.maxIdleLockMinutes', floor: 60, tighter: 15, looser: 120 },
    { key: 'config.reinviteAfterKeyChange', floor: true, tighter: true, looser: false },
    { key: 'config.stepupMinimum', floor: 'totp', tighter: 'passkey', looser: 'email' },
    { key: 'console.aiModesDisabled', floor: ['skip'], tighter: ['auto', 'skip'], looser: [] },
    {
      key: 'config.dangerousAllow',
      floor: { enabled: true, maxMinutes: 60 },
      tighter: { enabled: false, maxMinutes: null },
      looser: { enabled: true, maxMinutes: 120 },
    },
    { key: 'config.sshPassHorizonDays', floor: 3, tighter: 1, looser: 7 },
  ];

  for (const { key, floor, tighter, looser } of rows) {
    it(`${key}: keeps a tighter request and refuses a looser one with FLOOR_LOOSER`, () => {
      expect(tightenOnly(pick(key), floor, tighter)).toEqual({ ok: true, value: tighter });
      expect(tightenOnly(pick(key), floor, floor)).toEqual({ ok: true, value: floor });
      expect(tightenOnly(pick(key), floor, looser)).toEqual({
        ok: false,
        code: 'FLOOR_LOOSER',
        key,
        floor,
        requested: looser,
      });
    });
  }
});

describe('computePosture', () => {
  it("today's defaults compute standard, with no level applied yet", () => {
    expect(computePosture(standardValues(), null)).toEqual({
      label: 'standard',
      meets: 'standard',
    });
    expect(computePosture(standardValues(), 'standard')).toEqual({
      label: 'standard',
      meets: 'standard',
    });
  });

  it('each level applied exactly computes itself', () => {
    for (const level of SECURITY_LEVELS) {
      expect(computePosture(levelValues(level), level)).toEqual({ label: level, meets: level });
    }
  });

  it('a single loosening below an applied Hardened computes custom with meets standard', () => {
    const values = { ...levelValues('hardened'), 'config.maxIdleLockMinutes': 120 };
    expect(computePosture(values, 'hardened')).toEqual({ label: 'custom', meets: 'standard' });
  });

  it('tightening past Hardened keeps hardened', () => {
    const values = { ...levelValues('hardened'), 'config.maxIdleLockMinutes': 15 };
    expect(computePosture(values, 'hardened')).toEqual({ label: 'hardened', meets: 'hardened' });
  });

  it('every value at Strict while Hardened was applied keeps the hardened label and meets strict', () => {
    expect(computePosture(levelValues('strict'), 'hardened')).toEqual({
      label: 'hardened',
      meets: 'strict',
    });
  });

  it('judges only the applicable entries: a store-less org omits the store settings', () => {
    const storeless = {
      'config.stepupMinimum': 'passkey',
      'console.aiModesDisabled': ['auto', 'skip'],
    } as Partial<Record<SecuritySettingKey, unknown>>;
    expect(computePosture(storeless, 'strict')).toEqual({ label: 'strict', meets: 'strict' });
  });

  it('an applied custom stays custom', () => {
    expect(computePosture(levelValues('strict'), 'custom')).toEqual({
      label: 'custom',
      meets: 'strict',
    });
  });

  it('refuses an unknown level and an unknown setting key', () => {
    expect(() => computePosture(standardValues(), 'paranoid' as never)).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_LEVEL' })
    );
    expect(() =>
      computePosture(
        { 'config.noSuchKnob': 1 } as Partial<Record<SecuritySettingKey, unknown>>,
        null
      )
    ).toThrow(expect.objectContaining({ code: 'UNKNOWN_SETTING' }));
  });
});

describe('planLevel', () => {
  it('moving Standard to Hardened tightens every preset entry and nothing else', () => {
    const plan = planLevel(standardValues(), 'hardened');
    expect(plan.target).toBe('hardened');
    const presetKeys = SECURITY_SETTINGS.filter((s) => s.apply.mode === 'preset').map((s) => s.key);
    // config.reinviteAfterKeyChange is false at both Standard and Hardened, so it does not move.
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(plan.changes.map((c) => c.key).sort(byName)).toEqual(
      presetKeys.filter((k) => k !== 'config.reinviteAfterKeyChange').sort(byName)
    );
    expect(plan.changes.every((c) => c.direction === 'tighten')).toBe(true);
  });

  it('a plan applied reads back as the target level', () => {
    const plan = planLevel(standardValues(), 'strict');
    const after = { ...standardValues() };
    for (const c of plan.changes) after[c.key] = c.to;
    expect(computePosture(after, 'strict')).toEqual({ label: 'strict', meets: 'strict' });
  });

  it('moving Strict down to Standard marks every change a loosening', () => {
    const plan = planLevel(levelValues('strict'), 'standard');
    expect(plan.changes.length).toBeGreaterThan(0);
    expect(plan.changes.every((c) => c.direction === 'loosen')).toBe(true);
  });

  it('never plans a ceremony or an entry the org does not have', () => {
    const plan = planLevel({ 'config.stepupMinimum': 'password' }, 'strict');
    expect(plan.changes).toEqual([
      { key: 'config.stepupMinimum', from: 'password', to: 'passkey', direction: 'tighten' },
    ]);
  });

  it('refuses an unknown target, custom included', () => {
    expect(() => planLevel(standardValues(), 'custom' as never)).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_LEVEL' })
    );
    expect(() => planLevel(standardValues(), 'max' as never)).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_LEVEL' })
    );
  });
});

describe('the registry entries', () => {
  it('keys are unique', () => {
    const keys = SECURITY_SETTINGS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every preset entry is monotonic: Hardened at least Standard, Strict at least Hardened', () => {
    for (const s of SETTINGS.filter((e) => e.apply.mode === 'preset')) {
      if (!s.levels) throw new Error(`${s.key} has no levels`);
      expect(stricterOrEqual(s.direction, s.levels.hardened, s.levels.standard), s.key).toBe(true);
      expect(stricterOrEqual(s.direction, s.levels.strict, s.levels.hardened), s.key).toBe(true);
    }
  });

  it('no ceremony or excluded entry carries levels', () => {
    for (const s of SETTINGS) {
      if (s.apply.mode === 'ceremony' || s.apply.mode === 'excluded') {
        expect(s.levels, s.key).toBeUndefined();
      }
    }
  });

  it('every ceremony carries a portal fix link', () => {
    for (const s of SECURITY_SETTINGS) {
      if (s.apply.mode === 'ceremony') expect(s.apply.fixLink, s.key).toMatch(/^\/account\//);
    }
  });

  it('every control id comes from the closed lists', () => {
    for (const s of SECURITY_SETTINGS) {
      expect(SOC2_CONTROLS, s.key).toEqual(expect.arrayContaining([...s.controls.soc2]));
      expect(ISO27001_CONTROLS, s.key).toEqual(expect.arrayContaining([...s.controls.iso27001]));
    }
  });

  it('every preset and recommend entry names a SOC 2 and an ISO 27001 control', () => {
    const judged = SETTINGS.filter(
      (s) => s.apply.mode === 'preset' || s.apply.mode === 'recommend'
    );
    for (const s of judged) {
      expect(s.controls.soc2.length, s.key).toBeGreaterThan(0);
      expect(s.controls.iso27001.length, s.key).toBeGreaterThan(0);
    }
  });

  it('the step-up order is STEP_UP_METHODS and the AI modes are the disableable ones', () => {
    expect(getSecuritySetting('config.stepupMinimum')?.direction).toEqual({
      order: STEP_UP_METHODS,
    });
    for (const level of SECURITY_LEVELS) {
      const v = getSecuritySetting('console.aiModesDisabled')?.levels?.[level] as string[];
      for (const m of v) expect(AI_DISABLEABLE_MODES).toContain(m);
    }
  });

  it('the D1 values of the existing knobs', () => {
    const lv = (k: SecuritySettingKey) => getSecuritySetting(k)?.levels;
    expect(lv('config.maxIdleLockMinutes')).toEqual({ standard: 240, hardened: 60, strict: 15 });
    expect(lv('config.sshPassHorizonDays')).toEqual({ standard: 7, hardened: 3, strict: 1 });
    expect(lv('config.reinviteAfterKeyChange')).toEqual({
      standard: false,
      hardened: false,
      strict: true,
    });
    expect(lv('config.stepupMinimum')).toEqual({
      standard: 'password',
      hardened: 'totp',
      strict: 'passkey',
    });
    expect(lv('console.aiModesDisabled')).toEqual({
      standard: [],
      hardened: ['skip'],
      strict: ['auto', 'skip'],
    });
    expect(lv('config.dangerousAllow')).toEqual({
      standard: { enabled: true, maxMinutes: 480 },
      hardened: { enabled: true, maxMinutes: 60 },
      strict: { enabled: false, maxMinutes: null },
    });
  });

  it('the ceremonies of D1 that exist in the tree are registered and never preset', () => {
    for (const key of [
      'config.requirePasskey',
      'config.requireSeparateApprovalKey',
      'config.teamIsolation',
      'notice.securityContact',
    ] as const) {
      expect(getSecuritySetting(key)?.apply.mode, key).toBe('ceremony');
    }
  });
});
