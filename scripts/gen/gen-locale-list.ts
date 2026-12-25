#!/usr/bin/env tsx
/**
 * Write every place that follows from `packages/locales/site-locales.json`: the literals of `@rediacc/locales`, the
 * copy in `packages/shared`, and the static imports of the website, the portal and the mails.
 *
 * Usage: npx tsx scripts/gen/gen-locale-list.ts [--root <dir>]
 *
 * Opening a language: set its `stage` to `open` in the list, then run this. `check:ci-locale-sources` names a text
 * that is still missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { listProblems, readLocaleList, writtenFiles } from '../lib/locale-list.js';

const at = process.argv.indexOf('--root');
const root =
  at >= 0
    ? path.resolve(process.argv[at + 1])
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const list = readLocaleList(root);
const { files, problems } = writtenFiles(root, list);
const all = [...listProblems(list), ...problems];
if (all.length > 0) {
  for (const problem of all) console.error(`✗ ${problem}`);
  process.exit(1);
}
const stale = files.filter((f) => f.current !== f.expected);
for (const { file, expected } of stale) {
  fs.writeFileSync(path.join(root, file), expected);
  console.log(`wrote ${file}`);
}
console.log(`✓ ${files.length} file(s) follow the list, ${stale.length} changed`);
