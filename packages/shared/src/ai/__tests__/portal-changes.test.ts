/** Only a setting and a value of the list make a proposal; whatever else a text holds makes none. */
import { describe, expect, it } from 'vitest';
import { getSecuritySetting } from '../../policy/security-levels.js';
import { stricterOrEqual } from '../../policy/setting-strictness.js';
import { changeForm, PORTAL_CHANGES, portalChangeOf } from '../portal-changes.js';

describe('portalChangeOf', () => {
  it('knows a setting with one of its values', () => {
    expect(portalChangeOf('/account/change/language/de')).toEqual({ id: 'language', value: 'de' });
    expect(portalChangeOf('/account/change/look/dark')).toEqual({ id: 'look', value: 'dark' });
    expect(portalChangeOf('/account/change/popups/off')).toEqual({ id: 'popups', value: 'off' });
    expect(portalChangeOf('/account/change/language/zh-hant')?.value).toBe('zh-Hant');
  });

  it.each([
    '/account/change/two-factor/off',
    '/account/change/language',
    '/account/change/language/klingon',
    '/account/change/language/de/../../../admin',
    '/account/change/popups/on/off',
    '/account/settings/language',
    'https://evil.example/account/change/language/de',
  ])('makes nothing of %s', (path) => {
    expect(portalChangeOf(path)).toBeUndefined();
  });

  const tightening = PORTAL_CHANGES.flatMap((change) =>
    'tightens' in change
      ? change.values.map((value) => ({ id: change.id, value, setting: change.tightens }))
      : []
  );

  it.each(tightening)(
    '$id/$value is stricter than the standard level; what an organization has already is judged by the server',
    (change) => {
      const setting = getSecuritySetting(change.setting);
      if (!setting?.levels) throw new Error(`${change.setting} has no levels`);
      const asked = change.value === 'on' ? true : Number(change.value);
      expect(asked).not.toEqual(setting.levels.standard);
      expect(stricterOrEqual(setting.direction, asked, setting.levels.standard)).toBe(true);
    }
  );

  it("the person's own settings touch neither safety nor money nor people", () => {
    const own = PORTAL_CHANGES.filter((change) => !('tightens' in change));
    const all = own.map(({ id, name, words }) => `${id} ${name} ${words}`).join(' ');
    expect(all).not.toMatch(
      /factor|password|passkey|member|role|admin|plan|credit|invoice|vault|token/i
    );
  });

  it('tells the model the form and the values', () => {
    expect(changeForm(PORTAL_CHANGES[1])).toContain('(/account/change/look/<value>)');
    expect(changeForm(PORTAL_CHANGES[1])).toContain('light or dark or system');
  });
});
