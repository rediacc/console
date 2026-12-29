#!/usr/bin/env node
/**
 * One-time migration script to add sourceCommit to:
 * 1. Translated markdown files (frontmatter)
 * 2. JSON hash manifests ($meta.sourceCommit)
 *
 * For markdown: walks git history to find the commit where the English file
 * produced the sourceHash stored in the translation's frontmatter.
 *
 * For JSON: uses the latest commit that touched the English source files.
 *
 * Usage:
 *   npx tsx scripts/gen/i18n-backfill-commits.ts [--dry-run]
 */

import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_LANGUAGES as ALL_LANGUAGES } from '@rediacc/shared/i18n/types';
import { getFileAtCommit, getLatestCommitForFile } from '../lib/translation-diff.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DRY_RUN = process.argv.includes('--dry-run');

// Derived from the shared list rather than copied: a hardcoded copy went stale and silently skipped et/it/ko/pt, so those translations could never be stamped.
const SUPPORTED_LANGUAGES = ALL_LANGUAGES.filter((lang) => lang !== 'en');
const COLLECTIONS = ['docs', 'blog'];
const WWW_ROOT = path.join(REPO_ROOT, 'packages/www');

// Auto-generated docs are rewritten from source by their generator, which does not
// emit sourceCommit; stamping them makes validate-cli-docs fail on the next run.
const GENERATED_MARKER = /auto-generated/i;

// ─── Simple frontmatter parser (avoids gray-matter dependency) ──────

interface ParsedMarkdown {
  data: Record<string, unknown>;
  content: string;
  raw: string;
}

function parseMarkdownFrontmatter(raw: string): ParsedMarkdown {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) {
    return { data: {}, content: raw, raw };
  }

  const yamlBlock = match[1];
  const content = match[2];
  const data: Record<string, unknown> = {};

  // Simple YAML key-value parser (handles strings, numbers, booleans, arrays)
  for (const line of yamlBlock.split('\n')) {
    const kvMatch = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (!kvMatch) continue;

    const [, key, rawValue] = kvMatch;
    let value: unknown = rawValue;

    // Handle quoted strings
    const quotedMatch = rawValue.match(/^["'](.*)["']$/);
    if (quotedMatch) {
      value = quotedMatch[1];
    } else if (rawValue === 'true') {
      value = true;
    } else if (rawValue === 'false') {
      value = false;
    } else if (/^\d+$/.test(rawValue)) {
      value = Number(rawValue);
    } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      // Simple inline array
      value = rawValue
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }

    data[key] = value;
  }

  return { data, content, raw };
}

function serializeMarkdownWithSourceCommit(raw: string, sourceCommit: string): string {
  // Insert sourceCommit after sourceHash in the frontmatter
  return raw.replace(
    /^(---\r?\n[\s\S]*?)(sourceHash:\s*["'][^"']*["'])\r?\n/m,
    `$1$2\nsourceCommit: "${sourceCommit}"\n`
  );
}

// ─── Source hash computation (must match validate-translation-freshness.js) ──

function normalizeText(input: string | null | undefined): string {
  return (
    String(input ?? '')
      .replace(/\r\n/g, '\n')
      .trimEnd() + '\n'
  );
}

function computeSourceHash(frontmatter: Record<string, unknown>, body: string): string {
  const payload = {
    title: (frontmatter.title as string | undefined) ?? '',
    description: (frontmatter.description as string | undefined) ?? '',
    category: (frontmatter.category as string | undefined) ?? '',
    author: (frontmatter.author as string | undefined) ?? '',
    tags: Array.isArray(frontmatter.tags) ? frontmatter.tags : [],
    body: normalizeText(body),
  };

  const digest = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return digest.slice(0, 16);
}

// ─── Markdown backfill ──────────────────────────────────────────────

interface BackfillResult {
  file: string;
  status: 'added' | 'skipped' | 'not-found';
  commit?: string;
}

function backfillMarkdownDocs(): BackfillResult[] {
  const results: BackfillResult[] = [];

  for (const collection of COLLECTIONS) {
    for (const lang of SUPPORTED_LANGUAGES) {
      const langDir = path.join(WWW_ROOT, 'src', 'content', collection, lang);
      if (!fs.existsSync(langDir)) continue;

      const files = walkDir(langDir, '.md');
      for (const file of files) {
        const relFromLang = path.relative(langDir, file);
        const enFile = path.join(WWW_ROOT, 'src', 'content', collection, 'en', relFromLang);

        if (!fs.existsSync(enFile)) {
          results.push({ file: path.relative(REPO_ROOT, file), status: 'skipped' });
          continue;
        }

        const raw = fs.readFileSync(file, 'utf-8');
        const parsed = parseMarkdownFrontmatter(raw);

        // Skip if already has sourceCommit
        if (parsed.data.sourceCommit) {
          results.push({ file: path.relative(REPO_ROOT, file), status: 'skipped' });
          continue;
        }

        if (GENERATED_MARKER.test(raw.slice(0, 800))) {
          results.push({ file: path.relative(REPO_ROOT, file), status: 'skipped' });
          continue;
        }

        const sourceHash = String(parsed.data.sourceHash ?? '').trim();
        if (!sourceHash) {
          results.push({ file: path.relative(REPO_ROOT, file), status: 'skipped' });
          continue;
        }

        // Walk git history of the English file to find the commit that produced this hash
        const enRel = path.relative(REPO_ROOT, enFile).replaceAll('\\', '/');
        const commit = findCommitForHash(enRel, sourceHash);

        if (commit) {
          if (!DRY_RUN) {
            const updated = serializeMarkdownWithSourceCommit(raw, commit);
            fs.writeFileSync(file, updated, 'utf-8');
          }
          results.push({ file: path.relative(REPO_ROOT, file), status: 'added', commit });
        } else {
          results.push({ file: path.relative(REPO_ROOT, file), status: 'not-found' });
        }
      }
    }
  }

  // VACUITY FLOOR, aggregate rather than per directory. A missing language dir is
  // legitimately skipped above, so a floor inside walkDir would fire on a correct
  // tree. Zero files across EVERY collection and language is different: the backfill
  // prints its banner, walks nothing, and reports success having touched no file.
  const MIN_BACKFILL_FILES = 1;
  if (results.length < MIN_BACKFILL_FILES) {
    throw new Error(
      `VACUOUS: walked 0 file(s) across ${COLLECTIONS.length} collection(s) and ` +
        `${SUPPORTED_LANGUAGES.length} language(s), floor ${MIN_BACKFILL_FILES}. ` +
        'The enumeration lost its corpus; refusing to report a backfill that ran over nothing.'
    );
  }

  return results;
}

/** So many commits of an English page are searched. */
const MAX_COMMITS = 50;

/** The commits of an English page, newest first. Every language of a page asks for the same ones. */
const commitsOf = new Map<string, string[]>();
/** The source hash of an English page at a commit; null where it cannot be read. */
const hashAt = new Map<string, string | null>();

function englishCommits(enRelPath: string): string[] {
  const known = commitsOf.get(enRelPath);
  if (known) return known;
  let commits: string[] = [];
  try {
    commits = execSync(`git log --format=%H -${MAX_COMMITS} -- ${enRelPath}`, {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    // git gave no answer: the page is reported as not found, in every language.
  }
  commitsOf.set(enRelPath, commits);
  return commits;
}

function englishHashAt(enRelPath: string, commit: string): string | null {
  const key = `${commit}:${enRelPath}`;
  const known = hashAt.get(key);
  if (known !== undefined) return known;
  let hash: string | null = null;
  const content = getFileAtCommit(REPO_ROOT, commit, enRelPath);
  if (content !== null) {
    try {
      const parsed = parseMarkdownFrontmatter(content);
      hash = computeSourceHash(parsed.data, parsed.content);
    } catch {
      // skip unparseable
    }
  }
  hashAt.set(key, hash);
  return hash;
}

function findCommitForHash(enRelPath: string, targetHash: string): string | null {
  return (
    englishCommits(enRelPath).find((commit) => englishHashAt(enRelPath, commit) === targetHash) ??
    null
  );
}

// ─── JSON hash manifest backfill ────────────────────────────────────

interface ManifestBackfillResult {
  file: string;
  status: 'added' | 'skipped';
  commit?: string;
}

interface HashManifest {
  $meta: {
    algorithm: string;
    sourceLanguage: string;
    keyCount: number;
    sourceCommit?: string;
  };
  hashes: Record<string, string>;
}

interface ManifestConfig {
  name: string;
  dir: string;
  flatFiles: boolean;
}

const MANIFEST_CONFIGS: ManifestConfig[] = [
  { name: 'www', dir: 'packages/www/src/i18n/translations', flatFiles: true },
  { name: 'account-web', dir: 'private/account/web/src/i18n/locales', flatFiles: false },
  { name: 'account-emails', dir: 'private/account/src/i18n/locales', flatFiles: false },
];

function backfillJsonManifests(): ManifestBackfillResult[] {
  const results: ManifestBackfillResult[] = [];

  for (const config of MANIFEST_CONFIGS) {
    const absDir = path.join(REPO_ROOT, config.dir);
    const hashFile = path.join(absDir, '.translation-hashes.json');

    if (!fs.existsSync(hashFile)) {
      results.push({ file: config.dir, status: 'skipped' });
      continue;
    }

    const manifest = JSON.parse(fs.readFileSync(hashFile, 'utf-8')) as HashManifest;

    const meta = (manifest as { $meta?: HashManifest['$meta'] }).$meta;
    if (meta?.sourceCommit) {
      results.push({ file: config.dir, status: 'skipped' });
      continue;
    }

    // Find latest commit that touched the English source
    const englishPath = config.flatFiles ? `${config.dir}/en.json` : `${config.dir}/en`;
    const commit = getLatestCommitForFile(REPO_ROOT, englishPath);

    if (commit) {
      if (!DRY_RUN) {
        manifest.$meta.sourceCommit = commit;
        fs.writeFileSync(hashFile, JSON.stringify(manifest, null, 2) + '\n');
      }
      results.push({ file: config.dir, status: 'added', commit: commit.slice(0, 8) });
    } else {
      results.push({ file: config.dir, status: 'skipped' });
    }
  }

  return results;
}

// ─── Helpers ────────────────────────────────────────────────────────

function walkDir(dir: string, ext: string): string[] {
  const results: string[] = [];
  const stack = [dir];

  while (stack.length > 0) {
    const current = stack.pop()!;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.name.endsWith(ext)) {
        results.push(full);
      }
    }
  }

  return results;
}

// ─── Main ───────────────────────────────────────────────────────────

function main(): void {
  console.log(DRY_RUN ? 'DRY RUN — no files will be modified\n' : '');
  console.log('Backfilling sourceCommit...');
  console.log(''.padEnd(60, '='));

  // Markdown docs
  console.log('\n1. Markdown documentation files:');
  const mdResults = backfillMarkdownDocs();
  const mdAdded = mdResults.filter((r) => r.status === 'added');
  const mdNotFound = mdResults.filter((r) => r.status === 'not-found');

  for (const r of mdAdded) {
    console.log(`  + ${r.file} -> ${r.commit?.slice(0, 8)}`);
  }
  for (const r of mdNotFound) {
    console.log(`  x ${r.file} -- could not find matching commit`);
  }
  console.log(
    `  Total: ${mdAdded.length} added, ${mdNotFound.length} not found, ${mdResults.filter((r) => r.status === 'skipped').length} skipped`
  );

  // JSON manifests
  console.log('\n2. JSON hash manifests:');
  const jsonResults = backfillJsonManifests();
  for (const r of jsonResults) {
    if (r.status === 'added') {
      console.log(`  + ${r.file} -> ${r.commit}`);
    } else {
      console.log(`  - ${r.file} (skipped)`);
    }
  }

  console.log('\n' + ''.padEnd(60, '='));
  console.log(
    DRY_RUN ? 'Dry run complete. Run without --dry-run to apply changes.' : 'Backfill complete.'
  );
}

main();
