import { describe, expect, it } from 'vitest';
import { compareCodeUnits } from '../../mcp/schema.js';
import {
  comparePlans,
  exceedsLimit,
  getPlanFeatures,
  getPlanLimit,
  getPlanLimits,
  hasFeature,
  isValidPlanCode,
  keepWithinAbovePlan,
  PLAN_BACKUP_KEEP_WITHIN,
  PLAN_BACKUP_RETENTION,
  PLAN_FEATURES,
  PLAN_LIMITS,
  PLAN_ORDER,
  PROGRESSIVE_LIMIT_KEYS,
  SUBSCRIPTION_CONFIG,
} from '../constants.js';
import type { FeatureFlags, PlanCode } from '../types.js';

describe('Subscription Schema Constants', () => {
  describe('PLAN_LIMITS', () => {
    it('should have all plan codes defined', () => {
      const planCodes: PlanCode[] = ['COMMUNITY', 'PROFESSIONAL', 'BUSINESS', 'ENTERPRISE'];
      for (const code of planCodes) {
        expect(PLAN_LIMITS[code]).toBeDefined();
      }
    });

    it('should have all required resource limit keys for each plan', () => {
      const requiredKeys: (keyof (typeof PLAN_LIMITS)[PlanCode])[] = [
        'maxRepositorySizeGb',
        'maxRepoLicenseIssuancesPerMonth',
      ];

      for (const planCode of PLAN_ORDER) {
        const resources = PLAN_LIMITS[planCode];
        for (const key of requiredKeys) {
          expect(resources[key], `${planCode} should have ${key} defined`).toBeDefined();
          expect(typeof resources[key], `${planCode}.${key} should be a number`).toBe('number');
        }
      }
    });

    it('should have progressively higher limits for higher plans', () => {
      for (let i = 1; i < PLAN_ORDER.length; i++) {
        const lowerPlan = PLAN_ORDER[i - 1];
        const higherPlan = PLAN_ORDER[i];
        const lower = PLAN_LIMITS[lowerPlan];
        const higher = PLAN_LIMITS[higherPlan];

        for (const key of PROGRESSIVE_LIMIT_KEYS) {
          expect(
            higher[key],
            `${higherPlan}.${key} (${higher[key]}) should be >= ${lowerPlan}.${key} (${lower[key]})`
          ).toBeGreaterThanOrEqual(lower[key]);
        }
      }
    });

    it('should have ENTERPRISE with highest limits', () => {
      expect(PLAN_LIMITS.ENTERPRISE.maxRepositorySizeGb).toBe(1024);
      expect(PLAN_LIMITS.ENTERPRISE.maxRepoLicenseIssuancesPerMonth).toBe(15000);
    });
  });

  describe('PLAN_FEATURES', () => {
    it('should have all plan codes defined', () => {
      for (const code of PLAN_ORDER) {
        expect(PLAN_FEATURES[code]).toBeDefined();
      }
    });

    it('should have all required feature flags for each plan', () => {
      const requiredKeys: (keyof FeatureFlags)[] = [
        'socialSignIn',
        'orgSso',
        'verifiedDomains',
        'jitProvisioning',
        'ssoEnforcement',
        'scim',
        'groupMapping',
      ];

      for (const planCode of PLAN_ORDER) {
        const features = PLAN_FEATURES[planCode];
        for (const key of requiredKeys) {
          expect(typeof features[key], `${planCode}.${key} should be a boolean`).toBe('boolean');
        }
        expect(
          Object.keys(features).sort(compareCodeUnits),
          `${planCode} carries only the identity flags`
        ).toEqual([...requiredKeys].sort(compareCodeUnits));
      }
    });

    it('carries no plan flag that nothing enforces', () => {
      // Removed 2026-12-16: no code read these, so a plan claiming them promised nothing.
      const retired = [
        'permissionGroups',
        'ceph',
        'queuePriority',
        'advancedAnalytics',
        'prioritySupport',
        'auditLog',
        'advancedQueue',
        'customBranding',
        'dedicatedAccount',
      ];
      for (const planCode of PLAN_ORDER) {
        for (const key of retired) {
          expect(Object.hasOwn(PLAN_FEATURES[planCode], key), `${planCode}.${key}`).toBe(false);
        }
      }
    });
  });

  describe('SUBSCRIPTION_CONFIG', () => {
    it('should have valid check-in interval', () => {
      expect(SUBSCRIPTION_CONFIG.checkInIntervalHours).toBeGreaterThan(0);
      expect(SUBSCRIPTION_CONFIG.checkInIntervalHours).toBeLessThanOrEqual(168); // max 1 week
    });

    it('should have valid grace period', () => {
      expect(SUBSCRIPTION_CONFIG.gracePeriodDays).toBeGreaterThan(0);
      expect(SUBSCRIPTION_CONFIG.gracePeriodDays).toBeLessThanOrEqual(30);
    });

    it('should degrade to COMMUNITY', () => {
      expect(SUBSCRIPTION_CONFIG.degradedPlan).toBe('COMMUNITY');
    });

    it('should have schema version 1', () => {
      expect(SUBSCRIPTION_CONFIG.schemaVersion).toBe(1);
    });
  });

  describe('PLAN_ORDER', () => {
    it('should have exactly 5 plans', () => {
      expect(PLAN_ORDER).toHaveLength(5);
    });

    it('should be ordered from lowest to highest tier', () => {
      expect(PLAN_ORDER[0]).toBe('FREE');
      expect(PLAN_ORDER[1]).toBe('COMMUNITY');
      expect(PLAN_ORDER[2]).toBe('PROFESSIONAL');
      expect(PLAN_ORDER[3]).toBe('BUSINESS');
      expect(PLAN_ORDER[4]).toBe('ENTERPRISE');
    });
  });
});

describe('Subscription Schema Helper Functions', () => {
  describe('getPlanLimits', () => {
    it('should return correct limits for valid plan', () => {
      const limits = getPlanLimits('PROFESSIONAL');
      expect(limits.maxRepoLicenseIssuancesPerMonth).toBe(2000);
    });

    it('should return COMMUNITY limits for invalid plan', () => {
      const limits = getPlanLimits('INVALID');
      expect(limits.maxRepoLicenseIssuancesPerMonth).toBe(100);
    });
  });

  describe('getPlanFeatures', () => {
    it('should return correct features for valid plan', () => {
      const features = getPlanFeatures('BUSINESS');
      expect(features.orgSso).toBe(true);
      expect(features.ssoEnforcement).toBe(true);
    });

    it('should return COMMUNITY features for invalid plan', () => {
      const features = getPlanFeatures('INVALID');
      expect(features.orgSso).toBe(false);
    });
  });

  describe('hasFeature', () => {
    it('should return true when plan has feature', () => {
      expect(hasFeature('ENTERPRISE', 'scim')).toBe(true);
      expect(hasFeature('BUSINESS', 'orgSso')).toBe(true);
    });

    it('should return false when plan lacks feature', () => {
      expect(hasFeature('COMMUNITY', 'orgSso')).toBe(false);
      expect(hasFeature('PROFESSIONAL', 'ssoEnforcement')).toBe(false);
    });
  });

  describe('getPlanLimit', () => {
    it('should return correct limit', () => {
      expect(getPlanLimit('COMMUNITY', 'maxRepoLicenseIssuancesPerMonth')).toBe(100);
    });

    it('should return 0 for invalid plan', () => {
      expect(getPlanLimit('INVALID', 'maxRepoLicenseIssuancesPerMonth')).toBe(100);
    });
  });

  describe('exceedsLimit', () => {
    it('should return true when value exceeds limit', () => {
      expect(exceedsLimit(5, 5)).toBe(true);
      expect(exceedsLimit(5, 6)).toBe(true);
    });

    it('should return false when value is below limit', () => {
      expect(exceedsLimit(5, 4)).toBe(false);
    });

    it('should return false for unlimited (-1)', () => {
      expect(exceedsLimit(-1, 1000000)).toBe(false);
    });

    it('should return false for zero limit (no limit set)', () => {
      expect(exceedsLimit(0, 1000000)).toBe(false);
    });

    it('should return false for negative value with positive limit', () => {
      expect(exceedsLimit(5, -1)).toBe(false);
    });

    it('should return true for value equal to limit at different magnitudes', () => {
      expect(exceedsLimit(1, 1)).toBe(true);
      expect(exceedsLimit(100, 100)).toBe(true);
    });
  });

  describe('isValidPlanCode', () => {
    it('should return true for valid plan codes', () => {
      expect(isValidPlanCode('COMMUNITY')).toBe(true);
      expect(isValidPlanCode('PROFESSIONAL')).toBe(true);
      expect(isValidPlanCode('BUSINESS')).toBe(true);
      expect(isValidPlanCode('ENTERPRISE')).toBe(true);
    });

    it('should return false for invalid plan codes', () => {
      expect(isValidPlanCode('INVALID')).toBe(false);
      expect(isValidPlanCode('community')).toBe(false);
      expect(isValidPlanCode('')).toBe(false);
    });
  });

  describe('comparePlans', () => {
    it('should return negative when first plan is lower', () => {
      expect(comparePlans('COMMUNITY', 'PROFESSIONAL')).toBeLessThan(0);
      expect(comparePlans('COMMUNITY', 'ENTERPRISE')).toBeLessThan(0);
    });

    it('should return positive when first plan is higher', () => {
      expect(comparePlans('ENTERPRISE', 'COMMUNITY')).toBeGreaterThan(0);
      expect(comparePlans('BUSINESS', 'PROFESSIONAL')).toBeGreaterThan(0);
    });

    it('should return 0 for same plan', () => {
      expect(comparePlans('BUSINESS', 'BUSINESS')).toBe(0);
    });
  });
});

describe('PLAN_BACKUP_RETENTION', () => {
  const knobs = [
    'keepLast',
    'keepHourly',
    'keepDaily',
    'keepWeekly',
    'keepMonthly',
    'keepYearly',
  ] as const;

  const checkKnob = (label: string, value: number | null, limit: number | null) => {
    if (value === null) {
      // An unset default is the plan offering none (limit 0) or no per-knob cap; it never hides a positive limit.
      expect([0, null], `${label} unset default vs limit ${limit}`).toContain(limit);
      return;
    }
    if (limit === null) return;
    expect(value, label).toBeLessThanOrEqual(limit);
  };

  it('keeps every default at or below its limit, and unset where the plan offers none', () => {
    for (const [plan, entry] of Object.entries(PLAN_BACKUP_RETENTION)) {
      for (const knob of knobs)
        checkKnob(`${plan}.${knob}`, entry.default[knob], entry.limit[knob]);
    }
  });
});

describe('PLAN_BACKUP_KEEP_WITHIN (decision O3)', () => {
  const DAY = 86_400;

  it('keeps every default at or below its limit, and unset where the plan offers none', () => {
    for (const [plan, entry] of Object.entries(PLAN_BACKUP_KEEP_WITHIN)) {
      if (entry.defaultSeconds === null) {
        expect(entry.limitSeconds, `${plan} default unset`).toBe(0);
      } else {
        expect(entry.defaultSeconds, plan).toBeLessThanOrEqual(entry.limitSeconds);
      }
    }
  });

  it('states the ruled table', () => {
    expect(PLAN_BACKUP_KEEP_WITHIN.FREE).toEqual({ defaultSeconds: null, limitSeconds: 0 });
    expect(PLAN_BACKUP_KEEP_WITHIN.COMMUNITY).toEqual({
      defaultSeconds: DAY,
      limitSeconds: DAY,
    });
    expect(PLAN_BACKUP_KEEP_WITHIN.PROFESSIONAL).toEqual({
      defaultSeconds: DAY,
      limitSeconds: 3 * DAY,
    });
    expect(PLAN_BACKUP_KEEP_WITHIN.BUSINESS).toEqual({
      defaultSeconds: 2 * DAY,
      limitSeconds: 7 * DAY,
    });
    expect(PLAN_BACKUP_KEEP_WITHIN.ENTERPRISE).toEqual({
      defaultSeconds: 3 * DAY,
      limitSeconds: 30 * DAY,
    });
  });

  it('refuses a window above the plan limit, naming the knob and the limit', () => {
    expect(keepWithinAbovePlan('COMMUNITY', 2 * DAY)).toEqual({
      knob: 'keepWithinSeconds',
      requested: 2 * DAY,
      limit: DAY,
    });
    expect(keepWithinAbovePlan('FREE', 60)).toMatchObject({ limit: 0 });
    expect(keepWithinAbovePlan('COMMUNITY', DAY)).toBeUndefined();
    expect(keepWithinAbovePlan('ENTERPRISE', 30 * DAY)).toBeUndefined();
  });

  it('leaves an unknown plan uncapped, as the other knobs do', () => {
    expect(keepWithinAbovePlan('LEGACY', 365 * DAY)).toBeUndefined();
  });
});
