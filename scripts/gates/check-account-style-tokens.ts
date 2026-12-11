#!/usr/bin/env tsx
/**
 * The account portal styles from tokens only: the Tailwind scale, the `--color-*` and
 * `--radius-*` tokens, and nothing hand-picked (agent/plans/PLAN-settings-ui-gates.md SU8a,
 * operator ruling R2 ASKED:2026-12-04T05:30Z in agent/programs/settings-ui/02-decisions.md).
 *
 * WHY THIS EXISTS. The settings UI inventory (docs/ui/components-inventory.md, snapshot
 * agent/programs/settings-ui/state/inventory-2026-12-04.json) counted 49 files putting a margin
 * on a Card and hundreds of arbitrary Tailwind values. Every one was a page picking its own
 * spacing or color, which is how two settings cards end up 13px and 16px apart. Without a
 * blocking gate the migration batches drain the debt and the next page brings it back.
 *
 * THE RULES, each finding keyed `<file>:<rule>:<token>` under private/account/web/src:
 *   arbitrary          a Tailwind arbitrary value (`p-[13px]`, `text-[#ff0000]`, `h-[85vh]`) in
 *                      TS/TSX source or a CSS `@apply`. An arbitrary VARIANT (`data-[state=open]:`,
 *                      `has-[>svg]:`) is a selector, not a value, and is not a finding.
 *   color-literal      hex, rgb() or hsl() outside styles/** (the theme layer: app.css, the theme
 *                      specs, the generated theme CSS and the run markers; corrected
 *                      ASKED:2026-12-06T09:44Z). `hsl(var(--x))` reads a token and is allowed.
 *   palette            a raw Tailwind palette class (`bg-sky-500`, `text-violet-600`) instead of a
 *                      `--color-*` token class (the same correction names the run and timing
 *                      components that carry them).
 *   important          `!important` outside styles/**.
 *   id-selector        an `#id` selector in a stylesheet.
 *   primitive-selector a stylesheet outside styles/** and components/ui/** selecting a primitive's
 *                      `[data-slot]`. Primitive CLASS names are not tracked; that half of the
 *                      brief is not checked here, said out loud.
 *   card-margin        a margin class on a `<Card>` or `<SettingsCard>`: spacing between cards comes
 *                      from the parent's gap.
 *
 * SHRINK-ONLY BASELINE: .ci/config/account-style-tokens.json, seeded 2026-12-11 from the tree
 * the SU0 inventory measured. A finding not in it fails; an entry no finding matches fails as
 * stale until drained with `--write-baseline`, which refuses to ADD an id
 * (scripts/lib/shrink-only-baseline.ts). Ids carry the token text, never a line number, so a
 * moved line keeps its id and a rewritten one is looked at again.
 *
 * WHAT IT CANNOT SEE: a class assembled at runtime (`p-[${n}px]`) is matched only by its static
 * part, and a margin passed to a Card through a variable is invisible.
 *
 * Usage:
 *   npx tsx scripts/gates/check-account-style-tokens.ts [--selftest]
 *   npx tsx scripts/gates/check-account-style-tokens.ts --write-baseline [--first-seed]
 *   ACCOUNT_STYLE_TOKENS_BASELINE=<file>   read another baseline, honoured ONLY beside
 *                                          SUBMODULE_PRESENCE_ROOT for a file inside that mirror (the control
 *                                          harness's stale-entry seam); on a real run it is refused, because a
 *                                          swappable shrink-only baseline is no baseline (review finding fb3ff65b.1)
 *   SUBMODULE_PRESENCE_ROOT=<dir>          read private/account from a mirror (the shared seam)
 *
 * Wiring (package.json, scripts/ci-runner/manifest.ts, the ci-quality.yml step and the gate
 * contract) is box SU8e of the same plan.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { refuseFindings } from '../lib/findings-report.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { commitBaseline, sharedSelftestCases } from '../lib/shrink-only-baseline.js';
import { requireSubmodule, submodulePath } from '../lib/submodule-presence.js';
import { trackedGlob } from '../lib/tracked-glob.js';
import { stripComments } from './check-translation-key-usage.js';
import { foldedControl } from './lib/run-control.js';

export const RULES = [
  'arbitrary',
  'color-literal',
  'palette',
  'important',
  'id-selector',
  'primitive-selector',
  'card-margin',
] as const;
export type Rule = (typeof RULES)[number];

export interface Finding {
  file: string;
  line: number;
  rule: Rule;
  token: string;
}

/** The fix per rule, printed beside each finding. */
export const REMEDY: Record<Rule, string> = {
  arbitrary: 'use a Tailwind scale step (p-4, text-sm, max-h-96) or a token class',
  'color-literal': 'use a --color-* token class (bg-primary, text-muted-foreground)',
  palette: 'use a --color-* token class instead of a raw palette shade',
  important: 'raise specificity through the component, never !important',
  'id-selector': 'select by class or data attribute',
  'primitive-selector': 'style the primitive through its own variants in components/ui/',
  'card-margin': 'drop the margin and space the cards with the parent gap (Stack, gap-4)',
};

/** Variant prefixes (`md:`, `hover:`, `data-[state=open]:`) and an optional leading `-` or `!`. */
const PREFIX = String.raw`(?:(?:[a-z0-9-]+|[a-z-]*\[[^\]\s]*\]):)*!?-?`;
const ARBITRARY = new RegExp(
  String.raw`(?<![\w\-\[!:])${PREFIX}[a-z][a-z0-9-]*-\[[^\]\s'"\`]+\](?:/[\w.]+)?(?![\w\-:\]])`,
  'g'
);
const HUES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const PALETTE = new RegExp(
  String.raw`(?<![\w\-\[])${PREFIX}(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|divide|shadow|accent|caret|placeholder)-(?:${HUES})-\d{2,3}(?:/\d+)?(?![\w-])`,
  'g'
);
const COLOR_LITERAL =
  /(?<![\w&#[])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|(?<![\w[])(?:rgba?|hsla?)\((?!\s*var\()[^)]*\)/g;
const MARGIN = new RegExp(
  String.raw`(?<![\w\-\[])${PREFIX}m[trblxyse]?-(?:\d[\w.]*|px|auto|\[[^\]]*\])(?![\w-])`,
  'g'
);

const lineAt = (src: string, idx: number): number => src.slice(0, idx).split('\n').length;

/** In the theme layer (styles/**), where color literals and !important are the point. */
export const inThemeLayer = (rel: string): boolean => rel.startsWith('styles/');

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

/** The JSX opening tag starting at `start` (`<Card ...>`), read up to the `>` at brace depth 0. */
function openingTag(src: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote && src[i - 1] !== '\\') quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

/**
 * Whether a hex token in TS/TSX source sits where a color goes (review finding fb3ff65b.2). A short
 * hex is also a word or a number (`#add`, `#fed`, `#123`), so in script text the token counts only
 * at the start of a string literal (`'#c00'`, `fill="#fff"`, `'#fff 0%'`), after `(`, `,` or `:`
 * (a function argument or a declaration value), or after a length or a border style
 * (`'1px solid #c00'`, `'0 0 4px #000'`). An anchor (`href="#add"`, `to="#top"`) and prose
 * (`'Issue #123'`) are not colors. Measured 2026-12-11: all 75 baselined color literals keep their
 * ids. rgb()/hsl() are unambiguous and always count; stylesheets are not filtered.
 */
export function hexInColorContext(src: string, at: number, token: string): boolean {
  if (!token.startsWith('#')) return true;
  const before = src.slice(Math.max(0, at - 48), at);
  if (/\b(?:href|to)\s*=\s*\{?\s*["'`]$/.test(before)) return false;
  if (/["'`]$/.test(before) || /[(,:]\s*$/.test(before)) return true;
  return /(?:\d(?:px|r?em|%|vh|vw)?|\b(?:solid|dashed|dotted|double|groove|ridge|inset|outset))\s+$/.test(
    before
  );
}

/** Every finding in one TS/TSX source. Pure, so the selftest drives it with fixtures. */
export function scanScript(rel: string, raw: string): Finding[] {
  const src = stripComments(raw);
  const out: Finding[] = [];
  const push = (rule: Rule, idx: number, token: string) =>
    out.push({ file: rel, line: lineAt(src, idx), rule, token });
  for (const m of src.matchAll(ARBITRARY)) push('arbitrary', m.index ?? 0, m[0]);
  for (const m of src.matchAll(PALETTE)) push('palette', m.index ?? 0, m[0]);
  if (!inThemeLayer(rel)) {
    for (const m of src.matchAll(COLOR_LITERAL))
      if (hexInColorContext(src, m.index ?? 0, m[0])) push('color-literal', m.index ?? 0, m[0]);
    for (const m of src.matchAll(/!important\b/g)) push('important', m.index ?? 0, m[0]);
  }
  for (const m of src.matchAll(/<(Card|SettingsCard)(?=[\s/>])/g)) {
    const tag = openingTag(src, m.index ?? 0);
    for (const lit of tag.matchAll(/(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
      for (const mm of lit[2].matchAll(MARGIN)) {
        push('card-margin', m.index ?? 0, `<${m[1]} ${mm[0]}>`);
      }
    }
  }
  return out;
}

/** Every finding in one stylesheet. Pure. */
export function scanStylesheet(rel: string, raw: string): Finding[] {
  const css = stripCssComments(raw);
  const out: Finding[] = [];
  const push = (rule: Rule, idx: number, token: string) =>
    out.push({ file: rel, line: lineAt(css, idx), rule, token });
  const theme = inThemeLayer(rel);
  const primitiveOwner = theme || rel.startsWith('components/ui/');
  // Selector preludes: the text before each `{`, back to the previous `{`, `}` or `;`.
  for (const m of css.matchAll(/(^|[{};])([^{};]*)\{/g)) {
    const prelude = m[2];
    const at = (m.index ?? 0) + m[1].length;
    if (/^\s*@/.test(prelude)) continue;
    // Declarations end at `;` or `}`, so a prelude holds selectors only, never a `#fff` value.
    for (const id of prelude.matchAll(/#[A-Za-z_][\w-]*/g)) {
      push('id-selector', at + (id.index ?? 0), id[0]);
    }
    if (!primitiveOwner) {
      for (const s of prelude.matchAll(/\[data-slot(?:[~|^$*]?=[^\]]*)?\]/g)) {
        push('primitive-selector', at + (s.index ?? 0), s[0]);
      }
    }
  }
  if (!theme) {
    for (const m of css.matchAll(COLOR_LITERAL)) push('color-literal', m.index ?? 0, m[0]);
    for (const m of css.matchAll(/!important\b/g)) push('important', m.index ?? 0, m[0]);
  }
  for (const m of css.matchAll(/@apply\s+([^;]+);/g)) {
    for (const a of m[1].matchAll(ARBITRARY)) push('arbitrary', m.index ?? 0, a[0]);
    for (const a of m[1].matchAll(PALETTE)) push('palette', m.index ?? 0, a[0]);
  }
  return out;
}

/**
 * Stable ids: `<file>:<rule>:<token>`, with `#<n>` from the second occurrence of the same token
 * in the same file. No line number, so moving a line keeps its id.
 */
export function findingIds(findings: readonly Finding[]): Map<string, Finding> {
  const seen = new Map<string, number>();
  const out = new Map<string, Finding>();
  const sorted = [...findings].sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1
  );
  for (const f of sorted) {
    const base = `${f.file}:${f.rule}:${f.token}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.set(n === 1 ? base : `${base}#${n}`, f);
  }
  return out;
}

export interface Verdict {
  fresh: { id: string; finding: Finding }[];
  stale: string[];
  baselined: number;
}

export function compare(current: Map<string, Finding>, baseline: readonly string[]): Verdict {
  const known = new Set(baseline);
  const fresh = [...current]
    .filter(([id]) => !known.has(id))
    .map(([id, finding]) => ({ id, finding }));
  const stale = baseline.filter((id) => !current.has(id));
  return { fresh, stale, baselined: baseline.length - stale.length };
}

// ---------------------------------------------------------------- selftest

function controls(): ControlCase[] {
  const rules = (fs: Finding[]) => fs.map((f) => `${f.rule}=${f.token}`).join(' ');
  const tsx = (src: string, rel = 'pages/Probe.tsx') => rules(scanScript(rel, src));
  const css = (src: string, rel = 'components/x/probe.css') => rules(scanStylesheet(rel, src));
  const cases: [string, string, string][] = [
    [
      'CONTROL: p-[13px] is an arbitrary value',
      tsx('<div className="p-[13px]" />'),
      'arbitrary=p-[13px]',
    ],
    [
      'CONTROL: text-[#ff0000] is an arbitrary value (and not double-counted as a color literal)',
      tsx('<p className="text-[#ff0000]" />'),
      'arbitrary=text-[#ff0000]',
    ],
    [
      'CONTROL: a margin on a Card is refused',
      tsx('<Card className="mb-6">x</Card>'),
      'card-margin=<Card mb-6>',
    ],
    [
      'CONTROL: a responsive margin inside cn() on a SettingsCard is refused',
      tsx("<SettingsCard title={t('x')} className={cn('gap-4', 'md:mt-2')} onClick={() => go()}>"),
      'card-margin=<SettingsCard md:mt-2>',
    ],
    [
      'CONTROL: a variant-prefixed arbitrary value fires',
      tsx('<i className="md:h-[85vh]" />'),
      'arbitrary=md:h-[85vh]',
    ],
    [
      'CONTROL: a raw palette shade fires',
      tsx('<i className="bg-sky-500 text-violet-600/50" />'),
      'palette=bg-sky-500 palette=text-violet-600/50',
    ],
    [
      'CONTROL: a hex literal outside styles/ fires',
      tsx("const c = '#1a2b3c';"),
      'color-literal=#1a2b3c',
    ],
    [
      'CONTROL: rgb() outside styles/ fires',
      tsx("const c = 'rgb(0, 0, 0)';"),
      'color-literal=rgb(0, 0, 0)',
    ],
    [
      'CONTROL: !important in a feature stylesheet fires',
      css('.a { color: red !important; }'),
      'important=!important',
    ],
    ['CONTROL: an id selector fires', css('#main .x { gap: 0; }'), 'id-selector=#main'],
    [
      'CONTROL: a feature stylesheet selecting a primitive data-slot fires',
      css('.panel [data-slot="card"] { padding: 0; }'),
      'primitive-selector=[data-slot="card"]',
    ],
    [
      'CONTROL: an arbitrary value in @apply fires',
      css('.a { @apply p-[7px]; }'),
      'arbitrary=p-[7px]',
    ],
    [
      'SILENT: an arbitrary variant is a selector, not a value',
      tsx('<i className="data-[state=open]:bg-accent has-[>svg]:px-3" />'),
      '',
    ],
    [
      'SILENT: the Tailwind scale and token classes',
      tsx('<Card className="gap-4 p-6 bg-card text-muted-foreground">'),
      '',
    ],
    ['SILENT: padding on a Card is not a margin', tsx('<Card className="px-4 py-2">'), ''],
    ['SILENT: a margin on a non-Card element', tsx('<div className="mb-6" />'), ''],
    ['SILENT: hsl(var(--token)) reads a token', tsx("const c = 'hsl(var(--primary))';"), ''],
    [
      'SILENT: color literals and !important in the theme layer',
      css(':root { --x: #fff; } .a { color: red !important; }', 'styles/app.css'),
      '',
    ],
    [
      'SILENT: hex in a theme spec under styles/',
      tsx("export const T = { bg: '#0b0d12' };", 'styles/themes/spec.ts'),
      '',
    ],
    [
      'SILENT: a hex color inside a declaration is not an id selector',
      css('.a { color: #fff; }', 'styles/x.css'),
      '',
    ],
    [
      'SILENT: an HTML entity and an anchor are not colors',
      tsx('<a href="#settings">&#123;</a>'),
      '',
    ],
    [
      'CONTROL: a short hex alone in a string literal is a color',
      tsx("<div style={{ color: '#c00' }} />"),
      'color-literal=#c00',
    ],
    [
      'CONTROL: a short hex in a JSX attribute is a color',
      tsx('<path fill="#fff" />'),
      'color-literal=#fff',
    ],
    [
      'CONTROL: a hex after a border style is a color',
      tsx("const b = { border: '1px solid #c00' };"),
      'color-literal=#c00',
    ],
    [
      'CONTROL: a hex after a length and inside a gradient is a color',
      tsx("const s = '0 0 4px #000'; const g = 'linear-gradient(#fff, #000)';"),
      'color-literal=#000 color-literal=#fff color-literal=#000',
    ],
    [
      'CONTROL: a ternary of short hex literals is two colors',
      tsx("const c = ok ? '#090' : '#c00';"),
      'color-literal=#090 color-literal=#c00',
    ],
    [
      'SILENT: an anchor whose name is hex is not a color (fb3ff65b.2)',
      tsx('<a href="#add">x</a><Link to="#fed" />'),
      '',
    ],
    [
      'SILENT: a number or a word in prose is not a color (fb3ff65b.2)',
      tsx("const s = 'Issue #123, see #fed and #cafe';"),
      '',
    ],
    ['SILENT: a class in a comment is not used', tsx('// p-[13px] <Card className="mb-6">\n'), ''],
    [
      'SILENT: a data-slot selector inside components/ui/',
      css('[data-slot="card"] { gap: 0; }', 'components/ui/x.css'),
      '',
    ],
  ];
  const out: ControlCase[] = cases.map(([name, got, want]) => ({
    name,
    ok: got === want,
    detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
  }));
  const ids = findingIds([
    { file: 'a.tsx', line: 9, rule: 'arbitrary', token: 'p-[1px]' },
    { file: 'a.tsx', line: 2, rule: 'arbitrary', token: 'p-[1px]' },
  ]);
  out.push({
    name: 'CONTROL: a repeated token gets a #n id, keyed by order and never by line number',
    ok: [...ids.keys()].join() === 'a.tsx:arbitrary:p-[1px],a.tsx:arbitrary:p-[1px]#2',
    detail: JSON.stringify([...ids.keys()]),
  });
  const moved = findingIds([{ file: 'a.tsx', line: 40, rule: 'arbitrary', token: 'p-[1px]' }]);
  const v = compare(moved, ['a.tsx:arbitrary:p-[1px]', 'a.tsx:palette:bg-sky-500']);
  out.push(
    {
      name: 'SILENT: a moved line keeps its baselined id',
      ok: v.fresh.length === 0 && v.baselined === 1,
      detail: JSON.stringify(v),
    },
    {
      name: 'CONTROL: a baselined finding that is gone is reported stale',
      ok: v.stale.join() === 'a.tsx:palette:bg-sky-500',
      detail: JSON.stringify(v.stale),
    },
    {
      name: 'CONTROL: a finding outside the baseline is fresh',
      ok: compare(moved, []).fresh.length === 1,
      detail: '',
    },
    { name: 'CONTROL: nothing scanned is vacuous', ok: isVacuous(0, 0), detail: '' },
    {
      name: 'SILENT: the floors themselves are not vacuous',
      ok: !isVacuous(MIN_FILES, MIN_STYLESHEETS),
      detail: '',
    }
  );
  const where = (env: Record<string, string | undefined>) => {
    const r = resolveBaseline(env, '/repo');
    return 'file' in r ? r.file : `REFUSED ${r.refusal}`;
  };
  const baselineCases: [string, string, (got: string) => boolean][] = [
    [
      'SILENT: no swap reads the committed baseline',
      where({}),
      (g) => g === `/repo/${BASELINE_REL}`,
    ],
    [
      'SILENT: an empty swap reads the committed baseline',
      where({ [BASELINE_ENV]: '' }),
      (g) => g === `/repo/${BASELINE_REL}`,
    ],
    [
      'CONTROL: a swapped baseline on a real run is refused (fb3ff65b.1)',
      where({ [BASELINE_ENV]: '/tmp/padded.json' }),
      (g) => g.startsWith('REFUSED') && g.includes('cannot be swapped'),
    ],
    [
      'CONTROL: a swapped baseline outside the mirror is refused',
      where({ [BASELINE_ENV]: '/tmp/padded.json', SUBMODULE_PRESENCE_ROOT: '/tmp/mirror' }),
      (g) => g.startsWith('REFUSED') && g.includes('outside the SUBMODULE_PRESENCE_ROOT mirror'),
    ],
    [
      'CONTROL: a swap escaping the mirror through .. is refused',
      where({
        [BASELINE_ENV]: '/tmp/mirror/../padded.json',
        SUBMODULE_PRESENCE_ROOT: '/tmp/mirror',
      }),
      (g) => g.startsWith('REFUSED'),
    ],
    [
      'SILENT: a swap inside the mirror is honoured (the harness stale-entry seam)',
      where({ [BASELINE_ENV]: '/tmp/mirror/stale.json', SUBMODULE_PRESENCE_ROOT: '/tmp/mirror' }),
      (g) => g === '/tmp/mirror/stale.json',
    ],
  ];
  for (const [name, got, ok] of baselineCases) out.push({ name, ok: ok(got), detail: got });
  for (const c of sharedSelftestCases())
    out.push({ name: c.name, ok: c.ok, detail: c.detail ?? '' });
  return out;
}

// VACUITY FLOORS, measured 2026-12-11 (716 scripts, 7 stylesheets): far below today, far above zero.
const MIN_FILES = 300;
const MIN_STYLESHEETS = 3;

export const BASELINE_REL = '.ci/config/account-style-tokens.json';
export const BASELINE_ENV = 'ACCOUNT_STYLE_TOKENS_BASELINE';

/**
 * Where the shrink-only baseline is read (and drained) from. A real run reads the committed file and
 * nothing else: an empty or padded file swapped in through the environment would make the gate pass
 * on new findings, and `--write-baseline` would drain into it (review finding fb3ff65b.1). The swap
 * is honoured only for a control harness: SUBMODULE_PRESENCE_ROOT names a mirror and the file lies
 * inside it, so it can never stand in for the committed baseline over the real tree.
 */
export function resolveBaseline(
  env: Record<string, string | undefined>,
  repoRoot: string
): { file: string } | { refusal: string } {
  const committed = path.join(repoRoot, BASELINE_REL);
  const swap = env[BASELINE_ENV];
  if (swap === undefined || swap === '') return { file: committed };
  const mirror = env.SUBMODULE_PRESENCE_ROOT;
  if (mirror === undefined || mirror === '')
    return {
      refusal: `${BASELINE_ENV} is set on a real run. The shrink-only baseline is ${BASELINE_REL} and cannot be swapped: unset ${BASELINE_ENV}. It is honoured only beside SUBMODULE_PRESENCE_ROOT, for a file inside that mirror (the control harness's seam).`,
    };
  const file = path.resolve(swap);
  const rel = path.relative(path.resolve(mirror), file);
  if (rel === '' || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    return {
      refusal: `${BASELINE_ENV}=${swap} lies outside the SUBMODULE_PRESENCE_ROOT mirror ${mirror}. A swapped baseline is honoured only for a fixture inside the mirror; the real baseline is ${BASELINE_REL}.`,
    };
  return { file };
}

export function isVacuous(scripts: number, stylesheets: number): boolean {
  return scripts < MIN_FILES || stylesheets < MIN_STYLESHEETS;
}

function main(): void {
  requireControls('account-style-tokens controls', controls);
  if (
    foldedControl(() =>
      import('../__tests__/check-account-style-tokens.control.ts').then(
        () => import('./__tests__/check-account-style-tokens.test.ts')
      )
    )
  )
    return;

  // Before the scan and before --write-baseline: a refused swap neither judges nor drains.
  const resolved = resolveBaseline(process.env, REPO_ROOT);
  if ('refusal' in resolved) {
    console.error(`${RED}✗${NC} ${resolved.refusal}`);
    process.exit(1);
  }
  const baselineFile = resolved.file;

  const webSrc = submodulePath('private/account/web/src');
  if (!requireSubmodule('account portal style tokens', [path.join(webSrc, 'styles/app.css')]))
    process.exit(0);
  const files = trackedGlob('**/*.{ts,tsx,css}', {
    root: submodulePath('private/account'),
    fixture: process.env.SUBMODULE_PRESENCE_ROOT !== undefined,
    cwd: webSrc,
    absolute: true,
    ignore: ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx', '**/*.d.ts', 'test/**'],
  });
  let scripts = 0;
  let sheets = 0;
  const findings: Finding[] = [];
  for (const f of files) {
    const rel = path.relative(webSrc, f).split(path.sep).join('/');
    const text = readFileSync(f, 'utf8');
    if (rel.endsWith('.css')) {
      sheets++;
      findings.push(...scanStylesheet(rel, text));
    } else {
      scripts++;
      findings.push(...scanScript(rel, text));
    }
  }
  if (isVacuous(scripts, sheets)) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${scripts} script(s) and ${sheets} stylesheet(s) scanned; floors ${MIN_FILES} and ${MIN_STYLESHEETS}. The gate is not seeing the tree, so its green would mean nothing.`
    );
    process.exit(1);
  }
  const current = findingIds(findings);
  const baselineRel = path.relative(REPO_ROOT, baselineFile);

  if (process.argv.includes('--write-baseline')) {
    const ok = commitBaseline({
      path: baselineFile,
      label: baselineRel,
      noun: 'style-token finding',
      key: 'findings',
      note: [
        'Shrink-only baseline of scripts/gates/check-account-style-tokens.ts (PLAN-settings-ui-gates.md SU8a).',
        'Ids are <web/src file>:<rule>:<token>[#n]. The settings-ui migration batches drain it; it never grows.',
        'Drain with: npx tsx scripts/gates/check-account-style-tokens.ts --write-baseline',
      ],
      current: [...current.keys()].sort((a, b) => Number(a > b) - Number(a < b)),
      firstSeed: process.argv.includes('--first-seed'),
      read: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
      write: (p, body) => writeFileSync(p, body),
    });
    process.exit(ok ? 0 : 1);
  }

  if (!existsSync(baselineFile)) {
    console.error(`${RED}✗${NC} ${baselineRel} is missing; the shrink-only baseline must exist.`);
    process.exit(1);
  }
  const baseline = (JSON.parse(readFileSync(baselineFile, 'utf8')) as { findings?: string[] })
    .findings;
  if (!Array.isArray(baseline)) {
    console.error(`${RED}✗${NC} ${baselineRel}: expected { "findings": [ ... ] }.`);
    process.exit(1);
  }
  const v = compare(current, baseline);
  const byRule = RULES.map((r) => `${r} ${findings.filter((f) => f.rule === r).length}`).join(', ');
  const shape = `${scripts} script(s) and ${sheets} stylesheet(s) under private/account/web/src; ${current.size} finding(s) (${byRule}), ${v.baselined} baselined in ${baselineRel}.`;
  const items = [
    ...v.fresh.map(
      ({ finding: f }) => `web/src/${f.file}:${f.line}: [${f.rule}] ${f.token}: ${REMEDY[f.rule]}`
    ),
    ...v.stale.map(
      (id) =>
        `STALE baseline entry ${id}: the finding is gone; drain it with \`npx tsx scripts/gates/check-account-style-tokens.ts --write-baseline\``
    ),
  ];
  if (items.length > 0) {
    refuseFindings({
      header: `\n${RED}✗${NC} ${v.fresh.length} new style-token finding(s), ${v.stale.length} stale baseline entr(ies) in the account portal:\n`,
      items,
      limit: 80,
      remedy: [
        `\n${shape}`,
        'Tokens are the Tailwind scale plus the --color-* and --radius-* tokens (ruling R2, agent/programs/settings-ui/02-decisions.md). Fix the class. Do not add it to the baseline.',
      ],
    });
  }
  console.log(`${GREEN}✓${NC} ${shape}`);
}

if (isEntryPoint(import.meta.filename)) main();
