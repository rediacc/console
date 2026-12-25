/**
 * Resolution of `{{t:namespace.key}}` placeholders in docs markdown.
 *
 * WHY THIS FILE EXISTS. The resolution used to live entirely inside
 * `remark-resolve-translations.ts`, which runs in Astro's markdown pipeline. That covers
 * the rendered page and nothing else. `scripts/generate-search-index.js` reads the same
 * markdown files independently, and it had no idea the placeholders existed, so every
 * locale's search index shipped the raw pattern to readers: 2,122 of them per index,
 * identical in all 13, a docs search for "backup" returning a title that was
 * a raw slot. Built HTML carried ZERO, which is exactly why it
 * survived: the surface everyone looks at was clean and the one nobody looks at was not.
 *
 * So the resolution is now in one place and both consumers import it. `.mjs` rather than
 * `.ts` because the generator is run as `node scripts/generate-search-index.js` from
 * `astro.config.mjs`, so it cannot import TypeScript; `heading-anchors.mjs` next door
 * already established that a plain-ESM plugin module imports cleanly from both the `.js`
 * generator and a `.ts` test.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALE_FORM } from '@rediacc/locales';

/** True when `dir` holds a readable package.json that declares `workspaces`. */
function declaresWorkspaces(dir) {
  try {
    return Boolean(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).workspaces);
  } catch {
    return false; // no readable package.json here
  }
}

/**
 * The monorepo root: the nearest ancestor whose package.json declares `workspaces`. Found by walking up
 * from this module and then from the working directory, because once Astro bundles the module
 * `import.meta.url` points into `dist/.prerender/chunks` and a fixed `../../..` lands in the wrong place.
 */
function findRepoRoot() {
  for (const start of [path.dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    for (let dir = start; ; dir = path.dirname(dir)) {
      if (declaresWorkspaces(dir)) return dir;
      if (path.dirname(dir) === dir) break;
    }
  }
  throw new Error('repo root not found: no ancestor package.json declares workspaces');
}

/**
 * @typedef {object} CatalogRoots
 * @property {string} cli the English catalog of rdc, one file
 * @property {string} site the directory of the website catalogs, one `<lang>.json` per language
 */

/** @type {Readonly<CatalogRoots>} */
export const CATALOG_ROOTS = Object.freeze({
  cli: path.join(findRepoRoot(), 'packages/cli/src/i18n/locales/en/cli.json'),
  site: path.join(findRepoRoot(), 'packages/www/src/i18n/translations'),
});

/** Language assumed when a document declares none. */
export const DEFAULT_LANGUAGE = 'en';

/**
 * The one place that says where the text of a slot comes from, per namespace.
 *
 * `cli` holds the texts of rdc itself. rdc is English, so these are English on the page of every language.
 * `cliReference` holds the frame of the command reference page (title, headings, table heads, labels, notes). It is a section of the website catalogs, so it follows the language of the page.
 *
 * `section` is the top-level key of the file that the slot key starts from; null means the file itself.
 *
 * @type {Record<string, (lang: string, roots: Readonly<CatalogRoots>) => { file: string, section: string | null }>}
 */
const NAMESPACES = {
  cli: (_lang, roots) => ({ file: roots.cli, section: null }),
  cliReference: (lang, roots) => ({
    file: path.join(roots.site, `${lang}.json`),
    section: 'cliReference',
  }),
};

/**
 * The catalog that fills the slots of one namespace on a page in `lang`, or null for an unknown namespace.
 *
 * @param {string} namespace
 * @param {string} lang
 * @param {Readonly<CatalogRoots>} [roots]
 * @returns {{ file: string, section: string | null } | null}
 */
export function slotSource(namespace, lang, roots = CATALOG_ROOTS) {
  return Object.hasOwn(NAMESPACES, namespace) ? NAMESPACES[namespace](lang, roots) : null;
}

/** file -> parsed catalog, or null when the file does not exist. */
const catalogCache = new Map();

/**
 * One parsed catalog. A missing file is null; a file that is not JSON throws, naming the file.
 *
 * @param {string} file
 * @returns {Record<string, unknown> | null}
 */
function loadCatalog(file) {
  if (!catalogCache.has(file)) catalogCache.set(file, readCatalog(file));
  return catalogCache.get(file);
}

/**
 * @param {string} file
 * @returns {Record<string, unknown> | null}
 */
function readCatalog(file) {
  // A dangling symlink has no stat either, so it reads as a missing file.
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`[translation-keys] cannot read the catalog ${file}`, { cause: error });
  }
}

const CATALOG_FILE = new RegExp(String.raw`^${LOCALE_FORM}\.json$`);

/**
 * The languages with a website catalog in `dir`, sorted; none when the directory is missing.
 *
 * @param {string} dir
 * @returns {string[]}
 */
function siteLanguages(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((file) => CATALOG_FILE.test(file));
  return files.map((file) => file.slice(0, -'.json'.length)).sort();
}

/**
 * Every text one namespace can show in `lang`, with the name of its catalog; empty when nothing holds any.
 *
 * @param {string} namespace
 * @param {string} lang
 * @param {Readonly<CatalogRoots>} roots
 * @returns {string}
 */
function namespaceTexts(namespace, lang, roots) {
  const { file, section } = NAMESPACES[namespace](lang, roots);
  const catalog = readCatalog(file);
  const texts = section === null ? catalog : catalog?.[section];
  return texts ? `${namespace}/${path.basename(file)}\0${JSON.stringify(texts)}\0` : '';
}

/**
 * Digest of every catalog text a slot can show. Astro's content store caches a doc's rendered body by the
 * markdown file's own digest, so a catalog key added AFTER the page was first built never reached
 * a kept build cache: the page stayed rendered with its raw `{{t:...}}` placeholder (13 locales of
 * cli-application, 2026-11-19, in the kept ci:quick clone). `astro.config.mjs` passes this digest
 * to the remark plugin as an option, Astro hashes the config, and a changed catalog clears the store.
 *
 * Only the sections named in NAMESPACES count: another text of a website catalog never reaches a slot and leaves the store alone.
 * A missing catalog adds nothing, and so does a missing section.
 *
 * @param {Readonly<CatalogRoots>} [roots] a parameter so a test can point it at a fixture
 * @returns {string}
 */
export function catalogDigest(roots = CATALOG_ROOTS) {
  const languages = [DEFAULT_LANGUAGE, ...siteLanguages(roots.site)];
  // A set, because a namespace that reads one file for every language gives the same texts each time.
  const texts = new Set(
    Object.keys(NAMESPACES).flatMap((namespace) =>
      languages.map((lang) => namespaceTexts(namespace, lang, roots))
    )
  );
  const hash = crypto.createHash('sha256');
  for (const text of texts) hash.update(text);
  return hash.digest('hex');
}

/**
 * Walk a dotted key path, e.g. `users.modals.createTitle`.
 *
 * @param {Record<string, unknown>} translations
 * @param {string} keyPath
 * @returns {string | null} the value only when it is a string; a branch is not a value.
 */
export function resolveKeyPath(translations, keyPath) {
  let current = translations;
  for (const key of keyPath.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key))
      return null;
    current = current[key];
  }
  return typeof current === 'string' ? current : null;
}

/**
 * The text of one slot key (`namespace.key.path`) on a page in `lang`, or null when nothing holds it.
 *
 * @param {string} slotKey
 * @param {string} lang
 * @param {Readonly<CatalogRoots>} [roots]
 * @returns {string | null}
 */
export function slotText(slotKey, lang, roots = CATALOG_ROOTS) {
  const [namespace, ...rest] = slotKey.split('.');
  const source = slotSource(namespace, lang, roots);
  const catalog = source && loadCatalog(source.file);
  if (!catalog || rest.length === 0) return null;
  const keyPath = source.section === null ? rest : [source.section, ...rest];
  return resolveKeyPath(catalog, keyPath.join('.'));
}

/** A slot, whatever stands in it: a key in a wrong form must reach the error below, not the reader. */
const SLOT = /\{\{t:([^{}]*)\}\}/;

/**
 * Does this text contain a slot?
 *
 * The regex has no `g` flag, because a shared `g` regex keeps `lastIndex` between calls and `.test()` then skips a text that matches.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function hasTranslationKeys(text) {
  return SLOT.test(text);
}

/**
 * Fill every slot in `text`.
 *
 * A slot without a text throws, and so stops the build: the reader of the page would see either the raw slot or a gap that looks intended.
 *
 * @param {string} text
 * @param {string} lang
 * @param {string} [filePath] for the error message only
 * @param {Readonly<CatalogRoots>} [roots]
 * @returns {string}
 */
export function replaceTranslationKeys(text, lang, filePath, roots = CATALOG_ROOTS) {
  const missing = new Set();
  const filled = text.replaceAll(new RegExp(SLOT, 'g'), (match, slotKey) => {
    const value = slotText(slotKey, lang, roots);
    if (value === null) missing.add(match);
    return value ?? match;
  });
  if (missing.size > 0) {
    throw new Error(
      `[translation-keys] no text for ${[...missing].join(', ')} in language '${lang}'` +
        (filePath ? ` (${filePath})` : '')
    );
  }
  return filled;
}

const LANGUAGE_LINE = new RegExp(String.raw`^language:\s*['"]?(${LOCALE_FORM})['"]?\s*$`, 'm');

/**
 * Pull `language:` out of a frontmatter block.
 *
 * @param {string} content raw file text, frontmatter included
 * @returns {string}
 */
export function extractLanguageFromContent(content) {
  const frontmatterMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!frontmatterMatch) return DEFAULT_LANGUAGE;
  const languageMatch = LANGUAGE_LINE.exec(frontmatterMatch[1]);
  return languageMatch ? languageMatch[1] : DEFAULT_LANGUAGE;
}
