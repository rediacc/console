# i18n conventions (read this before touching translations)

This repo localizes the website (`packages/www`), the portal and the mails (`private/account`) into every language of `packages/locales/site-locales.json`. rdc and renet are English only, except the consent texts of rdc (below). **English is the single source of truth**; every other locale is derived from it. These conventions exist so that AI sessions and humans keep translations aligned and cheap to maintain. The i18n CI gates enforce them: the `quality-i18n` lane and `npm run check:lint`. Replay the lane's `check:ci-i18n-*` gates locally with `npm run ci -- --only 'check:ci-i18n-*'`; `--lane` needs a sharded lane, and `quality-i18n` has no shard manifest.

## 1. English is the source — keep it natural, then lock it

- English (`packages/www/src/i18n/translations/en.json`) must read as **natural, daily
language**: grade 5-7 for marketing copy; precise and technical for docs. Clear, natural English is easier to translate well; convoluted or jargon-heavy English produces awkward translations.
- English is optimized **first**, then **locked**: after any English value change, run
`npm run i18n:generate-hashes` (updates `.translation-hashes.json`, the per-key English CRC32 manifest) so the freshness gates pass. The bare form rewrites every surface's manifest; `npm run i18n:generate-hashes -- --surface <name>` (`www`, `account-web`, `account-emails`, repeatable, unknown names are an error) rewrites only that surface's manifest and prints the manifests written, which keeps parallel translators on different surfaces from colliding.
- Every English change cascades to every other language. Avoid churning English after
translating — it re-stales the translations of the changed keys.

## 2. Translations are NATURALIZED, not literal

- A translation must read the way a **native speaker actually talks**, not a
word-for-word rendering. Example (Turkish `hero.title`):
  - English: `Clone Production.`
  - Literal (wrong): `Üretimi Klonla.`
  - Natural (right): `Canlı Ortamı Klonla.`
- Restructure word order, idioms, and sentence shape freely so it sounds native.
Avoid calques and machine-translation stiffness.
- **Do not hand-translate literally or bulk machine-translate.** Use the
naturalization pipeline at `private/growth/i18n_pipeline/` (or hand-write natural copy).

### Model: use haiku (cheapest) — IMPORTANT for cost

- Run the pipeline with **`--model haiku`**. It is the default and the cheapest
capable model, and it produced good results for English and Turkish. The naturalization ledger records the model used per language (`$meta.models` in `.naturalized-hashes.json`).
- Only bump to `--model sonnet` / `--model opus` for a specific language whose haiku
output reads awkward (the judge's `naturalness` score is the signal). Do not default to the expensive models — translations run once for each language, so model cost compounds.

## 3. What must be preserved verbatim in a translation

- Every `{{placeholder}}` (exact name + braces) — enforced by `interpolation-consistency`.
- Every HTML tag (`<a href=…>`, `<code>…`), number, currency, and product name
(Rediacc, Docker, btrfs, LUKS, GitLab, NIS2, …).
- Keys, key order, and structure mirror English exactly. Change **values only** —
never add/remove/rename keys (enforced by `cross-language-consistency`, `sorted-keys`, `translation-coverage`).
- A translation must differ from English (enforced by `no-untranslated-values`) and be
non-empty (`no-empty-translations`).

## 4. When English changes: re-translate ONLY the delta (do not re-do everything)

The pipeline tracks, per `(language, key)`, the English CRC32 each translation was last naturalized against, in a committed ledger: `packages/www/src/i18n/translations/.naturalized-hashes.json`.

Workflow after an English edit:
1. `npm run i18n:generate-hashes` — refresh the English hash manifest.
2. `npm run i18n:naturalize-status` — see exactly which keys went **stale** (English
changed since they were naturalized) and which are **never naturalized**.
3. Re-naturalize **only the changed keys** via `private/growth/i18n_pipeline`
(`./run.sh --lang <lang> --surface <surface>`). The pipeline reads the ledger and **skips keys whose English is unchanged**, so you never pay to redo finished work. Use `--force` only for a deliberate full re-run.

`check-i18n-naturalization` is a **blocking** CI gate (`check:ci-i18n-naturalization`, its own `quality-i18n` step): it fails when a key that was already naturalized has gone stale. It does **not** fail keys that were never naturalized (that backlog shrinks as more languages/surfaces are done).

Keys outside the pipeline's surfaces (legal pages, `legal.consent`, `footer.legalLinks`) are naturalized by hand, and `npx tsx scripts/gen/i18n-stamp-keys.ts --prefix <key-prefix> [--lang <l>] [--write]` records their fingerprint so `check-i18n-ledger-growth` accepts them. It lists without `--write`, appends only keys with no ledger entry (an existing entry, stale or fresh, is never rewritten), refuses an empty prefix, and refuses a key whose locale value is missing, carries a different `{{placeholder}}` set, or is identical to English outside `.id`/`.slug` anchors and letter-free values.

## The consent texts of rdc

rdc is English. Only a text by which a person agrees to something is translated: it lives in `legal.consent` of the website catalogs, and rdc shows it in the consent language (`--lang`, `REDIACC_LANG`, the saved setting, the system language, English). To add one:

1. Add the key, for example `cliUsageQuestion`, to `legal.consent` of every `packages/www/src/i18n/translations/<locale>.json` with legal texts of its own: plain text without HTML, with the same `{{tokens}}` in every language.
2. Add the same name to `CLI_CONSENT_TEXT_NAMES` in `scripts/gen/gen-legal.ts`. `CONSENT_KEYS` stays untouched: its keys are the acceptance methods the account server knows.
3. Run `npx tsx scripts/gen/gen-legal.ts --write`, which renders the text into `packages/shared/src/legal/consent.generated.ts`, and build `packages/shared`.
4. Run `npm run i18n:generate-hashes -- --surface www` and `npx tsx scripts/gen/i18n-stamp-keys.ts --prefix legal.consent.<key> --write`.
5. Show it with `consentText('<key>', { token: value })` from `packages/cli/src/i18n/consent.ts`, never with `t()`. A token without a value throws.
6. Store `consentLanguage()` (`packages/cli/src/services/core/context-language.ts`) beside a saved answer, and send that stored language later. An rdc from before the field drops it when it writes the same config; the language of the day is sent then.
7. `npm run check:ci-terms-version` fails when a language with legal texts of its own lacks the text (the others show the English one), and on a different token or an HTML tag; `npm run check:ci-locale-values` and `npm run check:cli-docs` fail on a flag or an `rdc` command that differs from the English.

## The command texts of the portal and the website

- The console of the portal shows a translated summary of each command and the reason why a command cannot run there. These texts are the portal's own: `private/account/web/src/i18n/locales/<language>/commandTexts.json`. After a summary changes in rdc, `npx tsx scripts/sync-command-texts.ts` in `private/account` takes over the English, drops each translation of a changed text and lists what to translate; it exits 1 until every language has its text, and the hashes are regenerated after that. Option help, long descriptions and examples are English there.
- The command reference of the website keeps its title, headings and table heads in every language (`cliReference` in the website catalogs). Its command texts come from the English `packages/cli/src/i18n/locales/en/cli.json`.

## Legal texts have a register of their own

`check:ci-legal-translations` knows for every part of a legal text and every language which original its translation was made from. Writing the hash manifests again does not turn it green. After a change of a legal text run `npm run legal:translations -- work --out <file>`, fill in the answers, then `npm run legal:translations -- take <file> --reader "<name>"`; `scripts/gen/legal-translations.ts` lists the other commands. The texts are in `.ci/config/legal-texts.json`.

## 5. For AI sessions specifically

- Never bulk-replace a locale file with literal/machine translations.
- Respect the ledger: if `npm run i18n:naturalize-status` shows a key as naturalized
and not stale, leave it alone.
- If you change English, follow the §4 workflow (regenerate hashes, run the pipeline on
the delta) — do not hand-fix the locale files one by one.
- Preserve every placeholder/HTML/number/product name; keep keys and order intact.

Pipeline + tooling: `private/growth/i18n_pipeline/README.md`, `npm run i18n:generate-hashes`, `npm run i18n:sync`, `npm run i18n:naturalize-status`.

## Never glue a case suffix onto a placeholder in an agglutinative language

`{{placeholder}}` values are runtime-unknown, and in Turkish, Estonian, Finnish and Hungarian the correct suffix depends on the sounds of the word it attaches to. Turkish vowel harmony picks `'a` or `'e` from the last vowel, so `{{provider}}'a sor` is right for one provider name and wrong for the next -- and no gate can catch it, because the string is only assembled at render time
with a value nobody validated.

Use a POSTPOSITION or a separate word instead, which is invariant:

    tr   {{provider}} ile sor        not  {{provider}}'a sor
    et   {{provider}} käest          not  a glued case ending

This reads slightly more formal than a native speaker's first instinct, and that is the trade being made deliberately: mildly formal everywhere beats grammatically wrong for half the values. Do not "improve" these back to a glued suffix without first bounding the set of values the placeholder can take.

Recorded 2026-08-23, after the reviewing session flagged `{{provider}} ile sor` as possibly unnatural and the translating agent's reason turned out to be the stronger one.

## A locale value byte-identical to English is a finding, even when the words are borrowed

`check-translation-completeness` counts an identical string as untranslated, and it is right to. German legitimately borrows "CLI", "Backup", "Standards" and "Frameworks", but keeping the English `&` too made whole values identical to their English source. The fix is not to abandon the loanword; it is to write the rest of the string in the target language:

    "CLI & Tools"              ->  "CLI und Tools"
    "Backup & Migration"       ->  "Backup und Migration"
    "Standards & Frameworks"   ->  "Standards und Frameworks"

A genuine coincidence can also trip this -- French `Architecture` is spelled exactly as the English -- and the answer there is the same: pick the phrasing a native technical document would use (`Architecture système`) rather than suppressing the check.
