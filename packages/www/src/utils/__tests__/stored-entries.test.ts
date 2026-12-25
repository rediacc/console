import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/translations/en.json';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** Every file of the website that writes to the browser, with the names it writes. */
const WRITERS: Record<string, string[]> = {
  'src/components/BlogStickyBar.tsx': ['stickyBarDismissed'],
  'src/components/DocsPageActions.astro': ['rediacc_docs_ask_provider'],
  'src/components/DocsSidebar.astro': ['rediacc_docs_cat_', 'rediacc_docs_sub_'],
  'src/components/NewsletterReturnPopup.tsx': [
    'newsletterPopupDismissedUntil',
    'newsletterPopupSubscribed',
  ],
  'src/components/RegionPickerModal.tsx': ['rediacc_region'],
  'src/components/pricing/PricingSizeIt.astro': ['rediacc_pricing_size'],
  'src/components/solution-pages/LeadMagnetButton.tsx': ['leadMagnetButtonDismissed:'],
  'src/components/tutorial-video/preferences.ts': ['tvp-prefs'],
  'src/layouts/DocsLayout.astro': ['theme'],
  'src/scripts/consent.ts': ['rediacc_consent'],
  'src/utils/language-cookie.ts': ['rediacc_lang', 'rediacc_lang_answer'],
  'src/utils/place-store.ts': ['rediacc_place'],
};

describe('the Cookie Policy names what the website stores', () => {
  const policy = JSON.stringify(en.pages.cookiePolicy.sections.cookiesWeUse);

  it('no other file writes a cookie or browser storage', () => {
    const files = execFileSync(
      'grep',
      [
        '-rlE',
        String.raw`\.setItem\(|document\.cookie = |cookieStore\.set`,
        'src',
        'public/scripts',
      ],
      { cwd: root, encoding: 'utf8' }
    )
      .split('\n')
      .filter((file) => file && !file.includes('__tests__'))
      .sort((a, b) => a.localeCompare(b));
    expect(files).toEqual(Object.keys(WRITERS).sort((a, b) => a.localeCompare(b)));
  });

  it.each(Object.values(WRITERS).flat())('names %s', (name) => {
    expect(policy).toContain(`<code>${name}`);
  });

  it('names the signed-in hint, which the www Worker sets, and no visit entry in storage', () => {
    expect(policy).toContain('<code>rdc_signed_in</code>');
    expect(policy).not.toContain('__pa_');
    expect(readFileSync(`${root}public/scripts/tracker.js`, 'utf8')).not.toContain('Storage.');
  });
});
