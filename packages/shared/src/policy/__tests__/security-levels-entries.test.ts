import { describe, expect, it } from 'vitest';
import { STEP_UP_METHODS } from '../../auth/step-up.js';
import { ISO27001_CONTROLS, SOC2_CONTROLS } from '../security-controls.js';
import {
  computePosture,
  getSecuritySetting,
  SECURITY_SETTINGS,
  type SecuritySetting,
} from '../security-levels.js';
import { stricterOrEqual } from '../setting-strictness.js';

const byText = (a: string, b: string) => a.localeCompare(b);

const ALL = SECURITY_SETTINGS as readonly SecuritySetting[];
const judged = ALL.filter((s) => s.apply.mode === 'preset' || s.apply.mode === 'recommend');

/** The registered entry's levels, or a failure naming the key: never an empty stand-in. */
function levelsOf(key: string): NonNullable<SecuritySetting['levels']> {
  const s = getSecuritySetting(key);
  if (!s) throw new Error(`${key} is not registered`);
  if (!s.levels) throw new Error(`${key} has no levels`);
  return s.levels;
}

describe('registry entries of the existing knobs (R2)', () => {
  it('registers every existing knob of Context 11-12 and the approval window', () => {
    const keys = ALL.map((s) => s.key).sort(byText);
    expect(keys).toEqual(
      [
        'config.maxIdleLockMinutes',
        // R4: the approval window maximum of PLAN-cli-approval-tap AP8, on config_stores
        'config.approvalWindowMaxMinutes',
        'config.dangerousAllow',
        'config.reinviteAfterKeyChange',
        'config.stepupMinimum',
        'console.aiModesDisabled',
        'config.sshPassHorizonDays',
        'config.requirePasskey',
        'config.requireSeparateApprovalKey',
        'notice.securityContact',
        // C4: team isolation of PLAN-config-modes D7, on config_org_settings
        'config.teamIsolation',
        // T1: the org-wide 2FA requirement of D4 and its grace, on org_security_settings
        'identity.twoFactorRequired',
        'identity.twoFactorGraceDays',
        // S1: the portal session limits of D5, on org_security_settings
        'session.idleMinutes',
        'session.absoluteHours',
        // K1: the token, grant and unattended floors of D6, on org_security_settings
        'token.apiMaxDays',
        'token.apiExpiryRequired',
        'token.agentDeletesForbidden',
        'token.agentGrantMaxDays',
        'console.unattendedMaxHours',
        // D1: invite domains and mandatory mails of D7, on org_security_settings
        'membership.inviteDomains',
        'notice.mandatorySecurityMails',
        // FB9 (PLAN-free-tier-org-binding R15): the repository takeover path, on org_security_settings
        'repository.takeover',
        // AN14 (PLAN-apps-on-the-internet Design 7): the exposure limits, on org_security_settings
        'exposure.copiesStart',
        'exposure.autoClose',
        'exposure.appState',
      ].sort(byText)
    );
  });

  it('the approval window maximum (R4) is 15, 5 and 0 minutes, monotonic, and member-tightened', () => {
    const s = getSecuritySetting('config.approvalWindowMaxMinutes');
    if (!s) throw new Error('config.approvalWindowMaxMinutes is not registered');
    expect(s.storage).toEqual({
      table: 'config_stores',
      columns: ['approval_window_max_minutes'],
    });
    expect(s.apply).toEqual({ mode: 'preset' });
    expect(s.direction).toBe('lower-stricter');
    const levels = levelsOf('config.approvalWindowMaxMinutes');
    expect(levels).toEqual({ standard: 15, hardened: 5, strict: 0 });
    // A member's own window is min(own, org maximum) (approval-policy.service.ts
    // effectiveApprovalWindow), so a member only tightens below the org floor.
    expect(s.tightenBy).toBe('member');
    expect(stricterOrEqual(s.direction, levels.hardened, levels.standard)).toBe(true);
    expect(stricterOrEqual(s.direction, levels.strict, levels.hardened)).toBe(true);
    // Every level is a window the server admits (APPROVAL_WINDOW_CHOICES, approval-policy.service.ts).
    for (const v of Object.values(levels)) expect([0, 5, 15, 30, 60]).toContain(v);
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
    expect(ceremonies.map((s) => s.key).sort(byText)).toEqual([
      'config.requirePasskey',
      'config.requireSeparateApprovalKey',
      'config.teamIsolation',
      'notice.securityContact',
    ]);
    for (const s of ceremonies) {
      expect(s.levels, s.key).toBeUndefined();
      expect(s.apply.mode === 'ceremony' && s.apply.fixLink, s.key).toMatch(/^\/account\/\S+$/);
    }
  });

  it('team isolation (C4) is a ceremony on the org settings row, and only `on` is as strict as `on`', () => {
    const s = getSecuritySetting('config.teamIsolation');
    if (!s) throw new Error('config.teamIsolation is not registered');
    expect(s.storage).toEqual({ table: 'config_org_settings', columns: ['team_isolation'] });
    expect(s.apply).toEqual({
      mode: 'ceremony',
      fixLink: '/account/config-storage/isolation',
    });
    expect(stricterOrEqual(s.direction, 'on', 'off')).toBe(true);
    // The states of a ceremony under way are not isolation yet.
    for (const state of ['off', 'migrating', 'reverting']) {
      expect(stricterOrEqual(s.direction, state, 'on'), state).toBe(false);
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
    const levels = levelsOf('config.stepupMinimum');
    expect(Object.keys(levels).sort(byText)).toEqual(['hardened', 'standard', 'strict']);
    for (const v of Object.values(levels)) {
      expect(STEP_UP_METHODS as readonly unknown[]).toContain(v);
    }
  });

  // Standard is today's admitted range (D1): the column default of each knob, cited by file:line,
  // except dangerousAllow, whose Standard is the loosest the server admits while its column
  // defaults to off, a value that meets every level (the next test).
  it("Standard is today's default of each knob, and the admitted maximum of dangerousAllow", () => {
    const std = (k: string) => levelsOf(k).standard;
    // private/account/src/db/config-schema.ts:66 max_idle_lock_minutes default 240
    expect(std('config.maxIdleLockMinutes')).toBe(240);
    // private/account/src/db/config-schema.ts:70 approval_window_max_minutes default 15 (migration 0231)
    expect(std('config.approvalWindowMaxMinutes')).toBe(15);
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
    // private/account/src/db/schema.ts org_security_settings.two_factor_required default false
    expect(std('identity.twoFactorRequired')).toBe(false);
    // two_factor_grace_days defaults to 14, but an owner may choose up to
    // TWO_FACTOR_GRACE_MAX_DAYS = 30 (org-security/settings.service.ts), the loosest admitted
    expect(std('identity.twoFactorGraceDays')).toBe(30);
  });

  it('the 2FA requirement levels follow Open ruling 3: on at Hardened and Strict, grace 14 then 7', () => {
    expect(getSecuritySetting('identity.twoFactorRequired')?.levels).toEqual({
      standard: false,
      hardened: true,
      strict: true,
    });
    expect(getSecuritySetting('identity.twoFactorGraceDays')?.levels).toEqual({
      standard: 30,
      hardened: 14,
      strict: 7,
    });
  });

  it('the shipped default of the dangerous-allow switch (off) meets every level', () => {
    const off = { enabled: false, maxMinutes: null };
    const s = getSecuritySetting('config.dangerousAllow');
    if (!s) throw new Error('config.dangerousAllow is not registered');
    const levels = levelsOf('config.dangerousAllow');
    for (const level of ['standard', 'hardened', 'strict'] as const) {
      expect(stricterOrEqual(s.direction, off, levels[level]), level).toBe(true);
    }
  });
});

describe('computePosture with nothing judged', () => {
  // No applicable preset entry (an org with no store and no policy row) is no evidence of any
  // floor, so it claims only the baseline every org meets, never the strictest preset.
  it('meets only standard, and reads standard before any level is applied', () => {
    expect(computePosture({}, null)).toEqual({ label: 'standard', meets: 'standard' });
  });

  it('keeps an applied stamp, since no floor of it is unmet, while meets stays standard', () => {
    expect(computePosture({}, 'strict')).toEqual({ label: 'strict', meets: 'standard' });
    expect(computePosture({}, 'custom')).toEqual({ label: 'custom', meets: 'standard' });
  });

  it('CONTROL: one judged entry at its Strict floor still meets strict', () => {
    expect(computePosture({ 'config.stepupMinimum': 'passkey' }, null)).toEqual({
      label: 'strict',
      meets: 'strict',
    });
  });
});
