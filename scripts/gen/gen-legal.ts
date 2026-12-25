#!/usr/bin/env tsx
/**
 * gen-legal -- one version and one hash per legal document, taken from the published text
 * (agent/plans/PLAN-terms-acceptance.md Design 2).
 *
 * INPUTS
 *   .ci/config/legal-documents.json   hand-edited: per document, its www page, its catalog key
 *                                     under `pages.` of en.json, and its versions
 *                                     {version, effective, material, sha256}; and
 *                                     `consent.usOptOut`, the switch for the opt-out sentence of
 *                                     the US web notice
 *   packages/www/src/i18n/translations/<locale>.json
 *                                     the English text of every document, and the
 *                                     `legal.consent.*` notices of every locale
 *   packages/shared/src/legal/entity.generated.json
 *                                     the contracting entity (`./run.sh legal-entity sync`)
 *
 * OUTPUTS (--write)
 *   packages/www/public/legal/archive/<doc>-<version>.txt
 *       the canonical English text of a version, written once, never rewritten
 *   packages/www/public/legal/archive/<doc>-<version>.<lang>.txt
 *       its translation, where the version declares one (see below)
 *   packages/shared/src/legal/documents.generated.ts
 *   packages/shared/src/legal/consent.generated.ts
 *   packages/shared/src/legal/subprocessors.generated.ts
 *       the subprocessors of the Data Processing Agreement: per version in English, read from its archive, and the
 *       newest list in every language, for the notice mail. An entry with an open place is refused
 *   and the `sha256` of a version whose manifest entry has none, filled from its archive
 *
 * THE CANONICAL RENDER. A document renders the way its page reads: the hero title and effective
 * date, then each section in `orderedKeys` order (title, paragraphs, items, subsections in
 * `orderedKeys` order, trailing paragraphs), then the contact block. Entity tokens
 * (`{{legalName}}` ...) are substituted from the projection; tags are reduced to text and a link
 * keeps its target as `text <url>`; LF line endings, UTF-8. An unknown `{{token}}` refuses the
 * render rather than archiving a placeholder.
 *
 * THE COUNTRY OF THE COMPANY RECORD (packages/www/src/lib/seller-texts.ts). en.json holds texts written
 * for one country. If the record names a country with texts of its own, every document renders from
 * packages/www/src/i18n/seller-texts/<country>/<key>.en.json instead, and the newest version must
 * carry `"seller": "<country>"`.
 *
 * A TRANSLATION THAT CAN COUNT. Where the law of a country asks for its own language, an order rests on the archived text in
 * that language (packages/shared/src/locale/legal-language.ts). `"translations": {"fr": ""}` in the newest version archives
 * the French text and fills the hash. It is refused while the register of translations calls that text out of date, and
 * from then on a change of the French words needs a new version, as a change of the English ones does.
 *
 * THE CONSENT NOTICES (agent/plans/PLAN-terms-region-notice.md Design 1 and 2). Every notice is
 * stored as the same `toText` render, so a link keeps its target as `text <url>`. The web checkbox
 * has two variants: DEFAULT is the `webCheckbox` label alone, US is that label, a newline, then the
 * `webUsNotice` line. `{{OPT_OUT_SENTENCE}}` in the US line is empty while `consent.usOptOut` is
 * false, and a sentence break plus `legal.consent.usOptOutSentence` while it is true; the switch is
 * build-time because the stored text and its sha256 come from the generated module.
 * `CONSENT_MARKUP` keeps the label and the US line with their `<a>` tags for the portal.
 * `CLI_CONSENT_TEXTS` holds the consent texts only rdc shows, named by `CLI_CONSENT_TEXT_NAMES`.
 *
 * `--from-ref <ref>` renders from `git show <ref>:packages/www/src/i18n/translations/en.json`,
 * so a version can be archived from the text it was published with (E4 archives the ToS as
 * 2026-03-15 from main, before the rewrite lands).
 *
 * Without --write it prints what it would write and exits 0. `check:ci-terms-version` imports
 * `buildOutputs` and compares, so the gate and the generator cannot disagree about a byte.
 *
 * Usage: npx tsx scripts/gen/gen-legal.ts [--write] [--from-ref <ref>]
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import { SITE_LOCALES, type SiteLocale } from '@rediacc/locales';

import {
  type LegalTranslationState,
  statedInForce,
} from '../../packages/shared/src/locale/legal-translations.ts';
import {
  activeSellerText,
  type SellerTextDocument,
  sellerTextCountry,
} from '../../packages/www/src/lib/seller-texts.ts';
import { orderedKeys } from '../../packages/www/src/utils/legal-order.ts';
import { sellerTokens } from '../../packages/www/src/utils/seller-tokens.ts';

export const MANIFEST_REL = '.ci/config/legal-documents.json';
export const TRANSLATION_STATE_REL = 'packages/shared/src/legal/legal-translations.generated.json';
export const TRANSLATIONS_REL = 'packages/www/src/i18n/translations';
export const SELLER_TEXTS_REL = 'packages/www/src/i18n/seller-texts';
export const ENTITY_REL = 'packages/shared/src/legal/entity.generated.json';
export const ARCHIVE_REL = 'packages/www/public/legal/archive';
export const DOCUMENTS_TS_REL = 'packages/shared/src/legal/documents.generated.ts';
export const CONSENT_TS_REL = 'packages/shared/src/legal/consent.generated.ts';
export const SUBPROCESSORS_TS_REL = 'packages/shared/src/legal/subprocessors.generated.ts';
export const WELL_KNOWN_REL = 'packages/shared/src/config/well-known.generated.ts';

/** The site locales, from the single source in packages/locales. */
export const LOCALES = SITE_LOCALES;

/** The languages with legal texts of their own; every other reader gets the English ones (.ci/config/legal-texts.json). */
export function legalLocales(root: string): readonly SiteLocale[] {
  const { texts } = readJson<{ texts: { id: string; languages: string[] }[] }>(
    path.join(root, '.ci/config/legal-texts.json')
  );
  const terms = texts.find((text) => text.id === 'terms-of-service');
  if (!terms) throw new LegalError('.ci/config/legal-texts.json has no terms-of-service');
  return LOCALES.filter((locale) => locale === 'en' || terms.languages.includes(locale));
}

/** Those of `locales` with legal texts of their own; all of them in a fixture without the list of legal texts. */
export function withLegalTexts(root: string, locales: readonly string[]): readonly string[] {
  if (!fs.existsSync(path.join(root, '.ci/config/legal-texts.json'))) return locales;
  const legal: readonly string[] = legalLocales(root);
  return locales.filter((locale) => legal.includes(locale));
}

/** Acceptance method -> its notice key under `legal.consent` of every catalog. The unattended flag's notice is the refusal text that names the flag. */
export const CONSENT_KEYS = {
  'web-checkbox': 'webCheckbox',
  'cli-prompt': 'cliPrompt',
  'cli-flag-unattended': 'cliRefusal',
} as const;
export type AcceptanceMethod = keyof typeof CONSENT_KEYS;

/**
 * The other texts by which a person agrees to something in rdc, each name being its key under
 * `legal.consent`. They are no acceptance methods, so they stay out of CONSENT_KEYS, whose keys the
 * account server knows. The text is emitted as written: rdc fills the tokens when it shows it.
 */
export const CLI_CONSENT_TEXT_NAMES = [
  'cliTermsDeclined',
  'cliTermsUpcoming',
  'cliContactNotice',
  'cliContactQuestion',
  'cliContactDeclined',
  'cliPlaceStatement',
  'cliClosedPlace',
  'cliUpdateClosedPlace',
  'cliDownloadRefused',
  'cliUsageQuestion',
  'cliUsagePrompt',
  'cliUsageSavedOn',
  'cliUsageSavedOff',
] as const;
export type CliConsentTextName = (typeof CLI_CONSENT_TEXT_NAMES)[number];

/** The variant-only key under `legal.consent`: the US line shown under the web checkbox label. */
export const US_NOTICE_KEY = 'webUsNotice';
/** The opt-out sentence under `legal.consent`, read only while `consent.usOptOut` is true. */
export const US_OPT_OUT_KEY = 'usOptOutSentence';
/** The token of the US line that the opt-out sentence fills. */
export const OPT_OUT_TOKEN = 'OPT_OUT_SENTENCE';
/** Terms section 26, which the US line names by number and links to by anchor. */
export const US_ARBITRATION_SECTION = {
  key: 'usArbitration',
  id: 'us-arbitration',
  number: '26.',
} as const;
/** A code as a key of a generated record: `zh-Hant` needs quotes. */
const codeKey = (locale: string): string => (/^\w+$/.test(locale) ? locale : `'${locale}'`);
/** The sentence break placed before the opt-out sentence; a locale not listed uses `. `. */
const SENTENCE_BREAK: Readonly<Record<string, string>> = {
  ja: '。',
  zh: '。',
  'zh-Hant': '。',
  th: ' ',
};

export interface ManifestVersion {
  version: string;
  effective: string;
  material: boolean;
  /** The day of the release that publishes it; a draft has none. */
  releaseDay?: string;
  /** The seller country whose own text this version is (seller-texts.ts); absent for the catalog text. */
  seller?: string;
  sha256?: string;
  /** Language -> hash of its archived translation; '' until --write archives it. */
  translations?: Record<string, string>;
}
export interface ManifestDocument {
  page: string;
  catalogKey: string;
  versions: ManifestVersion[];
}
export interface ManifestConsent {
  /** Whether the US web notice carries the opt-out sentence (Terms 26.6). */
  usOptOut: boolean;
}
export interface Manifest {
  $comment?: string[];
  consent?: ManifestConsent;
  documents: Record<string, ManifestDocument>;
}

export interface Sources {
  root: string;
  manifest: Manifest;
  /** The English catalog the documents render from (the working tree, or `--from-ref`). */
  en: Record<string, unknown>;
  /** Every locale's catalog, for the consent notices (always the working tree). */
  catalogs: Record<string, Record<string, unknown>>;
  entity: Record<string, string>;
  siteOrigin: string;
  contactEmail: string;
  locales: readonly string[];
  /** Locales whose consent notices are out of date (`npm run legal:translations`): their readers get the English ones. */
  staleConsents: readonly string[];
  /** What the register says about every translation; empty in a tree without one. */
  translationState: LegalTranslationState;
}

export class LegalError extends Error {}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function readWellKnown(root: string, name: 'WK_SITE_ORIGIN' | 'WK_CONTACT_EMAIL'): string {
  const text = fs.readFileSync(path.join(root, WELL_KNOWN_REL), 'utf8');
  const m = new RegExp(`export const ${name} = '([^']+)';`).exec(text);
  if (!m) throw new LegalError(`${WELL_KNOWN_REL} declares no ${name}`);
  return m[1];
}

export function readSiteOrigin(root: string): string {
  return readWellKnown(root, 'WK_SITE_ORIGIN');
}

export function loadSources(
  root: string,
  opts: { fromRef?: string; locales?: readonly string[] } = {}
): Sources {
  const locales = opts.locales ?? LOCALES;
  const catalogs: Record<string, Record<string, unknown>> = {};
  for (const locale of locales) {
    catalogs[locale] = readJson(path.join(root, TRANSLATIONS_REL, `${locale}.json`));
  }
  const en = opts.fromRef
    ? (JSON.parse(
        execFileSync('git', ['-C', root, 'show', `${opts.fromRef}:${TRANSLATIONS_REL}/en.json`], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        })
      ) as Record<string, unknown>)
    : catalogs.en;
  return {
    root,
    manifest: readJson<Manifest>(path.join(root, MANIFEST_REL)),
    en,
    catalogs,
    entity: readJson<Record<string, string>>(path.join(root, ENTITY_REL)),
    siteOrigin: readSiteOrigin(root),
    contactEmail: readWellKnown(root, 'WK_CONTACT_EMAIL'),
    locales,
    staleConsents: staleConsentsIn(root, locales),
    translationState: translationStateIn(root),
  };
}

/**
 * Nobody accepts a notice that says something else than the English one, which counts. A locale that the state does not
 * name has no notice of its own yet.
 */
function staleConsentsIn(root: string, locales: readonly string[]): string[] {
  const consent = translationStateIn(root)['terms-consent'] as
    | LegalTranslationState[string]
    | undefined;
  if (!consent) return [];
  return locales.filter((locale) => locale !== 'en' && !consent.languages[locale]);
}

function translationStateIn(root: string): LegalTranslationState {
  const file = path.join(root, TRANSLATION_STATE_REL);
  return fs.existsSync(file) ? readJson<LegalTranslationState>(file) : {};
}

function get(obj: unknown, dotted: string): unknown {
  return dotted.split('.').reduce<unknown>((cur, key) => {
    if (cur && typeof cur === 'object' && key in (cur as Record<string, unknown>)) {
      return (cur as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

export function countryName(code: string, locale: string): string {
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

export function entityTokens(
  entity: Record<string, string>,
  locale: string
): Record<string, string> {
  return {
    ...sellerTokens(entity, locale),
    legalName: entity.legalName,
    registryCode: entity.registryCode,
    registerName: entity.registerName,
    vatNumber: entity.vatNumber,
    registeredAddress: entity.registeredAddress,
    country: countryName(entity.countryCode, locale),
  };
}

/** `{{name}}` occurrences, in order of first appearance. */
export function tokensIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

export function substitute(text: string, tokens: Record<string, string>, where: string): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, name: string) => {
    if (!(name in tokens)) {
      throw new LegalError(
        `${where}: unknown token {{${name}}}; known: ${Object.keys(tokens).join(', ')}`
      );
    }
    return tokens[name];
  });
}

/**
 * Tags to text: a link keeps its target as `text <url>`, resolved against BASE (the page's own
 * English URL) so a relative href becomes absolute; `<br>` is a line break; every other tag is
 * dropped. The link target is parked behind control characters while the tags are stripped, so
 * `<https://...>` is not mistaken for a tag.
 */
export function toText(html: string, base: string): string {
  return html
    .replace(
      /<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_m, href: string, inner: string) => {
        const text = inner.replace(/<[^>]+>/g, '');
        const target = href.startsWith('mailto:') ? href : new URL(href, base).toString();
        return `${text} \u0001${target}\u0002`;
      }
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\u0001/g, '<')
    .replace(/\u0002/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

type Block = {
  title?: unknown;
  content?: unknown;
  items?: unknown;
  subsections?: unknown;
  content2?: unknown;
};

function strings(value: unknown, where: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new LegalError(`${where} is not a list of strings`);
  }
  return value as string[];
}

/** A translation: its language, and the English catalog, which gives the order of the sections. */
export interface TranslationOf {
  locale: string;
  en: Record<string, unknown>;
}

/** The canonical text of one document: English, or the translation that `of` names. */
export function renderDocument(
  catalog: Record<string, unknown>,
  catalogKey: string,
  entity: Record<string, string>,
  pageUrl: string,
  extraTokens: Record<string, string> = {},
  of?: TranslationOf
): string {
  const base = `pages.${catalogKey}`;
  const locale = of?.locale ?? 'en';
  const doc = get(catalog, base) as Record<string, unknown> | undefined;
  if (!doc || typeof doc !== 'object') throw new LegalError(`${locale}.json has no ${base}`);
  const tokens = { ...entityTokens(entity, locale), ...extraTokens };
  const lines: string[] = [];
  const text = (s: unknown, where: string): string => {
    if (typeof s !== 'string') throw new LegalError(`${where} is not a string`);
    return toText(substitute(s, tokens, where), pageUrl);
  };
  const para = (s: string, where: string) => {
    lines.push(text(s, where), '');
  };
  const block = (b: Block, where: string, ref: Block | undefined) => {
    for (const [i, p] of strings(b.content, `${where}.content`).entries())
      para(p, `${where}.content[${i}]`);
    for (const [i, item] of strings(b.items, `${where}.items`).entries()) {
      lines.push(`- ${text(item, `${where}.items[${i}]`)}`);
    }
    if (b.items) lines.push('');
    if (b.subsections) {
      const subs = b.subsections as Record<string, Block>;
      const refSubs = ref?.subsections as Record<string, Block> | undefined;
      for (const key of orderedKeys(subs, refSubs)) {
        const sub = subs[key];
        lines.push(text(sub.title, `${where}.subsections.${key}.title`), '');
        block(sub, `${where}.subsections.${key}`, refSubs?.[key]);
      }
    }
    for (const [i, p] of strings(b.content2, `${where}.content2`).entries())
      para(p, `${where}.content2[${i}]`);
  };
  lines.push(text(get(doc, 'hero.title'), `${base}.hero.title`));
  const effective = get(doc, 'hero.effectiveDate');
  if (effective !== undefined) lines.push(text(effective, `${base}.hero.effectiveDate`));
  lines.push('');
  const sections = (doc.sections ?? {}) as Record<string, Block>;
  const original = of && (get(of.en, `${base}.sections`) as Record<string, Block> | undefined);
  for (const key of orderedKeys(sections, original)) {
    const where = `${base}.sections.${key}`;
    lines.push(text(sections[key].title, `${where}.title`), '');
    block(sections[key], where, (original ?? sections)[key]);
  }
  const contactTitle = get(doc, 'contact.title');
  if (contactTitle !== undefined) {
    lines.push(text(contactTitle, `${base}.contact.title`), '');
    const desc = get(doc, 'contact.description');
    if (desc !== undefined) para(desc as string, `${base}.contact.description`);
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return `${lines.join('\n')}\n`;
}

/** The page a document is published at in one language; relative links in its text resolve against it. */
export function documentPageUrl(siteOrigin: string, page: string, locale = 'en'): string {
  return `${siteOrigin}/${locale}/${page}`;
}

const archiveName = (doc: string, version: string, locale: string): string =>
  `${doc}-${version}${locale === 'en' ? '' : `.${locale}`}.txt`;

export function archiveRel(doc: string, version: string, locale = 'en'): string {
  return `${ARCHIVE_REL}/${archiveName(doc, version, locale)}`;
}

export function archiveUrl(
  siteOrigin: string,
  doc: string,
  version: string,
  locale = 'en'
): string {
  return `${siteOrigin}/legal/archive/${archiveName(doc, version, locale)}`;
}

const BANNER = (source: string) =>
  `// AUTO-GENERATED by \`npx tsx scripts/gen/gen-legal.ts --write\` - DO NOT EDIT\n// Source: ${source}; check:ci-terms-version holds this file equal to its render.\n`;

function tsString(value: string): string {
  if (value.includes("'") && !value.includes('"')) return JSON.stringify(value);
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
}

function translationsTs(id: string, v: ManifestVersion): string {
  const entries = Object.entries(v.translations ?? {});
  if (entries.length === 0) return '';
  const lines = entries.map(
    ([locale, hash]) =>
      `          ${codeKey(locale)}: {\n            sha256: '${hash}',\n` +
      `            archiveUrl: \`\${WK_SITE_ORIGIN}${archiveUrl('', id, v.version, locale)}\`,\n          },\n`
  );
  return `        translations: {\n${lines.join('')}        },\n`;
}

export function renderDocumentsTs(manifest: Manifest, _siteOrigin: string): string {
  const docs = Object.entries(manifest.documents);
  let body = '';
  for (const [id, doc] of docs) {
    body += `  '${id}': {\n    id: '${id}',\n    page: ${tsString(doc.page)},\n    versions: [\n`;
    for (const v of doc.versions) {
      body +=
        '      {\n' +
        `        version: '${v.version}',\n` +
        `        effective: '${v.effective}',\n` +
        `        material: ${v.material},\n` +
        (v.releaseDay ? `        releaseDay: '${v.releaseDay}',\n` : '') +
        (v.seller ? `        seller: '${v.seller}',\n` : '') +
        `        sha256: '${v.sha256 ?? ''}',\n` +
        `        archiveUrl: \`\${WK_SITE_ORIGIN}${archiveUrl('', id, v.version)}\`,\n` +
        translationsTs(id, v) +
        '      },\n';
    }
    body += '    ],\n  },\n';
  }
  return (
    BANNER(`${MANIFEST_REL} and the English text of each document`) +
    "\nimport { WK_SITE_ORIGIN } from '../config/well-known.generated.js';\n" +
    "import type { LegalDocument, LegalDocumentId } from './types.js';\n\n" +
    'export const LEGAL_DOCUMENTS: Readonly<Partial<Record<LegalDocumentId, LegalDocument>>> = {\n' +
    body +
    '};\n'
  );
}

/** One locale's consent texts: the canonical notices, the US web line and the markup the portal renders. */
export interface LocaleConsent {
  /** Per method, the canonical notice (the DEFAULT variant for `web-checkbox`); '' where the catalog has none yet. */
  notices: Record<AcceptanceMethod, string>;
  /** The canonical US line of the web checkbox; '' where the catalog has none yet. */
  usNotice: string;
  /** The label and the US line with tokens substituted and their `<a>` tags kept. */
  markup: { webCheckbox: string; webUsNotice: string };
  /** The consent texts only rdc shows, with their tokens unfilled; '' where the catalog has none yet. */
  cli: Record<CliConsentTextName, string>;
}

/** The rdc texts of one catalog's `legal.consent`. */
export function cliConsentTexts(
  consent: Readonly<Record<string, unknown>>
): Record<CliConsentTextName, string> {
  const texts = {} as Record<CliConsentTextName, string>;
  for (const name of CLI_CONSENT_TEXT_NAMES) {
    const raw = consent[name];
    texts[name] = typeof raw === 'string' ? raw : '';
  }
  return texts;
}

/** Whether the manifest turns the opt-out sentence on. Anything but `true` is off. */
export function usOptOutOn(manifest: Manifest): boolean {
  return manifest.consent?.usOptOut === true;
}

/** The `{{OPT_OUT_SENTENCE}}` value for a locale: '' while the switch is off. */
export function optOutSentence(src: Sources, locale: string): string {
  if (!usOptOutOn(src.manifest)) return '';
  const raw = get(src.catalogs[locale], `legal.consent.${US_OPT_OUT_KEY}`);
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new LegalError(
      `${MANIFEST_REL} consent.usOptOut is true but ${locale}.json legal.consent.${US_OPT_OUT_KEY} is missing or empty`
    );
  }
  return `${SENTENCE_BREAK[locale] ?? '. '}${raw.trim()}`;
}

/** The stored US web text: the label render, a newline, then the US line render; '' while either is missing. */
export function webUsText(label: string, usNotice: string): string {
  return label && usNotice ? `${label}\n${usNotice}` : '';
}

/** Every locale's consent texts, tokens substituted and links rendered as `text <url>`. */
export function consentNotices(src: Sources): Record<string, LocaleConsent> {
  const out: Record<string, LocaleConsent> = {};
  for (const locale of src.locales) {
    const termsUrl = `${src.siteOrigin}/${locale}/terms-of-service`;
    const tokens = {
      ...entityTokens(src.entity, locale),
      termsUrl,
      privacyUrl: `${src.siteOrigin}/${locale}/privacy-policy`,
    };
    const markupOf = (key: string, extra: Record<string, string> = {}): string => {
      const raw = get(src.catalogs[locale], `legal.consent.${key}`);
      return typeof raw === 'string'
        ? substitute(raw, { ...tokens, ...extra }, `${locale}.json legal.consent.${key}`)
        : '';
    };
    const notices = {} as Record<AcceptanceMethod, string>;
    for (const [method, key] of Object.entries(CONSENT_KEYS) as [AcceptanceMethod, string][]) {
      notices[method] = toText(markupOf(key), termsUrl);
    }
    const hasUs = typeof get(src.catalogs[locale], `legal.consent.${US_NOTICE_KEY}`) === 'string';
    const usMarkup = hasUs
      ? markupOf(US_NOTICE_KEY, { [OPT_OUT_TOKEN]: optOutSentence(src, locale) })
      : '';
    out[locale] = {
      notices,
      usNotice: toText(usMarkup, termsUrl),
      markup: { webCheckbox: markupOf(CONSENT_KEYS['web-checkbox']), webUsNotice: usMarkup },
      cli: cliConsentTexts(
        (get(src.catalogs[locale], 'legal.consent') ?? {}) as Record<string, unknown>
      ),
    };
  }
  for (const locale of src.staleConsents) if (locale in out && out.en) out[locale] = out.en;
  return out;
}

/** The entity fields a notice may substitute, each emitted as its LEGAL_ENTITY field. `country` is locale-derived, not a LEGAL_ENTITY field. */
const ENTITY_SOURCE_FIELDS = [
  'legalName',
  'registryCode',
  'registerName',
  'vatNumber',
  'registeredAddress',
] as const;

/** Literal value -> the source expression that yields it, longest value first so no value is cut inside a longer one. */
export function noticeSubstitutions(
  siteOrigin: string,
  contactEmail: string,
  entity: Record<string, string>
): [string, string][] {
  if (!siteOrigin || !contactEmail) {
    throw new LegalError(
      'the site origin or the contact address is empty: every notice would be split between its characters'
    );
  }
  const subs: [string, string][] = [
    [siteOrigin, 'WK_SITE_ORIGIN'],
    [contactEmail, 'WK_CONTACT_EMAIL'],
  ];
  for (const field of ENTITY_SOURCE_FIELDS) {
    const value = entity[field];
    if (value) subs.push([value, `LEGAL_ENTITY.${field}`]);
  }
  return subs.sort((a, b) => b[0].length - a[0].length);
}

/**
 * A notice as source text: each exact occurrence of the site origin becomes WK_SITE_ORIGIN, of
 * the contact address WK_CONTACT_EMAIL and of an entity value its LEGAL_ENTITY field. A host spelled any other way (for example without
 * `www`) is not an occurrence and stays literal.
 */
export function tsNotice(value: string, subs: [string, string][]): string {
  if (!value || !subs.some(([lit]) => value.includes(lit))) return tsString(value);
  let parts: (string | { expr: string })[] = [value];
  for (const [lit, expr] of subs) {
    parts = parts.flatMap((part) => {
      if (typeof part !== 'string' || !part.includes(lit)) return [part];
      return part.split(lit).flatMap((piece, i) => (i === 0 ? [piece] : [{ expr }, piece]));
    });
  }
  const escape = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n');
  return `\`${parts.map((p) => (typeof p === 'string' ? escape(p) : `\${${p.expr}}`)).join('')}\``;
}

export function renderConsentTs(
  consent: Record<string, LocaleConsent>,
  siteOrigin: string,
  contactEmail: string,
  entity: Record<string, string>
): string {
  const methods = Object.keys(CONSENT_KEYS) as AcceptanceMethod[];
  const subs = noticeSubstitutions(siteOrigin, contactEmail, entity);
  const entries = Object.entries(consent);
  const hash = (t: string) => `'${t ? sha256(t) : ''}'`;
  const perMethod = (fn: (text: string) => string) =>
    entries
      .map(
        ([locale, c]) =>
          `  ${codeKey(locale)}: {\n${methods.map((m) => `    '${m}': ${fn(c.notices[m])},\n`).join('')}  },\n`
      )
      .join('');
  const perLocale = (fn: (c: LocaleConsent) => string) =>
    entries.map(([locale, c]) => `  ${codeKey(locale)}: ${fn(c)},\n`).join('');
  const notices = perMethod((t) => tsNotice(t, subs));
  const usNotices = perLocale((c) => tsNotice(c.usNotice, subs));
  const markup = perLocale(
    (c) =>
      `{\n    webCheckbox: ${tsNotice(c.markup.webCheckbox, subs)},\n    webUsNotice: ${tsNotice(c.markup.webUsNotice, subs)},\n  }`
  );
  const cliTexts = perLocale(
    (c) =>
      `{\n${CLI_CONSENT_TEXT_NAMES.map((n) => `    ${n}: ${tsNotice(c.cli[n], subs)},\n`).join('')}  }`
  );
  const uses = (name: string) =>
    [notices, usNotices, markup, cliTexts].some((t) => t.includes(`\${${name}`));
  const wellKnown = uses('WK_CONTACT_EMAIL')
    ? 'WK_CONTACT_EMAIL, WK_SITE_ORIGIN'
    : 'WK_SITE_ORIGIN';
  const entityImport = uses('LEGAL_ENTITY.')
    ? "import { LEGAL_ENTITY } from './entity.generated.js';\n"
    : '';
  return (
    BANNER(
      'the legal.consent.* keys of packages/www/src/i18n/translations/<locale>.json and consent.usOptOut of .ci/config/legal-documents.json; the site origin, the contact address and entity tokens are emitted as references to WK_SITE_ORIGIN, WK_CONTACT_EMAIL and LEGAL_ENTITY'
    ) +
    `\nimport { ${wellKnown} } from '../config/well-known.generated.js';\n` +
    entityImport +
    "import type {\n  CliConsentTexts,\n  ConsentMarkup,\n  ConsentNotices,\n  ConsentPerLocale,\n} from './types.js';\n\n" +
    '/** The canonical consent notice per locale and method (the DEFAULT variant for web-checkbox). An empty string is a notice no catalog carries yet. */\n' +
    'export const CONSENT_NOTICES: ConsentNotices = {\n' +
    notices +
    '};\n\n' +
    '/** sha256 of each notice above (UTF-8); empty where the notice is empty. */\n' +
    'export const CONSENT_NOTICE_SHA256: ConsentNotices = {\n' +
    perMethod(hash) +
    '};\n\n' +
    '/** The canonical US line shown under the web checkbox label; empty where no catalog carries it yet. */\n' +
    'export const CONSENT_WEB_US_NOTICE: ConsentPerLocale = {\n' +
    usNotices +
    '};\n\n' +
    '/** sha256 of the stored US web text (the label, a newline, the US line); empty while either is empty. */\n' +
    'export const CONSENT_WEB_US_SHA256: ConsentPerLocale = {\n' +
    perLocale((c) => hash(webUsText(c.notices['web-checkbox'], c.usNotice))) +
    '};\n\n' +
    '/** The web label and the US line with their <a> tags kept, for the portal to render as links. */\n' +
    'export const CONSENT_MARKUP: ConsentMarkup = {\n' +
    markup +
    '};\n\n' +
    '/** The names of the consent texts only rdc shows. */\n' +
    'export const CLI_CONSENT_TEXT_NAMES = [\n' +
    CLI_CONSENT_TEXT_NAMES.map((n) => `  '${n}',\n`).join('') +
    '] as const;\n\n' +
    '/** Each of those texts per locale. A `{{token}}` is filled by rdc when it shows the text. */\n' +
    'export const CLI_CONSENT_TEXTS: CliConsentTexts<(typeof CLI_CONSENT_TEXT_NAMES)[number]> = {\n' +
    cliTexts +
    '};\n'
  );
}

/** The document whose Section 7 lists the subprocessors. */
export const DPA = 'data-processing-agreement';
/** An unfilled place of a draft: `[company]`, a token nothing fills, or a reminder. */
const OPEN_PLACE = /\[[^\]]*\]|\{\{|\b(?:TODO|TBD)\b/;

/** The entries of the subprocessor section of a rendered agreement. */
export function subprocessorsIn(text: string, where: string): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^\d+\. Subprocessors$/.test(l));
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^\d+\. /.test(l));
  const entries = (end < 0 ? rest : rest.slice(0, end))
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2));
  if (start < 0 || entries.length === 0) {
    throw new LegalError(`${where} has no list under a "Subprocessors" heading`);
  }
  return entries;
}

/**
 * The newest list in every language: as many entries as in English, the same companies, and no open place. A language
 * without legal texts of its own gets the English list, as its readers get the English agreement.
 */
function subprocessorsPerLocale(src: Sources, english: string[]): Record<string, string[]> {
  const { catalogKey, page } = src.manifest.documents[DPA];
  const base = documentPageUrl(src.siteOrigin, page);
  const out: Record<string, string[]> = {};
  const written = withLegalTexts(src.root, src.locales);
  for (const locale of src.locales) {
    if (!written.includes(locale)) {
      out[locale] = english;
      continue;
    }
    const key = `pages.${catalogKey}.sections.subprocessors.items`;
    const where = `${locale}.json ${key}`;
    const items = strings(get(documentSource(src, DPA, locale), key), where);
    if (items.length !== english.length) {
      throw new LegalError(`${where} has ${items.length} entries, English has ${english.length}`);
    }
    out[locale] = items.map((item, i) => {
      const open = OPEN_PLACE.exec(item);
      if (open) throw new LegalError(`${where}[${i}] has an open place: ${open[0]}`);
      const name = english[i].split(' (', 1)[0];
      if (!item.startsWith(`<strong>${name}</strong>`)) {
        throw new LegalError(`${where}[${i}] does not begin with <strong>${name}</strong>`);
      }
      return toText(item, base);
    });
  }
  return out;
}

/** The generated subprocessor lists, from the archived texts (oldest first) and the catalogs. */
export function renderSubprocessorsTs(src: Sources, archived: Map<string, string>): string {
  const versions = [...archived].map(
    ([version, text]) => [version, subprocessorsIn(text, `${DPA} ${version}`)] as const
  );
  const latest = subprocessorsPerLocale(src, versions[versions.length - 1][1]);
  const table = (rows: Iterable<readonly [string, string[]]>, quote: boolean) =>
    [...rows]
      .map(
        ([key, entries]) =>
          `    ${quote ? `'${key}'` : codeKey(key)}: [\n${entries.map((e) => `      ${tsString(e)},\n`).join('')}    ],\n`
      )
      .join('');
  return `${BANNER('Section 7 of the Data Processing Agreement, from its archives and packages/www/src/i18n/translations/<locale>.json')}
import type { SubprocessorLists } from './subprocessors.js';

export const SUBPROCESSOR_LISTS: SubprocessorLists = {
  versions: {
${table(versions, true)}  },
  latest: {
${table(Object.entries(latest), false)}  },
};
`;
}

export interface Outputs {
  /** Manifest with every missing sha256 filled from its archive. */
  manifest: Manifest;
  /** Repo-relative path -> content, for every generated file (archives only where missing). */
  files: Map<string, string>;
  /** Per document, the render of the source text. */
  renders: Map<string, string>;
  /** Per document, the renders of the translations that its newest version archives, by language. */
  translations: Map<string, Record<string, string>>;
}

/**
 * The catalog a document renders from: en.json, or the seller country's own English text when the
 * company record names a country the catalog is not written for. The newest version must belong to
 * the same country, so no archive or version carries a company its text was not written for.
 */
export function documentSource(src: Sources, id: string, locale = 'en'): Record<string, unknown> {
  const doc = src.manifest.documents[id];
  const country = sellerTextCountry(src.entity.countryCode);
  const newest = doc.versions.at(-1);
  if (newest && newest.seller !== country) {
    throw new LegalError(
      country
        ? `${id}: the seller is in ${country} but version ${newest.version} is not marked for it; add a version entry with "seller": "${country}"`
        : `${id}: version ${newest.version} is marked "seller": "${newest.seller}" but the company record names ${src.entity.countryCode}`
    );
  }
  if (!country) return locale === 'en' ? src.en : src.catalogs[locale];
  try {
    const text = activeSellerText(
      { countryCode: country },
      doc.catalogKey as SellerTextDocument,
      locale,
      path.join(src.root, SELLER_TEXTS_REL)
    );
    return { pages: { [doc.catalogKey]: text } };
  } catch (err) {
    throw new LegalError(`${id}: ${(err as Error).message}`);
  }
}

/** The text of a document in another language, as its page in that language reads. */
function renderTranslation(src: Sources, id: string, locale: string): string {
  const { page, catalogKey } = src.manifest.documents[id];
  if (!src.locales.includes(locale) || locale === 'en') {
    throw new LegalError(`${id}: ${locale} is no language of the website that has a translation`);
  }
  return renderDocument(
    documentSource(src, id, locale),
    catalogKey,
    src.entity,
    documentPageUrl(src.siteOrigin, page, locale),
    {},
    { locale, en: documentSource(src, id) }
  );
}

/** Nobody may rest on a translation that says something else than its original. */
function assertUpToDate(src: Sources, id: string, locale: string): void {
  if (statedInForce(src.translationState, id, locale)) return;
  throw new LegalError(
    `${id}: the ${locale} text is out of date or unknown to the register; run npm run legal:translations first`
  );
}

/** One text of a version: its hash, taken from the archive, or from the render where the archive has to be written. */
function archivedHash(
  src: Sources,
  files: Map<string, string>,
  text: { rel: string; label: string; declared?: string; isNewest: boolean; render: () => string }
): string {
  const { rel, label, declared, isNewest } = text;
  const file = path.join(src.root, rel);
  // An empty hash was never filled.
  if (fs.existsSync(file)) return declared ? declared : sha256(fs.readFileSync(file, 'utf8'));
  if (!isNewest) {
    throw new LegalError(
      `${label} has no archive and is not the newest version; render it with --from-ref <the ref it was published at>`
    );
  }
  const render = text.render();
  if (declared && declared !== sha256(render)) {
    throw new LegalError(
      `${label}: the manifest sha256 does not match the render of the text; the text changed after the version was declared`
    );
  }
  files.set(rel, render);
  return sha256(render);
}

/**
 * Everything --write would write. An archive is written only for the NEWEST version of a document
 * and only when it does not exist yet; an older version without an archive cannot be rendered from
 * today's text and is refused (render it with --from-ref <the ref it was published at>).
 */
export function buildOutputs(src: Sources): Outputs {
  const manifest: Manifest = JSON.parse(JSON.stringify(src.manifest));
  const files = new Map<string, string>();
  const renders = new Map<string, string>();
  const translations: Outputs['translations'] = new Map();
  for (const [id, doc] of Object.entries(manifest.documents)) {
    const render = renderDocument(
      documentSource(src, id),
      doc.catalogKey,
      src.entity,
      documentPageUrl(src.siteOrigin, doc.page)
    );
    renders.set(id, render);
    const newest = doc.versions.at(-1);
    translations.set(
      id,
      Object.fromEntries(
        Object.keys(newest?.translations ?? {}).map((l) => [l, renderTranslation(src, id, l)])
      )
    );
    for (const v of doc.versions) {
      const isNewest = v === newest;
      v.sha256 = archivedHash(src, files, {
        ...{ rel: archiveRel(id, v.version), label: `${id} ${v.version}` },
        ...{ declared: v.sha256, isNewest, render: () => render },
      });
      for (const [locale, declared] of Object.entries(v.translations ?? {})) {
        v.translations = {
          ...v.translations,
          [locale]: archivedHash(src, files, {
            ...{ rel: archiveRel(id, v.version, locale), label: `${id} ${v.version} (${locale})` },
            ...{ declared, isNewest },
            render: () => {
              assertUpToDate(src, id, locale);
              return translations.get(id)?.[locale] ?? '';
            },
          }),
        };
      }
    }
  }
  files.set(MANIFEST_REL, `${JSON.stringify(manifest, null, 2)}\n`);
  files.set(DOCUMENTS_TS_REL, renderDocumentsTs(manifest, src.siteOrigin));
  files.set(
    CONSENT_TS_REL,
    renderConsentTs(consentNotices(src), src.siteOrigin, src.contactEmail, src.entity)
  );
  const dpa = manifest.documents[DPA];
  if (dpa) {
    const texts = dpa.versions.map(({ version }): [string, string] => {
      const rel = archiveRel(DPA, version);
      return [version, files.get(rel) ?? fs.readFileSync(path.join(src.root, rel), 'utf8')];
    });
    files.set(SUBPROCESSORS_TS_REL, renderSubprocessorsTs(src, new Map(texts)));
  }
  return { manifest, files, renders, translations };
}

function main(argv: string[]): number {
  const write = argv.includes('--write');
  const refAt = argv.indexOf('--from-ref');
  const fromRef = refAt >= 0 ? argv[refAt + 1] : undefined;
  if (refAt >= 0 && !fromRef) {
    console.error('gen-legal: --from-ref needs a ref');
    return 2;
  }
  const unknown = argv.filter((a, i) => !['--write', '--from-ref'].includes(a) && i !== refAt + 1);
  if (unknown.length > 0) {
    console.error(`gen-legal: unknown argument(s): ${unknown.join(' ')}`);
    return 2;
  }
  const root = path.resolve(import.meta.dirname, '..', '..');
  try {
    const out = buildOutputs(loadSources(root, { fromRef }));
    let changed = 0;
    for (const [rel, content] of out.files) {
      const file = path.join(root, rel);
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      if (current === content) continue;
      changed += 1;
      if (write) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
        console.log(`wrote ${rel}`);
      } else {
        console.log(`would write ${rel}`);
      }
    }
    console.log(
      `gen-legal: ${Object.keys(out.manifest.documents).length} document(s), ${changed} file(s) ${write ? 'written' : 'out of date'}${fromRef ? `, rendered from ${fromRef}` : ''}`
    );
    return 0;
  } catch (err) {
    if (err instanceof LegalError) {
      console.error(`gen-legal: ${err.message}`);
      return 1;
    }
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main(process.argv.slice(2)));
}
