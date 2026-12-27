#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { localesOn, NON_ENGLISH_LOCALES } from '@rediacc/locales';
import matter from 'gray-matter';
import { helpStaysEnglish } from './lib/english-help.js';
import { isEnglishOnly } from './lib/english-only.js';
import {
  detectChangedFiles,
  getFileAtCommit,
  getLatestCommitForFile,
} from './lib/translation-freshness-git.js';

export { detectChangedFiles };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const SUPPORTED_LANGUAGES = NON_ENGLISH_LOCALES;
const COLLECTIONS = ['docs', 'blog'];
const SOURCE_PREFIX_RE = /^packages\/www\/src\/content\/(docs|blog)\/en\/.+\.mdx?$/;
function normalizeText(input) {
  return (
    String(input ?? '')
      .replaceAll('\r\n', '\n')
      .trimEnd() + '\n'
  );
}

function countBodyLines(body) {
  const normalized = normalizeText(body).replace(/\n$/, '');
  if (!normalized) return 0;
  return normalized.split('\n').length;
}

function countMatchingLines(body, pattern) {
  const normalized = normalizeText(body).replace(/\n$/, '');
  if (!normalized) return 0;
  return normalized.split('\n').filter((line) => pattern.test(line)).length;
}

function countPaddingCommentLines(body) {
  return countMatchingLines(body, /^<!--\s*pad:[^>]+-->$/);
}

function isExcludedEnglishPath(relPath) {
  return COLLECTIONS.some((collection) => {
    const prefix = `packages/www/src/content/${collection}/en/`;
    return relPath.startsWith(prefix) && isEnglishOnly(collection, relPath.slice(prefix.length));
  });
}

export function computeSourceHash(frontmatter, body) {
  const payload = {
    title: frontmatter.title ?? '',
    description: frontmatter.description ?? '',
    category: frontmatter.category ?? '',
    author: frontmatter.author ?? '',
    tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
    body: normalizeText(body),
  };

  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return digest.slice(0, 16);
}

/** What `computeSourceHash` covers, and what only one of the two pages has or says for itself. */
const NOT_COMPARED = new Set([
  ...['title', 'description', 'category', 'author', 'tags'],
  ...['language', 'proofs', 'sourceHash', 'sourceCommit', 'translatedFrom'],
]);

/** The fields outside the hash that a person translates (the reader contract of a post, content.config.ts). */
const TRANSLATED = new Set(['audience', 'readerProblem', 'benefit']);

/** The front matter of the English page that a translation was made from, or null when it is not at hand. */
function englishBefore(repoRoot, enRel, translated) {
  const commit = String(translated.sourceCommit ?? '').trim();
  const raw = /^[0-9a-f]{7,40}$/.test(commit) ? getFileAtCommit(repoRoot, commit, enRel) : null;
  if (!raw) return null;
  try {
    return matter(raw).data;
  } catch {
    return null;
  }
}

/**
 * Whether a translation is up to date without a change. It names the hash of this English text, and no field that the hash
 * leaves out has changed. A translated field is compared with the English one that it was made from: what the translation says
 * proves nothing, since a word can be the same in both languages. Without that English page it has to be looked at. Every other
 * field, such as the order, is the same in both pages.
 */
function isUpToDate(english, translated, expectedHash, before) {
  if (String(translated.sourceHash ?? '').trim() !== expectedHash) return false;
  const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  const fields = [...new Set([...Object.keys(english), ...Object.keys(translated)])].filter(
    (field) => !NOT_COMPARED.has(field)
  );
  if (!fields.every((field) => TRANSLATED.has(field) || isSame(english[field], translated[field])))
    return false;
  const own = fields.filter((field) => TRANSLATED.has(field));
  if (own.length === 0) return true;
  if (!own.every((field) => field in english && field in translated)) return false;
  const old = before();
  return old !== null && own.every((field) => isSame(english[field], old[field]));
}

function parseMarkdown(filePath) {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = matter(raw);
  return { data: parsed.data, content: parsed.content };
}

function getAllEnglishContentPaths(repoRoot) {
  const result = [];

  for (const collection of COLLECTIONS) {
    const base = path.join(repoRoot, 'src', 'content', collection, 'en');
    if (!fs.existsSync(base)) {
      continue;
    }

    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop();
      const abs = path.join(base, rel);
      const entries = fs.readdirSync(abs, { withFileTypes: true });
      for (const entry of entries) {
        const nextRel = rel ? path.join(rel, entry.name) : entry.name;
        if (entry.isDirectory()) {
          stack.push(nextRel);
          continue;
        }
        if (!entry.name.endsWith('.md') && !entry.name.endsWith('.mdx')) {
          continue;
        }
        result.push(`packages/www/src/content/${collection}/en/${nextRel.replaceAll('\\', '/')}`);
      }
    }
  }

  return result;
}

/**
 * Split markdown body into sections by ## headings.
 */
function splitIntoSections(body) {
  const lines = body.split('\n');
  const sections = [];
  let currentHeading = '(intro)';
  let currentLines = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      sections.push({ heading: currentHeading, body: currentLines.join('\n').trim() });
      currentHeading = line.trim();
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }

  sections.push({ heading: currentHeading, body: currentLines.join('\n').trim() });
  return sections.filter((s) => s.body || s.heading !== '(intro)');
}

/**
 * Compute a structured diff between old and new English content.
 * Returns null if sourceCommit is unavailable or git history is unreachable.
 */
function computeEnglishDiff(repoRoot, sourceCommit, enRel, currentParsed) {
  if (!sourceCommit) return null;

  const oldRaw = getFileAtCommit(repoRoot, sourceCommit, enRel);
  if (!oldRaw) return null;

  let oldParsed;
  try {
    const parsed = matter(oldRaw);
    oldParsed = { data: parsed.data, content: parsed.content };
  } catch {
    return null;
  }

  const diff = { frontmatter: [], sections: [] };

  // Frontmatter diff
  for (const field of ['title', 'description', 'category', 'author']) {
    const oldVal = String(oldParsed.data[field] ?? '');
    const newVal = String(currentParsed.data[field] ?? '');
    if (oldVal !== newVal) {
      diff.frontmatter.push({ field, old: oldVal, new: newVal });
    }
  }

  // Section diff
  const oldSections = splitIntoSections(oldParsed.content);
  const newSections = splitIntoSections(currentParsed.content);
  const oldMap = new Map(oldSections.map((s) => [s.heading, s.body]));
  const newMap = new Map(newSections.map((s) => [s.heading, s.body]));

  for (const [heading, body] of newMap) {
    if (!oldMap.has(heading)) {
      const lineCount = body.split('\n').length;
      diff.sections.push({ heading, type: 'added', lineCount, newValue: body });
    }
  }

  for (const [heading, body] of oldMap) {
    if (!newMap.has(heading)) {
      diff.sections.push({ heading, type: 'removed', oldValue: body });
    }
  }

  for (const [heading, newBody] of newMap) {
    const oldBody = oldMap.get(heading);
    if (oldBody !== undefined && oldBody !== newBody) {
      // Generate a brief summary of what changed
      const oldLines = oldBody.split('\n');
      const newLines = newBody.split('\n');
      const changedSnippets = [];
      // Show first few differing lines
      for (
        let i = 0;
        i < Math.max(oldLines.length, newLines.length) && changedSnippets.length < 3;
        i++
      ) {
        const ol = oldLines[i] ?? '';
        const nl = newLines[i] ?? '';
        if (ol !== nl) {
          if (ol) changedSnippets.push(`  - ${truncate(ol, 100)}`);
          if (nl) changedSnippets.push(`  + ${truncate(nl, 100)}`);
        }
      }
      diff.sections.push({ heading, type: 'modified', snippets: changedSnippets });
    }
  }

  return diff;
}

function truncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

/**
 * Format the diff into human/AI-readable suggestion text.
 */
function formatDiffSuggestion(diff, expectedHash, latestCommit) {
  const lines = [];

  if (diff.frontmatter.length > 0) {
    lines.push('  Frontmatter changes:');
    for (const f of diff.frontmatter) {
      lines.push(`    ${f.field}:`);
      lines.push(`      old: ${JSON.stringify(f.old)}`);
      lines.push(`      new: ${JSON.stringify(f.new)}`);
    }
  }

  const added = diff.sections.filter((s) => s.type === 'added');
  const removed = diff.sections.filter((s) => s.type === 'removed');
  const modified = diff.sections.filter((s) => s.type === 'modified');

  if (added.length > 0) {
    lines.push('  Sections added (translate and add these):');
    for (const s of added) {
      lines.push(`    + ${s.heading} (${s.lineCount} lines)`);
    }
  }

  if (removed.length > 0) {
    lines.push('  Sections removed (remove from translation):');
    for (const s of removed) {
      lines.push(`    - ${s.heading}`);
    }
  }

  if (modified.length > 0) {
    lines.push('  Sections modified (update translation for these):');
    for (const s of modified) {
      lines.push(`    ~ ${s.heading}`);
      if (s.snippets) {
        for (const snip of s.snippets) {
          lines.push(`      ${snip}`);
        }
      }
    }
  }

  lines.push(`  → Update the listed sections, then set:`);
  lines.push(`    sourceHash: "${expectedHash}"`);
  if (latestCommit) {
    lines.push(`    sourceCommit: "${latestCommit}"`);
  }

  return lines.join('\n');
}

// ─── Orphan detection ───────────────────────────────────────────────

/**
 * Find translated files whose English source no longer exists.
 */
function findOrphanedTranslations(repoRoot, languages) {
  const orphans = [];

  for (const collection of COLLECTIONS) {
    for (const lang of languages) {
      const langDir = path.join(repoRoot, 'src', 'content', collection, lang);
      if (!fs.existsSync(langDir)) continue;

      const stack = [''];
      while (stack.length > 0) {
        const rel = stack.pop();
        const abs = path.join(langDir, rel);
        let entries;
        try {
          entries = fs.readdirSync(abs, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          const nextRel = rel ? path.join(rel, entry.name) : entry.name;
          if (entry.isDirectory()) {
            stack.push(nextRel);
            continue;
          }
          if (!entry.name.endsWith('.md') && !entry.name.endsWith('.mdx')) continue;

          const enPath = path.join(repoRoot, 'src', 'content', collection, 'en', nextRel);
          if (!fs.existsSync(enPath)) {
            const langRel = `packages/www/src/content/${collection}/${lang}/${nextRel.replaceAll('\\', '/')}`;
            orphans.push({
              rule: 'translation-orphaned',
              file: langRel,
              message: `English source file no longer exists — this translation is orphaned`,
              suggestion: `Delete ${langRel} or investigate if the English source was renamed`,
            });
          }
        }
      }
    }
  }

  return orphans;
}

// ─── Main validation ────────────────────────────────────────────────

/** A page that the language shows in English: a post, all help pages, or a generated one. */
function isEnglishOnPurpose(enRel, lang) {
  if (enRel.includes('/content/blog/')) return !localesOn('blog').includes(lang);
  return helpStaysEnglish(path.basename(enRel), lang);
}

/**
 * @param {{ repoRoot?: string, changedFiles?: string[], strictAll?: boolean, baseRef?: string, languages?: readonly string[] }} [options]
 */
export function validateTranslationFreshness({
  repoRoot = ROOT_DIR,
  changedFiles,
  strictAll = false,
  baseRef,
  languages = SUPPORTED_LANGUAGES,
} = {}) {
  const errors = [];
  const warnings = [];

  const discovered = changedFiles ?? detectChangedFiles(repoRoot, baseRef);
  const changedSet = new Set(discovered);

  // Resolve the repo root for git operations (monorepo root, not www root)
  const gitRepoRoot = path.resolve(repoRoot, '..', '..');

  const englishCandidates = strictAll
    ? getAllEnglishContentPaths(repoRoot)
    : discovered.filter((p) => SOURCE_PREFIX_RE.test(p));

  const englishFiles = englishCandidates
    .filter((p) => !isExcludedEnglishPath(p))
    .filter((p) => fs.existsSync(path.join(gitRepoRoot, p)));

  for (const enRel of englishFiles) {
    const enAbs = path.join(gitRepoRoot, enRel);
    const enParsed = parseMarkdown(enAbs);

    const expectedHash = computeSourceHash(enParsed.data, enParsed.content);
    const enLineCount = countBodyLines(enParsed.content);
    const latestEnCommit = getLatestCommitForFile(gitRepoRoot, enRel);

    for (const lang of languages) {
      if (isEnglishOnPurpose(enRel, lang)) continue;
      const langRel = enRel.replace('/en/', `/${lang}/`);
      const langAbs = path.join(gitRepoRoot, langRel);
      const langChanged = changedSet.has(langRel);

      if (!fs.existsSync(langAbs)) {
        // Provide section summary for AI to translate
        const sections = splitIntoSections(enParsed.content);
        const sectionList = sections.map((s) => s.heading).filter((h) => h !== '(intro)');
        errors.push({
          rule: 'translation-missing',
          file: langRel,
          message: `Missing translation for changed English source ${enRel}`,
          suggestion:
            `Create ${langRel} with translated content.\n` +
            `  English doc has ${enLineCount} lines, sections: ${sectionList.join(', ')}\n` +
            `  Set sourceHash: "${expectedHash}"` +
            (latestEnCommit ? ` and sourceCommit: "${latestEnCommit}"` : ''),
        });
        continue;
      }

      const langParsed = parseMarkdown(langAbs);

      // What changed can be no text at all, such as the stamp of a proof.
      const before = () => englishBefore(gitRepoRoot, enRel, langParsed.data);
      if (
        !langChanged &&
        !strictAll &&
        !isUpToDate(enParsed.data, langParsed.data, expectedHash, before)
      ) {
        errors.push({
          rule: 'translation-not-updated',
          file: langRel,
          message: `English file changed but locale file was not updated in this PR (${enRel})`,
          suggestion: `Update ${langRel} and set sourceHash=${expectedHash}`,
        });
      }

      const localeLineCount = countBodyLines(langParsed.content);
      const localePaddingCount = countPaddingCommentLines(langParsed.content);
      const minimumLineCount = Math.max(10, Math.floor(enLineCount * 0.4));

      if (enLineCount > 0 && localeLineCount < minimumLineCount) {
        errors.push({
          rule: 'translation-line-count-too-low',
          file: langRel,
          message: `Translated content for ${enRel} is unusually short (${lang}=${localeLineCount}, expected at least ${minimumLineCount} from en=${enLineCount})`,
          suggestion:
            'Expand the translation so it covers the full source content, not only a shortened summary',
        });
      }

      if (localePaddingCount > 0) {
        errors.push({
          rule: 'translation-padding-comments-forbidden',
          file: langRel,
          message: `Padding comments detected in ${langRel} (${localePaddingCount} line(s))`,
          suggestion:
            'Remove synthetic padding comments and keep translations structurally aligned with real content',
        });
      }

      const actualHash = String(langParsed.data.sourceHash ?? '').trim();
      if (!actualHash) {
        errors.push({
          rule: 'translation-source-hash-missing',
          file: langRel,
          message: `Missing sourceHash for translation of ${enRel}`,
          suggestion:
            `Set sourceHash: "${expectedHash}"` +
            (latestEnCommit ? ` and sourceCommit: "${latestEnCommit}"` : '') +
            ' in frontmatter',
        });
        continue;
      }

      if (actualHash !== expectedHash) {
        const sourceCommit = String(langParsed.data.sourceCommit ?? '').trim();

        // Compute structured diff if sourceCommit is available
        const diff = computeEnglishDiff(gitRepoRoot, sourceCommit, enRel, enParsed);

        let suggestion;
        if (diff && (diff.frontmatter.length > 0 || diff.sections.length > 0)) {
          suggestion =
            `English source changed since last translation sync.\n` +
            formatDiffSuggestion(diff, expectedHash, latestEnCommit);
        } else if (sourceCommit) {
          suggestion =
            `Update translation and set sourceHash: "${expectedHash}"` +
            (latestEnCommit ? ` and sourceCommit: "${latestEnCommit}"` : '') +
            `\n  (Could not compute diff — sourceCommit ${sourceCommit} may be unreachable)`;
        } else {
          suggestion =
            `Update translation and set sourceHash: "${expectedHash}"` +
            (latestEnCommit ? ` and sourceCommit: "${latestEnCommit}"` : '') +
            `\n  (Add sourceCommit to frontmatter to enable diff-based sync suggestions)`;
        }

        errors.push({
          rule: 'translation-source-hash-mismatch',
          file: langRel,
          message: `sourceHash (${actualHash}) does not match English source hash (${expectedHash})`,
          suggestion,
        });
      }
    }
  }

  // Check for orphaned translations (English deleted, translation remains)
  if (strictAll) {
    errors.push(...findOrphanedTranslations(repoRoot, languages));
  }

  return { errors, warnings, checkedEnglishFiles: englishFiles };
}

function printResults(result, strictAll) {
  const { errors, warnings, checkedEnglishFiles } = result;

  console.log('Translation Freshness Validation');
  console.log('============================================================');
  console.log(`Mode: ${strictAll ? 'strict-all' : 'pr-diff'}`);
  console.log(`English files checked: ${checkedEnglishFiles.length}`);

  if (warnings.length > 0) {
    console.log(`Warnings: ${warnings.length}`);
    for (const warning of warnings) {
      console.log(`  [${warning.rule}] ${warning.file}`);
      console.log(`    ${warning.message}`);
    }
  }

  if (errors.length === 0) {
    console.log('\n\x1b[32m✓ Translation freshness checks passed\x1b[0m');
    return true;
  }

  const grouped = new Map();
  for (const err of errors) {
    if (!grouped.has(err.rule)) {
      grouped.set(err.rule, []);
    }
    grouped.get(err.rule).push(err);
  }

  console.log(
    `\n\x1b[31m✗ Translation freshness failed (${errors.length} error${errors.length === 1 ? '' : 's'})\x1b[0m`
  );
  for (const [rule, issues] of grouped.entries()) {
    console.log(`\n[${rule}] (${issues.length})`);
    for (const issue of issues) {
      console.log(`  - ${issue.file}`);
      console.log(`    ${issue.message}`);
      if (issue.suggestion) {
        console.log(`    -> ${issue.suggestion}`);
      }
    }
  }

  return false;
}

function parseArgs(argv) {
  const args = { strictAll: false, baseRef: undefined };

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--strict-all') {
      args.strictAll = true;
    } else if (argv[i] === '--base-ref') {
      args.baseRef = argv[i + 1];
      i += 1;
    }
  }

  return args;
}

// `process.argv[1]` is undefined when this module is imported rather than run (a test harness, `node -e "await import(...)"`), and `pathToFileURL(undefined)` throws ERR_INVALID_ARG_TYPE before the guard can ever be false. The presence check is what makes the module importable at all.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const result = validateTranslationFreshness({
    strictAll: args.strictAll,
    baseRef: args.baseRef,
  });
  const ok = printResults(result, args.strictAll);
  process.exit(ok ? 0 : 1);
}
