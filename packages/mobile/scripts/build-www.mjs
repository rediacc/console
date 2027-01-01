// Builds the bundled pages into www/ (Capacitor's webDir): src/main.ts bundled by esbuild, static/ copied as is.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(pkg, 'www');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(pkg, 'static'), out, { recursive: true });
await build({
  entryPoints: [join(pkg, 'src', 'main.ts')],
  outfile: join(out, 'app.js'),
  bundle: true,
  format: 'esm',
  target: ['chrome100', 'safari15'],
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
