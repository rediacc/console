/**
 * Controls for the per-locale scoping in `i18nJsonInstances` (scripts/data/source-rules.ts).
 *   npx tsx scripts/__tests__/source-rules.i18n-scope.test.ts
 * (vitest does not run at the repository root, so the assertions are plain node:assert.)
 */
import assert from 'node:assert/strict';
import {
  ACCOUNT_WEB_LOCALE_UNTRANSLATED_PATTERNS,
  i18nJsonInstances,
  type RuleInstance,
} from '../data/source-rules.ts';

const DIR = 'x/locales';
const RULE = 'i18n/no-untranslated-values';

/** True when the no-untranslated-values instance covering `lang` allows `value`. */
function allows(instances: RuleInstance[], lang: string, value: string): boolean {
  const hits = instances.filter(
    (r) => r.ruleId === RULE && r.files.includes(`${DIR}/${lang}/**/*.json`)
  );
  assert.equal(hits.length, 1, `exactly one ${RULE} instance covers ${lang}`);
  const opts = hits[0].options?.[0] as { allowedPatterns: string[] };
  return opts.allowedPatterns.some((p) => new RegExp(p).test(value));
}

// (1) an unknown locale code throws with the guard's message
assert.throws(
  () => i18nJsonInstances({ localesDir: DIR, localeUntranslatedPatterns: { xx: ['^a$'] } }),
  /localeUntranslatedPatterns names 'xx', which is not a non-English locale/
);

// control: a known locale passes the guard
assert.doesNotThrow(() =>
  i18nJsonInstances({ localesDir: DIR, localeUntranslatedPatterns: { it: ['^Job$'] } })
);

// (2) scoped values are accepted for `it` and still flagged for another locale
const scoped = i18nJsonInstances({
  localesDir: DIR,
  localeUntranslatedPatterns: ACCOUNT_WEB_LOCALE_UNTRANSLATED_PATTERNS,
});
for (const word of ['Job', 'Account', 'Home']) {
  assert.equal(allows(scoped, 'it', word), true, `it allows ${word}`);
  assert.equal(allows(scoped, 'de', word), false, `de still flags ${word}`);
}

// (3) the shared word Terminal is accepted for the locales that spell it so, and still flagged for the ones that translate it
for (const lang of ['de', 'es', 'et', 'fr', 'pt', 'tr']) {
  assert.equal(allows(scoped, lang, 'Terminal'), true, `${lang} allows Terminal`);
}
for (const lang of ['it', 'ja', 'ko', 'ru', 'zh', 'ar']) {
  assert.equal(allows(scoped, lang, 'Terminal'), false, `${lang} still flags Terminal`);
}

console.log('source-rules i18n scope controls: ok');
