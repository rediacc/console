#!/usr/bin/env node
/**
 * Translation Hash Generation Script
 *
 * Generates CRC32 hashes for all English translation values.
 * The hash manifest (.translation-hashes.json) is used by ESLint
 * to detect when English values change, indicating stale translations.
 *
 * Usage:
 *   npx tsx scripts/gen/generate-translation-hashes.ts
 *   npm run i18n:generate-hashes
 *   npm run i18n:generate-hashes -- --surface cli   (one surface: www, cli, account-web, account-emails)
 *   npm run i18n:update-hashes (alias)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenAndHash } from '../lib/crc32.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { getLatestCommitForFile } from '../lib/translation-diff.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface LocaleConfig {
  name: string;
  dir: string;
  multipleNamespaces: boolean;
  /** Flat layout: translations are {dir}/{lang}.json instead of {dir}/{lang}/*.json */
  flatFiles?: boolean;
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

interface ProcessResult {
  name: string;
  path: string;
  keyCount: number;
}

// Configuration for each locale directory
const LOCALE_CONFIGS: LocaleConfig[] = [
  {
    name: 'cli',
    dir: path.join(__dirname, '../../packages/cli/src/i18n/locales'),
    // CLI has single file per language (cli.json)
    multipleNamespaces: false,
  },
  {
    name: 'www',
    dir: path.join(__dirname, '../../packages/www/src/i18n/translations'),
    // WWW has flat files: {lang}.json directly in dir (no subdirectories)
    multipleNamespaces: false,
    flatFiles: true,
  },
  {
    name: 'account-web',
    dir: path.join(__dirname, '../../private/account/web/src/i18n/locales'),
    // Account web has multiple namespace files (common.json, auth.json, etc.)
    multipleNamespaces: true,
  },
  {
    name: 'account-emails',
    dir: path.join(__dirname, '../../private/account/src/i18n/locales'),
    // Account emails: single file per language (emails.json)
    multipleNamespaces: false,
  },
];

const HASH_FILENAME = '.translation-hashes.json';
const SOURCE_LANG = 'en';

/**
 * Sort object keys alphabetically
 */
function sortObjectKeys(obj: Record<string, string>): Record<string, string> {
  const sorted: Record<string, string> = {};
  const keys = Object.keys(obj).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );
  for (const key of keys) {
    sorted[key] = obj[key];
  }
  return sorted;
}

/**
 * Process a locale directory and generate hash manifest
 */
export function processLocaleDir(config: LocaleConfig): Record<string, string> | null {
  const { name, dir, multipleNamespaces, flatFiles } = config;

  // Flat layout: {dir}/en.json instead of {dir}/en/*.json
  if (flatFiles) {
    const enFile = path.join(dir, `${SOURCE_LANG}.json`);
    if (!fs.existsSync(enFile)) {
      console.log(`   Skipping ${name}: English file not found at ${enFile}`);
      return null;
    }
    const content = JSON.parse(fs.readFileSync(enFile, 'utf-8')) as Record<string, unknown>;
    return flattenAndHash(content, '');
  }

  const englishDir = path.join(dir, SOURCE_LANG);

  if (!fs.existsSync(englishDir)) {
    console.log(`   Skipping ${name}: English directory not found at ${englishDir}`);
    return null;
  }

  // VACUITY FLOOR, placed once for BOTH branches below: each reads the same directory and either would hash zero namespaces into an empty hash file, which the next run then compares against happily. A lost corpus must not read as "nothing changed".
  const MIN_NAMESPACES = 1;
  const sourceFiles = fs.readdirSync(englishDir).filter((f) => f.endsWith('.json'));
  if (sourceFiles.length < MIN_NAMESPACES) {
    throw new Error(
      `VACUOUS: ${englishDir} holds ${sourceFiles.length} source file(s), floor ${MIN_NAMESPACES}. ` +
        'Refusing to write hashes for a corpus that was not read.'
    );
  }

  const allHashes: Record<string, string> = {};

  if (multipleNamespaces) {
    // Web: Process each namespace file (common.json, auth.json, etc.)
    const files = fs.readdirSync(englishDir).filter((f) => f.endsWith('.json'));

    for (const file of files) {
      const namespace = file.replace('.json', '');
      const filePath = path.join(englishDir, file);
      const content = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;

      // Prefix keys with namespace (e.g., common.welcome, auth.login)
      const hashes = flattenAndHash(content, namespace);
      Object.assign(allHashes, hashes);
    }
  } else {
    // CLI: Process single file per language
    const files = fs.readdirSync(englishDir).filter((f) => f.endsWith('.json'));

    for (const file of files) {
      const filePath = path.join(englishDir, file);
      const content = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;

      // No namespace prefix for CLI (flat keys)
      const hashes = flattenAndHash(content, '');
      Object.assign(allHashes, hashes);
    }
  }

  return allHashes;
}

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function defaultResolveCommit(englishSourcePath: string): string | null {
  return getLatestCommitForFile(REPO_ROOT, path.relative(REPO_ROOT, englishSourcePath));
}

/**
 * Write hash manifest file, unless its hashes are unchanged
 */
export function writeHashManifest(
  dir: string,
  hashes: Record<string, string>,
  name: string,
  config: LocaleConfig,
  resolveCommit: (englishSourcePath: string) => string | null = defaultResolveCommit
): string {
  const outputPath = path.join(dir, HASH_FILENAME);

  // An unchanged manifest stays byte-identical: sourceCommit (the latest commit touching the English
  // source) moves on commits that change no hash, so it is only restamped when the hashes change.
  if (fs.existsSync(outputPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(outputPath, 'utf-8')) as HashManifest;
      if (JSON.stringify(existing.hashes) === JSON.stringify(sortObjectKeys(hashes))) {
        console.log(`   ${name}: unchanged (${Object.keys(hashes).length} keys)`);
        return outputPath;
      }
    } catch {
      // unreadable manifest: fall through and rewrite it
    }
  }

  // Resolve sourceCommit: latest git commit that touched the English source files
  const englishSourcePath = config.flatFiles
    ? path.join(dir, `${SOURCE_LANG}.json`)
    : path.join(dir, SOURCE_LANG);
  const sourceCommit = resolveCommit(englishSourcePath) ?? undefined;

  // Note: We intentionally omit timestamps to reduce merge conflicts
  const manifest: HashManifest = {
    $meta: {
      algorithm: 'crc32',
      sourceLanguage: SOURCE_LANG,
      keyCount: Object.keys(hashes).length,
      ...(sourceCommit ? { sourceCommit } : {}),
    },
    hashes: sortObjectKeys(hashes),
  };

  // tree-write: safe the target is the caller's output path; check:ci-standalone-selftests enters this module through the control's import and passes a mkdtemp fixture dir (hashes-control-*), never the repo manifest
  fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2) + '\n');

  console.log(`   ${name}: ${Object.keys(hashes).length} keys -> ${outputPath}`);
  return outputPath;
}

/** Surface names accepted by `--surface`, in generation order. */
export function surfaceNames(configs: LocaleConfig[] = LOCALE_CONFIGS): string[] {
  return configs.map((c) => c.name);
}

/** Parse `--surface <name>` / `--surface=<name>` (repeatable). Unknown or empty values are hard errors. */
export function parseSurfaces(argv: string[], known: string[]): string[] | null {
  const picked: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    let value: string | undefined;
    if (arg === '--surface') value = argv[++i];
    else if (arg.startsWith('--surface=')) value = arg.slice('--surface='.length);
    else throw new Error(`unknown argument "${arg}" (only --surface <name> is accepted)`);
    if (!value || value.startsWith('--')) {
      throw new Error(`--surface needs a name, one of: ${known.join(', ')}`);
    }
    if (!known.includes(value)) {
      throw new Error(`unknown surface "${value}", one of: ${known.join(', ')}`);
    }
    picked.push(value);
  }
  return picked.length > 0 ? picked : null;
}

/** Generate the manifests for the selected surfaces (all when `surfaces` is null). */
export function generate(
  configs: LocaleConfig[],
  surfaces: string[] | null,
  resolveCommit?: (englishSourcePath: string) => string | null
): ProcessResult[] {
  const results: ProcessResult[] = [];
  for (const config of configs) {
    if (surfaces && !surfaces.includes(config.name)) continue;
    console.log(`Processing ${config.name}...`);

    const hashes = processLocaleDir(config);
    if (hashes) {
      const outputPath = writeHashManifest(config.dir, hashes, config.name, config, resolveCommit);
      results.push({ name: config.name, path: outputPath, keyCount: Object.keys(hashes).length });
    } else if (surfaces) {
      // An explicitly requested surface that wrote nothing is a failure, never a silent "up-to-date".
      throw new Error(`--surface ${config.name} wrote no manifest (its English source is missing)`);
    }
  }
  return results;
}

async function main(): Promise<void> {
  const surfaces = parseSurfaces(process.argv.slice(2), surfaceNames());

  console.log('Translation Hash Generation');
  console.log(''.padEnd(60, '='));
  console.log(surfaces ? `Surface(s): ${surfaces.join(', ')}` : 'Surface(s): all');
  console.log();

  const results = generate(LOCALE_CONFIGS, surfaces);

  console.log();
  console.log(''.padEnd(60, '='));
  console.log('Generation complete!');
  console.log();

  for (const result of results) {
    console.log(`  ${result.name}: ${result.keyCount} keys hashed`);
  }

  console.log();
  console.log(
    `Manifests written: ${results.map((r) => path.relative(REPO_ROOT, r.path)).join(', ')}`
  );
  console.log('Hash manifests are now up-to-date.');
  console.log('Commit these files along with your translation changes.');
}

if (isEntryPoint(import.meta.filename)) {
  main().catch((err: unknown) => {
    console.error('Error generating hashes:', err);
    process.exit(1);
  });
}
