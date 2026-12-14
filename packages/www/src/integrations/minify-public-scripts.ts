/**
 * Minifies the classic scripts BaseLayout loads on every page (`public/scripts/*.js`) in the
 * BUILD OUTPUT, never in `public/`.
 *
 * WHY. Files under `public/` are copied verbatim, so these six scripts shipped with every
 * comment and indent: 32,420 B of the homepage's eager JavaScript, against 15,885 B minified.
 * check:ci-client-bundle-budget counts them (decoded bytes, eager), and the 16.5 KB is what
 * made room for the Industries menu under the 500,000 B ceiling without raising it.
 *
 * WHY THEY STAY CLASSIC SCRIPTS. They run as `<script src is:inline>`, whose top-level names
 * are page globals (`window.SEARCH_HOTKEY_EVENT`, function declarations other scripts may
 * call). Minifying with `module: false` and top-level mangling off keeps every top-level name
 * as written, which `minifyClassicScript`'s test pins; moving them into Vite's module graph
 * would change when they run and what they expose.
 *
 * The dev server still serves the readable files from `public/`. A minifier error fails the
 * BUILD: shipping a half-processed script is worse than shipping a large one.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { minify } from 'vite';

/** The directory under the build output (and under `public/`) holding the classic scripts. */
export const PUBLIC_SCRIPTS_DIR = 'scripts';

/** Minify one classic (non-module) script, keeping its top-level names. Throws on a parse error. */
export async function minifyClassicScript(filename: string, code: string): Promise<string> {
  const result = await minify(filename, code, {
    module: false,
    compress: true,
    mangle: { toplevel: false },
  });
  if (result.errors.length > 0) {
    throw new Error(
      `minify-public-scripts: ${filename} did not minify: ${result.errors.map((e) => e.message).join('; ')}`
    );
  }
  return result.code;
}

export default function minifyPublicScriptsIntegration(): AstroIntegration {
  return {
    name: 'minify-public-scripts',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const scriptsDir = path.join(fileURLToPath(dir), PUBLIC_SCRIPTS_DIR);
        if (!fs.existsSync(scriptsDir)) return;
        let before = 0;
        let after = 0;
        for (const name of fs.readdirSync(scriptsDir)) {
          if (!name.endsWith('.js')) continue;
          const file = path.join(scriptsDir, name);
          const source = fs.readFileSync(file, 'utf8');
          const code = await minifyClassicScript(name, source);
          fs.writeFileSync(file, code);
          before += Buffer.byteLength(source);
          after += Buffer.byteLength(code);
        }
        logger.info(`minified ${PUBLIC_SCRIPTS_DIR}/*.js: ${before} B -> ${after} B`);
      },
    },
  };
}
