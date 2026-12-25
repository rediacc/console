import { SITE_LOCALES } from '@rediacc/locales';
import { WK_CONTACT_EMAIL } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { CONSENT_TOOLS } from '../../config/consent-tools';
import { createTranslator } from '../../i18n/utils';
import { CONSENT_DAYS } from '../consent';
import { withConfiguredTools } from '../consent-sections';

type Sections = Record<
  string,
  {
    items?: string[];
    subsections?: Record<string, { title: string; content: string[]; items?: string[] }>;
  }
>;
const sectionsOf = (lang: (typeof SITE_LOCALES)[number], page: 'cookiePolicy' | 'privacyPolicy') =>
  createTranslator(lang).to(`pages.${page}.sections` as never) as unknown as Sections;

describe.each(SITE_LOCALES)('the consent texts in %s', (lang) => {
  const { t } = createTranslator(lang);
  const cookie = sectionsOf(lang, 'cookiePolicy');
  const tools = cookie.cookiesWeUse.subsections?.consentTools;
  const privacy = sectionsOf(lang, 'privacyPolicy').informationWeCollect.subsections?.cookies;

  it('say where the settings are, with the words of the button', () => {
    const settings = t('consent.settings');
    expect(settings).not.toBe('consent.settings');
    for (const text of [t('consent.withdraw'), tools?.content[0], privacy?.content[1]])
      expect(text).toContain(settings);
  });

  it('describe every tool, the answer cookie and how long it lasts', () => {
    expect(tools?.title).toContain('3.6');
    expect(tools?.items).toHaveLength(CONSENT_TOOLS.length + 1);
    for (const { name } of [...CONSENT_TOOLS, { name: 'Cloudflare Zaraz' }])
      expect(tools?.items?.filter((item) => item.startsWith(`<strong>${name}<`))).toHaveLength(1);
    expect(tools?.content.join()).toContain('<code>rediacc_consent</code>');
    expect(tools?.content[1]).toContain(String(CONSENT_DAYS));
  });

  it('name the providers in every form of the question', () => {
    for (const key of ['both', 'statistics', 'advertising'] as const)
      expect(t(`consent.text.${key}` as never, { providers: 'X & Y' })).toContain('X & Y');
  });

  it('say openly that Cloudflare Web Analytics runs without a question, and how to stop it', () => {
    const analytics = sectionsOf(lang, 'privacyPolicy').informationWeCollect.subsections;
    const both = [
      (cookie.analytics as { content2?: string[] }).content2 ?? [],
      analytics?.analyticsData.content ?? [],
    ];
    for (const texts of both) {
      const about = texts.filter((text) => text.includes('static.cloudflareinsights.com'));
      expect(about).toHaveLength(2);
      expect(about[0]).toContain('Cloudflare Web Analytics');
      expect(about[1]).toContain(t('consent.settings'));
      expect(about[1]).toContain(WK_CONTACT_EMAIL);
    }
    // Where a text says that tools wait for a yes, it names this exception.
    for (const text of [cookie.whatWeDontUse.items?.[0], privacy?.content[1]])
      expect(text).toContain('Cloudflare Web Analytics');
    expect(tools?.items?.join()).not.toContain('Cloudflare Web Analytics');
    expect(JSON.stringify(createTranslator(lang).to('consent' as never))).not.toContain(
      'Cloudflare'
    );
  });

  it('show only the configured tools, and no section without one', () => {
    const items = (id: string) =>
      withConfiguredTools(
        cookie,
        CONSENT_TOOLS,
        CONSENT_TOOLS.filter((tool) => tool.id === id)
      ).cookiesWeUse.subsections?.consentTools.items?.map(
        (item) => /^<strong>(.*?)<\/strong>/.exec(item)?.[1]
      );
    expect(items('ga4')).toEqual(['Cloudflare Zaraz', 'Google Analytics 4']);
    const none = withConfiguredTools(cookie, CONSENT_TOOLS, []);
    expect(Object.keys(none.cookiesWeUse.subsections ?? {})).not.toContain('consentTools');
    expect(JSON.stringify(none)).not.toMatch(/Google|Zaraz|LinkedIn|Meta Pixel|Facebook/);
  });
});
