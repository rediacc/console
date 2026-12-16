import { PLAN_DISPLAY_NAMES } from '@rediacc/shared/subscription';
import { describe, expect, it } from 'vitest';
import { planName } from '../plan-name.js';

describe('the CLI plan name', () => {
  it('reads every public name from the catalog, matching the shared English names', () => {
    expect(planName('FREE')).toBe(PLAN_DISPLAY_NAMES.FREE.name);
    expect(planName('COMMUNITY')).toBe(PLAN_DISPLAY_NAMES.COMMUNITY.name);
    expect(planName('PROFESSIONAL')).toBe(PLAN_DISPLAY_NAMES.PROFESSIONAL.name);
    expect(planName('PROFESSIONAL', 'free-eligible')).toBe(
      PLAN_DISPLAY_NAMES.PROFESSIONAL_FREE.name
    );
    expect(planName('BUSINESS')).toBe(PLAN_DISPLAY_NAMES.BUSINESS.name);
    expect(planName('ENTERPRISE')).toBe(PLAN_DISPLAY_NAMES.ENTERPRISE.name);
  });

  it('passes an unknown or missing code through instead of a wrong name', () => {
    expect(planName('PLATINUM')).toBe('PLATINUM');
    expect(planName('-')).toBe('-');
    expect(planName(undefined)).toBe('');
  });
});
