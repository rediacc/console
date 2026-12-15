#!/usr/bin/env tsx
/**
 * Every product picture takes its drawing decisions from the visual kit (private/account/ui/src/visual-kit/), never
 * from a number or a colour picked in place (/tmp/cyber-visual/PLAN-approved.md step 2, "one visual system").
 *
 * WHY THIS EXISTS. Three blind review rounds of the showcase rows left consistency stuck at 6 of 10: colour meaning
 * drifted between hand-drawn diagrams (red for good states, blue and grey with six to eight meanings) and tiny marks
 * cost mobile. A colour key written into the drawing helpers was not enough, because each drawing could still bend
 * it. The kit holds the roles, strokes, radii and text sizes; this gate keeps new drawing code from choosing its own.
 *
 * SCOPE, the files that draw product pictures (SCOPE below): the portal run families, the website's live and visual
 * components, the solution-page components, the static diagram build, and the planned scene build and scene files.
 * Excluded: the kit itself (it is where the decisions live), tests, `*.generated.*` and `.d.ts` files.
 *
 * THE RULES, each finding keyed `<repo file>:<rule>:<token>[#n]`:
 *   colour        a hex colour, or an rgb/rgba/hsl/hsla/hwb/lab/lch/oklab/oklch literal. `rgb(var(--x))` and
 *                 `oklch(from var(--x) ...)` read a token and are not findings.
 *   named-colour  a named colour (`red`, `white`, `slategray`) as a fill, stroke or stop colour.
 *                 `none`, `currentColor`, `transparent` and `inherit` are not colours.
 *   stroke-width  a raw number as strokeWidth / stroke-width.
 *   radius        a raw number as rx, ry, radius, cornerRadius, borderRadius or border-radius (a percentage is a
 *                 shape, not a token, and is not a finding).
 *   font-size     a raw number as fontSize / font-size.
 * A CSS var() reference, a kit import (`STROKE.object`, `role('live')`) or any other expression is fine: only a
 * literal is a finding.
 *
 * SCENES. Every Scene a file under packages/www/src/scenes/ exports (one, or an array of them) runs through the
 * kit's validate(), and any issue fails. Scenes have no baseline: they are new and start clean.
 *
 * SHRINK-ONLY BASELINE: .ci/config/visual-kit.json, seeded 2026-12-14 from today's tree. A finding not in it fails;
 * an entry no finding matches fails as stale until drained with `--write-baseline`, which refuses to ADD an id
 * (scripts/lib/shrink-only-baseline.ts). Ids carry the token text, never a line number, so an edit elsewhere in the
 * file keeps every id, and a rewritten line is looked at again.
 *
 * WHAT IT CANNOT SEE: a value computed at run time (`strokeWidth={w}` with `const w = 1.5` elsewhere), a colour
 * assembled from parts, a Tailwind arbitrary value (`text-[13px]`, the style-tokens gate's subject in the portal),
 * and a shorthand (`font: 600 12px/1 ...`).
 *
 * Usage:
 *   npx tsx scripts/gates/check-visual-kit.ts [--selftest] [--list]
 *   npx tsx scripts/gates/check-visual-kit.ts --write-baseline [--first-seed]
 *
 * ---- gate ----
 * step: Product pictures draw from the visual kit
 * needs: node, submodules
 * lane: quality-account
 * selftest: true
 * why: colour meaning and mark sizes drifted between hand-drawn product pictures until three blind reviews
 *      held consistency at 6 of 10; the kit's roles and sizes only hold if nothing outside it picks its own
 * ---- end gate ----
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import { commitBaseline, sharedSelftestCases } from '../lib/shrink-only-baseline.js';
import { requireSubmodule } from '../lib/submodule-presence.js';
import { hexInColorContext } from './check-account-style-tokens.js';
import { stripComments } from './check-translation-key-usage.js';
import { foldedControl } from './lib/run-control.js';

export const RULES = ['colour', 'named-colour', 'stroke-width', 'radius', 'font-size'] as const;
export type Rule = (typeof RULES)[number];

export interface Finding {
  file: string;
  line: number;
  rule: Rule;
  token: string;
}

/** The fix per rule, printed beside each finding. */
export const REMEDY: Record<Rule, string> = {
  colour: "paint by role: role('live') / roleTint() from the kit, or a var(--vk-*) token",
  'named-colour': "paint by role: role('danger') from the kit, or a var(--vk-*) token",
  'stroke-width': 'use STROKE.object / STROKE.mark / STROKE.hair from the kit',
  radius: 'use RADIUS.cell / chip / card / container from the kit',
  'font-size': 'use the kit text size (TEXT) or a var() token',
};

/** Repo-relative roots that draw product pictures; a file path is one exact file. */
export const SCOPE = [
  'private/account/ui/src/run-animations',
  'packages/www/src/components/live',
  'packages/www/src/components/visual',
  'packages/www/src/components/solution-pages',
  'packages/www/scripts/build-scenes.ts',
  'packages/www/src/scenes',
] as const;
export const SCENES_DIR = 'packages/www/src/scenes';
const KIT_DIR = 'private/account/ui/src/visual-kit';

const SCANNED = /\.(?:ts|tsx|mts|mjs|js|css|astro)$/;
const EXCLUDED =
  /(?:^|\/)__tests__\/|\.(?:test|spec)\.[a-z]+$|\.generated\.|\.d\.ts$|(?:^|\/)node_modules\//;

/** Whether a repo-relative path is a file this gate judges. */
export function inScope(rel: string): boolean {
  if (!SCANNED.test(rel) || EXCLUDED.test(rel) || rel.startsWith(`${KIT_DIR}/`)) return false;
  return SCOPE.some((s) => rel === s || rel.startsWith(`${s}/`));
}

// ---------------------------------------------------------------- scanning

const NUM = String.raw`-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em)?(?![\w.%])`;
const HEX = /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const COLOUR_FN =
  /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*(?:[\d.]|none\b|\$\{)[^)]*\)/g;
// The 148 CSS named colours, longest first so `darkred` is never read as `red`.
const NAMED = [
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown',
  'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan',
  'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid',
  'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet',
  'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro',
  'ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki',
  'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow',
  'lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray',
  'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine',
  'mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen',
  'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace',
  'olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred',
  'papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue',
  'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey',
  'snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow',
  'yellowgreen',
]
  .join(' ')
  .split(' ')
  .sort((a, b) => b.length - a.length)
  .join('|');
const PAINT = String.raw`fill|stroke|stopColor|stop-color|floodColor|flood-color`;
// In script text a named colour counts only as a quoted value (`fill="red"`, `stroke: 'white'`), so a variable
// named `white` is not a colour; a stylesheet value needs no quote.
const NAMED_SCRIPT = new RegExp(
  String.raw`(?<![\w-])(${PAINT})["'\`]?\s*[=:]\s*\{?\s*(["'\`])(${NAMED})\2`,
  'gi'
);
const NAMED_CSS = new RegExp(String.raw`(?<![\w-])(${PAINT})\s*:\s*(${NAMED})(?![\w-(])`, 'gi');
/** The size props: a literal number as their value is a finding. A CSS custom property (`--x-radius`) is not one. */
const SIZE_PROPS: [Rule, string][] = [
  ['stroke-width', 'strokeWidth|stroke-width'],
  ['radius', 'rx|ry|radius|cornerRadius|borderRadius|border-radius'],
  ['font-size', 'fontSize|font-size'],
];
const SIZE = SIZE_PROPS.map(
  ([rule, props]) =>
    [
      rule,
      new RegExp(String.raw`(?<![\w$.-])(${props})["'\`]?\s*[=:]\s*\{?\s*["'\`]?\s*(${NUM})`, 'g'),
    ] as const
);

const lineAt = (src: string, idx: number): number => src.slice(0, idx).split('\n').length;

/** A hex token is a colour where a colour goes: the style-tokens gate's context rule, plus a Tailwind `-[#fff]`. */
function hexIsColour(src: string, at: number, token: string): boolean {
  return src.slice(Math.max(0, at - 2), at) === '-[' || hexInColorContext(src, at, token);
}

/** Every finding in one source file. Pure, so the controls and the test drive it with fixtures. */
export function scanSource(rel: string, raw: string): Finding[] {
  const css = rel.endsWith('.css');
  const src = css
    ? raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    : stripComments(raw);
  const out: Finding[] = [];
  const push = (rule: Rule, idx: number, token: string) =>
    out.push({ file: rel, line: lineAt(src, idx), rule, token: token.replace(/\s+/g, ' ') });
  for (const m of src.matchAll(HEX)) {
    const at = m.index ?? 0;
    if (css || hexIsColour(src, at, m[0])) push('colour', at, m[0]);
  }
  for (const m of src.matchAll(COLOUR_FN)) push('colour', m.index ?? 0, m[0]);
  for (const m of src.matchAll(css ? NAMED_CSS : NAMED_SCRIPT)) {
    const name = css ? m[2] : m[3];
    push('named-colour', m.index ?? 0, `${m[1]}=${name.toLowerCase()}`);
  }
  for (const [rule, re] of SIZE) {
    for (const m of src.matchAll(re)) {
      if (/^-?0*\.?0*(?:px|rem|em)?$/.test(m[2])) continue; // zero is the absence of a decision
      push(rule, m.index ?? 0, `${m[1]}=${m[2]}`);
    }
  }
  return out;
}

/**
 * Stable ids: `<file>:<rule>:<token>`, with `#<n>` from the second occurrence of the same token in the same file.
 * No line number, so moving a line keeps its id.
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

/** Every file under `root` the gate judges, repo-relative and sorted. */
export function scopeFiles(root: string): string[] {
  const out: string[] = [];
  for (const s of SCOPE) {
    const abs = path.join(root, s);
    if (!existsSync(abs)) continue;
    const rels = statSync(abs).isDirectory()
      ? (readdirSync(abs, { recursive: true }) as string[]).map((r) =>
          path.posix.join(s, r.split(path.sep).join('/'))
        )
      : [s];
    for (const rel of rels)
      if (inScope(rel) && statSync(path.join(root, rel)).isFile()) out.push(rel);
  }
  return [...new Set(out)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// ---------------------------------------------------------------- scenes

interface SceneIssue {
  rule: string;
  at: string;
  message: string;
}
type Validate = (scene: unknown, options?: { level?: 1 | 2 }) => SceneIssue[];

/** Shaped like a kit Scene: an id, a size, and the five lists. */
function isScene(v: unknown): v is { id: string } {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.w === 'number' &&
    typeof s.h === 'number' &&
    ['nodes', 'edges', 'labels', 'legend', 'timeline'].every((k) => Array.isArray(s[k]))
  );
}

/** Every validate() issue of every Scene the scene files under `root` export, one line each; and the scene count. */
export async function checkScenes(
  root: string,
  kitDir: string
): Promise<{ scenes: number; files: number; problems: string[] }> {
  const files = scopeFiles(root).filter(
    (f) => f.startsWith(`${SCENES_DIR}/`) && /\.(?:ts|tsx|mts)$/.test(f)
  );
  const problems: string[] = [];
  if (files.length === 0) return { scenes: 0, files: 0, problems };
  const kit = (await import(pathToFileURL(path.join(kitDir, 'validate.ts')).href)) as {
    validate: Validate;
  };
  let scenes = 0;
  for (const rel of files) {
    let mod: Record<string, unknown>;
    try {
      mod = (await import(pathToFileURL(path.join(root, rel)).href)) as Record<string, unknown>;
    } catch (e) {
      problems.push(`${rel}: does not load: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    for (const [name, value] of Object.entries(mod)) {
      for (const candidate of Array.isArray(value) ? value : [value]) {
        if (!isScene(candidate)) {
          // A scene-shaped export (an id and a nodes array) that fails the shape check is a malformed scene, not an unrelated export.
          const c = candidate as Record<string, unknown> | null;
          if (c && typeof c === 'object' && typeof c.id === 'string' && Array.isArray(c.nodes))
            problems.push(
              `${rel}: export ${name}, scene "${c.id}": malformed Scene (w and h must be numbers, and nodes, edges, labels, legend, timeline arrays), so validate() did not run`
            );
          continue;
        }
        const scene = candidate;
        scenes++;
        for (const i of kit.validate(scene, { level: 2 }))
          problems.push(
            `${rel}: export ${name}, scene "${scene.id}": [${i.rule}] ${i.at}: ${i.message}`
          );
      }
    }
  }
  return { scenes, files: files.length, problems };
}

// ---------------------------------------------------------------- the run

export const BASELINE_REL = '.ci/config/visual-kit.json';
const GATE = 'scripts/gates/check-visual-kit.ts';
// VACUITY FLOOR, measured 2026-12-14 (139 files in scope): far below today, far above zero.
export const MIN_FILES = 70;

export interface RunOptions {
  root: string;
  baselineFile: string;
  kitDir: string;
  write?: boolean;
  firstSeed?: boolean;
  list?: boolean;
  minFiles?: number;
  log?: (line: string) => void;
  err?: (line: string) => void;
}

/** Counts per file, most first, for the summary. */
function perFile(findings: readonly Finding[]): string[] {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(f.file, (counts.get(f.file) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([f, n]) => `  ${String(n).padStart(5)}  ${f}`);
}

/** The whole gate over `root`, returning its exit code; main() runs it over the repository. */
export async function runGate(o: RunOptions): Promise<number> {
  const log = o.log ?? console.log;
  const err = o.err ?? console.error;
  const files = scopeFiles(o.root);
  const minFiles = o.minFiles ?? MIN_FILES;
  if (files.length < minFiles) {
    err(
      `${RED}✗${NC} VACUOUS: ${files.length} file(s) in scope, floor ${minFiles}. The gate is not seeing the tree, so its green would mean nothing.`
    );
    return 1;
  }
  const findings = files.flatMap((f) => scanSource(f, readFileSync(path.join(o.root, f), 'utf8')));
  const current = findingIds(findings);
  const baselineRel = path.relative(o.root, o.baselineFile) || o.baselineFile;

  if (o.write) {
    const ok = commitBaseline({
      path: o.baselineFile,
      label: baselineRel,
      noun: 'visual-kit finding',
      key: 'findings',
      note: [
        `Shrink-only baseline of ${GATE} (one visual system, step 2).`,
        'Ids are <repo file>:<rule>:<token>[#n]. The migration to the kit drains it; it never grows.',
        `Drain with: npx tsx ${GATE} --write-baseline`,
      ],
      current: [...current.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      firstSeed: o.firstSeed ?? false,
      read: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
      write: (p, body) => writeFileSync(p, body),
      log,
      err,
    });
    return ok ? 0 : 1;
  }

  if (!existsSync(o.baselineFile)) {
    err(`${RED}✗${NC} ${baselineRel} is missing; the shrink-only baseline must exist.`);
    return 1;
  }
  const baseline = (JSON.parse(readFileSync(o.baselineFile, 'utf8')) as { findings?: unknown })
    .findings;
  if (!Array.isArray(baseline) || !baseline.every((x) => typeof x === 'string')) {
    err(`${RED}✗${NC} ${baselineRel}: expected { "findings": [ "<id>", ... ] }.`);
    return 1;
  }
  const v = compare(current, baseline);
  const scenes = await checkScenes(o.root, o.kitDir);

  const byRule = RULES.map((r) => `${r} ${findings.filter((f) => f.rule === r).length}`).join(', ');
  const summary = `${files.length} file(s) in scope; ${current.size} finding(s) (${byRule}), ${v.baselined} baselined in ${baselineRel}; ${scenes.scenes} scene(s) in ${scenes.files} scene file(s) validated.`;
  if (o.list || v.fresh.length > 0 || v.stale.length > 0) {
    log('Findings per file:');
    for (const l of perFile(findings)) log(l);
  }

  const failed = v.fresh.length > 0 || v.stale.length > 0 || scenes.problems.length > 0;
  if (!failed) {
    log(`${GREEN}✓${NC} ${summary}`);
    return 0;
  }
  err(
    `\n${RED}✗${NC} ${v.fresh.length} new finding(s), ${v.stale.length} stale baseline entr(ies), ${scenes.problems.length} scene issue(s):\n`
  );
  for (const { finding: f } of v.fresh)
    err(`  ${f.file}:${f.line}: [${f.rule}] ${f.token}: ${REMEDY[f.rule]}`);
  for (const id of v.stale)
    err(
      `  STALE baseline entry ${id}: the finding is gone; drain it with \`npx tsx ${GATE} --write-baseline\``
    );
  for (const p of scenes.problems) err(`  SCENE ${p}`);
  err(`\n${summary}`);
  err(
    'Drawing decisions live in the visual kit (private/account/ui/src/visual-kit/: roles, STROKE, RADIUS, text). Use them. Do not add a finding to the baseline.'
  );
  return 1;
}

// ---------------------------------------------------------------- selftest

// Selftest fixture paths are built from these prefixes: they name files that do not exist on purpose, and a literal
// `packages/...` or `private/...` string would read as a dead path to the path-existence gate.
const WWW = ['packages', 'www'].join('/');
const UI = ['private', 'account', 'ui'].join('/');

function controls(): ControlCase[] {
  const rules = (fs: Finding[]) => fs.map((f) => `${f.rule}=${f.token}`).join(' ');
  const scan = (src: string, rel = `${WWW}/src/components/live/Probe.tsx`) =>
    rules(scanSource(rel, src));
  const css = (src: string) => scan(src, `${WWW}/src/components/live/probe.css`);
  const cases: [string, string, string][] = [
    ['CONTROL: a hex fill fires', scan('<rect fill="#0f8" />'), 'colour=#0f8'],
    [
      'CONTROL: an oklch literal fires',
      scan("const c = 'oklch(0.48 0.1 125)';"),
      'colour=oklch(0.48 0.1 125)',
    ],
    [
      'CONTROL: an rgba() in a stylesheet fires',
      css('.a { color: rgba(0,0,0,.5); }'),
      'colour=rgba(0,0,0,.5)',
    ],
    ['CONTROL: a named stroke fires', scan('<path stroke="White" />'), 'named-colour=stroke=white'],
    ['CONTROL: a named fill in CSS fires', css('.a { fill: red; }'), 'named-colour=fill=red'],
    [
      'CONTROL: a raw strokeWidth fires',
      scan('<path strokeWidth={1.5} />'),
      'stroke-width=strokeWidth=1.5',
    ],
    [
      'CONTROL: a raw stroke-width in a template fires',
      scan('const s = `<line stroke-width="2"/>`;', `${WWW}/scripts/legacy-build.mjs`),
      'stroke-width=stroke-width=2',
    ],
    [
      'CONTROL: a quoted object key fires (the diagram build passes attributes as objects)',
      scan(
        "rect(0, 0, 8, 8, { 'stroke-width': 2.5, rx: 6, 'fill': 'white' });",
        `${WWW}/scripts/legacy-build.mjs`
      ),
      'named-colour=fill=white stroke-width=stroke-width=2.5 radius=rx=6',
    ],
    ['CONTROL: a raw rx fires', scan('<rect rx="6" />'), 'radius=rx=6'],
    [
      'CONTROL: a border-radius fires',
      css('.a { border-radius: 8px; }'),
      'radius=border-radius=8px',
    ],
    ['CONTROL: a raw fontSize fires', scan('const t = { fontSize: 11 };'), 'font-size=fontSize=11'],
    [
      'CONTROL: a font-size in CSS fires',
      css('.a { font-size: 0.75rem; }'),
      'font-size=font-size=0.75rem',
    ],
    [
      'SILENT: var() is a token',
      css('.a { fill: var(--vk-live); stroke-width: var(--vk-stroke); }'),
      '',
    ],
    ['SILENT: rgb(var(--x)) reads a token', scan("const c = 'rgb(var(--x) / 0.5)';"), ''],
    [
      'SILENT: kit constants are tokens',
      scan("<rect rx={RADIUS.card} strokeWidth={STROKE.object} fill={role('live')} />"),
      '',
    ],
    [
      'SILENT: none, currentColor and transparent are not colours',
      scan('<path fill="none" stroke="currentColor" />'),
      '',
    ],
    ['SILENT: a variable named like a colour is not one', scan('const p = { fill: white };'), ''],
    ['SILENT: zero is not a decision', scan('<rect rx="0" strokeWidth={0} />'), ''],
    ['SILENT: a percentage radius is a shape', css('.dot { border-radius: 50%; }'), ''],
    ['SILENT: a custom property definition is not a use', css(':root { --card-radius: 8px; }'), ''],
    ['SILENT: an anchor is not a colour', scan('<a href="#add">x</a>'), ''],
    ['SILENT: a comment is not code', scan('// fill="#fff" strokeWidth={2}\n'), ''],
  ];
  const out: ControlCase[] = cases.map(([name, got, want]) => ({
    name,
    ok: got === want,
    detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
  }));
  const scope: [string, boolean][] = [
    [`${UI}/src/run-animations/families/x.tsx`, true],
    [`${WWW}/scripts/build-scenes.ts`, true],
    [`${WWW}/scripts/legacy-build.mjs`, false],
    [`${WWW}/src/scenes/fork.ts`, true],
    [`${UI}/src/visual-kit/tokens.ts`, false],
    [`${WWW}/src/components/live/__tests__/x.test.tsx`, false],
    [`${WWW}/src/components/live/x.generated.css`, false],
    [`${WWW}/src/components/home/Hero.astro`, false],
  ];
  for (const [rel, want] of scope)
    out.push({
      name: `${want ? 'CONTROL' : 'SILENT'}: scope of ${rel}`,
      ok: inScope(rel) === want,
      detail: '',
    });
  const ids = findingIds([
    { file: 'a.tsx', line: 9, rule: 'radius', token: 'rx=4' },
    { file: 'a.tsx', line: 2, rule: 'radius', token: 'rx=4' },
  ]);
  out.push({
    name: 'CONTROL: a repeated token gets a #n id, keyed by order and never by line number',
    ok: [...ids.keys()].join() === 'a.tsx:radius:rx=4,a.tsx:radius:rx=4#2',
    detail: JSON.stringify([...ids.keys()]),
  });
  for (const c of sharedSelftestCases())
    out.push({ name: c.name, ok: c.ok, detail: c.detail ?? '' });
  return out;
}

async function main(): Promise<void> {
  requireControls('visual-kit controls', controls);
  if (foldedControl(() => import('./__tests__/check-visual-kit.test.ts'))) return;

  const kitDir = path.join(REPO_ROOT, KIT_DIR);
  if (
    !requireSubmodule('product pictures draw from the visual kit', [
      path.join(kitDir, 'validate.ts'),
      path.join(REPO_ROOT, `${UI}/src/run-animations`),
    ])
  )
    process.exit(0);
  process.exitCode = await runGate({
    root: REPO_ROOT,
    baselineFile: path.join(REPO_ROOT, BASELINE_REL),
    kitDir,
    write: process.argv.includes('--write-baseline'),
    firstSeed: process.argv.includes('--first-seed'),
    list: process.argv.includes('--list'),
  });
}

if (isEntryPoint(import.meta.filename)) void main();
