import { describe, expect, it } from 'vitest';
import { STEP_UP_METHODS } from '../../auth/step-up.js';
import {
  getSecuritySetting,
  ISO27001_CONTROLS,
  SECURITY_SETTINGS,
  SOC2_CONTROLS,
  stricterOrEqual,
  type SecuritySetting,
} from '../security-levels.js';

const ALL = SECURITY_SETTINGS as readonly SecuritySetting[];
const judged = ALL.filter((s) => s.apply.mode === 'preset' || s.apply.mode === 'recommend');

describe('registry entries of the existing knobs (R2)', () => {
  it('registers every existing knob of Context 11-12 except the approval window', () => {
    const keys = ALL.map((s) => s.key).sort();
    expect(keys).toEqual(
      [
        'config.maxIdleLockMinutes',
        'config.dangerousAllow',
        'config.reinviteAfterKeyChange',
        'config.stepupMinimum',
        'console.aiModesDisabled',
        'config.sshPassHorizonDays',
        'config.requirePasskey',
        'config.requireSeparateApprovalKey',
        'notice.securityContact',
      ].sort()
    );
    expect(getSecuritySetting('config.approvalWindowMaxMinutes')).toBeUndefined();
  });

  it('each preset entry is monotonic: Hardened at least Standard, Strict at least Hardened', () => {
    const presets = ALL.filter((s) => s.apply.mode === 'preset');
    expect(presets.length).toBeGreaterThan(0);
    for (const s of presets) {
      if (!s.levels) throw new Error(`${s.key} has no levels`);
      expect(stricterOrEqual(s.direction, s.levels.hardened, s.levels.standard), s.key).toBe(true);
      expect(stricterOrEqual(s.direction, s.levels.strict, s.levels.hardened), s.key).toBe(true);
    }
  });

  it('no ceremony carries levels, and each carries a portal fix link', () => {
    const ceremonies = ALL.filter((s) => s.apply.mode === 'ceremony');
    expect(ceremonies.map((s) => s.key).sort()).toEqual([
      'config.requirePasskey',
      'config.requireSeparateApprovalKey',
      'notice.securityContact',
    ]);
    for (const s of ceremonies) {
      expect(s.levels, s.key).toBeUndefined();
      expect(s.apply.mode === 'ceremony' && s.apply.fixLink, s.key).toMatch(/^\/account\/\S+$/);
    }
  });

  it('each preset and recommend entry has a SOC 2 and an ISO 27001 id from the closed lists', () => {
    for (const s of judged) {
      expect(s.controls.soc2.length, s.key).toBeGreaterThan(0);
      expect(s.controls.iso27001.length, s.key).toBeGreaterThan(0);
      for (const c of s.controls.soc2) expect(SOC2_CONTROLS, s.key).toContain(c);
      for (const c of s.controls.iso27001) expect(ISO27001_CONTROLS, s.key).toContain(c);
    }
  });

  it('every entry has a positive checklist weight', () => {
    for (const s of ALL) expect(s.weight, s.key).toBeGreaterThan(0);
  });

  it('the stepupMinimum order is STEP_UP_METHODS and its levels are members of it', () => {
    const s = getSecuritySetting('config.stepupMinimum');
    expect(s?.direction).toEqual({ order: STEP_UP_METHODS });
    for (const v of Object.values(s?.levels ?? {})) {
      expect(STEP_UP_METHODS as readonly unknown[]).toContain(v);
    }
  });

  // Each Standard value is the real default of the code, cited by file:line.
  it("Standard equals today's default of each knob", () => {
    const std = (k: string) => getSecuritySetting(k)?.levels?.standard;
    // private/account/src/db/config-schema.ts:66 max_idle_lock_minutes default 240
    expect(std('config.maxIdleLockMinutes')).toBe(240);
    // private/account/src/db/config-schema.ts:95 ssh_pass_horizon_days default 7
    expect(std('config.sshPassHorizonDays')).toBe(7);
    // private/account/src/db/config-schema.ts:87-89 reinvite_after_key_change default false
    expect(std('config.reinviteAfterKeyChange')).toBe(false);
    // private/account/src/db/config-schema.ts:802 stepup_minimum null, read as the weakest method
    expect(std('config.stepupMinimum')).toBe(STEP_UP_METHODS[STEP_UP_METHODS.length - 1]);
    // an absent aiModesDisabled disables nothing (packages/shared/src/policy/schema.ts)
    expect(std('console.aiModesDisabled')).toEqual([]);
    // dangerous_allow_* default off (config-schema.ts:78-82); Standard is the loosest the server
    // admits, DANGEROUS_ALLOW_MAX_MINUTES = 480 (dangerous-allow.service.ts:19)
    expect(std('config.dangerousAllow')).toEqual({ enabled: true, maxMinutes: 480 });
  });

  it('the shipped default of the dangerous-allow switch (off) meets every level', () => {
    const off = { enabled: false, maxMinutes: null };
    const s = getSecuritySetting('config.dangerousAllow');
    for (const level of ['standard', 'hardened', 'strict'] as const) {
      expect(stricterOrEqual(s!.direction, off, s?.levels?.[level]), level).toBe(true);
    }
  });
});
