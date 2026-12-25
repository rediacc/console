/**
 * i18n/translation-coverage, plural groups.
 *
 * A CLDR plural group counts once, by its `other` key, so ja/ko/zh (other alone) reach 100% against en's one/other, and ar's six categories do not inflate past it. The controls pin that a genuinely missing key and a wholly missing group still lower coverage.
 */

import path from 'node:path';

export const ruleId = 'i18n/translation-coverage';

const EN = JSON.stringify({ title: 'x', count: { one: 'a', other: 'b' } });

export default async ({ jsonRuleTester, runCases, withFixture }) => {
  const { translationCoverage } = await import('../i18n/translation-coverage.js');
  const results = [];

  const run = (label, locale, cases, { english = EN, ...more } = {}) => {
    const files = { 'en/emails.json': english, 'xx/other.json': '{}' };
    if (locale !== null) files['xx/emails.json'] = locale;
    return withFixture(files, (root) => {
      const filename = path.join(root, 'en', 'emails.json');
      const options = [{ localesDir: root, sourceLanguage: 'en', minimumCoverage: 100, ...more }];
      const withCtx = (list) => list.map((c) => ({ ...c, code: english, filename, options }));
      results.push(
        runCases(jsonRuleTester(), `${ruleId} (${label})`, translationCoverage, {
          valid: withCtx(cases.valid ?? []),
          invalid: withCtx(cases.invalid ?? []),
        })
      );
    });
  };

  // Fails before the change: 2 locale leaves against en's 3.
  run('ja other alone', JSON.stringify({ title: 'x', count: { other: 'b' } }), {
    valid: [{}],
  });

  // The same with flat forms, as the portal writes them: fails before the change, 2 keys against 3.
  const FLAT = JSON.stringify({ title: 'x', days_one: 'a', days_other: 'b' });
  run(
    'flat, other alone',
    JSON.stringify({ title: 'x', days_other: 'b' }),
    { valid: [{}] },
    { english: FLAT }
  );
  run(
    'control: a flat plural missing',
    JSON.stringify({ title: 'x' }),
    { invalid: [{ errors: [{ messageId: 'lowCoverage' }] }] },
    { english: FLAT }
  );

  // A file that the language leaves to English, and the same gap where nobody said so.
  run('English for now', null, { valid: [{}] }, { englishForNow: { xx: ['emails'] } });
  run('control: a missing file', null, { invalid: [{ errors: [{ messageId: 'missingFile' }] }] });

  // CONTROLS
  run('control: key missing', JSON.stringify({ count: { other: 'b' } }), {
    invalid: [{ errors: [{ messageId: 'lowCoverage' }] }],
  });
  run('control: whole group missing', JSON.stringify({ title: 'x' }), {
    invalid: [{ errors: [{ messageId: 'lowCoverage' }] }],
  });

  return results;
};
