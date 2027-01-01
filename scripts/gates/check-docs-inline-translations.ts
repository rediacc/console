#!/usr/bin/env node
/**
 * Docs Inline Translation Validation
 *
 * Validates the {{t:namespace.key.path}} slots in documentation markdown files.
 *
 * Checks:
 * 1. Key format is valid: {{t:namespace.key.path}}
 * 2. The namespace is one the site can fill (slotSource in packages/www/src/plugins/translation-keys.mjs)
 * 3. Every slot has a text for the page of EVERY language with help pages, in the catalog the page itself reads:
 *    the frame of the command reference in each website catalog, a text of rdc in the English one
 * 4. Cross-MD consistency: All language versions of a doc have same keys
 * 5. Key count consistency: Same number of {{t:key}} in each language version
 * 6. Line number alignment: Each key must appear on the same line number(s) across all languages
 *    (within-line order may differ due to natural language sentence structure)
 *
 * Usage:
 *   npx tsx scripts/gates/check-docs-inline-translations.ts
 *
 * Exit codes:
 *   0 - All inline translation keys are valid
 *   1 - Some keys are invalid or inconsistent (including line number mismatches), or a language has no slot at all
 *
 * ---- gate ----
 * step: Docs inline translations
 * needs: node
 * id: check:ci-i18n-docs-inline
 * lane: quality-i18n
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localesOn } from '@rediacc/locales';
import { helpStaysEnglish } from '../../packages/www/scripts/lib/english-help.js';
import { slotSource, slotText } from '../../packages/www/src/plugins/translation-keys.mjs';
import { isEntryPoint } from '../lib/entry-point.js';
import { printTruncated } from '../lib/findings-report.js';
import { trackedGlob } from '../lib/tracked-glob.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Configuration
const DOCS_DIR = path.join(__dirname, '../../packages/www/src/content/docs');
const REPO_ROOT = path.join(__dirname, '../..');
/** The languages with help pages of their own; an English page is read with the English texts. */
const LANGUAGES = localesOn('docs');
/** Any slot, a malformed one included, so that a key in a wrong form is reported and not overlooked. */
const KEY_PATTERN = /\{\{t:([^{}]*)\}\}/g;

type Language = (typeof LANGUAGES)[number];

interface KeyLocation {
  key: string;
  line: number;
}

interface LangVersionInfo {
  file: string;
  keys: string[];
  keyLocations: KeyLocation[];
}

type DocGroup = Record<Language, LangVersionInfo>;

/**
 * CHECKS 1-3: what is wrong with one slot on the page of each language, one line per catalog that lacks the text.
 *
 * `roots` points a test at fixture catalogs; `languages` are the ones that show the page in their own words.
 */
export function slotProblems(
  slotKey: string,
  roots?: Parameters<typeof slotText>[2],
  languages: readonly Language[] = LANGUAGES
): string[] {
  const problems = new Set<string>();
  for (const lang of languages) {
    if (slotText(slotKey, lang, roots) !== null) continue;
    const source = slotSource(slotKey.split('.')[0], lang, roots);
    problems.add(
      source === null
        ? `{{t:${slotKey}}} names no namespace the site can fill`
        : `{{t:${slotKey}}} has no text in ${path.relative(REPO_ROOT, source.file)}`
    );
  }
  return [...problems];
}

/** The refusal of a run that read no slot for some language, or null. Every language with help pages of its own has its command reference page, which is written in slots, unless the page stays English there. */
export function emptySubject(slotsByLanguage: ReadonlyMap<string, number>): string | null {
  const unread = LANGUAGES.filter(
    (lang) =>
      !slotsByLanguage.get(lang) && (lang === 'en' || !helpStaysEnglish('cli-application', lang))
  );
  return unread.length === 0
    ? null
    : `VACUOUS: no slot was read in the docs of these languages: ${unread.join(', ')}`;
}

/**
 * Extract all {{t:key}} from file content, preserving order
 */
function extractKeys(content: string): string[] {
  const keys: string[] = [];
  let match: RegExpExecArray | null;
  const pattern = new RegExp(KEY_PATTERN.source, 'g');

  while ((match = pattern.exec(content)) !== null) {
    keys.push(match[1]);
  }

  return keys;
}

/**
 * Detect the end of YAML frontmatter (line index after closing '---').
 * Returns 0 if no frontmatter is found.
 */
function getFrontmatterEnd(lines: string[]): number {
  if (lines[0]?.trim() !== '---') return 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') return i + 1;
  }
  return 0;
}

/**
 * Extract all {{t:key}} with their line numbers, relative to the body
 * (after frontmatter). This normalizes for frontmatter size differences
 * between English and translated files (e.g., sourceHash line).
 */
function extractKeyLocations(content: string): KeyLocation[] {
  const locations: KeyLocation[] = [];
  const lines = content.split('\n');
  const bodyStart = getFrontmatterEnd(lines);
  const pattern = new RegExp(KEY_PATTERN.source, 'g');

  for (let lineNum = bodyStart; lineNum < lines.length; lineNum++) {
    const line = lines[lineNum];
    let match: RegExpExecArray | null;
    pattern.lastIndex = 0;

    while ((match = pattern.exec(line)) !== null) {
      locations.push({
        key: match[1],
        line: lineNum - bodyStart + 1, // 1-indexed, relative to body start
      });
    }
  }

  return locations;
}

/**
 * Get the base slug from a file path (e.g., "en/web-application.md" -> "web-application.md")
 */
function getBaseSlug(filePath: string, langDir: string): string {
  return path.relative(langDir, filePath);
}

/**
 * CHECK 2-6: Cross-MD consistency validation
 */
function validateCrossMdConsistency(errors: string[]): void {
  // Group files by base slug (e.g., "web-application.md")
  const docGroups = new Map<string, Partial<DocGroup>>();

  for (const lang of LANGUAGES) {
    const langDir = path.join(DOCS_DIR, lang);
    if (!fs.existsSync(langDir)) continue;

    const files = trackedGlob(`${langDir}/**/*.{md,mdx}`, { root: REPO_ROOT });

    for (const file of files) {
      const relativePath = getBaseSlug(file, langDir);

      if (!docGroups.has(relativePath)) {
        docGroups.set(relativePath, {});
      }

      const content = fs.readFileSync(file, 'utf-8');
      docGroups.get(relativePath)![lang] = {
        file,
        keys: extractKeys(content),
        keyLocations: extractKeyLocations(content),
      };
    }
  }

  // Validate each doc group
  for (const [slug, langVersions] of docGroups) {
    const enVersion = langVersions['en'];
    if (!enVersion) continue;

    // Skip files with no translation keys in English
    if (enVersion.keys.length === 0) continue;

    const enKeys = enVersion.keys;
    const enKeyCount = enKeys.length;
    const enKeyLocations = enVersion.keyLocations;

    // Build a map of key -> set of line numbers for English
    const enKeyLines = new Map<string, Set<number>>();
    for (const loc of enKeyLocations) {
      if (!enKeyLines.has(loc.key)) {
        enKeyLines.set(loc.key, new Set());
      }
      enKeyLines.get(loc.key)!.add(loc.line);
    }

    for (const [lang, version] of Object.entries(langVersions) as Array<
      [Language, LangVersionInfo]
    >) {
      if (lang === 'en') continue;

      const langKeys = version.keys;
      const langKeyLocations = version.keyLocations;

      // Skip if the non-English version has no keys at all (likely a stub document) Consistency is only checked when both versions actively use translation keys
      if (langKeys.length === 0) continue;

      // CHECK 2: Key count must match
      if (langKeys.length !== enKeyCount) {
        errors.push(
          `${slug}: Key count mismatch - en has ${enKeyCount}, ${lang} has ${langKeys.length}`
        );
        continue; // Skip further checks if counts don't match
      }

      // CHECK 3: Same keys must be present (regardless of order)
      const enKeySet = new Set(enKeys);
      const langKeySet = new Set(langKeys);

      for (const key of enKeySet) {
        if (!langKeySet.has(key)) {
          errors.push(`${slug} (${lang}): Missing key {{t:${key}}} (exists in en)`);
        }
      }

      for (const key of langKeySet) {
        if (!enKeySet.has(key)) {
          errors.push(`${slug} (${lang}): Extra key {{t:${key}}} (not in en)`);
        }
      }

      // CHECK 4: Line number alignment - each key must appear on the same line(s) Build a map of key -> set of line numbers for this language
      const langKeyLines = new Map<string, Set<number>>();
      for (const loc of langKeyLocations) {
        if (!langKeyLines.has(loc.key)) {
          langKeyLines.set(loc.key, new Set());
        }
        langKeyLines.get(loc.key)!.add(loc.line);
      }

      // Compare line numbers for each key
      for (const [key, enLines] of enKeyLines) {
        const langLines = langKeyLines.get(key);
        if (!langLines) continue; // Already caught by missing key check

        // Sort line numbers for comparison
        const enLinesSorted = [...enLines].sort((a, b) => a - b);
        const langLinesSorted = [...langLines].sort((a, b) => a - b);

        // Check if line numbers match
        if (
          enLinesSorted.length !== langLinesSorted.length ||
          !enLinesSorted.every((line, i) => line === langLinesSorted[i])
        ) {
          errors.push(
            `${slug} (${lang}): Key {{t:${key}}} line mismatch - ` +
              `en: line(s) ${enLinesSorted.join(', ')}, ${lang}: line(s) ${langLinesSorted.join(', ')}`
          );
        }
      }
    }
  }
}

/**
 * Main validation function
 */
function main(): void {
  console.log('Docs Inline Translation Validation');
  console.log('============================================================\n');

  const errors: string[] = [];
  let totalKeys = 0;
  const filesWithKeys = new Set<string>();
  const slotsByLanguage = new Map<string, number>();

  // CHECKS 1-3: every slot has a text for every language
  console.log('Checking inline translation keys in documentation...\n');

  const mdFiles = trackedGlob(`${DOCS_DIR}/**/*.{md,mdx}`, { root: REPO_ROOT });

  for (const file of mdFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    const keys = extractKeys(content);

    if (keys.length === 0) continue;

    filesWithKeys.add(file);
    totalKeys += keys.length;

    const relPath = path.relative(DOCS_DIR, file);
    const lang = relPath.split(path.sep)[0];
    slotsByLanguage.set(lang, (slotsByLanguage.get(lang) ?? 0) + keys.length);

    // A language that shows this page in English reads the slots of the English page.
    const readers = LANGUAGES.filter(
      (l) => l === 'en' || !helpStaysEnglish(path.basename(file), l)
    );
    for (const key of new Set(keys)) {
      for (const problem of slotProblems(key, undefined, readers)) {
        errors.push(`${relPath}: ${problem}`);
      }
    }
  }

  const unread = emptySubject(slotsByLanguage);
  if (unread !== null) errors.push(unread);

  // CHECKS 2-6: Cross-MD consistency
  if (errors.length === 0) {
    console.log('Checking cross-document consistency...\n');
    validateCrossMdConsistency(errors);
  }

  // Print summary
  console.log(`Found ${totalKeys} inline translation key(s) in ${filesWithKeys.size} file(s)\n`);

  if (errors.length > 0) {
    console.log('\u001B[31mErrors:\u001B[0m');
    // Deduplicate errors
    const uniqueErrors = [...new Set(errors)];
    printTruncated(uniqueErrors, {
      limit: 20,
      indent: '  ',
      format: (e) => `\u001B[31m\u2717\u001B[0m ${e}`,
      more: (n) => `... and ${n} more errors`,
      write: (l) => console.log(l),
    });

    console.log(
      '\n\u001B[31m\u2717\u001B[0m Docs inline translation validation FAILED\n' +
        'Fix the errors above to ensure all {{t:key}} references resolve correctly.\n'
    );
    process.exit(1);
  }

  console.log('\u001B[32m\u2713\u001B[0m All inline translation keys are valid and consistent\n');

  process.exit(0);
}

if (isEntryPoint(import.meta.filename)) main();
