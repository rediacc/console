/**
 * Controls for the per-locale scoping in `i18nJsonInstances` (scripts/data/source-rules.ts).
 *   npx tsx scripts/__tests__/source-rules.i18n-scope.test.ts
 * (vitest does not run at the repository root, so the assertions are plain node:assert.)
 */
import assert from 'node:assert/strict';
import { noUndefinedCliFlags } from '../../eslint-rules/i18n/no-undefined-cli-flags.js';
import {
  ACCOUNT_WEB_LOCALE_UNTRANSLATED_PATTERNS,
  i18nJsonInstances,
  RULE_INSTANCES,
  type RuleInstance,
} from '../data/source-rules.ts';

const DIR = 'x/locales';
const RULE = 'i18n/no-untranslated-values';

/** True when the no-untranslated-values instance covering `lang` allows `value`. */
function allows(
  instances: RuleInstance[],
  lang: string,
  value: string,
  dir: string = DIR
): boolean {
  const hits = instances.filter(
    (r) => r.ruleId === RULE && r.files.includes(`${dir}/${lang}/**/*.json`)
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

// (4) the plan names are product tier names, accepted in English by the account portal and email catalogs for every locale, and the pattern is anchored so a longer English value is still flagged
const ACCOUNT_DIR = 'private/account/src/i18n/locales';
const ACCOUNT_WEB_DIR = 'private/account/web/src/i18n/locales';
for (const lang of ['ar', 'de', 'ja', 'tr', 'zh']) {
  for (const name of ['Professional', 'Business', 'Enterprise']) {
    assert.equal(
      allows(RULE_INSTANCES, lang, name, ACCOUNT_WEB_DIR),
      true,
      `portal ${lang} allows ${name}`
    );
    assert.equal(
      allows(RULE_INSTANCES, lang, name, ACCOUNT_DIR),
      true,
      `emails ${lang} allows ${name}`
    );
  }
  for (const dir of [ACCOUNT_WEB_DIR, ACCOUNT_DIR]) {
    assert.equal(
      allows(RULE_INSTANCES, lang, 'Enterprise Edition', dir),
      false,
      `${dir} ${lang} still flags Enterprise Edition`
    );
  }
}

// (5) the German words that equal English are accepted for de only: Bank and Repositories in the account emails, Repositories in the account portal
for (const word of ['Bank', 'Repositories']) {
  assert.equal(allows(RULE_INSTANCES, 'de', word, ACCOUNT_DIR), true, `emails de allows ${word}`);
  for (const lang of ['fr', 'ja', 'ru']) {
    assert.equal(
      allows(RULE_INSTANCES, lang, word, ACCOUNT_DIR),
      false,
      `emails ${lang} still flags ${word}`
    );
  }
}
assert.equal(
  allows(RULE_INSTANCES, 'de', 'Repositories', ACCOUNT_WEB_DIR),
  true,
  'portal de allows Repositories'
);
for (const lang of ['fr', 'es', 'tr']) {
  assert.equal(
    allows(RULE_INSTANCES, lang, 'Repositories', ACCOUNT_WEB_DIR),
    false,
    `portal ${lang} still flags Repositories`
  );
}

// (6) the catalogs of rdc are English only: its rules read the English directory alone, and a flag of a translated command summary is held to its English in the portal
const CLI_DIR = 'packages/cli/src/i18n/locales';
const cliRules = RULE_INSTANCES.filter((r) => r.files.some((f) => f.startsWith(`${CLI_DIR}/`)));
assert.deepEqual(
  cliRules.map((r) => [r.ruleId, r.files]),
  [
    ['i18n/no-positional-cli-syntax', [`${CLI_DIR}/en/**/*.json`]],
    ['i18n/no-undefined-cli-flags', [`${CLI_DIR}/en/**/*.json`]],
  ]
);
assert.deepEqual(
  RULE_INSTANCES.filter((r) => r.ruleId === 'i18n/cli-flag-consistency').map((r) => r.files),
  [[`${ACCOUNT_WEB_DIR}/**/*.json`]]
);

// (6) a word is accepted only where the language spells it like English, and only as the whole value
const SAME_SPELLING: [dir: string, lang: string, word: string, other: string][] = [
  [ACCOUNT_WEB_DIR, 'de', 'Version', 'es'],
  [ACCOUNT_WEB_DIR, 'fr', 'Document', 'de'],
  [ACCOUNT_WEB_DIR, 'et', 'Number', 'de'],
  [ACCOUNT_WEB_DIR, 'es', 'Partners', 'de'],
  [ACCOUNT_WEB_DIR, 'it', 'Asia', 'fr'],
  [ACCOUNT_WEB_DIR, 'tr', 'Net', 'es'],
  [ACCOUNT_DIR, 'tr', 'Plan', 'de'],
  [ACCOUNT_DIR, 'fr', 'Contact', 'es'],
];
for (const [dir, lang, word, other] of SAME_SPELLING) {
  assert.equal(allows(RULE_INSTANCES, lang, word, dir), true, `${lang} allows ${word}`);
  assert.equal(allows(RULE_INSTANCES, other, word, dir), false, `${other} still flags ${word}`);
  assert.equal(allows(RULE_INSTANCES, lang, `${word} list`, dir), false, `${lang} flags more text`);
}

// (7) flags of virsh pass inside a quoted `sudo virsh` command only
function flagsReported(text: string): string[] {
  const rule = cliRules.find((r) => r.ruleId === 'i18n/no-undefined-cli-flags');
  const found: string[] = [];
  const context = {
    options: rule?.options ?? [],
    report: ({ data }: { data: { flag: string } }) => found.push(data.flag),
  };
  const member = {
    type: 'Member',
    name: { type: 'String', value: 'k' },
    value: { type: 'String', value: text },
  };
  const visit = noUndefinedCliFlags.create(context as never) as {
    Document: (node: unknown) => void;
  };
  visit.Document({ body: { type: 'Object', members: [member] } });
  return found;
}
assert.deepEqual(flagsReported("run 'sudo virsh undefine <vm> --remove-all-storage --nvram'"), []);
for (const text of [
  'pass --nvram',
  "run 'rdc cluster destroy --nvram'",
  "'sudo virsh list' --nvram",
]) {
  assert.deepEqual(flagsReported(text), ['--nvram'], text);
}

console.log('source-rules i18n scope controls: ok');
