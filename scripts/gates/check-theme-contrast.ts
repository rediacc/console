/**
 * check:ci-theme-contrast -- every theme style, and the default Light and Dark tokens, stay readable (PLAN-ui-themes TH6).
 *
 * WHY. The nine named styles are data (private/account/web/src/styles/themes/*.json, rendered into themes.generated.css by
 * scripts/gen/gen-theme-css.ts), so a palette edit reaches every screen without a component change and without a reviewer
 * seeing the result. A text colour one step too dark, a button label on its own fill, or an accent that matches the danger
 * colour (in Watcher · Red every successful step read as a failure) ships silently unless something measures it.
 *
 * THE RULES. Ratios are WCAG 2 relative-luminance contrast; distances are CIE76 ΔE in Lab (D65).
 *   R1 text:            foreground and mutedForeground on background, on card and on muted, at least 4.5:1. The muted
 *                       ground joined on 2026-12-23: the author's name in a chat bubble is muted text on it, and the
 *                       Light default was 4.33:1 there.
 *   R2 buttons:         primaryForeground on primary, at least 4.5:1
 *   R3 graphics:        primary, destructive, success, warning and every run colour on card, at least 3:1
 *   R4 state vs accent: primary differs from destructive by ΔE 20 or more, so the accent never reads as failure
 *   R5 run objects:     the five run colours differ pairwise by ΔE 20 or more, unless the spec is `monochrome`
 *   R6 shape:           id, mode, palette and run present, every required palette and run key a #rrggbb value
 *   R7 derived pairs:   every derived `--X-foreground` on its own `--X` fill, at least 4.5:1, read from the style's block in
 *                       themes.generated.css (what ships, not a re-derivation): card, popover, secondary, accent,
 *                       destructive, sidebar, sidebar-primary, sidebar-accent, success, warning and info. The two
 *                       foregrounds a spec supplies itself are judged by R1 (`--muted-foreground`) and R2
 *                       (`--primary-foreground`), so they are not repeated here.
 *   R8 defaults:        the `:root` (Light) and `[data-theme='dark']` (Dark) tokens of app.css pass R1 to R7 too. Their
 *                       oklch() values are converted to sRGB (out-of-gamut channels clamped) and `var()` references resolved.
 *   R10 status as text: `text-success`, `text-warning`, `text-info` and `text-destructive` are written about 280 times in the
 *                       portal, 46 of them on a tint of the same colour (`bg-warning/10`), which read 4.21:1 in Light
 *                       and 2.69:1 for the Dark default's red. A fill and a text need different luminances, so each
 *                       status colour has an ink (`--warning-ink`), and the theme block of app.css makes the text
 *                       utility use it (`--text-color-warning: var(--warning-ink)`). The rule: every ink, in every style
 *                       block of themes.generated.css and in both default blocks, on its own colour's 15% tint (the
 *                       strongest in use under such text) over card, background and muted, at least 4.5:1; and the four
 *                       `--text-color-*` lines are there. A missing ink fails. The accent has an ink too (`text-primary`,
 *                       five lines in all). The foreground is held on the same tints, for the words of a box that has
 *                       one (an alert's body, a badge beside its label): muted text was 3.96:1 there in Light.
 *   R9 style list:      the spec ids equal the ids of private/account/web/src/lib/theme/styles.ts, in both directions, and
 *                       each spec's id equals its file name.
 *
 * THE BASELINE. .ci/config/theme-contrast-baseline.json is a shrink-only map `{ violations: { "<finding id>": "BLOCKER: ..." } }`
 * of known findings. A finding id is `<source>: <rule> <subject>` with no measured number in it, so a value that moves but
 * still fails keeps its entry. The gate fails on a finding with no entry, on a STALE entry (one no finding matches any more,
 * so the allowance never stays wider than the tree), and on an entry whose reason is not a valid `BLOCKER:` reason
 * (scripts/lib/blocker-validator.ts). `--write-baseline` drains the stale entries, keeps every kept reason, and refuses any
 * growth through scripts/lib/shrink-only-baseline.ts; a new finding is fixed in the palette, never baselined.
 *
 * `--selftest` plants one defect per rule into copies of the real files and requires each to fail its own rule with a pinned
 * finding id; `--root <dir>` judges another tree (the gate test's scratch copy).
 *
 * ---- gate ----
 * step: Theme styles and default tokens keep their contrast
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * ---- end gate ----
 */

import fs from 'node:fs';
import path from 'node:path';
import { validateBlockerQuality } from '../lib/blocker-validator.js';
import { runControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import {
  baselineAdditions,
  renderRefusal,
  sharedSelftestCases,
  writeBaselineVerdict,
} from '../lib/shrink-only-baseline.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');
const STYLES_DIR = 'private/account/web/src/styles';
const SPECS_REL = `${STYLES_DIR}/themes`;
const GENERATED_REL = `${STYLES_DIR}/themes.generated.css`;
const APP_REL = `${STYLES_DIR}/app.css`;
const STYLE_LIST_REL = 'private/account/web/src/lib/theme/styles.ts';
const BASELINE_REL = '.ci/config/theme-contrast-baseline.json';
/** Vacuity floor: a themes directory with fewer specs than this is a missing corpus, not a clean one (30 exist). */
const MIN_THEME_SPECS = 5;
const SCHEMA_FILE = 'theme.schema.json';

const TEXT_MIN = 4.5;
const GRAPHIC_MIN = 3;
const DELTA_E_MIN = 20;

const PALETTE_KEYS = [
  'background',
  'card',
  'muted',
  'foreground',
  'mutedForeground',
  'primary',
  'primaryForeground',
  'border',
  'destructive',
  'success',
  'warning',
  'info',
] as const;
const RUN_KEYS = ['original', 'fork', 'partial', 'failed', 'cancelled'] as const;
/** The fills whose `-foreground` the generator derives (R7). */
export const DERIVED_FILLS = [
  'card',
  'popover',
  'secondary',
  'accent',
  'destructive',
  'sidebar',
  'sidebar-primary',
  'sidebar-accent',
  'success',
  'warning',
  'info',
] as const;
/** The app.css token behind each palette key (R8). */
const TOKEN_OF: Record<(typeof PALETTE_KEYS)[number], string> = {
  background: '--background',
  card: '--card',
  muted: '--muted',
  foreground: '--foreground',
  mutedForeground: '--muted-foreground',
  primary: '--primary',
  primaryForeground: '--primary-foreground',
  border: '--border',
  destructive: '--destructive',
  success: '--success',
  warning: '--warning',
  info: '--info',
};
const DEFAULT_BLOCKS = [
  { name: 'light', selector: ':root' },
  { name: 'dark', selector: "[data-theme='dark']" },
] as const;

export interface ThemeSpec {
  id?: string;
  mode?: string;
  monochrome?: boolean;
  palette?: Record<string, string>;
  run?: Record<string, string>;
}

/** One rule breach: `id` is what the baseline names, `detail` carries the measurement. */
export interface Finding {
  id: string;
  detail: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// ---- colour maths (ported from the brief's ci/check-theme-contrast.mjs) ----

const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const channels = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16) / 255,
  Number.parseInt(hex.slice(3, 5), 16) / 255,
  Number.parseInt(hex.slice(5, 7), 16) / 255,
];
const luminance = (hex: string): number => {
  const [r, g, b] = channels(hex).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2 contrast ratio of two #rrggbb colours, 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const lab = (hex: string): [number, number, number] => {
  const [r, g, b] = channels(hex).map(lin) as [number, number, number];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

/** CIE76 colour distance of two #rrggbb colours. */
export const deltaE = (a: string, b: string): number => {
  const la = lab(a);
  const lb = lab(b);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
};

/** oklch(L C H) to #rrggbb, each sRGB channel clamped into gamut. */
export const oklchToHex = (l: number, c: number, h: number): string => {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
    -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
    -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
  ];
  const encode = (x: number): string => {
    const v = Math.min(1, Math.max(0, x));
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(s * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${linear.map(encode).join('')}`;
};

// ---- the rules ----

const ratio = (n: number): string => n.toFixed(2);

/** R1 to R6 over one palette. `source` prefixes each finding id; `prefix` turns `R1` into `R8/R1` for the defaults. */
export function checkPalette(source: string, t: ThemeSpec, prefix = ''): Finding[] {
  const out: Finding[] = [];
  const add = (rule: string, subject: string, detail: string): void => {
    out.push({ id: `${source}: ${prefix}${rule} ${subject}`, detail });
  };
  for (const key of ['id', 'mode', 'palette', 'run'] as const) {
    if (t[key] === undefined || t[key] === null) add('R6', `${key} missing`, `no "${key}" key`);
  }
  for (const key of PALETTE_KEYS) {
    const v = t.palette?.[key];
    if (t.palette && !(typeof v === 'string' && HEX.test(v)))
      add('R6', `palette.${key} missing`, `palette.${key} is ${JSON.stringify(v)}, not #rrggbb`);
  }
  for (const key of RUN_KEYS) {
    const v = t.run?.[key];
    if (t.run && !(typeof v === 'string' && HEX.test(v)))
      add('R6', `run.${key} missing`, `run.${key} is ${JSON.stringify(v)}, not #rrggbb`);
  }
  if (out.length > 0) return out;
  const p = t.palette as Record<(typeof PALETTE_KEYS)[number], string>;
  const run = t.run as Record<(typeof RUN_KEYS)[number], string>;

  for (const fg of ['foreground', 'mutedForeground'] as const) {
    for (const bg of ['background', 'card', 'muted'] as const) {
      const c = contrast(p[fg], p[bg]);
      if (c < TEXT_MIN) add('R1', `${fg} on ${bg}`, `${ratio(c)} < ${TEXT_MIN}`);
    }
  }
  {
    const c = contrast(p.primaryForeground, p.primary);
    if (c < TEXT_MIN) add('R2', 'primaryForeground on primary', `${ratio(c)} < ${TEXT_MIN}`);
  }
  const graphics: [string, string][] = [
    ['primary', p.primary],
    ['destructive', p.destructive],
    ['success', p.success],
    ['warning', p.warning],
    ...RUN_KEYS.map((k): [string, string] => [`run.${k}`, run[k]]),
  ];
  for (const [name, value] of graphics) {
    const c = contrast(value, p.card);
    if (c < GRAPHIC_MIN) add('R3', `${name} on card`, `${ratio(c)} < ${GRAPHIC_MIN}`);
  }
  {
    const d = deltaE(p.primary, p.destructive);
    if (d < DELTA_E_MIN) add('R4', 'primary vs destructive', `ΔE ${d.toFixed(1)} < ${DELTA_E_MIN}`);
  }
  if (t.monochrome !== true) {
    for (let i = 0; i < RUN_KEYS.length; i++) {
      for (let j = i + 1; j < RUN_KEYS.length; j++) {
        const a = RUN_KEYS[i] as (typeof RUN_KEYS)[number];
        const b = RUN_KEYS[j] as (typeof RUN_KEYS)[number];
        const d = deltaE(run[a], run[b]);
        if (d < DELTA_E_MIN)
          add('R5', `run.${a} vs run.${b}`, `ΔE ${d.toFixed(1)} < ${DELTA_E_MIN}`);
      }
    }
  }
  return out;
}

/** R7 over one token map (a generated style block or an app.css default block). */
export function checkDerived(
  source: string,
  tokens: Record<string, string>,
  prefix = ''
): Finding[] {
  const out: Finding[] = [];
  for (const fill of DERIVED_FILLS) {
    const fg = `--${fill}-foreground`;
    const bg = `--${fill}`;
    const id = `${source}: ${prefix}R7 ${fg} on ${bg}`;
    const f = tokens[fg];
    const b = tokens[bg];
    if (!(f && HEX.test(f) && b && HEX.test(b))) {
      out.push({
        id,
        detail: `${fg} is ${JSON.stringify(f)}, ${bg} is ${JSON.stringify(b)}; both must be #rrggbb`,
      });
      continue;
    }
    const c = contrast(f, b);
    if (c < TEXT_MIN) out.push({ id, detail: `${ratio(c)} < ${TEXT_MIN}` });
  }
  return out;
}

/** The status colours and the accent, which are written as text, and the strongest tint of its own colour such a text sits on. */
export const STATUS_INKS = ['success', 'warning', 'info', 'destructive', 'primary'] as const;
const INK_TINT = 0.15;

/** `top` at `alpha` over `under`, blended in sRGB as a browser lays a see-through fill. */
const tintOver = (top: string, alpha: number, under: string): string => {
  const [a, b] = [channels(top), channels(under)];
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(((a[i] as number) * alpha + (b[i] as number) * (1 - alpha)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
};

/** R10 over one token map: each status ink on its own colour's tint over the three grounds. */
export function checkInks(source: string, tokens: Record<string, string>, prefix = ''): Finding[] {
  const out: Finding[] = [];
  for (const status of STATUS_INKS) {
    const id = `${source}: ${prefix}R10 --${status}-ink on its own tint`;
    const values = [`--${status}-ink`, `--${status}`, '--card', '--background', '--muted'].map(
      (key) => tokens[key]
    );
    if (!values.every((v) => v !== undefined && HEX.test(v))) {
      out.push({
        id,
        detail: `--${status}-ink is ${JSON.stringify(values[0])}; it and its grounds must be #rrggbb`,
      });
      continue;
    }
    const [ink, colour, ...grounds] = values as string[];
    const worst = Math.min(
      ...grounds.map((g) => contrast(ink as string, tintOver(colour as string, INK_TINT, g)))
    );
    if (worst < TEXT_MIN) out.push({ id, detail: `${ratio(worst)} < ${TEXT_MIN}` });
    const body = tokens['--foreground'];
    const plain =
      body && HEX.test(body)
        ? Math.min(...grounds.map((g) => contrast(body, tintOver(colour as string, INK_TINT, g))))
        : 0;
    if (plain < TEXT_MIN)
      out.push({
        id: `${source}: ${prefix}R10 --foreground on the --${status} tint`,
        detail: `${ratio(plain)} < ${TEXT_MIN}`,
      });
  }
  return out;
}

/** R10: the theme block of app.css makes each status text utility use its ink. */
export function checkInkMapping(app: string): Finding[] {
  return STATUS_INKS.filter(
    (status) =>
      !new RegExp(`^\\s*--text-color-${status}:\\s*var\\(--${status}-ink\\);`, 'm').test(app)
  ).map((status) => ({
    id: `app.css: R10 text-${status} uses its ink`,
    detail: `the theme block has no "--text-color-${status}: var(--${status}-ink);" line, so text-${status} is the fill colour`,
  }));
}

/** The custom properties of the one rule whose selector is exactly `selector`; null when absent, an error when repeated. */
export function cssBlock(css: string, selector: string): Record<string, string> | null {
  const head = `${selector} {`;
  const starts: number[] = [];
  for (const line of css.split('\n').entries()) {
    if (line[1] === head) starts.push(line[0]);
  }
  if (starts.length === 0) return null;
  if (starts.length > 1)
    throw new Error(`${starts.length} rules open with "${head}"; the block to judge is ambiguous`);
  const lines = css.split('\n');
  const tokens: Record<string, string> = {};
  for (let i = (starts[0] as number) + 1; i < lines.length && lines[i] !== '}'; i++) {
    const m = /^\s*(--[\w-]+):\s*(.+?);\s*$/.exec(lines[i] as string);
    if (m) tokens[m[1] as string] = (m[2] as string).trim();
  }
  return tokens;
}

/** Resolves `var(--x)` references and converts oklch() to hex; a value left in another form stays as written. */
export function resolveTokens(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(raw)) {
    let v = raw[key] as string;
    for (let hops = 0; hops < 8; hops++) {
      const ref = /^var\((--[\w-]+)\)$/.exec(v);
      if (!ref || raw[ref[1] as string] === undefined) break;
      v = raw[ref[1] as string] as string;
    }
    const ok = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(v);
    out[key] = ok ? oklchToHex(Number(ok[1]), Number(ok[2]), Number(ok[3])) : v;
  }
  return out;
}

/** R8: one app.css default block as a palette, through R1 to R7. */
export function checkDefaults(source: string, tokens: Record<string, string>): Finding[] {
  const palette: Record<string, string> = {};
  for (const key of PALETTE_KEYS) palette[key] = tokens[TOKEN_OF[key]] as string;
  const run: Record<string, string> = {};
  for (const key of RUN_KEYS) run[key] = tokens[`--run-${key}`] as string;
  const spec: ThemeSpec = { id: source, mode: 'default', monochrome: false, palette, run };
  return [
    ...checkPalette(source, spec, 'R8/'),
    ...checkDerived(source, tokens, 'R8/'),
    ...checkInks(source, tokens, 'R8/'),
  ];
}

/** The ids of the STYLES array in styles.ts. */
export function styleListIds(src: string): string[] {
  const at = src.indexOf('export const STYLES');
  if (at === -1) return [];
  const end = src.indexOf('];', at);
  const body = src.slice(at, end === -1 ? undefined : end);
  return [...body.matchAll(/\bid:\s*'([a-z][a-z0-9-]*)'/g)].map((m) => m[1] as string);
}

/** R9: the spec ids against the style list, both directions, and each spec's id against its file name. */
export function checkStyleList(
  specs: { file: string; id: unknown }[],
  listed: string[]
): Finding[] {
  const out: Finding[] = [];
  const specIds = new Set<string>();
  for (const s of specs) {
    const stem = s.file.replace(/\.json$/, '');
    if (s.id !== stem)
      out.push({
        id: `${s.file}: R9 id equals file name`,
        detail: `id ${JSON.stringify(s.id)} in ${s.file}`,
      });
    if (typeof s.id === 'string') specIds.add(s.id);
  }
  const listedSet = new Set(listed);
  for (const id of listed) {
    if (!specIds.has(id))
      out.push({
        id: `styles.ts: R9 ${id} has no spec`,
        detail: `${STYLE_LIST_REL} lists ${id}; no ${SPECS_REL}/${id}.json`,
      });
  }
  for (const id of specIds) {
    if (!listedSet.has(id))
      out.push({
        id: `styles.ts: R9 ${id} is not listed`,
        detail: `${SPECS_REL}/${id}.json exists; ${STYLE_LIST_REL} does not list it`,
      });
  }
  return out;
}

// ---- the tree ----

export interface TreeInput {
  specs: { file: string; spec: ThemeSpec }[];
  generated: string;
  app: string;
  styleList: string;
}

export function readTree(root: string): TreeInput {
  const dir = path.join(root, SPECS_REL);
  const files = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.json') && f !== SCHEMA_FILE)
        .sort(byCodeUnit)
    : [];
  const read = (rel: string): string => {
    const p = path.join(root, rel);
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf-8') : '';
  };
  return {
    specs: files.map((file) => ({
      file,
      spec: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as ThemeSpec,
    })),
    generated: read(GENERATED_REL),
    app: read(APP_REL),
    styleList: read(STYLE_LIST_REL),
  };
}

/** Every finding of a tree, sorted by id. Throws on an input too broken to judge at all. */
export function judgeTree(tree: TreeInput): Finding[] {
  if (tree.specs.length < MIN_THEME_SPECS)
    throw new Error(
      `VACUOUS: ${tree.specs.length} theme spec(s) read from ${SPECS_REL}, fewer than the floor of ${MIN_THEME_SPECS}; every palette rule would judge nothing`
    );
  const listed = styleListIds(tree.styleList);
  if (listed.length === 0)
    throw new Error(
      `no ids read from the STYLES array of ${STYLE_LIST_REL}; R9 would judge nothing`
    );
  const out: Finding[] = [];
  for (const { file, spec } of tree.specs) {
    out.push(...checkPalette(file, spec));
    const block = cssBlock(tree.generated, `html[data-style='${spec.id}']`);
    if (!block) {
      out.push({
        id: `${file}: R7 generated block`,
        detail: `${GENERATED_REL} has no html[data-style='${spec.id}'] block; run npx tsx scripts/gen/gen-theme-css.ts`,
      });
    } else {
      out.push(...checkDerived(file, block), ...checkInks(file, block));
    }
  }
  for (const { name, selector } of DEFAULT_BLOCKS) {
    const raw = cssBlock(tree.app, selector);
    if (!raw) throw new Error(`${APP_REL} has no "${selector} {" rule; R8 would judge nothing`);
    out.push(...checkDefaults(`app.css:${name}`, resolveTokens(raw)));
  }
  out.push(...checkInkMapping(tree.app));
  out.push(
    ...checkStyleList(
      tree.specs.map((s) => ({ file: s.file, id: s.spec.id })),
      listed
    )
  );
  return out.sort((a, b) => byCodeUnit(a.id, b.id));
}

// ---- the baseline ----

export function readBaseline(root: string): Record<string, string> | null {
  const file = path.join(root, BASELINE_REL);
  if (!fs.existsSync(file)) return null;
  const body = JSON.parse(fs.readFileSync(file, 'utf-8')) as { violations?: unknown };
  if (!body.violations || typeof body.violations !== 'object' || Array.isArray(body.violations))
    throw new Error(
      `${BASELINE_REL} carries no "violations" object, so it allows nothing and judges nothing`
    );
  return body.violations as Record<string, string>;
}

/** The verdict lines: new findings, stale entries and invalid reasons. Empty means the tree agrees with the baseline. */
export function judgeBaseline(
  findings: Finding[],
  baseline: Record<string, string>,
  validate: (id: string, reason: string) => string | null
): string[] {
  const lines: string[] = [];
  const found = new Set(findings.map((f) => f.id));
  for (const f of findings) {
    if (!(f.id in baseline))
      lines.push(`${f.id} (${f.detail}): fix the value; a new finding is never baselined`);
  }
  for (const [id, reason] of Object.entries(baseline)) {
    if (!found.has(id)) {
      lines.push(
        `${id}: STALE baseline entry, no finding matches it; remove it from ${BASELINE_REL} (--write-baseline)`
      );
      continue;
    }
    if (typeof reason !== 'string' || !reason.startsWith('BLOCKER: ')) {
      lines.push(`${id}: the reason must start with "BLOCKER: "`);
      continue;
    }
    const bad = validate(id, reason.slice('BLOCKER: '.length));
    if (bad) lines.push(`${id}: ${bad}`);
  }
  return lines.sort(byCodeUnit);
}

const validateReason = (id: string, reason: string): string | null =>
  validateBlockerQuality(id, reason, BASELINE_REL)?.message ?? null;

// ---- selftest ----

function selftest(): number {
  const real = readTree(REPO);
  const grid = real.specs.find((s) => s.file === 'grid.json');
  const gridBlock = cssBlock(real.generated, "html[data-style='grid']");
  const plantSpec = (mut: (t: ThemeSpec) => void): Finding[] => {
    const t = structuredClone(grid?.spec ?? {});
    mut(t);
    return checkPalette('grid.json', t);
  };
  const has = (fs_: Finding[], id: string): boolean => fs_.some((f) => f.id === id);
  const plantApp = (selector: string, token: string, value: string): string => {
    const lines = real.app.split('\n');
    const start = lines.indexOf(`${selector} {`);
    for (let i = start + 1; i < lines.length && lines[i] !== '}'; i++) {
      if (new RegExp(`^\\s*${token}:`).test(lines[i] as string)) lines[i] = `  ${token}: ${value};`;
    }
    return lines.join('\n');
  };
  const appWith = (app: string): Finding[] => judgeTree({ ...real, app });
  const realFindings = grid ? judgeTree(real) : [];
  const realBaseline = readBaseline(REPO);
  const okValidate = (): null => null;
  const firstSpec = real.specs[0];

  return runControls([
    {
      name: 'CONTROL: the clean grid fixture passes R1 to R6 and R7',
      ok:
        grid !== undefined &&
        gridBlock !== null &&
        checkPalette('grid.json', grid.spec).length === 0 &&
        checkDerived('grid.json', gridBlock).length === 0,
      detail: grid ? JSON.stringify(checkPalette('grid.json', grid.spec)) : 'grid.json missing',
    },
    {
      name: 'CONTROL: contrast and ΔE match known values (black on white 21:1, a colour from itself ΔE 0)',
      ok:
        Math.abs(contrast('#000000', '#ffffff') - 21) < 1e-9 &&
        deltaE('#c2362b', '#c2362b') === 0 &&
        oklchToHex(1, 0, 0) === '#ffffff' &&
        oklchToHex(0, 0, 0) === '#000000',
    },
    {
      name: 'PLANT R1: foreground set to the card colour fails "R1 foreground on card"',
      ok: has(
        plantSpec((t) => {
          (t.palette as Record<string, string>).foreground = (t.palette as Record<string, string>)
            .card as string;
        }),
        'grid.json: R1 foreground on card'
      ),
    },
    {
      name: 'PLANT R1: muted set to the mutedForeground colour fails "R1 mutedForeground on muted"',
      ok: has(
        plantSpec((t) => {
          const palette = t.palette as Record<string, string>;
          palette.muted = palette.mutedForeground as string;
        }),
        'grid.json: R1 mutedForeground on muted'
      ),
    },
    {
      name: 'PLANT R2: primaryForeground set to primary fails "R2 primaryForeground on primary"',
      ok: has(
        plantSpec((t) => {
          (t.palette as Record<string, string>).primaryForeground = (
            t.palette as Record<string, string>
          ).primary as string;
        }),
        'grid.json: R2 primaryForeground on primary'
      ),
    },
    {
      name: 'PLANT R3: run.fork set to the card colour fails "R3 run.fork on card"',
      ok: has(
        plantSpec((t) => {
          (t.run as Record<string, string>).fork = (t.palette as Record<string, string>)
            .card as string;
        }),
        'grid.json: R3 run.fork on card'
      ),
    },
    {
      name: 'PLANT R4: primary set to destructive fails "R4 primary vs destructive"',
      ok: has(
        plantSpec((t) => {
          (t.palette as Record<string, string>).primary = (t.palette as Record<string, string>)
            .destructive as string;
          (t.palette as Record<string, string>).primaryForeground = '#000000';
        }),
        'grid.json: R4 primary vs destructive'
      ),
    },
    {
      name: 'PLANT R5: run.fork set to run.original fails "R5 run.original vs run.fork"',
      ok: has(
        plantSpec((t) => {
          (t.run as Record<string, string>).fork = (t.run as Record<string, string>)
            .original as string;
        }),
        'grid.json: R5 run.original vs run.fork'
      ),
    },
    {
      name: 'CONTROL R5: the same pair in a monochrome spec is allowed',
      ok: !has(
        plantSpec((t) => {
          t.monochrome = true;
          (t.run as Record<string, string>).fork = (t.run as Record<string, string>)
            .original as string;
        }),
        'grid.json: R5 run.original vs run.fork'
      ),
    },
    {
      name: 'PLANT R6: a deleted palette.warning fails "R6 palette.warning missing", and so does a non-hex value',
      ok:
        has(
          plantSpec((t) => {
            delete (t.palette as Record<string, string>).warning;
          }),
          'grid.json: R6 palette.warning missing'
        ) &&
        has(
          plantSpec((t) => {
            (t.run as Record<string, string>).failed = 'red';
          }),
          'grid.json: R6 run.failed missing'
        ) &&
        has(
          plantSpec((t) => {
            delete t.palette;
          }),
          'grid.json: R6 palette missing'
        ),
    },
    {
      name: 'PLANT R7: --warning-foreground set to --warning fails "R7 --warning-foreground on --warning"',
      ok:
        gridBlock !== null &&
        has(
          checkDerived('grid.json', {
            ...gridBlock,
            '--warning-foreground': gridBlock['--warning'] as string,
          }),
          'grid.json: R7 --warning-foreground on --warning'
        ),
    },
    {
      name: 'PLANT R10: --warning-ink set to a pale --warning fails "R10 --warning-ink on its own tint"',
      ok:
        gridBlock !== null &&
        has(
          checkInks('grid.json', {
            ...gridBlock,
            '--warning': '#9a6400',
            '--warning-ink': '#9a6400',
            '--card': '#ffffff',
            '--background': '#f4f7f9',
            '--muted': '#e9eef2',
          }),
          'grid.json: R10 --warning-ink on its own tint'
        ),
    },
    {
      name: 'PLANT R10: a style block without --info-ink fails "R10 --info-ink on its own tint"',
      ok:
        gridBlock !== null &&
        has(
          checkInks(
            'grid.json',
            Object.fromEntries(Object.entries(gridBlock).filter(([key]) => key !== '--info-ink'))
          ),
          'grid.json: R10 --info-ink on its own tint'
        ),
    },
    {
      name: 'PLANT R10: the Dark --destructive-ink set to --destructive fails "app.css:dark: R8/R10 --destructive-ink on its own tint"',
      ok: has(
        appWith(plantApp("[data-theme='dark']", '--destructive-ink', 'var(--destructive)')),
        'app.css:dark: R8/R10 --destructive-ink on its own tint'
      ),
    },
    {
      name: 'PLANT R10: the theme block without its --text-color-warning line fails "R10 text-warning uses its ink"',
      ok: has(
        appWith(real.app.replace(/^\s*--text-color-warning:.*$/m, '')),
        'app.css: R10 text-warning uses its ink'
      ),
    },
    {
      name: 'PLANT R10: a --foreground as pale as the card fails "R10 --foreground on the --info tint"',
      ok:
        gridBlock !== null &&
        has(
          checkInks('grid.json', { ...gridBlock, '--foreground': gridBlock['--card'] as string }),
          'grid.json: R10 --foreground on the --info tint'
        ),
    },
    {
      name: 'PLANT R10: a style block without --primary-ink fails "R10 --primary-ink on its own tint"',
      ok:
        gridBlock !== null &&
        has(
          checkInks(
            'grid.json',
            Object.fromEntries(Object.entries(gridBlock).filter(([key]) => key !== '--primary-ink'))
          ),
          'grid.json: R10 --primary-ink on its own tint'
        ),
    },
    {
      name: 'CONTROL R10: the real inks pass on their own tints',
      ok: gridBlock !== null && checkInks('grid.json', gridBlock).length === 0,
    },
    {
      name: 'PLANT R7: a style with no generated block fails "R7 generated block"',
      ok:
        grid !== undefined &&
        has(judgeTree({ ...real, generated: '' }), 'grid.json: R7 generated block'),
    },
    {
      name: 'PLANT R8: the Light --foreground set to white fails "app.css:light: R8/R1 foreground on card"',
      ok: has(
        appWith(plantApp(':root', '--foreground', 'oklch(1 0 0)')),
        'app.css:light: R8/R1 foreground on card'
      ),
    },
    {
      name: 'PLANT R8: the Dark --warning-foreground set to --warning fails "app.css:dark: R8/R7 --warning-foreground on --warning"',
      ok: has(
        appWith(plantApp("[data-theme='dark']", '--warning-foreground', 'var(--warning)')),
        'app.css:dark: R8/R7 --warning-foreground on --warning'
      ),
    },
    {
      name: 'CONTROL R8: var() resolves through its target and oklch() converts to hex',
      ok: (() => {
        const t = resolveTokens({ '--a': 'oklch(1 0 0)', '--b': 'var(--a)' });
        return t['--a'] === '#ffffff' && t['--b'] === '#ffffff';
      })(),
    },
    {
      name: 'PLANT R9: a spec deleted while styles.ts still lists it fails "styles.ts: R9 <id> has no spec"',
      ok:
        firstSpec !== undefined &&
        has(
          judgeTree({ ...real, specs: real.specs.slice(1) }),
          `styles.ts: R9 ${firstSpec.spec.id} has no spec`
        ),
    },
    {
      name: 'PLANT R9: a spec styles.ts does not list fails "styles.ts: R9 <id> is not listed"',
      ok:
        grid !== undefined &&
        has(
          judgeTree({
            ...real,
            specs: [...real.specs, { file: 'extra.json', spec: { ...grid.spec, id: 'extra' } }],
          }),
          'styles.ts: R9 extra is not listed'
        ),
    },
    {
      name: 'PLANT R9: a spec whose id differs from its file name fails "R9 id equals file name"',
      ok: has(
        checkStyleList([{ file: 'grid.json', id: 'grids' }], ['grid']),
        'grid.json: R9 id equals file name'
      ),
    },
    {
      name: 'CONTROL R9: an empty style list is refused rather than judged',
      ok: (() => {
        try {
          judgeTree({ ...real, styleList: '' });
          return false;
        } catch {
          return true;
        }
      })(),
    },
    {
      name: 'CONTROL floor: a tree with no theme specs is refused as VACUOUS, not judged clean',
      ok: (() => {
        try {
          judgeTree({ ...real, specs: [] });
          return false;
        } catch (e) {
          return (e as Error).message.startsWith('VACUOUS');
        }
      })(),
    },
    {
      name: 'BASELINE: a baselined finding passes, a new one fails, a stale entry fails',
      ok:
        judgeBaseline([{ id: 'a: R4 x', detail: '' }], { 'a: R4 x': 'BLOCKER: r' }, okValidate)
          .length === 0 &&
        judgeBaseline([{ id: 'a: R4 x', detail: '' }], {}, okValidate).some((l) =>
          l.includes('never baselined')
        ) &&
        judgeBaseline([], { 'a: R4 x': 'BLOCKER: r' }, okValidate).some((l) => l.includes('STALE')),
    },
    {
      name: 'BASELINE: an entry without a BLOCKER: reason fails, and so does one the validator rejects',
      ok:
        judgeBaseline([{ id: 'a: R4 x', detail: '' }], { 'a: R4 x': 'because' }, okValidate).some(
          (l) => l.includes('BLOCKER')
        ) &&
        judgeBaseline(
          [{ id: 'a: R4 x', detail: '' }],
          { 'a: R4 x': 'BLOCKER: tbd' },
          validateReason
        ).length === 1,
    },
    {
      name: 'SCRATCH: the real tree agrees with the committed baseline',
      ok:
        realBaseline !== null &&
        judgeBaseline(realFindings, realBaseline, validateReason).length === 0,
      detail: realBaseline
        ? judgeBaseline(realFindings, realBaseline, validateReason).join('\n')
        : `${BASELINE_REL} is missing`,
    },
    {
      name: 'SCRATCH: the real tree judges nine specs and both default blocks',
      ok:
        real.specs.length === 9 &&
        cssBlock(real.app, ':root') !== null &&
        cssBlock(real.app, "[data-theme='dark']") !== null,
    },
    ...sharedSelftestCases(),
  ]);
}

// ---- main ----

function writeBaseline(root: string, findings: Finding[], firstSeed: boolean): number {
  const file = path.join(root, BASELINE_REL);
  const previous = readBaseline(root);
  const current = findings.map((f) => f.id);
  const verdict = writeBaselineVerdict({
    baselineExists: previous !== null,
    firstSeedFlag: firstSeed,
    additions: previous ? baselineAdditions(Object.keys(previous), current) : [],
  });
  if (verdict !== null) {
    console.error(
      `✗ ${renderRefusal(verdict, {
        baselineLabel: BASELINE_REL,
        noun: 'theme finding',
        previousCount: previous ? Object.keys(previous).length : 0,
        newCount: current.length,
      })}`
    );
    return 1;
  }
  const violations: Record<string, string> = {};
  for (const id of current) violations[id] = previous?.[id] ?? 'SEED: no reason yet';
  const body = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>)
    : { note: 'PLAN-ui-themes TH6: known theme contrast findings; shrink-only.' };
  fs.writeFileSync(file, `${JSON.stringify({ ...body, violations }, null, 2)}\n`);
  console.log(`baseline written: ${current.length} entr(ies)`);
  return 0;
}

function main(): number {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    const failed = selftest();
    if (failed === 0) console.log('check-theme-contrast: selftest ok');
    return failed === 0 ? 0 : 1;
  }
  const rootAt = args.indexOf('--root');
  const root = rootAt >= 0 ? path.resolve(args[rootAt + 1] ?? '.') : REPO;
  let findings: Finding[];
  try {
    findings = judgeTree(readTree(root));
  } catch (e) {
    console.error(`✗ CANNOT VERIFY: ${(e as Error).message}`);
    return 1;
  }
  if (args.includes('--write-baseline'))
    return writeBaseline(root, findings, args.includes('--first-seed'));
  const baseline = readBaseline(root);
  if (!baseline) {
    console.error(`✗ ${BASELINE_REL} is missing, so nothing is allowed and nothing was judged`);
    return 1;
  }
  const verdict = judgeBaseline(findings, baseline, validateReason);
  for (const f of findings) {
    console.log(`${f.id in baseline ? '  (baseline) ' : '  '}${f.id}: ${f.detail}`);
  }
  for (const line of verdict) console.error(`✗ ${line}`);
  if (verdict.length > 0) {
    console.error(
      `\n  ${verdict.length} finding(s). Fix the palette value (PLAN-ui-themes TH6, R1 to R10 in this file's header).`
    );
    return 1;
  }
  const specs = readTree(root).specs.length;
  console.log(
    `✓ theme contrast: ${specs} style(s) and 2 default blocks judged, ${findings.length} baselined finding(s), none new`
  );
  return 0;
}

if (isEntryPoint(import.meta.filename)) process.exit(main());
