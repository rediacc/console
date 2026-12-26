# @rediacc/locales

The one declaration of the site's locale set.

## The list and its stages

`site-locales.json` holds one entry for each language: its code, its own name, the flag, the tags and a `stage`.

- `hidden`: planned. No page, address, menu, sitemap or mail shows it. The checks of texts pass over it, so its texts may be half written, until it opens or until `--locale` names it: `npx tsx scripts/gates/check-translation-completeness.ts --locale pl` and `npx tsx scripts/gates/check-glossary.ts --locale pl` judge that one language, hidden or open. Only `KNOWN_LOCALES` names it: for the checks of the list itself, and for reading a tag.
- `open`: website, portal, orders, mails and legal pages speak it.
- `englishForNow` names the surfaces (`search`, `docs`, `blog`, `media`, `cli` for the command reference, `agent`, `operator`) that answer in English until their texts follow. It may already stand on a hidden entry.

To open a language, set its `stage` to `open` and run `npx tsx scripts/gen/gen-locale-list.ts`. It writes the literals and static imports that follow from the list. `npm run check:ci-locale-sources` is red while one of them is stale or a text of an open language is missing.

`SITE_LOCALES` are the open languages, `KNOWN_LOCALES` all of them, `localesOn('docs')` those with texts of their own on a surface, and `localeStage('pl', 'docs')` answers for one. To read a tag from a cookie, a header or a setting, use `matchLanguage` in `@rediacc/shared/i18n/types`: `zh-Hant` is a text of its own and never falls back to `zh`.

## Why a package, not a file

Consumers include eleven `node`-run `.js` scripts, Astro/Vite, `tsx` scripts, two Cloudflare workers and the bundled CLI. A bare specifier into a workspace package resolves for every one of them with no build ordering. `packages/shared` could not host it: its exports resolve through `./dist/`, so a build-less consumer would need a build first. A
repo-root file could not either: `rootDir: "./src"` in the shared and cli tsconfigs makes a relative import out of `src` either fail to compile or emit a path that breaks at runtime.

## Subsets

Deliberate subsets stay at their own call sites and are built with `subset()`, which throws on an unknown code. "Which locales have media published to R2" is a fact about a bucket, not about the site; hoisting it here would make this file lie.

## The Python repos are NOT gated by console CI

`private/generative` and `private/growth` are separate, gitignored repos. They read `site-locales.json` through a loader that RAISES if the file or a code is missing. Console CI cannot see them, and no gate here covers them — do not assume otherwise.

Some Python lists are deliberately NOT derived from this file: `engine_qwen.py`'s `LANGUAGE_LABELS`, `asr.py`'s `language_map` and `tts_bridge.py`'s `ASR_CAPTION_LANGS` describe what third-party MODELS can voice or align, not what the site ships. Folding those into a site-locale source is the category error that produced the wrong-language-audio bug.
