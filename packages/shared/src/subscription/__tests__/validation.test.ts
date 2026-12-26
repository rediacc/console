import { describe, expect, it } from 'vitest';
import {
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
  PLAN_FEATURES,
  PLAN_LIMITS,
} from '../constants.js';
import type {
  OrganizationSubscription,
  SignedSubscriptionBlob,
  SubscriptionData,
} from '../types.js';
import {
  calculateGracePeriodEnd,
  decodeSubscriptionPayload,
  encodeSubscriptionPayload,
  getEffectivePlanCode,
  isGracePeriodExpired,
  isInGracePeriod,
  isSubscriptionActive,
  isSubscriptionExpired,
  validateOrganizationSubscription,
  validateSignedBlob,
  validateSubscription,
  validateSubscriptionData,
} from '../validation.js';

const createValidSubscriptionData = (
  overrides: Partial<SubscriptionData> = {}
): SubscriptionData => ({
  version: 2,
  subscriptionId: 'test-subscription-id',
  organizationId: 1,
  customerId: 'test-customer',
  planCode: 'PROFESSIONAL',
  status: 'ACTIVE',
  issuedAt: '2026-01-01T00:00:00Z',
  expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
  lastCheckIn: new Date().toISOString(),
  gracePeriodEnds: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
  maxRepositorySizeGb: PLAN_LIMITS.PROFESSIONAL.maxRepositorySizeGb,
  maxRepoLicenseIssuancesPerMonth: PLAN_LIMITS.PROFESSIONAL.maxRepoLicenseIssuancesPerMonth,
  features: PLAN_FEATURES.PROFESSIONAL,
  maxActivations: 5,
  activationCount: 1,
  sequence: 1,
  prevChainHash: 'genesis',
  ...overrides,
});

describe('Subscription Validation', () => {
  describe('validateSubscriptionData', () => {
    it('should return true for valid subscription data', () => {
      const data = createValidSubscriptionData();
      expect(validateSubscriptionData(data)).toBe(true);
    });

    it('should return false for null', () => {
      expect(validateSubscriptionData(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(validateSubscriptionData(undefined)).toBe(false);
    });

    it('should return false for non-object', () => {
      expect(validateSubscriptionData('string')).toBe(false);
      expect(validateSubscriptionData(123)).toBe(false);
    });

    it('should return false for missing required fields', () => {
      const data = createValidSubscriptionData();
      delete (data as unknown as Record<string, unknown>).subscriptionId;
      expect(validateSubscriptionData(data)).toBe(false);
    });

    it('should return false for invalid plan code', () => {
      const data = createValidSubscriptionData({ planCode: 'INVALID' as 'PROFESSIONAL' });
      expect(validateSubscriptionData(data)).toBe(false);
    });

    it('should return false for missing limits', () => {
      const data = createValidSubscriptionData();
      delete (data as unknown as Record<string, unknown>).maxRepositorySizeGb;
      expect(validateSubscriptionData(data)).toBe(false);
    });

    it('should return false for missing features', () => {
      const data = createValidSubscriptionData();
      delete (data as unknown as Record<string, unknown>).features;
      expect(validateSubscriptionData(data)).toBe(false);
    });
    // The account server pools the monthly distinct-machine figure over the signed maxActivations (3 per slot at no
    // charge, 5 per licence on a paid plan), so a blob without it cannot be valid.
    it('accepts the no-charge shapes the monthly figure is pooled over: Free 1 slot, free Professional 3 slots', () => {
      const free = createValidSubscriptionData({
        planCode: 'FREE',
        features: PLAN_FEATURES.FREE,
        maxActivations: 1,
      });
      const freePro = createValidSubscriptionData({
        maxActivations: FREE_PROFESSIONAL_MACHINES_AT_ONCE,
      });
      expect(validateSubscriptionData(free)).toBe(true);
      expect(validateSubscriptionData(freePro)).toBe(true);
      expect(free.maxActivations * MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(3);
      expect(freePro.maxActivations * MONTHLY_MACHINES_PER_SLOT_NO_CHARGE).toBe(9);
      expect(createValidSubscriptionData().maxActivations * MONTHLY_MACHINES_PER_LICENSE).toBe(25);
    });

    it("should return false when maxActivations, the monthly figure's multiplier, is missing or not a number", () => {
      const missing = createValidSubscriptionData();
      delete (missing as unknown as Record<string, unknown>).maxActivations;
      expect(validateSubscriptionData(missing)).toBe(false);
      const text = createValidSubscriptionData({ maxActivations: '3' as unknown as number });
      expect(validateSubscriptionData(text)).toBe(false);
    });
  });

  describe('validateSignedBlob', () => {
    it('should return true for valid signed blob', () => {
      const blob: SignedSubscriptionBlob = {
        payload: 'dGVzdA==',
        signature: 'c2lnbmF0dXJl',
        publicKeyId: 'key-2026-01',
      };
      expect(validateSignedBlob(blob)).toBe(true);
    });

    it('should return false for empty payload', () => {
      const blob = {
        payload: '',
        signature: 'c2lnbmF0dXJl',
        publicKeyId: 'key-2026-01',
      };
      expect(validateSignedBlob(blob)).toBe(false);
    });

    it('should return false for missing fields', () => {
      expect(validateSignedBlob({ payload: 'test' })).toBe(false);
      expect(validateSignedBlob({})).toBe(false);
      expect(validateSignedBlob(null)).toBe(false);
    });
  });

  describe('validateOrganizationSubscription', () => {
    it('should return true for valid organization subscription', () => {
      const subscription: OrganizationSubscription = {
        signedBlob: {
          payload: 'dGVzdA==',
          signature: 'c2lnbmF0dXJl',
          publicKeyId: 'key-2026-01',
        },
        cachedData: {
          planCode: 'PROFESSIONAL',
          status: 'ACTIVE',
          maxRepositorySizeGb: PLAN_LIMITS.PROFESSIONAL.maxRepositorySizeGb,
          maxRepoLicenseIssuancesPerMonth: PLAN_LIMITS.PROFESSIONAL.maxRepoLicenseIssuancesPerMonth,
          features: PLAN_FEATURES.PROFESSIONAL,
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          gracePeriodEnds: '2026-01-04T00:00:00Z',
        },
      };
      expect(validateOrganizationSubscription(subscription)).toBe(true);
    });

    it('should return false for invalid signed blob', () => {
      const subscription = {
        signedBlob: {},
        cachedData: {
          planCode: 'PROFESSIONAL',
          status: 'ACTIVE',
          resources: {},
          features: {},
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
          gracePeriodEnds: '2026-01-04T00:00:00Z',
        },
      };
      expect(validateOrganizationSubscription(subscription)).toBe(false);
    });
  });
});

describe('Subscription Status Functions', () => {
  describe('isSubscriptionActive', () => {
    it('should return true for ACTIVE status', () => {
      expect(isSubscriptionActive('ACTIVE')).toBe(true);
    });

    it('should return true for GRACE status', () => {
      expect(isSubscriptionActive('GRACE')).toBe(true);
    });

    it('should return false for other statuses', () => {
      expect(isSubscriptionActive('INACTIVE')).toBe(false);
      expect(isSubscriptionActive('EXPIRED')).toBe(false);
      expect(isSubscriptionActive('SUSPENDED')).toBe(false);
    });
  });

  describe('isSubscriptionExpired', () => {
    it('should return true for past date', () => {
      expect(isSubscriptionExpired('2020-01-01T00:00:00Z')).toBe(true);
      expect(isSubscriptionExpired(new Date('2020-01-01'))).toBe(true);
    });

    it('should return false for future date', () => {
      expect(isSubscriptionExpired('2099-01-01T00:00:00Z')).toBe(false);
      expect(isSubscriptionExpired(new Date('2099-01-01'))).toBe(false);
    });

    it('should return false for expiry just barely in the future', () => {
      const future = new Date(Date.now() + 10_000).toISOString();
      expect(isSubscriptionExpired(future)).toBe(false);
    });
  });

  describe('isGracePeriodExpired', () => {
    it('should return true when grace period has passed', () => {
      const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      expect(isGracePeriodExpired(past)).toBe(true);
    });

    it('should return false when grace period is in future', () => {
      const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      expect(isGracePeriodExpired(future)).toBe(false);
    });
  });

  describe('isInGracePeriod', () => {
    it('should return false when within check-in interval', () => {
      const now = Date.now();
      const lastCheckIn = new Date(now - 1000).toISOString(); // 1 second ago
      const gracePeriodEnds = new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString();
      expect(isInGracePeriod(lastCheckIn, gracePeriodEnds)).toBe(false);
    });

    it('should return true when past check-in interval but before grace expires', () => {
      const now = Date.now();
      const lastCheckIn = new Date(now - 48 * 60 * 60 * 1000).toISOString(); // 2 days ago
      const gracePeriodEnds = new Date(now + 24 * 60 * 60 * 1000).toISOString(); // 1 day from now
      expect(isInGracePeriod(lastCheckIn, gracePeriodEnds)).toBe(true);
    });

    it('should return false when check-in is just under the 24h interval', () => {
      const now = Date.now();
      const lastCheckIn = new Date(now - 23 * 60 * 60 * 1000 - 59 * 60 * 1000).toISOString(); // 23h59m ago
      const gracePeriodEnds = new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString();
      expect(isInGracePeriod(lastCheckIn, gracePeriodEnds)).toBe(false);
    });

    it('should return false when grace period end is in the past', () => {
      const now = Date.now();
      const lastCheckIn = new Date(now - 48 * 60 * 60 * 1000).toISOString(); // 2 days ago
      const gracePeriodEnds = new Date(now - 1 * 60 * 60 * 1000).toISOString(); // 1 hour ago
      expect(isInGracePeriod(lastCheckIn, gracePeriodEnds)).toBe(false);
    });
  });

  describe('calculateGracePeriodEnd', () => {
    it('should add grace period days to last check-in', () => {
      const checkIn = new Date('2026-01-01T00:00:00Z');
      const graceEnd = calculateGracePeriodEnd(checkIn);
      expect(graceEnd.toISOString()).toBe('2026-01-04T00:00:00.000Z');
    });

    it('stays exactly 72 h across a DST change in the local time zone', () => {
      const saved = process.env.TZ;
      // Europe/Berlin leaves DST on 2026-10-25; local calendar days made this grace 73 h.
      process.env.TZ = 'Europe/Berlin';
      try {
        const checkIn = new Date('2026-10-22T06:00:00Z');
        expect(calculateGracePeriodEnd(checkIn).getTime() - checkIn.getTime()).toBe(3 * 86_400_000);
      } finally {
        // Assigning undefined would store the string "undefined", an invalid zone for every later test in this worker.
        if (saved === undefined) delete process.env.TZ;
        else process.env.TZ = saved;
      }
    });
  });

  describe('getEffectivePlanCode', () => {
    it('should return original plan if grace period not expired', () => {
      const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      expect(getEffectivePlanCode('ENTERPRISE', future)).toBe('ENTERPRISE');
    });

    it('should return COMMUNITY if grace period expired', () => {
      const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      expect(getEffectivePlanCode('ENTERPRISE', past)).toBe('COMMUNITY');
    });
  });
});

describe('Subscription Validation Function', () => {
  describe('validateSubscription', () => {
    it('should return valid for active subscription', () => {
      const data = createValidSubscriptionData();
      const result = validateSubscription(data);
      expect(result.valid).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should return invalid for suspended subscription', () => {
      const data = createValidSubscriptionData({ status: 'SUSPENDED' });
      const result = validateSubscription(data);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('suspended');
    });

    it('should return invalid for inactive subscription', () => {
      const data = createValidSubscriptionData({ status: 'INACTIVE' });
      const result = validateSubscription(data);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('not activated');
    });

    it('should return invalid for expired subscription', () => {
      const data = createValidSubscriptionData({
        expiresAt: '2020-01-01T00:00:00Z',
      });
      const result = validateSubscription(data);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should indicate grace period when active', () => {
      const now = Date.now();
      const data = createValidSubscriptionData({
        lastCheckIn: new Date(now - 48 * 60 * 60 * 1000).toISOString(),
        gracePeriodEnds: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
      });
      const result = validateSubscription(data);
      expect(result.valid).toBe(true);
      expect(result.inGracePeriod).toBe(true);
    });

    it('should degrade to COMMUNITY when grace period expired', () => {
      const data = createValidSubscriptionData({
        planCode: 'ENTERPRISE',
        gracePeriodEnds: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      });
      const result = validateSubscription(data);
      expect(result.valid).toBe(true);
      expect(result.data?.planCode).toBe('COMMUNITY');
      expect(result.inGracePeriod).toBe(true);
    });

    it('should return valid when now equals expiresAt exactly', () => {
      const expiresAt = '2027-06-15T12:00:00.000Z';
      const now = new Date(expiresAt);
      const data = createValidSubscriptionData({ expiresAt });
      const result = validateSubscription(data, now);
      expect(result.valid).toBe(true);
    });

    it('should return invalid when now is 1ms after expiresAt', () => {
      const expiresAt = '2027-06-15T12:00:00.000Z';
      const now = new Date(new Date(expiresAt).getTime() + 1);
      const data = createValidSubscriptionData({ expiresAt });
      const result = validateSubscription(data, now);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('expired');
    });

    it('should detect grace period when check-in is just past 24h interval', () => {
      const now = Date.now();
      const data = createValidSubscriptionData({
        lastCheckIn: new Date(now - 24 * 60 * 60 * 1000 - 60 * 1000).toISOString(), // 24h + 1min ago
        gracePeriodEnds: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const result = validateSubscription(data);
      expect(result.valid).toBe(true);
      expect(result.inGracePeriod).toBe(true);
    });

    it('should NOT detect grace period when check-in is just under 24h interval', () => {
      const now = Date.now();
      const data = createValidSubscriptionData({
        lastCheckIn: new Date(now - 23 * 60 * 60 * 1000 - 59 * 60 * 1000).toISOString(), // 23h59m ago
        gracePeriodEnds: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const result = validateSubscription(data);
      expect(result.valid).toBe(true);
      expect(result.inGracePeriod).toBe(false);
    });
  });
});

describe('Subscription Payload Encoding/Decoding', () => {
  describe('encodeSubscriptionPayload', () => {
    it('should encode subscription data to base64', () => {
      const data = createValidSubscriptionData();
      const encoded = encodeSubscriptionPayload(data);
      expect(typeof encoded).toBe('string');
      expect(encoded.length).toBeGreaterThan(0);
    });
  });

  describe('decodeSubscriptionPayload', () => {
    it('should decode valid base64 payload', () => {
      const data = createValidSubscriptionData();
      const encoded = encodeSubscriptionPayload(data);
      const decoded = decodeSubscriptionPayload(encoded);
      expect(decoded).not.toBeNull();
      expect(decoded?.subscriptionId).toBe(data.subscriptionId);
    });

    it('should return null for invalid base64', () => {
      expect(decodeSubscriptionPayload('not-valid-base64!!!')).toBeNull();
    });

    it('should return null for valid base64 with invalid JSON', () => {
      const invalidJson = btoa('not json');
      expect(decodeSubscriptionPayload(invalidJson)).toBeNull();
    });

    it('should return null for valid JSON but invalid subscription data', () => {
      const invalidData = btoa(JSON.stringify({ foo: 'bar' }));
      expect(decodeSubscriptionPayload(invalidData)).toBeNull();
    });
  });
});
