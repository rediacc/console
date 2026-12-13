#!/usr/bin/env tsx
/**
 * Writes private/account/web/src/styles/themes.generated.css from the nine theme specs under private/account/web/src/styles/themes/*.json (TH1 of agent/plans/PLAN-ui-themes.md): per spec one `html[data-style="<id>"]` block with the semantic and `--run-*` variables, and one `[data-swatch="<id>"]` rule for the menu swatch. Hex values live only under styles/** (settings-ui R2).
 *
 * Usage:
 *   npx tsx scripts/gen/gen-theme-css.ts            write the file
 *   npx tsx scripts/gen/gen-theme-css.ts --check    write nothing; exit 0 when the committed file equals the render, 1 when it differs or is missing
 *
 * `--specs <dir>` and `--out <path>` replace the two default paths, so a test can run the script against a copy.
 * Registered as `theme-css` in .ci/config/generated-artifacts.json (`when: pre-push`).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const STYLES = `${ROOT}private/account/web/src/styles/`;

/** The `--check` exit for a stale or missing file, `commit.stale_exit` convention of the other generators. */
const STALE_EXIT = 1;

const FONTS: Record<string, string> = { sans: 'var(--font-sans)', mono: 'var(--font-mono)' };

interface ThemeSpec {
  id: string;
  mode: 'light' | 'dark';
  font: string;
  radius: string;
  palette: Record<string, string>;
  run: Record<string, string>;
}

function flagValue(args: string[], name: string, fallback: string): string {
  const at = args.indexOf(name);
  if (at === -1) return fallback;
  const value = args[at + 1];
  if (!value || value.startsWith('--')) {
    console.error(`${name} needs a path`);
    process.exit(2);
  }
  return value;
}

function variables(t: ThemeSpec): [string, string][] {
  const p = t.palette;
  const dark = t.mode === 'dark';
  return [
    ['--background', p.background],
    ['--foreground', p.foreground],
    ['--card', p.card],
    ['--card-foreground', p.foreground],
    ['--popover', p.card],
    ['--popover-foreground', p.foreground],
    ['--primary', p.primary],
    ['--primary-foreground', p.primaryForeground],
    ['--secondary', p.muted],
    ['--secondary-foreground', p.foreground],
    ['--muted', p.muted],
    ['--muted-foreground', p.mutedForeground],
    ['--accent', p.muted],
    ['--accent-foreground', p.foreground],
    ['--destructive', p.destructive],
    ['--destructive-foreground', dark ? p.background : '#ffffff'],
    ['--border', p.border],
    ['--input', p.border],
    ['--ring', p.primary],
    ['--sidebar', dark ? p.background : p.muted],
    ['--sidebar-foreground', p.foreground],
    ['--sidebar-primary', p.primary],
    ['--sidebar-primary-foreground', p.primaryForeground],
    ['--sidebar-accent', p.card],
    ['--sidebar-accent-foreground', p.foreground],
    ['--sidebar-border', p.border],
    ['--sidebar-ring', p.primary],
    ['--success', p.success],
    ['--success-foreground', p.background],
    ['--warning', p.warning],
    ['--warning-foreground', p.background],
    ['--info', p.info],
    ['--info-foreground', p.background],
    ['--run-original', t.run.original],
    ['--run-fork', t.run.fork],
    ['--run-partial', t.run.partial],
    ['--run-failed', t.run.failed],
    ['--run-cancelled', t.run.cancelled],
    ['--radius', t.radius],
    ['--font-body', FONTS[t.font]],
  ];
}

export function renderThemeCss(specsDir: string): string {
  const files = readdirSync(specsDir)
    .filter((f) => f.endsWith('.json') && f !== 'theme.schema.json')
    .sort();
  if (files.length === 0)
    throw new Error(
      `VACUOUS: no theme spec under ${specsDir}, so the generated CSS would carry no theme`
    );
  let css =
    '/* Generated from themes/*.json by scripts/gen/gen-theme-css.ts. Do not edit by hand. */\n';
  for (const file of files) {
    const t = JSON.parse(readFileSync(`${specsDir}/${file}`, 'utf8')) as ThemeSpec;
    const body = variables(t)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    css += `\nhtml[data-style='${t.id}'] {\n${body}\n}\n`;
    css += `[data-swatch='${t.id}'] {\n  background: linear-gradient(135deg, ${t.palette.background} 0 50%, ${t.palette.primary} 50% 100%);\n}\n`;
  }
  return css;
}

const args = process.argv.slice(2);
const specsDir = flagValue(args, '--specs', `${STYLES}themes`).replace(/\/$/, '');
const outPath = flagValue(args, '--out', `${STYLES}themes.generated.css`);
const rendered = renderThemeCss(specsDir);

if (args.includes('--check')) {
  const committed = existsSync(outPath) ? readFileSync(outPath, 'utf8') : null;
  if (committed !== rendered) {
    console.error(
      `${outPath} is ${committed === null ? 'missing' : 'stale'}. Run: npx tsx scripts/gen/gen-theme-css.ts`
    );
    process.exit(STALE_EXIT);
  }
  console.log(`${outPath} is current`);
} else {
  writeFileSync(outPath, rendered);
  console.log(`wrote ${outPath}`);
}
