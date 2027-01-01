import { describe, expect, it } from 'vitest';
import {
  exposurePolicySettings,
  judgeCopiesStart,
  judgeCopyState,
  NO_EXPOSURE_LIMITS,
  readExposureLimits,
} from '../../exposure/limit.js';
import { EXPOSURE_STATES } from '../../exposure/state.js';
import {
  computePosture,
  type ExposureCopiesStart,
  getSecuritySetting,
  planLevel,
  type SecuritySetting,
  tightenOnly,
} from '../security-levels.js';

function entry(key: string): SecuritySetting {
  const s = getSecuritySetting(key);
  if (!s) throw new Error(`${key} is not registered`);
  return s;
}

const NO_LIMIT = {
  'exposure.copiesStart': 'original',
  'exposure.autoClose': false,
  'exposure.appState': 'public',
};
const limited = (copiesStart: ExposureCopiesStart) => ({ ...NO_EXPOSURE_LIMITS, copiesStart });

describe('the registry entries of the exposure limits (PLAN-apps-on-the-internet, Design 7)', () => {
  it('are org settings that a team may only tighten, and Standard is no limit', () => {
    for (const [key, none] of Object.entries(NO_LIMIT)) {
      expect(entry(key).scope, key).toBe('org');
      expect(entry(key).tightenBy, key).toBe('team');
      expect(entry(key).levels?.standard, key).toBe(none);
    }
    expect(entry('exposure.copiesStart').direction).toEqual({
      order: ['closed', 'login', 'original'],
    });
    expect(entry('exposure.autoClose').direction).toBe('true-stricter');
    expect(entry('exposure.appState').direction).toEqual({ order: EXPOSURE_STATES });
  });

  it('are moved by no preset and leave the posture alone', () => {
    expect(planLevel(NO_LIMIT, 'strict').changes).toEqual([]);
    expect(computePosture(NO_LIMIT, 'strict').label).toBe('strict');
  });
});

describe('a value of an app under the limit of the organization', () => {
  it('CONTROL: a value more open than the limit is refused and both values are named', () => {
    expect(judgeCopyState(limited('login'), 'public')).toEqual({
      ok: false,
      code: 'FLOOR_LOOSER',
      key: 'exposure.copiesStart',
      floor: 'login',
      requested: 'public',
    });
    expect(judgeCopiesStart(limited('closed'), 'login', 'public')).toMatchObject({
      ok: false,
      floor: 'closed',
      requested: 'login',
    });
    expect(tightenOnly(entry('exposure.autoClose'), true, false)).toMatchObject({
      ok: false,
      floor: true,
      requested: false,
    });
  });

  it('a value as strict or stricter passes, the private network included', () => {
    for (const state of ['login', 'private', 'closed'] as const) {
      expect(judgeCopyState(limited('login'), state), state).toEqual({ ok: true, value: state });
    }
  });

  it('"like the original" is judged by the state of the original', () => {
    for (const state of ['login', 'private', 'closed'] as const) {
      expect(judgeCopiesStart(limited('login'), 'original', state).ok, state).toBe(true);
    }
    // What could not be read may be open.
    for (const state of ['public', 'unknown'] as const) {
      expect(judgeCopiesStart(limited('login'), 'original', state), state).toMatchObject({
        ok: false,
        floor: 'login',
        requested: 'original',
        state,
      });
    }
  });

  it('without a limit every value passes', () => {
    expect(judgeCopyState(NO_EXPOSURE_LIMITS, 'public').ok).toBe(true);
    for (const state of ['public', 'unknown'] as const) {
      expect(judgeCopiesStart(NO_EXPOSURE_LIMITS, 'original', state).ok, state).toBe(true);
    }
  });
});

describe('the limits in the settings of a signed policy', () => {
  it('go in and come out under the three registered keys', () => {
    const limits = { copiesStart: 'login', autoClose: true, appState: 'public' } as const;
    const settings = exposurePolicySettings(limits);
    expect(Object.keys(settings)).toEqual(Object.keys(NO_LIMIT));
    expect(readExposureLimits(JSON.parse(JSON.stringify(settings)))).toEqual(limits);
  });

  it('a policy without the keys sets no limit', () => {
    expect(readExposureLimits({ other: 1 })).toEqual(NO_EXPOSURE_LIMITS);
  });

  it('a value this version does not know reads as the strictest, never as open', () => {
    for (const unread of ['somebody', null, 7, {}, 'constructor']) {
      expect(
        readExposureLimits({
          'exposure.copiesStart': unread,
          'exposure.autoClose': unread,
          'exposure.appState': unread,
        })
      ).toEqual({ copiesStart: 'closed', autoClose: true, appState: 'closed' });
    }
  });
});
