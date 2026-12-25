#!/usr/bin/env node
/**
 * check:ci-astro-compiles -- every `.astro` file of the website goes through the compiler that the site build uses.
 *
 * WHY. On 2026-12-25 an apostrophe in a text of `changelog.astro` ended its string early. No light check reads the code of
 * an `.astro` file as code, so the fault showed only after minutes of a whole site build. The compiler alone reads all
 * files in less than a second.
 *
 * The compiler is found from Astro's own Vite plugin, so this reads with the version that builds the site, and a finding
 * is what that plugin stops at: a diagnostic of the severity `error`, or an exception.
 *
 * Usage: npx tsx scripts/gates/check-astro-compiles.ts [--selftest]
 *
 * Exit: 0 clean, 1 a faulty file, too few files, or a failed control.
 *
 * ---- gate ----
 * step: Every Astro file compiles
 * needs: node
 * selftest: true
 * lane: quality-content
 * why: a typing mistake in the code of one page stops the whole site build, minutes later and in another job
 * ---- end gate ----
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { type ControlCase, summarizeControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SOURCE = 'packages/www/src';
const PLUGIN = 'node_modules/@astrojs/vite-plugin-astro/package.json';
/** 167 files on 2026-12-25. Far fewer means that the folder moved, and a green would say nothing. */
const MIN_FILES = 100;

interface Diagnostic {
  severity: string;
  text: string;
  labels?: { line: number; column: number }[];
}
type Transform = (source: string, options: { filename: string }) => { diagnostics: Diagnostic[] };

async function compiler(): Promise<Transform> {
  const file = createRequire(path.join(ROOT, PLUGIN)).resolve('@astrojs/compiler-rs');
  const { transform } = (await import(pathToFileURL(file).href)) as { transform: Transform };
  return transform;
}

/** `file:line:column text` for what stops the build, or null. */
function faultOf(transform: Transform, file: string, source: string): string | null {
  try {
    const fault = transform(source, { filename: file }).diagnostics.find(
      ({ severity }) => severity === 'error'
    );
    if (!fault) return null;
    const at = fault.labels?.[0];
    return `${file}${at ? `:${at.line}:${at.column}` : ''} ${fault.text}`;
  } catch (error) {
    return `${file} ${error instanceof Error ? error.message : String(error)}`;
  }
}

function selftest(transform: Transform): number {
  const page = (text: string, body = '<p>{text}</p>') =>
    `---\nconst text = '${text}';\n---\n${body}\n`;
  const fault = (source: string) => faultOf(transform, 'page.astro', source);
  const cases: ControlCase[] = [
    { name: 'a page without a mistake passes', ok: fault(page('the record of forks')) === null },
    {
      name: 'CONTROL: an apostrophe that ends the string early is named with its line',
      ok: fault(page("the machine's own record"))?.startsWith('page.astro:2:') === true,
      detail: String(fault(page("the machine's own record"))),
    },
    {
      name: 'CONTROL: an open bracket in the page itself is a fault',
      ok: fault(page('x', '<p>{text</p>')) !== null,
    },
  ];
  return summarizeControls(cases);
}

async function main(argv: string[]): Promise<number> {
  const transform = await compiler();
  if (argv.includes('--selftest')) return selftest(transform);
  const listed = execFileSync('git', ['ls-files', '-z', '--', SOURCE], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const files = listed
    .split('\0')
    .filter((file) => file.endsWith('.astro') && fs.existsSync(path.join(ROOT, file)));
  if (files.length < MIN_FILES) {
    console.error(`✗ only ${files.length} .astro files under ${SOURCE}, expected ${MIN_FILES}`);
    return 1;
  }
  const faults = files
    .map((file) => faultOf(transform, file, fs.readFileSync(path.join(ROOT, file), 'utf8')))
    .filter((fault) => fault !== null);
  for (const fault of faults) console.error(`✗ ${fault}`);
  if (faults.length > 0) {
    console.error(`${faults.length} of ${files.length} .astro files stop the site build.`);
    return 1;
  }
  console.log(`✓ ${files.length} .astro files compile`);
  return 0;
}

if (isEntryPoint(import.meta.filename)) process.exit(await main(process.argv.slice(2)));
