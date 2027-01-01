#!/usr/bin/env node
// Theme gate (no dependencies). Checks every specs/themes/*.json:
//   R1 text:            foreground and mutedForeground on background and card  >= 4.5:1
//   R2 buttons:         primaryForeground on primary                              >= 4.5:1
//   R3 graphics:        primary, destructive, success, warning and every run colour on card >= 3:1
//   R4 state vs accent: primary must differ from destructive (ΔE76 >= 20), so success/accent never reads as failure
//   R5 run objects:     the five run colours differ pairwise (ΔE76 >= 20), unless "monochrome": true
//   R6 shape:           id, mode, palette and run keys present (light schema check)
// Usage: node ci/check-theme-contrast.mjs [specs/themes]        exit 1 on any failure
//        node ci/check-theme-contrast.mjs --selftest            planted defects must fail
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const lab = (h) => {
  const [r, g, b] = rgb(h).map(lin);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), Y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), Z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
};
export const deltaE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

export function checkTheme(t) {
  const errs = [];
  const need = (cond, msg) => { if (!cond) errs.push(msg); };
  need(t && t.id && t.mode && t.palette && t.run, 'R6 missing id/mode/palette/run');
  if (errs.length) return errs;
  const p = t.palette, R = t.run;
  for (const [fg, name] of [[p.foreground, 'foreground'], [p.mutedForeground, 'mutedForeground']])
    for (const [bg, bgn] of [[p.background, 'background'], [p.card, 'card']]) {
      const c = contrast(fg, bg); need(c >= 4.5, `R1 ${name} on ${bgn} ${c.toFixed(2)} < 4.5`);
    }
  { const c = contrast(p.primaryForeground, p.primary); need(c >= 4.5, `R2 primaryForeground on primary ${c.toFixed(2)} < 4.5`); }
  for (const [k, v] of Object.entries({ primary: p.primary, destructive: p.destructive, success: p.success, warning: p.warning, ...Object.fromEntries(Object.entries(R).map(([a, b]) => [`run.${a}`, b])) })) {
    const c = contrast(v, p.card); need(c >= 3, `R3 ${k} on card ${c.toFixed(2)} < 3`);
  }
  { const d = deltaE(p.primary, p.destructive); need(d >= 20, `R4 primary too close to destructive (ΔE ${d.toFixed(1)} < 20)`); }
  if (!t.monochrome) {
    const keys = Object.keys(R);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const d = deltaE(R[keys[i]], R[keys[j]]); need(d >= 20, `R5 run.${keys[i]} vs run.${keys[j]} ΔE ${d.toFixed(1)} < 20`);
    }
  }
  return errs;
}

function selftest() {
  const base = JSON.parse(readFileSync(join(here, '../specs/themes/grid.json'), 'utf8'));
  const plant = (mut) => { const t = structuredClone(base); mut(t); return checkTheme(t); };
  const cases = [
    ['low text contrast', (t) => { t.palette.foreground = t.palette.card; }, 'R1'],
    ['unreadable button', (t) => { t.palette.primaryForeground = t.palette.primary; }, 'R2'],
    ['faint run colour', (t) => { t.run.fork = t.palette.card; }, 'R3'],
    ['accent equals danger', (t) => { t.palette.primary = t.palette.destructive; t.palette.primaryForeground = '#000000'; }, 'R4'],
    ['two run colours alike', (t) => { t.run.fork = t.run.original; }, 'R5'],
  ];
  let ok = checkTheme(base).length === 0;
  if (!ok) console.error('selftest: the clean fixture must pass');
  for (const [name, mut, rule] of cases) {
    const errs = plant(mut);
    const hit = errs.some((e) => e.startsWith(rule));
    console.log(`${hit ? 'ok  ' : 'FAIL'} planted ${name} -> ${rule}`);
    ok &&= hit;
  }
  process.exit(ok ? 0 : 1);
}

if (process.argv.includes('--selftest')) selftest();
else {
  const dir = process.argv[2] || join(here, '../specs/themes');
  const baseline = JSON.parse(readFileSync(join(here, 'theme-contrast-baseline.json'), 'utf8')).violations || {};
  let failed = 0;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const t = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const errs = checkTheme(t);
    const known = new Set(baseline[f] || []);
    const fresh = errs.filter((e) => !known.has(e.slice(0, 2)));
    const stale = [...known].filter((r) => !errs.some((e) => e.startsWith(r)));
    const bad = fresh.length || stale.length;
    const tag = bad ? 'FAIL' : errs.length ? 'base' : 'ok  ';
    console.log(`${tag} ${f}${t.monochrome ? ' (monochrome: shape + label carry run meaning)' : ''}`);
    for (const e of errs) console.log(`       ${known.has(e.slice(0, 2)) ? '(baseline) ' : ''}${e}`);
    for (const r of stale) console.log(`       stale baseline entry ${r}: remove it from ci/theme-contrast-baseline.json`);
    failed += bad ? 1 : 0;
  }
  process.exit(failed ? 1 : 0);
}
