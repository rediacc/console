#!/usr/bin/env tsx
/**
 * check:ci-terms-version -- the legal text, its manifest, its archives and the generated legal
 * modules move together (agent/plans/PLAN-terms-acceptance.md Design 6).
 *
 * WHY. Acceptance is recorded against a version and a sha256. If the English text of the Terms
 * changes and nobody declares a version, every recorded acceptance points at a hash whose text no
 * longer exists anywhere, and the record proves nothing. So the published text IS the source of
 * the hash: `scripts/gen/gen-legal.ts` renders it canonically and this gate re-renders it with the
 * same code (it imports `buildOutputs`), so the two cannot disagree about a byte.
 *
 * FINDINGS
 *   1. a document's render differs from its newest archive: the text changed with no version
 *      entry ("add a version entry")
 *   2. an archive is missing, or its sha256 differs from the manifest (archives are immutable)
 *      Both hold for each translation that a version archives as well (`translations` in the manifest): an order can rest
 *      on that text, so its words change only with a version
 *   3. a generated module (documents.generated.ts, consent.generated.ts, subprocessors.generated.ts) or the manifest's filled
 *      hashes differ from their render
 *   4. version or effective dates are malformed, versions do not strictly increase, or effective
 *      dates go backwards
 *   5. a locale lacks a `legal.consent` key, carries it empty, or carries a different set of
 *      `{{tokens}}` than English; the consent texts of rdc (CLI_CONSENT_TEXT_NAMES) are covered the
 *      same way, and none of them may carry an HTML tag, since a terminal prints it as it is
 *   6. terms-of-service.astro does not render the version line from the shared legal module
 *   7. line 2 of an archive (the hero line) is not `Effective Date: ` plus its registry
 *      `effective` as an en-US long date in UTC, or the SUPERSEDED_ARCHIVES record is not the
 *      frozen set of the three archives published with a stale hero before this check existed
 *      (agent/plans/PLAN-legal-wording-consistency.md D4); every exemption is printed on every run
 *   8. a locale lacks `legal.consent.webUsNotice` or carries it with a different set of
 *      `{{tokens}}` than English, or any consent notice carries a different set of `<a href>`
 *      targets than English (agent/plans/PLAN-terms-region-notice.md Design 2)
 *   9. `consent.usOptOut` is not a boolean, or is true while a locale lacks a non-empty
 *      `legal.consent.usOptOutSentence`
 *   10. the English `pages.termsOfService.sections.usArbitration` is not titled `26. ...` or its id
 *      is not `us-arbitration`: the US notice names the section by that number and anchor
 *   Check 3 covers the US entries and the markup of consent.generated.ts as well.
 *
 *  11. the legal texts by the country of the company record (scripts/lib/seller-texts-check.ts): this
 *      repository holds texts of a country the record does not name, or lacks one the record needs;
 *      and, where private/account is checked out, its source folder differs from English in keys,
 *      tokens, links or section numbers, or stands in a file the website serves. Under CI those
 *      findings are counted and not quoted, because the log is public. Without private/account that
 *      half is NOT CHECKED locally and refused under CI (scripts/lib/submodule-presence.ts)
 *
 * Checks 5, 6, 8 and 10 turn on with the legal rewrite: they are INACTIVE while en.json carries no
 * `legal.consent` at all (the rewrite, boxes L1/L2, has not landed), and the run says so by name
 * every time rather than passing quietly. Once English carries the notices, every locale must,
 * and the empty placeholder notices in consent.generated.ts become a check-3 finding.
 *
 * Zero documents is CANNOT RUN (exit 77): an empty manifest would make every check vacuous.
 *
 * Controls (--selftest) plant into a temporary fixture tree, never the real one: an edited
 * paragraph, an edited archive, a missing consent key and a missing, changed or tagged consent text
 * of rdc each turn the gate red, and so do an
 * edited generated module, a backwards version, a page without the version line and an empty
 * manifest (77); so do a missing US line, a US line with another token or link target, the opt-out
 * switch on without its sentence, a renumbered or re-anchored section 26 and an edited US entry of
 * the generated consent module. The clean fixture must be green first, or every red proves nothing.
 *
 * ---- gate ----
 * step: Terms version
 * needs: node
 * lane: quality-content
 * selftest: true
 * why: an acceptance is recorded against a terms version and its sha256, so a text edit with no
 *      version entry, an edited archive or a stale generated module leaves every recorded
 *      acceptance pointing at a text that no longer exists
 * ---- end gate ----
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { LEGAL_ENTITY } from '@rediacc/shared/legal';

import {
  archiveRel,
  buildOutputs,
  CLI_CONSENT_TEXT_NAMES,
  CONSENT_KEYS,
  CONSENT_TS_REL,
  cliConsentTexts,
  consentNotices,
  DOCUMENTS_TS_REL,
  ENTITY_REL,
  LegalError,
  LOCALES,
  legalLocales,
  loadSources,
  MANIFEST_REL,
  type Manifest,
  noticeSubstitutions,
  OPT_OUT_TOKEN,
  renderConsentTs,
  SELLER_TEXTS_REL,
  SUBPROCESSORS_TS_REL,
  sha256,
  TRANSLATION_STATE_REL,
  TRANSLATIONS_REL,
  tokensIn,
  tsNotice,
  US_ARBITRATION_SECTION,
  US_NOTICE_KEY,
  US_OPT_OUT_KEY,
  WELL_KNOWN_REL,
  withLegalTexts,
} from '../gen/gen-legal.ts';
import { type ControlCase, summarizeControls } from '../lib/controls.ts';
import { exitWithMainIfEntryPoint } from '../lib/entry-point.ts';
import {
  countriesIn,
  PRIVATE_SELLER_TEXTS_REL,
  preparedLanguages,
  type SellerRecord,
  sellerTextFindings,
} from '../lib/seller-texts-check.ts';
import { FIXTURE_COUNTRY, FIXTURE_RECORD, writeFixtureTexts } from '../lib/seller-texts-fixture.ts';
import { inCi, requireSubmodule, submodulePath } from '../lib/submodule-presence.ts';

const NAME = 'check:ci-terms-version';
export const TERMS_PAGE_REL = 'packages/www/src/pages/[lang]/terms-of-service.astro';
/** An opening or closing HTML tag. */
const HTML_TAG = /<\/?[a-z]/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface Verdict {
  findings: string[];
  notes: string[];
  documents: number;
  versions: number;
}

export interface SupersededArchive {
  /** The registry version that corrects the archive's hero line. */
  supersededBy: string;
  defects: readonly string[];
}

/** Archives versioned on or after this date carry their own hero date; none of them is exempt. */
export const CHECK7_SINCE = '2026-11-26';
/** The record only shrinks: the three archives below are the whole of it. */
export const SUPERSEDED_LIMIT = 3;
/** The three names the record may hold; swapping one for another pre-check-7 archive is a finding even at the same count. */
export const FROZEN_ARCHIVE_NAMES: readonly string[] = Object.freeze([
  'privacy-policy-2026-11-24.txt',
  'data-processing-agreement-2026-11-24.txt',
  'data-processing-agreement-2026-11-25.txt',
]);

/**
 * Archives are immutable, so the three published with a stale "Effective Date: November 11, 2026"
 * hero stay as they are and are exempted from check 7 by name. Frozen: a fourth entry, or one for
 * an archive versioned on or after CHECK7_SINCE, is a finding.
 */
export const SUPERSEDED_ARCHIVES: Readonly<Record<string, SupersededArchive>> = Object.freeze({
  'privacy-policy-2026-11-24.txt': Object.freeze({
    supersededBy: '2026-11-26',
    defects: Object.freeze([
      '75bdcc72.1: the hero reads November 11, 2026 against the registry effective 2026-11-24',
    ]),
  }),
  'data-processing-agreement-2026-11-24.txt': Object.freeze({
    supersededBy: '2026-11-26',
    defects: Object.freeze([
      '75bdcc72.2: the hero reads November 11, 2026 against the registry effective 2026-11-24',
    ]),
  }),
  'data-processing-agreement-2026-11-25.txt': Object.freeze({
    supersededBy: '2026-11-26',
    defects: Object.freeze([
      'a473201c.2: the hero reads November 11, 2026 against the registry effective 2026-11-25',
    ]),
  }),
});

/** `Effective Date: November 26, 2026` for `2026-11-26`, read in UTC. */
export function heroLine(effective: string): string {
  const long = new Date(`${effective}T00:00:00Z`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return `Effective Date: ${long}`;
}

/** Findings on the shape of the exemption record alone, independent of any tree. */
export function supersededRecordFindings(
  record: Readonly<Record<string, SupersededArchive>>,
  frozen?: readonly string[]
): string[] {
  const findings: string[] = [];
  const names = Object.keys(record);
  if (names.length > SUPERSEDED_LIMIT) {
    findings.push(
      `7: SUPERSEDED_ARCHIVES holds ${names.length} entries; it is frozen at the ${SUPERSEDED_LIMIT} archives published before check 7, so a new archive must carry its own hero date`
    );
  }
  for (const name of names) {
    if (frozen !== undefined && !frozen.includes(name)) {
      findings.push(
        `7: SUPERSEDED_ARCHIVES entry ${name} is not one of the ${frozen.length} frozen archives (${frozen.join(', ')})`
      );
    }
    const m = /-(\d{4}-\d{2}-\d{2})\.txt$/.exec(name);
    if (!m) {
      findings.push(`7: SUPERSEDED_ARCHIVES entry ${name} is not an archive file name`);
    } else if (m[1] >= CHECK7_SINCE) {
      findings.push(
        `7: SUPERSEDED_ARCHIVES entry ${name} is versioned on or after ${CHECK7_SINCE}; an archive made since check 7 is never exempt`
      );
    }
    if (record[name].defects.length === 0) {
      findings.push(`7: SUPERSEDED_ARCHIVES entry ${name} names no defect`);
    }
  }
  return findings;
}

function validDate(s: string): boolean {
  return DATE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
}

/** The `href` targets of the `<a>` tags in a notice, sorted, each once. */
export function hrefsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/<a\s[^>]*href="([^"]*)"/gi)) out.add(m[1]);
  return [...out].sort((a, b) => a.localeCompare(b));
}

function consentOf(catalog: Record<string, unknown>): Record<string, unknown> | undefined {
  const legal = catalog.legal as Record<string, unknown> | undefined;
  const consent = legal?.consent;
  return consent && typeof consent === 'object' ? (consent as Record<string, unknown>) : undefined;
}

export function check(
  root: string,
  locales: readonly string[] = LOCALES,
  superseded: Readonly<Record<string, SupersededArchive>> = SUPERSEDED_ARCHIVES,
  sellerTexts?: { privateDir?: string }
): Verdict {
  const findings: string[] = [];
  const notes: string[] = [];
  // A language without legal texts shows the English ones, so it has no notice to compare.
  const written = withLegalTexts(root, locales);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, MANIFEST_REL), 'utf8')) as Manifest;
  const docs = Object.entries(manifest.documents);
  let versions = 0;

  // 4. dates
  for (const [id, doc] of docs) {
    versions += doc.versions.length;
    if (doc.versions.length === 0) findings.push(`4: ${id} declares no version`);
    doc.versions.forEach((v, i) => {
      for (const field of ['version', 'effective'] as const) {
        if (!validDate(v[field]))
          findings.push(`4: ${id} version ${i}: ${field} '${v[field]}' is not a YYYY-MM-DD date`);
      }
      if (typeof v.material !== 'boolean')
        findings.push(`4: ${id} ${v.version}: material is not a boolean`);
      if (v.releaseDay !== undefined && !validDate(v.releaseDay))
        findings.push(
          `4: ${id} ${v.version}: releaseDay '${v.releaseDay}' is not a YYYY-MM-DD date`
        );
      if (i > 0) {
        const prev = doc.versions[i - 1];
        if (!(v.version > prev.version))
          findings.push(`4: ${id}: version ${v.version} does not follow ${prev.version}`);
        if (v.effective < prev.effective)
          findings.push(
            `4: ${id}: effective ${v.effective} of ${v.version} goes back before ${prev.effective}`
          );
      }
    });
  }

  // 9. the opt-out switch is a boolean (its sentence is checked once the catalogs are loaded)
  if (manifest.consent !== undefined && typeof manifest.consent.usOptOut !== 'boolean') {
    findings.push(`9: ${MANIFEST_REL} consent.usOptOut is not a boolean`);
  }

  // 7. the hero line of every archive, and the frozen exemption record
  // Fixture records in the selftest are judged on shape alone; only the real record is held to the frozen names.
  findings.push(
    ...supersededRecordFindings(
      superseded,
      superseded === SUPERSEDED_ARCHIVES ? FROZEN_ARCHIVE_NAMES : undefined
    )
  );
  const exempt = new Set<string>();
  for (const [name, entry] of Object.entries(superseded)) {
    const owner = docs.find(([id, doc]) =>
      doc.versions.some((v) => `${id}-${v.version}.txt` === name)
    );
    if (!owner) {
      findings.push(`7: SUPERSEDED_ARCHIVES entry ${name} names no version in ${MANIFEST_REL}`);
      continue;
    }
    const [id, doc] = owner;
    const version = name.slice(id.length + 1, -'.txt'.length);
    if (!doc.versions.some((v) => v.version === entry.supersededBy && v.version > version)) {
      findings.push(
        `7: SUPERSEDED_ARCHIVES entry ${name}: supersededBy ${entry.supersededBy} is not a later ${id} version in ${MANIFEST_REL}`
      );
    }
    exempt.add(name);
    notes.push(
      `check 7 exempts ${name}: superseded by ${entry.supersededBy} (${entry.defects.join('; ')})`
    );
  }
  for (const [id, doc] of docs) {
    for (const v of doc.versions) {
      const rel = archiveRel(id, v.version);
      const file = path.join(root, rel);
      if (!fs.existsSync(file) || !validDate(v.effective)) continue; // checks 2 and 4 report these
      const line2 = fs.readFileSync(file, 'utf8').split('\n')[1] ?? '';
      const want = heroLine(v.effective);
      const name = path.basename(rel);
      if (exempt.has(name)) {
        if (line2 === want) {
          findings.push(
            `7: ${rel} is exempted by SUPERSEDED_ARCHIVES but its hero line is correct; drop the stale entry`
          );
        }
      } else if (line2 !== want) {
        findings.push(
          `7: ${rel} line 2 reads '${line2}', its registry effective ${v.effective} wants '${want}'; set pages.${doc.catalogKey}.hero.effectiveDate and declare a new version`
        );
      }
    }
  }

  let src: ReturnType<typeof loadSources> | undefined;
  try {
    src = loadSources(root, { locales });
  } catch (err) {
    findings.push(`cannot load the legal sources: ${(err as Error).message}`);
  }

  if (src) {
    for (const [id, doc] of docs) {
      // 2. archives
      for (const v of doc.versions) {
        const texts = [['en', v.sha256 ?? ''], ...Object.entries(v.translations ?? {})];
        for (const [locale, hash] of texts) {
          const finding = archiveFinding(root, archiveRel(id, v.version, locale), hash);
          const label = `${id} ${v.version}${locale === 'en' ? '' : ` (${locale})`}`;
          if (finding) findings.push(`2: ${label}: ${finding}`);
        }
      }
      // 1. each text of the newest version against its archive
      const newest = doc.versions[doc.versions.length - 1];
      for (const locale of newest ? ['en', ...Object.keys(newest.translations ?? {})] : []) {
        const rel = archiveRel(id, newest.version, locale);
        if (!fs.existsSync(path.join(root, rel))) continue;
        let render: string | undefined;
        try {
          render = buildRender(src, id, locale);
        } catch (err) {
          findings.push(`1: ${id}: the text does not render: ${(err as Error).message}`);
        }
        if (render !== undefined && render !== fs.readFileSync(path.join(root, rel), 'utf8')) {
          findings.push(
            `1: ${id}: pages.${doc.catalogKey} in ${locale}.json differs from its newest archive ${rel} (version ${newest.version}); add a version entry to ${MANIFEST_REL} and run npx tsx scripts/gen/gen-legal.ts --write`
          );
        }
      }
    }

    // 3. generated modules
    try {
      const out = buildOutputs(src);
      for (const rel of [DOCUMENTS_TS_REL, CONSENT_TS_REL, SUBPROCESSORS_TS_REL, MANIFEST_REL]) {
        const file = path.join(root, rel);
        if (!out.files.has(rel)) {
          // No agreement, no lists: one left behind would name the subprocessors of a text that is gone.
          if (fs.existsSync(file)) findings.push(`3: ${rel} has no source any more; delete it`);
          continue;
        }
        const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        if (have !== out.files.get(rel)) {
          findings.push(
            `3: ${rel} differs from its render; run npx tsx scripts/gen/gen-legal.ts --write`
          );
        }
      }
    } catch (err) {
      if (!(err instanceof LegalError)) throw err;
      findings.push(`3: the generated modules do not render: ${err.message}`);
    }

    // 5. consent notices
    const enConsent = consentOf(src.catalogs.en);
    if (!enConsent) {
      notes.push(
        'check 5 INACTIVE: en.json carries no legal.consent yet (the legal rewrite has not landed); it turns on with it'
      );
      notes.push('check 6 INACTIVE: it turns on with check 5, when the rewritten pages land');
    } else {
      for (const key of [...Object.values(CONSENT_KEYS), ...CLI_CONSENT_TEXT_NAMES]) {
        const enText = enConsent[key];
        if (typeof enText !== 'string' || enText.trim() === '') {
          findings.push(`5: en.json legal.consent.${key} is missing or empty`);
          continue;
        }
        const want = [...tokensIn(enText)].sort((a, b) => a.localeCompare(b));
        for (const locale of written) {
          if (locale === 'en') continue;
          const text = consentOf(src.catalogs[locale])?.[key];
          if (typeof text !== 'string' || text.trim() === '') {
            findings.push(`5: ${locale}.json legal.consent.${key} is missing or empty`);
            continue;
          }
          const have = [...tokensIn(text)].sort((a, b) => a.localeCompare(b));
          if (have.join(',') !== want.join(',')) {
            findings.push(
              `5: ${locale}.json legal.consent.${key} carries tokens {${have.join(', ')}}, English carries {${want.join(', ')}}`
            );
          }
        }
      }
      for (const key of CLI_CONSENT_TEXT_NAMES) {
        for (const locale of locales) {
          const text = consentOf(src.catalogs[locale])?.[key];
          if (typeof text === 'string' && HTML_TAG.test(text)) {
            findings.push(
              `5: ${locale}.json legal.consent.${key} carries an HTML tag; rdc prints the text as it is`
            );
          }
        }
      }
      // 8. the US line, and the link targets of every notice
      const enUs = enConsent[US_NOTICE_KEY];
      const enUsOk = typeof enUs === 'string' && enUs.trim() !== '';
      const enUsTokens = enUsOk ? [...tokensIn(enUs)].sort((a, b) => a.localeCompare(b)) : [];
      if (!enUsOk) {
        findings.push(`8: en.json legal.consent.${US_NOTICE_KEY} is missing or empty`);
      } else if (!enUsTokens.includes(OPT_OUT_TOKEN)) {
        findings.push(
          `8: en.json legal.consent.${US_NOTICE_KEY} carries no {{${OPT_OUT_TOKEN}}}, the slot the opt-out sentence fills`
        );
      }
      for (const locale of written) {
        if (locale === 'en' || !enUsOk) continue;
        const text = consentOf(src.catalogs[locale])?.[US_NOTICE_KEY];
        if (typeof text !== 'string' || text.trim() === '') {
          findings.push(`8: ${locale}.json legal.consent.${US_NOTICE_KEY} is missing or empty`);
          continue;
        }
        const have = [...tokensIn(text)].sort((a, b) => a.localeCompare(b));
        if (have.join(',') !== enUsTokens.join(',')) {
          findings.push(
            `8: ${locale}.json legal.consent.${US_NOTICE_KEY} carries tokens {${have.join(', ')}}, English carries {${enUsTokens.join(', ')}}`
          );
        }
      }
      for (const key of [...Object.values(CONSENT_KEYS), US_NOTICE_KEY]) {
        const enText = enConsent[key];
        if (typeof enText !== 'string') continue; // checks 5 and 8 report a missing English key
        const want = hrefsIn(enText);
        for (const locale of written) {
          if (locale === 'en') continue;
          const text = consentOf(src.catalogs[locale])?.[key];
          if (typeof text !== 'string') continue;
          const have = hrefsIn(text);
          if (have.join(' ') !== want.join(' ')) {
            findings.push(
              `8: ${locale}.json legal.consent.${key} links to {${have.join(', ')}}, English links to {${want.join(', ')}}`
            );
          }
        }
      }
      // 10. section 26, which the US line names by number and anchor
      const sections = termsSections(src.catalogs.en);
      const s26 = sections?.[US_ARBITRATION_SECTION.key];
      const where = `en.json pages.termsOfService.sections.${US_ARBITRATION_SECTION.key}`;
      if (!s26) {
        findings.push(`10: ${where} is missing; the US notice names it`);
      } else {
        if (s26.id !== US_ARBITRATION_SECTION.id) {
          findings.push(
            `10: ${where}.id is '${String(s26.id)}', the US notice links to #${US_ARBITRATION_SECTION.id}`
          );
        }
        if (
          typeof s26.title !== 'string' ||
          !s26.title.startsWith(`${US_ARBITRATION_SECTION.number} `)
        ) {
          findings.push(
            `10: ${where}.title '${String(s26.title)}' does not begin with '${US_ARBITRATION_SECTION.number} ', the number the US notice names`
          );
        }
      }
      // 6. the version line
      const page = path.join(root, TERMS_PAGE_REL);
      const text = fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '';
      if (!rendersVersionLine(text)) {
        findings.push(
          `6: ${TERMS_PAGE_REL} does not render the version line (version and sha256) from '@rediacc/shared/legal'`
        );
      }
    }
    // 11. the legal texts by the country of the company record
    if (sellerTexts) {
      const verdict = sellerTextFindings(root, {
        locales: written,
        open: locales,
        entity: src.entity,
        siteOrigin: src.siteOrigin,
        privateDir: sellerTexts.privateDir,
      });
      findings.push(...verdict.findings, ...quotable(verdict.privateFindings));
      notes.push(...verdict.notes);
      const { privateDir } = sellerTexts;
      const prepared = countriesIn(privateDir ?? '').flatMap((country) => {
        const languages = preparedLanguages(privateDir ?? '', country);
        return languages ? [languages] : [];
      });
      const unprepared = locales.filter(
        (locale) =>
          !written.includes(locale) || prepared.some((languages) => !languages.includes(locale))
      );
      if (unprepared.length > 0) {
        notes.push(
          `11: ${unprepared.join(', ')} have no texts for a country of its own; they are due before the company record asks for such texts`
        );
      }
    }
    // 9. the opt-out sentence, in every locale, while the switch is on
    if (manifest.consent?.usOptOut === true) {
      for (const locale of written) {
        const text = consentOf(src.catalogs[locale])?.[US_OPT_OUT_KEY];
        if (typeof text !== 'string' || text.trim() === '') {
          findings.push(
            `9: ${MANIFEST_REL} consent.usOptOut is true but ${locale}.json legal.consent.${US_OPT_OUT_KEY} is missing or empty`
          );
        }
      }
    }
  }
  return { findings, notes, documents: docs.length, versions };
}

/** Findings about private files as this log may print them: as they are, or under CI only their number. */
export function quotable(privateFindings: readonly string[], ci = inCi()): readonly string[] {
  if (!ci || privateFindings.length === 0) return privateFindings;
  return [
    `11: ${privateFindings.length} finding(s) in ${PRIVATE_SELLER_TEXTS_REL}; run npm run ${NAME} in a checkout with private/account to read them`,
  ];
}

/** The sections of the English Terms, by key. */
function termsSections(
  catalog: Record<string, unknown>
): Record<string, { id?: unknown; title?: unknown }> | undefined {
  const pages = catalog.pages as Record<string, unknown> | undefined;
  const terms = pages?.termsOfService as Record<string, unknown> | undefined;
  const sections = terms?.sections;
  return sections && typeof sections === 'object'
    ? (sections as Record<string, { id?: unknown; title?: unknown }>)
    : undefined;
}

/**
 * True when the page imports from '@rediacc/shared/legal' and its template (after the
 * frontmatter) interpolates both a version and a sha256 expression. Comments are stripped
 * first, so a mention of either word in a comment does not count.
 */
export function rendersVersionLine(source: string): boolean {
  const code = source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(code);
  if (!fm) return false;
  const body = code.slice(fm[0].length);
  return (
    /from '@rediacc\/shared\/legal'/.test(fm[1]) &&
    /\{[^}]*\bversion\b[^}]*\}/.test(body) &&
    /\{[^}]*\bsha256\b[^}]*\}/.test(body)
  );
}

/** The process status for a verdict: 77 cannot run, 1 findings, 0 clean. */
export function verdictRc(v: Verdict): number {
  if (v.documents === 0) return 77;
  return v.findings.length > 0 ? 1 : 0;
}

/** What is wrong with one archived text; undefined: nothing. */
function archiveFinding(root: string, rel: string, hash: string): string | undefined {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) {
    return `archive ${rel} is missing; run npx tsx scripts/gen/gen-legal.ts --write`;
  }
  if (!hash) {
    return 'the manifest carries no sha256; run npx tsx scripts/gen/gen-legal.ts --write';
  }
  return sha256(fs.readFileSync(file, 'utf8')) === hash
    ? undefined
    : `archive ${rel} does not match its manifest sha256; archives are immutable, restore it`;
}

function buildRender(src: ReturnType<typeof loadSources>, id: string, locale: string): string {
  const out = buildOutputs({
    ...src,
    manifest: { documents: { [id]: src.manifest.documents[id] } },
  });
  const render = locale === 'en' ? out.renders.get(id) : out.translations.get(id)?.[locale];
  if (render === undefined) throw new LegalError(`${id} produced no render`);
  return render;
}

function report(v: Verdict): number {
  if (verdictRc(v) === 77) {
    console.error(
      `${NAME}: CANNOT RUN -- ${MANIFEST_REL} declares no document, so every check would be vacuous`
    );
    return 77;
  }
  for (const n of v.notes) console.log(`  ${n}`);
  if (v.findings.length > 0) {
    console.error(`✗ ${NAME}: ${v.findings.length} finding(s):`);
    for (const f of v.findings) console.error(`  ${f}`);
    return 1;
  }
  console.log(
    `✓ ${NAME}: ${v.documents} document(s), ${v.versions} version(s); text, manifest, archives and generated modules agree`
  );
  return 0;
}

// --------------------------------------------------------------------------- selftest

const FIXTURE_LOCALES = ['en', 'de'] as const;
const FIXTURE_HERO = 'Effective Date: January 1, 2026';

function fixtureCatalog(
  paragraph: string,
  consent: boolean,
  locale: string,
  hero = FIXTURE_HERO
): Record<string, unknown> {
  const cat: Record<string, unknown> = {
    pages: {
      termsOfService: {
        hero: { title: 'Terms', effectiveDate: hero },
        sections: {
          parties: {
            id: 'parties',
            title: '1. Parties',
            content: [`${paragraph} {{legalName}} ({{registryCode}}), {{country}}.`],
            items: ['See <a href="privacy-policy">Privacy</a>'],
          },
        },
        contact: {
          title: 'Questions?',
          description: 'Mail <a href="mailto:x@example.invalid">us</a>.',
        },
      },
    },
  };
  if (consent) {
    const sections = (cat.pages as Record<string, Record<string, Record<string, unknown>>>)
      .termsOfService.sections;
    sections.usArbitration = {
      id: 'us-arbitration',
      title: '26. Arbitration for United States Users',
      content: ['Disputes go to arbitration.'],
    };
    cat.legal = {
      consent: {
        webCheckbox: `[${locale}] I accept the <a href="{{termsUrl}}">Terms</a> of {{legalName}}`,
        webUsNotice: `[${locale}] US: see <a href="{{termsUrl}}#us-arbitration">Section 26</a>{{OPT_OUT_SENTENCE}}.`,
        cliPrompt: `[${locale}] Accept {{termsUrl}}?`,
        cliRefusal: `[${locale}] Pass --accept-terms or RDC_ACCEPT_TERMS=1 ({{termsUrl}})`,
        ...Object.fromEntries(
          CLI_CONSENT_TEXT_NAMES.map((name) => [name, `[${locale}] ${name}: {{url}}.`])
        ),
      },
    };
  }
  return cat;
}

/** The fixture catalog with an opt-out sentence when the switch is on. */
function withOptOut(
  cat: Record<string, unknown>,
  on: boolean,
  locale: string
): Record<string, unknown> {
  const consent = (cat.legal as { consent?: Record<string, string> } | undefined)?.consent;
  if (on && consent) consent.usOptOutSentence = `[${locale}] Opt out within 30 days`;
  return cat;
}

function writeFixture(
  dir: string,
  opts: { consent: boolean; page: boolean | 'comment-only'; hero?: string; optOut?: boolean }
): void {
  const put = (rel: string, content: string) => {
    // tree-write: safe dir is the fixture dir run() made with mkdtemp under os.tmpdir()
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    // tree-write: safe dir is the fixture dir run() made with mkdtemp under os.tmpdir()
    fs.writeFileSync(path.join(dir, rel), content);
  };
  put(
    MANIFEST_REL,
    `${JSON.stringify(
      {
        consent: { usOptOut: opts.optOut === true },
        documents: {
          'terms-of-service': {
            page: 'terms-of-service',
            catalogKey: 'termsOfService',
            versions: [
              {
                version: '2026-01-01',
                effective: '2026-01-01',
                material: true,
              },
            ],
          },
        },
      },
      null,
      2
    )}\n`
  );
  for (const locale of FIXTURE_LOCALES) {
    put(
      `${TRANSLATIONS_REL}/${locale}.json`,
      JSON.stringify(
        withOptOut(
          fixtureCatalog('Agreement with', opts.consent, locale, opts.hero),
          opts.optOut === true,
          locale
        )
      )
    );
  }
  put(
    ENTITY_REL,
    JSON.stringify({
      legalName: 'Fixture OU',
      registryCode: 'F-1',
      registerName: 'Fixture Register',
      vatNumber: 'FV1',
      addressLine1: 'Street 1',
      addressLine2: 'District',
      city: 'City',
      postalCode: '1000',
      countryCode: 'EE',
      registeredAddress: 'City, District, Street 1, 1000',
      sourceSha256: '0'.repeat(64),
    })
  );
  put(
    WELL_KNOWN_REL,
    "export const WK_SITE_ORIGIN = 'https://www.example.invalid';\nexport const WK_CONTACT_EMAIL = 'help@example.invalid';\n"
  );
  put(
    TERMS_PAGE_REL,
    opts.page === 'comment-only'
      ? "---\nimport { termsAt } from '@rediacc/shared/legal';\n// renders the version and sha256 line\n---\n<!-- version sha256 -->\n<p>no version line</p>\n"
      : opts.page
        ? "---\nimport { termsAt } from '@rediacc/shared/legal';\nconst t = termsAt(new Date());\n---\n<p>{t.current.version} {t.current.sha256}</p>\n"
        : '---\n---\n<p>no version line</p>\n'
  );
  const out = buildOutputs(loadSources(dir, { locales: FIXTURE_LOCALES }));
  for (const [rel, content] of out.files) put(rel, content);
}

function selftest(): number {
  const cases: ControlCase[] = [];
  const run = (
    label: string,
    setup: (dir: string) => void,
    expect: (v: Verdict, rc: number, dir: string) => boolean,
    superseded: Readonly<Record<string, SupersededArchive>> = {}
  ) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terms-version-'));
    try {
      setup(dir);
      const v = check(dir, FIXTURE_LOCALES, superseded);
      const rc = verdictRc(v);
      const ok = expect(v, rc, dir);
      cases.push({ name: label, ok, detail: `rc=${rc} findings=${JSON.stringify(v.findings)}` });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  const has = (v: Verdict, prefix: string) => v.findings.some((f) => f.startsWith(prefix));
  const edit = (dir: string, rel: string, fn: (s: string) => string) => {
    const file = path.join(dir, rel);
    // tree-write: safe dir is the fixture dir run() made with mkdtemp under os.tmpdir()
    fs.writeFileSync(file, fn(fs.readFileSync(file, 'utf8')));
  };
  const archive = archiveRel('terms-of-service', '2026-01-01');

  run(
    'CONTROL: a consistent tree before the rewrite is green, with checks 5 and 6 named INACTIVE',
    (d) => writeFixture(d, { consent: false, page: false }),
    (v, rc) => rc === 0 && v.notes.some((n) => n.startsWith('check 5 INACTIVE'))
  );
  run(
    'CONTROL: a consistent tree after the rewrite is green',
    (d) => writeFixture(d, { consent: true, page: true }),
    (v, rc) => rc === 0 && v.notes.length === 0
  );
  run(
    'an edited paragraph is red and asks for a version entry',
    (d) => {
      writeFixture(d, { consent: false, page: false });
      edit(d, `${TRANSLATIONS_REL}/en.json`, (s) => s.replace('Agreement with', 'Contract with'));
    },
    (v, rc) =>
      rc === 1 && v.findings.some((f) => f.startsWith('1:') && f.includes('add a version entry'))
  );
  run(
    'an edited archive is red',
    (d) => {
      writeFixture(d, { consent: false, page: false });
      edit(d, archive, (s) => s.replace('Parties', 'Partys'));
    },
    (v, rc) => rc === 1 && has(v, '2:')
  );
  run(
    'a missing consent key is red, by locale and key',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, `${TRANSLATIONS_REL}/de.json`, (s) => {
        const cat = JSON.parse(s);
        delete cat.legal.consent.cliRefusal;
        return JSON.stringify(cat);
      });
    },
    (v, rc) =>
      rc === 1 && v.findings.some((f) => f.startsWith('5: de.json legal.consent.cliRefusal'))
  );
  run(
    'a consent notice whose translation is out of date gives way to the English one',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      const languages = { de: false };
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(
        path.join(d, TRANSLATION_STATE_REL),
        JSON.stringify({ 'terms-consent': { title: 'Consent', languages } })
      );
      const { files } = buildOutputs(loadSources(d, { locales: FIXTURE_LOCALES }));
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      for (const [rel, content] of files) fs.writeFileSync(path.join(d, rel), content);
    },
    (_v, rc, d) => {
      const { en, de } = consentNotices(loadSources(d, { locales: FIXTURE_LOCALES }));
      return rc === 0 && de === en && en.notices['web-checkbox'] !== '';
    }
  );
  const germanArchive = archiveRel('terms-of-service', '2026-01-01', 'de');
  /** Declares the German text of the version for the archive, as an operator does, and writes the outputs. */
  const archiveGerman = (d: string, state: string | boolean = 'digest') => {
    writeFixture(d, { consent: false, page: false });
    const languages = { de: state };
    // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
    fs.writeFileSync(
      path.join(d, TRANSLATION_STATE_REL),
      JSON.stringify({ 'terms-of-service': { title: 'Terms', languages } })
    );
    edit(d, `${TRANSLATIONS_REL}/de.json`, (s) => s.replace('Agreement with', 'Vertrag mit'));
    edit(d, MANIFEST_REL, (s) => {
      const manifest = JSON.parse(s) as Manifest;
      manifest.documents['terms-of-service'].versions[0].translations = { de: '' };
      return JSON.stringify(manifest);
    });
    const { files } = buildOutputs(loadSources(d, { locales: FIXTURE_LOCALES }));
    // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
    for (const [rel, content] of files) fs.writeFileSync(path.join(d, rel), content);
  };
  run(
    'CONTROL: an archived translation is green, with a file and a hash of its own',
    archiveGerman,
    (_v, rc, d) => {
      const text = fs.readFileSync(path.join(d, germanArchive), 'utf8');
      const module = fs.readFileSync(path.join(d, DOCUMENTS_TS_REL), 'utf8');
      return (
        rc === 0 &&
        text.includes('Vertrag mit Fixture OU (F-1), Estland.') &&
        text.includes('/de/privacy-policy>') &&
        !fs.readFileSync(path.join(d, archive), 'utf8').includes('Vertrag') &&
        module.includes(sha256(text)) &&
        module.includes('terms-of-service-2026-01-01.de.txt')
      );
    }
  );
  run(
    'a translation that is out of date is not archived',
    (d) => writeFixture(d, { consent: false, page: false }),
    (_v, rc, d) => {
      try {
        archiveGerman(d, false);
        return false;
      } catch (err) {
        return rc === 0 && err instanceof LegalError && err.message.includes('out of date');
      }
    }
  );
  run(
    'an edited translation that is archived is red and asks for a version entry',
    (d) => {
      archiveGerman(d);
      edit(d, `${TRANSLATIONS_REL}/de.json`, (s) => s.replace('Vertrag mit', 'Abkommen mit'));
    },
    (v, rc) => rc === 1 && v.findings.some((f) => f.startsWith('1:') && f.includes('de.json'))
  );
  run(
    'an edited archive of a translation is red',
    (d) => {
      archiveGerman(d);
      edit(d, germanArchive, (s) => s.replace('Vertrag', 'Vertrach'));
    },
    (v, rc) => rc === 1 && has(v, '2: terms-of-service 2026-01-01 (de)')
  );
  run(
    'a missing archive of a translation is red',
    (d) => {
      archiveGerman(d);
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.rmSync(path.join(d, germanArchive));
    },
    (v, rc) => rc === 1 && has(v, '2: terms-of-service 2026-01-01 (de)')
  );
  run(
    'a consent notice with a different token set is red',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, `${TRANSLATIONS_REL}/de.json`, (s) => s.replace('Accept {{termsUrl}}?', 'Accept?'));
    },
    (v, rc) => rc === 1 && has(v, '5: de.json legal.consent.cliPrompt carries tokens')
  );
  run(
    'a missing consent text of rdc is red, by locale and key',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, `${TRANSLATIONS_REL}/de.json`, (s) => {
        const cat = JSON.parse(s);
        delete cat.legal.consent[CLI_CONSENT_TEXT_NAMES[0]];
        return JSON.stringify(cat);
      });
    },
    (v, rc) =>
      rc === 1 && has(v, `5: de.json legal.consent.${CLI_CONSENT_TEXT_NAMES[0]} is missing`)
  );
  run(
    'a consent text of rdc with a different token set is red',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, `${TRANSLATIONS_REL}/de.json`, (s) =>
        s.replace(`${CLI_CONSENT_TEXT_NAMES[0]}: {{url}}`, `${CLI_CONSENT_TEXT_NAMES[0]}: {{link}}`)
      );
    },
    (v, rc) =>
      rc === 1 && has(v, `5: de.json legal.consent.${CLI_CONSENT_TEXT_NAMES[0]} carries tokens`)
  );
  run(
    'a consent text of rdc with an HTML tag is red',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, `${TRANSLATIONS_REL}/en.json`, (s) =>
        s.replace(`${CLI_CONSENT_TEXT_NAMES[0]}: `, `${CLI_CONSENT_TEXT_NAMES[0]}: <b>x</b> `)
      );
    },
    (v, rc) =>
      rc === 1 &&
      has(v, `5: en.json legal.consent.${CLI_CONSENT_TEXT_NAMES[0]} carries an HTML tag`)
  );
  run(
    'a hand-edited consent text of rdc in the generated module is red (check 3)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, CONSENT_TS_REL, (s) =>
        s.replace(`[de] ${CLI_CONSENT_TEXT_NAMES[0]}`, `[de] edited ${CLI_CONSENT_TEXT_NAMES[0]}`)
      );
    },
    (v, rc) => rc === 1 && has(v, `3: ${CONSENT_TS_REL}`)
  );
  type FixtureCat = {
    legal: { consent: Record<string, string> };
    pages: { termsOfService: { sections: { usArbitration: { id: string; title: string } } } };
  };
  const editCatalog = (d: string, locale: string, fn: (cat: FixtureCat) => void) =>
    edit(d, `${TRANSLATIONS_REL}/${locale}.json`, (s) => {
      const cat = JSON.parse(s) as FixtureCat;
      fn(cat);
      return JSON.stringify(cat);
    });
  run(
    'a locale without the US line is red (check 8)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      editCatalog(d, 'de', (cat) => {
        delete cat.legal.consent.webUsNotice;
      });
    },
    (v, rc) => rc === 1 && has(v, '8: de.json legal.consent.webUsNotice is missing or empty')
  );
  /** Adds a Data Processing Agreement with one subprocessor to a fixture tree, before its outputs are rebuilt. */
  const withDpa = (
    d: string,
    item: (locale: string) => string,
    written: readonly string[] = FIXTURE_LOCALES
  ) => {
    edit(d, MANIFEST_REL, (s) => {
      const manifest = JSON.parse(s) as Manifest;
      manifest.documents['data-processing-agreement'] = {
        page: 'data-processing-agreement',
        catalogKey: 'dataProcessingAgreement',
        versions: [{ version: '2026-01-01', effective: '2026-01-01', material: true }],
      };
      return `${JSON.stringify(manifest, null, 2)}\n`;
    });
    for (const locale of written) {
      editCatalog(d, locale, (cat) => {
        (cat.pages as Record<string, unknown>).dataProcessingAgreement = {
          hero: { title: 'DPA', effectiveDate: heroLine('2026-01-01') },
          sections: { subprocessors: { title: '1. Subprocessors', items: [item(locale)] } },
        };
      });
    }
    const out = buildOutputs(loadSources(d, { locales: FIXTURE_LOCALES }));
    for (const [rel, content] of out.files) {
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(path.join(d, rel), content);
    }
  };
  const hostEntry = (locale: string) => `<strong>Host</strong> (${locale}): hosting`;
  run(
    'CONTROL: an agreement with a complete subprocessor list is green',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      withDpa(d, hostEntry);
    },
    (_v, rc, d) =>
      rc === 0 &&
      fs.readFileSync(path.join(d, SUBPROCESSORS_TS_REL), 'utf8').includes("'Host (de): hosting'")
  );
  run(
    'a language without legal texts gets the English subprocessor list',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      const texts = [{ id: 'terms-of-service', languages: [] }];
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(path.join(d, '.ci/config/legal-texts.json'), JSON.stringify({ texts }));
      withDpa(d, hostEntry, ['en']);
    },
    (_v, rc, d) =>
      rc === 0 &&
      /latest: \{[^}]*de: \[\s*'Host \(en\): hosting'/.test(
        fs.readFileSync(path.join(d, SUBPROCESSORS_TS_REL), 'utf8')
      )
  );
  run(
    'an edited subprocessor list is red (check 3)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      withDpa(d, hostEntry);
      edit(d, SUBPROCESSORS_TS_REL, (s) => s.replace('Host (de)', 'Other (de)'));
    },
    (v, rc) => rc === 1 && has(v, `3: ${SUBPROCESSORS_TS_REL}`)
  );
  run(
    'subprocessor lists left behind by an agreement that is gone are red (check 3)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(
        path.join(d, SUBPROCESSORS_TS_REL),
        'export const SUBPROCESSOR_LISTS = {};\n'
      );
    },
    (v, rc) => rc === 1 && has(v, `3: ${SUBPROCESSORS_TS_REL} has no source any more`)
  );
  run(
    'a release day that is no date is red (check 4)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, MANIFEST_REL, (s) =>
        s.replace('"material": true', '"material": true, "releaseDay": "soon"')
      );
    },
    (v, rc) => rc === 1 && v.findings.some((f) => f.startsWith('4:') && f.includes("'soon'"))
  );
  for (const [label, item, want] of [
    ['an open place', '<strong>Host</strong> ([country]): hosting', 'has an open place: [country]'],
    ['another company', '<strong>Other</strong> (DE): hosting', 'does not begin with'],
  ]) {
    run(
      `a translated subprocessor entry with ${label} is red (check 3)`,
      (d) => {
        writeFixture(d, { consent: true, page: true });
        withDpa(d, hostEntry);
        editCatalog(d, 'de', (cat) => {
          const dpa = (cat.pages as Record<string, unknown>).dataProcessingAgreement as {
            sections: { subprocessors: { items: string[] } };
          };
          dpa.sections.subprocessors.items = [item];
        });
      },
      (v, rc) => rc === 1 && v.findings.some((f) => f.startsWith('3:') && f.includes(want))
    );
  }
  run(
    'a US line with another token set is red (check 8)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      editCatalog(d, 'de', (cat) => {
        cat.legal.consent.webUsNotice = cat.legal.consent.webUsNotice.replace(
          '{{OPT_OUT_SENTENCE}}',
          ''
        );
      });
    },
    (v, rc) => rc === 1 && has(v, '8: de.json legal.consent.webUsNotice carries tokens')
  );
  run(
    'a US line linking to another target is red (check 8)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      editCatalog(d, 'de', (cat) => {
        cat.legal.consent.webUsNotice = cat.legal.consent.webUsNotice.replace(
          '#us-arbitration',
          '#arbitration'
        );
      });
    },
    (v, rc) => rc === 1 && has(v, '8: de.json legal.consent.webUsNotice links to')
  );
  run(
    'CONTROL: the opt-out switch on with a sentence in every locale is green and renders it',
    (d) => writeFixture(d, { consent: true, page: true, optOut: true }),
    (v, rc, d) =>
      rc === 0 &&
      v.notes.length === 0 &&
      fs
        .readFileSync(path.join(d, CONSENT_TS_REL), 'utf8')
        .includes('/de/terms-of-service#us-arbitration>. [de] Opt out within 30 days.')
  );
  run(
    'the opt-out switch on while a locale lacks the sentence is red (check 9)',
    (d) => {
      writeFixture(d, { consent: true, page: true, optOut: true });
      editCatalog(d, 'de', (cat) => {
        delete cat.legal.consent.usOptOutSentence;
      });
    },
    (v, rc) =>
      rc === 1 &&
      has(
        v,
        `9: ${MANIFEST_REL} consent.usOptOut is true but de.json legal.consent.usOptOutSentence`
      )
  );
  run(
    'an opt-out switch that is not a boolean is red (check 9)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, MANIFEST_REL, (s) => s.replace('"usOptOut": false', '"usOptOut": "no"'));
    },
    (v, rc) => rc === 1 && has(v, `9: ${MANIFEST_REL} consent.usOptOut is not a boolean`)
  );
  run(
    'a renumbered section 26 is red (check 10)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      editCatalog(d, 'en', (cat) => {
        cat.pages.termsOfService.sections.usArbitration.title = '25. Arbitration';
      });
    },
    (v, rc) => rc === 1 && has(v, '10: en.json pages.termsOfService.sections.usArbitration.title')
  );
  run(
    'a re-anchored section 26 is red (check 10)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      editCatalog(d, 'en', (cat) => {
        cat.pages.termsOfService.sections.usArbitration.id = 'arbitration';
      });
    },
    (v, rc) => rc === 1 && has(v, '10: en.json pages.termsOfService.sections.usArbitration.id')
  );
  run(
    'a hand-edited US entry of the generated consent module is red (check 3)',
    (d) => {
      writeFixture(d, { consent: true, page: true });
      edit(d, CONSENT_TS_REL, (s) => s.replace('[de] US: see', '[de] US: read'));
    },
    (v, rc) => rc === 1 && has(v, `3: ${CONSENT_TS_REL}`)
  );
  run(
    'a hand-edited generated module is red',
    (d) => {
      writeFixture(d, { consent: false, page: false });
      edit(d, DOCUMENTS_TS_REL, (s) => s.replace('material: true', 'material: false'));
    },
    (v, rc) => rc === 1 && has(v, `3: ${DOCUMENTS_TS_REL}`)
  );
  run(
    'a version that does not follow the previous one is red',
    (d) => {
      writeFixture(d, { consent: false, page: false });
      edit(d, MANIFEST_REL, (s) => {
        const m = JSON.parse(s);
        m.documents['terms-of-service'].versions.push({
          version: '2025-12-01',
          effective: '2025-12-01',
          material: false,
        });
        return JSON.stringify(m, null, 2);
      });
    },
    (v, rc) => rc === 1 && has(v, '4:')
  );
  run(
    'a terms page without the version line is red once the rewrite has landed',
    (d) => writeFixture(d, { consent: true, page: false }),
    (v, rc) => rc === 1 && has(v, '6:')
  );
  run(
    'a terms page that only mentions the version and sha256 in comments is red',
    (d) => writeFixture(d, { consent: true, page: 'comment-only' }),
    (v, rc) => rc === 1 && has(v, '6:')
  );
  const control = (label: string, ok: boolean) => {
    cases.push({ name: label, ok });
  };
  const wrongHero = 'Effective Date: February 2, 2026';
  // A wrong-hero archive 2026-01-01, then a corrected version 2026-02-01 that supersedes it.
  const supersededFixture = (d: string) => {
    writeFixture(d, { consent: false, page: false, hero: wrongHero });
    for (const locale of FIXTURE_LOCALES) {
      edit(d, `${TRANSLATIONS_REL}/${locale}.json`, (s) =>
        s.replace(wrongHero, 'Effective Date: February 1, 2026')
      );
    }
    edit(d, MANIFEST_REL, (s) => {
      const m = JSON.parse(s);
      m.documents['terms-of-service'].versions.push({
        version: '2026-02-01',
        effective: '2026-02-01',
        material: false,
      });
      return JSON.stringify(m, null, 2);
    });
    const out = buildOutputs(loadSources(d, { locales: FIXTURE_LOCALES }));
    for (const [rel, content] of out.files) {
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(path.join(d, rel), content);
    }
  };
  const fixtureExemption: Record<string, SupersededArchive> = {
    'terms-of-service-2026-01-01.txt': {
      supersededBy: '2026-02-01',
      defects: ['fixture: the hero reads February 2, 2026'],
    },
  };
  run(
    'an archive whose hero date differs from its registry effective is red (check 7)',
    (d) => writeFixture(d, { consent: false, page: false, hero: wrongHero }),
    (v, rc) => rc === 1 && has(v, `7: ${archive} line 2 reads '${wrongHero}'`)
  );
  run(
    'CONTROL: a superseded wrong-hero archive named in the exemption record is green and printed',
    supersededFixture,
    (v, rc) =>
      rc === 0 &&
      v.notes.some((n) => n.startsWith('check 7 exempts terms-of-service-2026-01-01.txt')),
    fixtureExemption
  );
  run(
    'the same superseded archive without an exemption is red',
    supersededFixture,
    (v, rc) => rc === 1 && has(v, `7: ${archive} line 2 reads`)
  );
  run(
    'an exemption for an archive whose hero is correct is red (stale entry)',
    (d) => writeFixture(d, { consent: false, page: false }),
    (v, rc) => rc === 1 && v.findings.some((f) => f.includes('drop the stale entry')),
    fixtureExemption
  );
  const fourth: Record<string, SupersededArchive> = {
    ...SUPERSEDED_ARCHIVES,
    'terms-of-service-2026-03-15.txt': {
      supersededBy: '2026-11-11',
      defects: ['a fourth exemption'],
    },
  };
  control(
    'CONTROL: the frozen SUPERSEDED_ARCHIVES record has no finding of its own',
    supersededRecordFindings(SUPERSEDED_ARCHIVES, FROZEN_ARCHIVE_NAMES).length === 0
  );
  const swapped = Object.fromEntries(
    Object.entries(SUPERSEDED_ARCHIVES).map(([n, e], i) => [
      i === 0 ? 'terms-of-service-2026-03-15.txt' : n,
      e,
    ])
  );
  control(
    'swapping one frozen archive for another pre-check-7 archive is red even at the same count',
    swapped !== SUPERSEDED_ARCHIVES &&
      Object.keys(swapped).length === SUPERSEDED_LIMIT &&
      supersededRecordFindings(swapped, FROZEN_ARCHIVE_NAMES).some((f) =>
        f.includes('is not one of the 3 frozen archives')
      ) &&
      supersededRecordFindings(swapped).length === 0
  );
  control(
    'a fourth SUPERSEDED_ARCHIVES entry is red (the record is frozen)',
    supersededRecordFindings(fourth).some((f) => f.includes('holds 4 entries'))
  );
  control(
    'an exemption for an archive versioned on or after CHECK7_SINCE is red',
    supersededRecordFindings({
      [`privacy-policy-${CHECK7_SINCE}.txt`]: {
        supersededBy: '2026-12-01',
        defects: ['x'],
      },
    }).some((f) => f.includes('is never exempt'))
  );
  run(
    'an empty manifest cannot run (77)',
    (d) => {
      writeFixture(d, { consent: false, page: false });
      // tree-write: safe d is the fixture dir run() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(path.join(d, MANIFEST_REL), '{"documents": {}}\n');
    },
    (_v, rc) => rc === 77
  );
  const evalNotice = (src: string) =>
    new Function('WK_SITE_ORIGIN', 'WK_CONTACT_EMAIL', 'LEGAL_ENTITY', `return ${src};`)(
      'https://www.example.invalid',
      'help@example.invalid',
      { legalName: LEGAL_ENTITY.legalName }
    ) as string;
  const subs = noticeSubstitutions('https://www.example.invalid', 'help@example.invalid', {
    legalName: LEGAL_ENTITY.legalName,
  });
  const tricky = `${LEGAL_ENTITY.legalName} at https://www.example.invalid/x \\ \`tick\` \${not} line\nnext`;
  const trickySrc = tsNotice(tricky, subs);
  control(
    'a notice with backslash, backtick, ${ and a newline round-trips through tsNotice',
    evalNotice(trickySrc) === tricky && trickySrc.includes('${WK_SITE_ORIGIN}')
  );
  const addressSrc = tsNotice('write to help@example.invalid.', subs);
  control(
    'the contact address is emitted as a WK_CONTACT_EMAIL reference',
    evalNotice(addressSrc) === 'write to help@example.invalid.' &&
      addressSrc.includes('${WK_CONTACT_EMAIL}')
  );
  control(
    'a host spelled without www stays literal',
    tsNotice('see https://example.invalid/x', subs).includes('https://example.invalid/x')
  );
  let emptyOriginRefused = false;
  try {
    noticeSubstitutions('', 'help@example.invalid', {});
  } catch {
    emptyOriginRefused = true;
  }
  control('an empty site origin is refused', emptyOriginRefused);
  const rendered = renderConsentTs(
    {
      en: {
        notices: {
          'web-checkbox': `Terms of ${LEGAL_ENTITY.legalName}`,
          'cli-prompt': '',
          'cli-flag-unattended': '',
        },
        usNotice: '',
        markup: { webCheckbox: '', webUsNotice: '' },
        cli: cliConsentTexts({}),
      },
    },
    'https://www.example.invalid',
    'help@example.invalid',
    { legalName: LEGAL_ENTITY.legalName }
  );
  control(
    'the entity is emitted as a LEGAL_ENTITY reference with its import',
    rendered.includes("import { LEGAL_ENTITY } from './entity.generated.js';") &&
      rendered.includes('${LEGAL_ENTITY.legalName}')
  );
  // Check 11 on invented texts of an invented seller, in every language of the website.
  const root = path.resolve(import.meta.dirname, '..', '..');
  /** The languages whose legal texts the real tree holds. */
  const LEGAL = legalLocales(root);
  const sellerCase = (
    label: string,
    plant: (dir: string, texts: string) => void,
    expect: (v: ReturnType<typeof sellerTextFindings>) => boolean,
    entity: SellerRecord = { countryCode: 'EE' },
    withPrivate = true
  ) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seller-texts-'));
    try {
      const copy = (rel: string) =>
        fs.cpSync(path.join(root, rel), path.join(dir, rel), { recursive: true });
      copy('packages/www/src/pages/[lang]');
      for (const lang of LEGAL) {
        copy(`${TRANSLATIONS_REL}/${lang}.json`);
        copy(`packages/www/src/content/docs/${lang}/dora-provider-sheet.md`);
      }
      const privateDir = path.join(dir, 'private');
      writeFixtureTexts(privateDir, dir, LEGAL);
      plant(dir, path.join(privateDir, FIXTURE_COUNTRY));
      const v = sellerTextFindings(dir, {
        locales: LEGAL,
        entity,
        siteOrigin: 'https://www.example.invalid',
        privateDir: withPrivate ? privateDir : undefined,
      });
      const all = [...v.findings, ...v.privateFindings, ...v.notes];
      cases.push({ name: label, ok: expect(v), detail: JSON.stringify(all.slice(0, 5)) });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  type Tree = {
    hero: { effectiveDate: string };
    sections: Record<string, { id: string; content: string[] }>;
  };
  const editText = (texts: string, name: string, fn: (t: Tree) => void) =>
    edit(texts, `${name}.json`, (s) => {
      const tree = JSON.parse(s) as Tree;
      fn(tree);
      return JSON.stringify(tree);
    });
  const add = (words: string) => (t: Tree) => {
    t.sections.introduction.content[0] += ` ${words}`;
  };
  const one = (part: string) => (v: ReturnType<typeof sellerTextFindings>) =>
    v.findings.length === 0 &&
    v.privateFindings.length === 1 &&
    v.privateFindings[0].includes(part);
  sellerCase(
    'CONTROL: complete texts are clean in every language (check 11)',
    () => {},
    (v) => v.findings.length + v.privateFindings.length + v.notes.length === 0
  );
  // The list beside the folder names the languages of the texts; here all but Korean.
  const withoutKorean = (dir: string, texts: string) => {
    for (const name of fs.readdirSync(texts)) {
      // tree-write: safe texts is in the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      if (name.endsWith('.ko.json')) fs.rmSync(path.join(texts, name));
    }
    const listed = {
      file: `docs/legal/seller-texts/${FIXTURE_COUNTRY}/termsOfService.{lang}.json`,
      languages: LEGAL.filter((lang) => lang !== 'en' && lang !== 'ko'),
    };
    // tree-write: safe dir is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
    fs.writeFileSync(path.join(dir, 'legal-texts.json'), JSON.stringify({ texts: [listed] }));
  };
  sellerCase(
    'a language that the list does not name may wait while no company asks for the texts (check 11)',
    withoutKorean,
    (v) => v.findings.length + v.privateFindings.length === 0
  );
  sellerCase(
    'and is due as soon as the company record asks for them (check 11)',
    withoutKorean,
    (v) => v.privateFindings.some((x) => x.includes('termsOfService.ko.json is missing')),
    FIXTURE_RECORD
  );
  sellerCase(
    'without the private repository the run says that it did not check (check 11)',
    (_d, texts) =>
      // tree-write: safe texts is inside the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      fs.rmSync(path.join(texts, 'cookiePolicy.ja.json')),
    (v) =>
      v.findings.length + v.privateFindings.length === 0 &&
      v.notes.length === 1 &&
      v.notes[0].includes('NOT CHECKED'),
    undefined,
    false
  );
  sellerCase(
    'texts of a country the record does not name are red in this repository (check 11)',
    (d, texts) =>
      // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      fs.cpSync(texts, path.join(d, SELLER_TEXTS_REL, FIXTURE_COUNTRY), { recursive: true }),
    (v) => v.findings.length === 1 && v.findings[0].includes('only texts in force belong')
  );
  for (const [lang, city] of [
    ['de', 'Tallinn'],
    ['ja', 'タリン'],
  ])
    sellerCase(
      `a text that names the city of the catalog texts is red in ${lang} (check 11)`,
      (_d, texts) => editText(texts, `cookiePolicy.${lang}`, add(city)),
      one('names the country of the catalog texts')
    );
  sellerCase(
    'CONTROL: the Japanese word for clustering is no city (check 11)',
    (_d, texts) => editText(texts, 'cookiePolicy.ja', add('クラスタリング')),
    (v) => v.privateFindings.length === 0
  );
  sellerCase(
    'a key that one language lacks is red (check 11)',
    (_d, texts) =>
      editText(texts, 'termsOfService.zh', (t) => {
        delete t.sections.introduction;
      }),
    one('has other keys than English')
  );
  sellerCase(
    'a token the company record has no value for is red in every language (check 11)',
    (_d, texts) => {
      for (const l of LEGAL) editText(texts, `cookiePolicy.${l}`, add('{{unknownFact}}'));
    },
    (v) =>
      v.privateFindings.length === LEGAL.length &&
      v.privateFindings.every((x) => x.includes('does not render'))
  );
  sellerCase(
    'a reference to a section that does not exist is red (check 11)',
    (_d, texts) => {
      for (const l of LEGAL)
        editText(texts, `cookiePolicy.${l}`, add('Section 77 of the Terms of Service.'));
    },
    one('points at section 77 of termsOfService')
  );
  sellerCase(
    'a sentence that is not in force is red in a search index (check 11)',
    (d, texts) => {
      const terms = JSON.parse(
        fs.readFileSync(path.join(texts, 'termsOfService.en.json'), 'utf8')
      ) as Tree;
      // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      fs.mkdirSync(path.join(d, 'packages/www/public'), { recursive: true });
      // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(
        path.join(d, 'packages/www/public/search-index-en.json'),
        terms.sections.introduction.content.join('\n')
      );
    },
    one('search-index-en.json carries text of')
  );
  // The waiting texts share a sentence with the version before the newest one, which the newest one no longer has.
  const sentenceIn = (d: string, texts: string, version: string) => {
    const terms = JSON.parse(
      fs.readFileSync(path.join(texts, 'termsOfService.en.json'), 'utf8')
    ) as Tree;
    const dir = path.join(d, 'packages/www/public/legal/archive');
    // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
    fs.mkdirSync(dir, { recursive: true });
    // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
    fs.writeFileSync(
      path.join(dir, `terms-of-service-${version}.txt`),
      terms.sections.introduction.content.join('\n')
    );
  };
  sellerCase(
    'CONTROL: a sentence that an older version made public is no leak (check 11)',
    (d, texts) => {
      sentenceIn(d, texts, '1999-01-01');
      // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
      fs.writeFileSync(
        path.join(d, 'packages/www/public/legal/archive', 'terms-of-service-2999-01-01.txt'),
        'Other words.'
      );
    },
    (v) => v.privateFindings.length === 0
  );
  sellerCase(
    'a sentence that is not in force is red in the newest archive (check 11)',
    (d, texts) => sentenceIn(d, texts, '2999-01-01'),
    one('terms-of-service-2999-01-01.txt carries text of')
  );
  sellerCase(
    'a live sentence that changed under its replacement is red (check 11)',
    (d) =>
      edit(d, `${TRANSLATIONS_REL}/en.json`, (s) => {
        const cat = JSON.parse(s);
        cat.pages.pricing.ui.taxDisclaimer = 'Changed.';
        return JSON.stringify(cat);
      }),
    one('example.tax: the live text changed')
  );
  sellerCase(
    'a record of another country without its texts in this repository is red (check 11)',
    () => {},
    (v) =>
      v.findings.some((x) => x.includes('termsOfService.ko.json is missing')) &&
      v.privateFindings.some((x) => x.includes('still has the old text of example.tax')),
    FIXTURE_RECORD
  );
  sellerCase(
    'a text in force without its effective date is red (check 11)',
    (d, texts) => {
      for (const name of fs.readdirSync(texts)) {
        if (/^(?:check|strings)\./.test(name)) continue;
        // tree-write: safe d is the fixture dir sellerCase() made with mkdtemp under os.tmpdir()
        fs.cpSync(path.join(texts, name), path.join(d, SELLER_TEXTS_REL, FIXTURE_COUNTRY, name));
      }
    },
    (v) => v.findings.length > 0 && v.findings.every((x) => x.includes('has no effective date')),
    FIXTURE_RECORD,
    false
  );
  const hidden = quotable(['11: secret name'], true);
  control(
    'under CI a private finding is counted and not quoted (check 11)',
    hidden.length === 1 && hidden[0].includes('1 finding(s)') && !hidden[0].includes('secret name')
  );
  return summarizeControls(cases);
}

function main(argv: string[]): number {
  if (argv.includes('--selftest')) return selftest();
  if (argv.length > 0) {
    console.error(`${NAME}: unknown argument(s): ${argv.join(' ')}`);
    return 2;
  }
  const marker = submodulePath('private/account/.git');
  const privateDir = requireSubmodule('legal texts by the country of the company record', [marker])
    ? submodulePath(PRIVATE_SELLER_TEXTS_REL)
    : undefined;
  const root = path.resolve(import.meta.dirname, '..', '..');
  return report(check(root, LOCALES, SUPERSEDED_ARCHIVES, { privateDir }));
}

exitWithMainIfEntryPoint(import.meta.filename, main);
