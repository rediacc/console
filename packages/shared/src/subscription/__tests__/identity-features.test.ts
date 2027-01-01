import { describe, expect, it } from 'vitest';
import {
  IDENTITY_FEATURE_KEYS,
  IDENTITY_PROVIDERS,
  identityFeaturesFor,
  identityFeaturesLostOnChange,
  JIT_TRIAL_MEMBER_CAP,
} from '../../auth/identity-providers.js';
import { PLAN_FEATURES, PLAN_ORDER } from '../constants.js';

const PRO_UP = ['orgSso', 'verifiedDomains', 'jitProvisioning'] as const;
const BUSINESS_UP = ['ssoEnforcement', 'scim', 'groupMapping'] as const;

describe('identity feature flags per plan (R2)', () => {
  it('gives social sign-in to every plan', () => {
    for (const code of PLAN_ORDER) expect(PLAN_FEATURES[code].socialSignIn, code).toBe(true);
  });

  it('opens org SSO, verified domains and JIT from PROFESSIONAL', () => {
    for (const code of PLAN_ORDER) {
      const pro = PLAN_ORDER.indexOf(code) >= PLAN_ORDER.indexOf('PROFESSIONAL');
      for (const key of PRO_UP) expect(PLAN_FEATURES[code][key], `${code}.${key}`).toBe(pro);
    }
  });

  it('opens enforcement, SCIM and group mapping from BUSINESS', () => {
    for (const code of PLAN_ORDER) {
      const biz = PLAN_ORDER.indexOf(code) >= PLAN_ORDER.indexOf('BUSINESS');
      for (const key of BUSINESS_UP) expect(PLAN_FEATURES[code][key], `${code}.${key}`).toBe(biz);
    }
  });

  it('identityFeaturesFor mirrors PLAN_FEATURES and falls back to COMMUNITY', () => {
    for (const code of PLAN_ORDER) {
      for (const key of IDENTITY_FEATURE_KEYS) {
        expect(identityFeaturesFor(code)[key]).toBe(PLAN_FEATURES[code][key]);
      }
    }
    expect(identityFeaturesFor('NOPE')).toEqual(identityFeaturesFor('COMMUNITY'));
    expect(identityFeaturesFor('NOPE').orgSso).toBe(false);
  });
});

describe('identity providers and trial cap', () => {
  it('lists google, github, microsoft and gitlab', () => {
    expect([...IDENTITY_PROVIDERS]).toEqual(['google', 'github', 'microsoft', 'gitlab']);
  });

  it('caps JIT members during a trial at 5', () => {
    expect(JIT_TRIAL_MEMBER_CAP).toBe(5);
  });
});

describe('identityFeaturesLostOnChange (downgrade refusal input)', () => {
  it('returns the configured features the target plan lacks', () => {
    expect(identityFeaturesLostOnChange('PROFESSIONAL', ['ssoEnforcement', 'orgSso'])).toEqual([
      'ssoEnforcement',
    ]);
    expect(identityFeaturesLostOnChange('COMMUNITY', ['orgSso', 'jitProvisioning'])).toEqual([
      'orgSso',
      'jitProvisioning',
    ]);
  });

  it('is empty when nothing configured is lost', () => {
    expect(identityFeaturesLostOnChange('PROFESSIONAL', ['orgSso'])).toEqual([]);
    expect(identityFeaturesLostOnChange('BUSINESS', ['scim'])).toEqual([]);
    expect(identityFeaturesLostOnChange('COMMUNITY', [])).toEqual([]);
  });
});
