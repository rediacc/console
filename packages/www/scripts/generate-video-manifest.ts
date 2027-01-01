#!/usr/bin/env -S npx tsx
/**
 * Build packages/www/src/data/video-manifest.json from scratch by scanning
 * the local tutorial video files on disk.
 *
 * SOLUTION VIDEOS ARE NOT SCANNED. They are no longer copied into public/: the
 * growth pipeline's `--publish-www` uploads them straight from its originals
 * (private/growth/video_pipeline/processing/<slug>/video/) and records each
 * entry itself, so public/ holds no solution file to scan. The existing
 * manifest's `solutions` map is carried over unchanged; to rebuild it, re-run
 * the publish there. The `films` map is carried over the same way.
 *
 * Two uses:
 *   1. One-time backfill (this migration): the 642 files were already synced
 *      to R2 by .ci/scripts/deploy/sync-media-to-r2.sh (Phase 1, already
 *      verified byte-identical), so this just records their existing
 *      size/sha256 from the LOCAL copies — no re-upload, no re-verification
 *      against R2 needed.
 *   2. Disaster recovery: if the manifest is ever lost/corrupted and local
 *      files are still present (or restored via sync-media-from-r2.sh),
 *      re-run this to rebuild it deterministically.
 *
 * Does NOT touch R2 — pure local filesystem scan + manifest write. For
 * publishing a NEWLY re-recorded tutorial/solution (upload + manifest
 * update together), use publish-tutorial-video-to-r2.ts /
 * .ci/scripts/deploy/upload-media-to-r2.sh instead.
 *
 * videos/user-guide/ is deliberately excluded. Those were meant to be E2E
 * recordings injected post-build from a CI artifact, but no workflow has ever
 * produced an `e2e-videos-*` artifact, so the inject step and its script were
 * removed. Nothing populates this directory today (see remark-video-embed.ts).
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WK_MEDIA_ORIGIN } from '../../shared/src/config/well-known.generated.js';
import {
  asSparse,
  loadManifest,
  type ManifestAsset,
  saveManifest,
  type VideoManifest,
} from './lib/update-video-manifest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WWW_PUBLIC = path.join(__dirname, '../public/assets');
const MANIFEST_PATH = path.join(__dirname, '../src/data/video-manifest.json');
const TUTORIALS_DIR = path.join(WWW_PUBLIC, 'tutorials/video');

function hashFile(filePath: string): { size: number; sha256: string } {
  const buf = readFileSync(filePath);
  return { size: buf.length, sha256: createHash('sha256').update(buf).digest('hex') };
}

function asset(bucketKey: string, absPath: string): ManifestAsset {
  const { size, sha256 } = hashFile(absPath);
  return { path: bucketKey, size, sha256 };
}

function listLangDirs(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

function scanTutorials(manifest: VideoManifest): { files: number } {
  let files = 0;
  if (!statOrNull(TUTORIALS_DIR)) return { files };
  for (const lang of listLangDirs(TUTORIALS_DIR)) {
    const langDir = path.join(TUTORIALS_DIR, lang);
    const entries = readdirSync(langDir);
    const mp4s = entries.filter((f) => f.endsWith('.mp4'));
    for (const mp4 of mp4s) {
      const castKey = mp4.slice(0, -'.mp4'.length);
      const fields: [string, string][] = [
        ['mp4', `${castKey}.mp4`],
        ['poster', `${castKey}.${lang}.poster.jpg`],
        ['vtt', `${castKey}.${lang}.vtt`],
        ['chaptersVtt', `${castKey}.${lang}.chapters.vtt`],
        ['wordsJson', `${castKey}.${lang}.words.json`],
      ];
      manifest.tutorials[castKey] ??= {};
      manifest.tutorials[castKey][lang] ??= {};
      for (const [field, filename] of fields) {
        const absPath = path.join(langDir, filename);
        if (!statOrNull(absPath)) continue; // sidecar missing for this locale — skip, don't fabricate
        const bucketKey = `tutorials/video/${lang}/${filename}`;
        manifest.tutorials[castKey][lang][field] = asset(bucketKey, absPath);
        files++;
      }
    }
  }
  return { files };
}

/**
 * The current manifest, or null when there is none (the disaster-recovery case). A manifest that is there but broken
 * stops the script: the entries carried over exist nowhere else, and writing would lose them.
 */
function currentManifest(): VideoManifest | null {
  if (!existsSync(MANIFEST_PATH)) return null;
  try {
    const manifest = loadManifest();
    if (!asSparse(manifest).solutions) throw new Error('it has no "solutions"');
    return manifest;
  } catch (error) {
    throw new Error(
      `${MANIFEST_PATH} exists but cannot be used, so nothing was written. Restore it from git, then run this again.`,
      { cause: error }
    );
  }
}

function statOrNull(p: string) {
  try {
    return statSync(p);
  } catch {
    return null;
  }
}

function main(): void {
  const current = currentManifest();
  const manifest: VideoManifest = {
    generatedAt: new Date().toISOString(),
    baseUrl: WK_MEDIA_ORIGIN,
    tutorials: {},
    // Carried over, not rebuilt: see the header (publish.py owns these entries).
    solutions: current?.solutions ?? {},
    films: current?.films ?? {},
  };

  const t = scanTutorials(manifest);
  saveManifest(manifest);

  const tutorialCount = Object.keys(manifest.tutorials).length;
  const solutionCount = Object.keys(manifest.solutions).length;
  console.log(
    `Wrote video-manifest.json: ${tutorialCount} tutorials (${t.files} files), ` +
      `${solutionCount} solutions (carried over from the existing manifest)`
  );
}

main();
