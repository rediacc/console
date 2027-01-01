import { describe, expect, it } from 'vitest';
import { PLAN_METADATA, PLAN_ORDER } from '../constants.js';
import { PLAN_DISPLAY_NAMES, planDisplayName, planNameId } from '../plan-display-name.js';

describe('planDisplayName', () => {
  it('names every plan code by its public name, never by the retired Community', () => {
    expect(planDisplayName('FREE')).toBe('Free license');
    expect(planDisplayName('COMMUNITY')).toBe('Free');
    expect(planDisplayName('PROFESSIONAL')).toBe('Professional');
    expect(planDisplayName('BUSINESS')).toBe('Business');
    expect(planDisplayName('ENTERPRISE')).toBe('Enterprise');
    for (const { name, short } of Object.values(PLAN_DISPLAY_NAMES)) {
      expect(name).not.toMatch(/Community|Custom/);
      expect(short).not.toMatch(/Community|Custom/);
    }
  });

  it('gives the short labels for columns and badges', () => {
    expect(planDisplayName('FREE', 'paid', { short: true })).toBe('No account');
    expect(planDisplayName('COMMUNITY', 'paid', { short: true })).toBe('Free account');
    expect(planDisplayName('PROFESSIONAL', 'free-eligible', { short: true })).toBe(
      'Professional · free'
    );
    expect(planDisplayName('BUSINESS', 'paid', { short: true })).toBe('Business');
  });

  it('names free Professional only on PROFESSIONAL with the free-eligible basis', () => {
    expect(planDisplayName('PROFESSIONAL', 'free-eligible')).toBe(
      'Professional, free if you qualify'
    );
    expect(planNameId('PROFESSIONAL', 'free-eligible')).toBe('PROFESSIONAL_FREE');
    expect(planDisplayName('BUSINESS', 'free-eligible')).toBe('Business');
    expect(planDisplayName('PROFESSIONAL', null)).toBe('Professional');
    expect(planDisplayName('PROFESSIONAL', undefined)).toBe('Professional');
  });

  it('reads a lower-case code and passes an unknown or empty one through as it came', () => {
    expect(planDisplayName('community')).toBe('Free');
    expect(planNameId('PROFESSIONAL_FREE')).toBeNull();
    expect(planDisplayName('PLATINUM')).toBe('PLATINUM');
    expect(planDisplayName(undefined)).toBe('');
    expect(planNameId('')).toBeNull();
  });

  it('is the source of PLAN_METADATA.displayName for every plan code', () => {
    for (const code of PLAN_ORDER) {
      expect(PLAN_METADATA[code].displayName, code).toBe(planDisplayName(code));
    }
  });
});
