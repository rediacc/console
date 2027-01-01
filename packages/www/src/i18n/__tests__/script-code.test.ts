/**
 * A language whose code names a script (`zh-Hant`) in every place that reads a language out of an address, a file name or a
 * cookie. Such a place that knows two letters only loses the language without an error: the page answers in English, or a
 * rule about the address does not apply.
 */
import { readFileSync } from 'node:fs';
import { KNOWN_LOCALES, LOCALE_FORM } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { isCareersPath } from '../../config/careers-switch';
import { contentFileInfo } from '../../plugins/heading-anchors.mjs';
import { langFromFilePath } from '../../plugins/remark-tutorial-embed';
import { extractLanguageFromContent } from '../../plugins/translation-keys.mjs';
import { consentCookie, isToolFreeAddress, parseAnswer } from '../../utils/consent';
import { sectionForPath } from '../../utils/marketing-host';

const publicScript = (name: string) =>
  readFileSync(new URL(`../../../public/scripts/${name}`, import.meta.url), 'utf8');
/** Matches no text. */
const NOTHING = '$^';
/** The pattern that a script of public/ writes out, because it imports nothing. */
const patternIn = (script: string, start: string) => {
  const from = script.indexOf(start);
  expect(from, start).toBeGreaterThan(0);
  const literal = /\/(\^(?:\\.|\[[^\]]*\]|[^/\\[])+)\//.exec(script.slice(from));
  return new RegExp(literal ? literal[1] : NOTHING);
};

describe.each(KNOWN_LOCALES)('%s', (code) => {
  it('has the form of a code', () => {
    expect(code).toMatch(new RegExp(`^${LOCALE_FORM}$`));
  });

  it('is read from the path and the head of a help page', () => {
    expect(contentFileInfo(`/x/src/content/docs/${code}/hub.md`)?.locale).toBe(code);
    expect(langFromFilePath(`/x/src/content/docs/${code}/hub.mdx`)).toBe(code);
    expect(extractLanguageFromContent(`---\ntitle: A\nlanguage: ${code}\n---\n`)).toBe(code);
  });

  it('is skipped in the address by the rules about pages', () => {
    const address = (path: string) => new URL(`https://www.rediacc.com/${code}${path}`);
    expect(isToolFreeAddress(address('/privacy-policy'))).toBe(true);
    expect(isToolFreeAddress(address('/pricing'))).toBe(false);
    expect(isCareersPath(`/${code}/work-with-us`)).toBe(true);
    expect(sectionForPath(`/${code}/docs/hub`)).toBe('docs');
    expect(
      patternIn(publicScript('contact-interceptor.js'), 'CONTACT_RE =').test(`/${code}/contact`)
    ).toBe(true);
    const solution = patternIn(publicScript('tracker.js'), 'const solution =');
    expect(solution.exec(`/${code}/solutions/encryption`)?.[1]).toBe('encryption');
  });

  it('comes back from the answer to the consent question', () => {
    const cookie = consentCookie({
      version: 3,
      tools: 'ab',
      lang: code,
      statistics: true,
      advertising: false,
      signal: false,
      now: new Date('2026-12-24T12:00:00Z'),
    });
    expect(parseAnswer(cookie)).toMatchObject({ version: 3, statistics: true, advertising: false });
  });
});
