#!/usr/bin/env node
// Sketch: generate styles/themes.generated.css from specs/themes/*.json.
// Hex values live only in this generated CSS (settings-ui R2: no hex outside styles/*), components read tokens.
// Wire it like the repo's other generators and add the output to check:ci-generated-artifacts.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SPECS = process.argv[2] ?? 'specs/themes';
const OUT = process.argv[3] ?? 'private/account/web/src/styles/themes.generated.css';
const FONTS = { sans: 'var(--font-sans)', mono: 'var(--font-mono)' };

const vars = (t) => {
  const p = t.palette;
  const dark = t.mode === 'dark';
  return {
    '--background': p.background, '--foreground': p.foreground,
    '--card': p.card, '--card-foreground': p.foreground, '--popover': p.card, '--popover-foreground': p.foreground,
    '--primary': p.primary, '--primary-foreground': p.primaryForeground,
    '--secondary': p.muted, '--secondary-foreground': p.foreground, '--muted': p.muted, '--muted-foreground': p.mutedForeground,
    '--accent': p.muted, '--accent-foreground': p.foreground,
    '--destructive': p.destructive, '--destructive-foreground': dark ? p.background : '#ffffff',
    '--border': p.border, '--input': p.border, '--ring': p.primary,
    '--sidebar': dark ? p.background : p.muted, '--sidebar-foreground': p.foreground,
    '--sidebar-primary': p.primary, '--sidebar-primary-foreground': p.primaryForeground,
    '--sidebar-accent': p.card, '--sidebar-accent-foreground': p.foreground, '--sidebar-border': p.border, '--sidebar-ring': p.primary,
    '--success': p.success, '--success-foreground': p.background, '--warning': p.warning, '--warning-foreground': p.background,
    '--info': p.info, '--info-foreground': p.background,
    '--run-original': t.run.original, '--run-fork': t.run.fork, '--run-partial': t.run.partial,
    '--run-failed': t.run.failed, '--run-cancelled': t.run.cancelled,
    '--radius': t.radius, '--font-body': FONTS[t.font],
  };
};

let css = '/* Generated from specs/themes/*.json. Do not edit by hand. */\n';
for (const file of readdirSync(SPECS).filter((f) => f.endsWith('.json')).sort()) {
  const t = JSON.parse(readFileSync(join(SPECS, file), 'utf8'));
  const body = Object.entries(vars(t)).map(([k, v]) => `  ${k}: ${v};`).join('\n');
  css += `\nhtml[data-style="${t.id}"] {\n${body}\n}\n`;
  css += `[data-swatch="${t.id}"] { background: linear-gradient(135deg, ${t.palette.background} 0 50%, ${t.palette.primary} 50% 100%); }\n`;
}
// Base swatches (system, light, dark) must use the app's FIXED light/dark values, not live var(--background):
// a live var would show the active style's colours (seen in the preview). Define them in styles/app.css
// next to :root and [data-theme="dark"], e.g. [data-swatch="light"] { background: linear-gradient(...) }.
// Per-style effects (brackets, scanlines, grid…) are hand-written in styles/theme-effects.css,
// all static, all off under prefers-reduced-motion where they move.
writeFileSync(OUT, css);
console.log(`wrote ${OUT}`);
