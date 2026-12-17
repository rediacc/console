#!/usr/bin/env tsx
/**
 * check:ci-blog-frontmatter: every English blog post carries the reader contract and the template's
 * load-bearing sections.
 *
 * WHY THIS EXISTS. Operator decision 2026-12-17: the blog read as an engineering diary, and readers
 * want what is in it for them. A post now states, before anything else, who it is for, the problem
 * that reader has and what changes for them, and it backs a number with a source in the repo. The
 * blog schema (packages/www/src/content.config.ts) declares the fields OPTIONAL, so a locale copy
 * that has not caught up still builds; this gate is what makes them REQUIRED, on English only.
 *
 * CHECKS, per packages/www/src/content/blog/en/*.{md,mdx}:
 *   missing:<field>    `audience`, `readerProblem` and `benefit` are non-empty strings.
 *   proof:<path>       every `proofSource` entry is an existing repo path, and none sits under
 *                      agent/ (plans and session logs are never a source for a published claim).
 *   no-tldr            a TL;DR: a `## TL;DR` heading or a `> **TL;DR` / `**TL;DR` lead line.
 *   no-limits          a `## Limits` (or `### Limits`) heading.
 *   WARN only          code fences above 25% of the body lines. A post is for a reader, not a
 *                      terminal transcript; this prints and never fails.
 * The front matter is parsed with the parser Astro's loader uses (loadParser in
 * check-docs-frontmatter.ts), so a YAML quirk reads here as it reads in the build.
 *
 * SHRINK-ONLY BASELINE: scripts/data/blog-frontmatter-baseline.json, seeded 2026-12-17 from the
 * tree, before the posts were rewritten to the template. A finding not in it fails; an entry no
 * finding matches fails as stale until drained with `--write-baseline`, which refuses to ADD an id
 * (scripts/lib/shrink-only-baseline.ts). Ids are `<path>:<check>`, never a line number.
 *
 * Usage:
 *   npx tsx scripts/gates/check-blog-frontmatter.ts                 (the gate)
 *   npx tsx scripts/gates/check-blog-frontmatter.ts --selftest      (controls)
 *   npx tsx scripts/gates/check-blog-frontmatter.ts --write-baseline [--first-seed]
 *
 * ---- gate ----
 * step: Blog posts carry the reader contract
 * needs: node
 * lane: quality-content
 * selftest: true
 * why: English posts must name their audience, the reader's problem and the benefit, cite proof
 *      that exists in the repo, and carry a TL;DR and a Limits section
 * ---- end gate ----
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';
import {
  commitBaselineOnDisk,
  compareIds,
  sharedSelftestCases,
} from '../lib/shrink-only-baseline.js';
import { loadParser } from './check-docs-frontmatter.js';

const BLOG_EN = 'packages/www/src/content/blog/en';
const BASELINE_REL = 'scripts/data/blog-frontmatter-baseline.json';
const GATE = 'scripts/gates/check-blog-frontmatter.ts';
const FLOOR = 5;
export const REQUIRED = ['audience', 'readerProblem', 'benefit'] as const;
const FENCE_WARN_RATIO = 0.25;
/** Byte order, never localeCompare: the written baseline must not depend on the host collation. */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

type Parse = (code: string) => { frontmatter: Record<string, unknown>; content?: string };

export interface PostReport {
  findings: string[];
  warnings: string[];
}

/** Body text after the closing front matter fence. */
function bodyOf(code: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(code);
  return m ? code.slice(m[0].length) : code;
}

export function fenceRatio(body: string): number {
  const lines = body.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return 0;
  let inFence = false;
  let fenced = 0;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) {
      inFence = !inFence;
      fenced += 1;
    } else if (inFence) fenced += 1;
  }
  return fenced / lines.length;
}

export function checkPost(
  code: string,
  parse: Parse,
  exists: (repoPath: string) => boolean
): PostReport {
  const findings: string[] = [];
  const warnings: string[] = [];
  let fm: Record<string, unknown>;
  try {
    fm = parse(code).frontmatter;
  } catch (e) {
    return { findings: [`unparseable: ${(e as Error).message.split('\n')[0]}`], warnings };
  }
  for (const f of REQUIRED) {
    const v = fm[f];
    if (typeof v !== 'string' || v.trim() === '') findings.push(`missing:${f}`);
  }
  const proof = fm.proofSource;
  if (proof !== undefined) {
    if (!Array.isArray(proof)) findings.push('proof:not-a-list');
    else
      for (const p of proof) {
        const rel = String(p).replace(/^\.?\//, '');
        if (rel.startsWith('agent/')) findings.push(`proof:${rel}:under-agent`);
        else if (!exists(rel)) findings.push(`proof:${rel}:missing`);
      }
  }
  const body = bodyOf(code);
  if (!/^(#{2,3}\s*TL;DR|>\s*\*\*TL;DR|\*\*TL;DR)/im.test(body)) findings.push('no-tldr');
  if (!/^#{2,3}\s+Limits\b/m.test(body)) findings.push('no-limits');
  const ratio = fenceRatio(body);
  if (ratio > FENCE_WARN_RATIO)
    warnings.push(`code fences are ${Math.round(ratio * 100)}% of the body (over 25%)`);
  return { findings, warnings };
}

function postsIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => /\.mdx?$/.test(n) && !n.startsWith('.'))
    .sort(byCode)
    .map((n) => path.join(dir, n));
}

// ---------------------------------------------------------------- selftest

function controls(parse: Parse): ControlCase[] {
  const fm = (extra: string) =>
    `---\ntitle: t\naudience: "platform teams"\nreaderProblem: "restores fail"\nbenefit: "a tested restore"\n${extra}---\n`;
  const good = `${fm('')}\n> **TL;DR.** Who, what, one number.\n\n## The problem\n\ntext\n\n## Limits\n\nnone hidden\n`;
  const yes = () => true;
  const run = (code: string, exists: (p: string) => boolean = yes) =>
    checkPost(code, parse, exists).findings.join(' ');
  const cases: [string, string, string][] = [
    ['SILENT: a complete post passes', run(good), ''],
    [
      'CONTROL: a missing readerProblem fails',
      run(good.replace('readerProblem: "restores fail"\n', '')),
      'missing:readerProblem',
    ],
    [
      'CONTROL: an empty benefit fails',
      run(good.replace('"a tested restore"', '""')),
      'missing:benefit',
    ],
    ['CONTROL: no TL;DR fails', run(good.replace('> **TL;DR.**', 'Intro.')), 'no-tldr'],
    ['SILENT: a TL;DR heading counts', run(good.replace('> **TL;DR.**', '## TL;DR\n\n')), ''],
    ['CONTROL: no Limits heading fails', run(good.replace('## Limits', '## Caveats')), 'no-limits'],
    [
      'CONTROL: a proofSource path that does not exist fails',
      run(good.replace('title: t\n', 'title: t\nproofSource:\n  - tests/gone.json\n'), () => false),
      'proof:tests/gone.json:missing',
    ],
    [
      'CONTROL: a proofSource under agent/ fails even when it exists',
      run(good.replace('title: t\n', 'title: t\nproofSource:\n  - agent/plans/PLAN-x.md\n')),
      'proof:agent/plans/PLAN-x.md:under-agent',
    ],
  ];
  const out: ControlCase[] = cases.map(([name, got, want]) => ({
    name,
    ok: got === want,
    detail: `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`,
  }));
  const fenced = `${good}\n\`\`\`bash\na\nb\nc\nd\ne\nf\n\`\`\`\n`;
  const r = checkPost(fenced, parse, yes);
  out.push({
    name: 'CONTROL: heavy code fences warn and never fail',
    ok: r.findings.length === 0 && r.warnings.length === 1,
    detail: JSON.stringify(r),
  });
  for (const c of sharedSelftestCases())
    out.push({ name: c.name, ok: c.ok, detail: c.detail ?? '' });
  return out;
}

// ---------------------------------------------------------------- main

async function main(): Promise<void> {
  const parse = (await loadParser()) as Parse;
  if (process.argv.includes('--selftest')) {
    requireControls('blog front matter controls', () => controls(parse));
    return;
  }
  const posts = postsIn(path.join(REPO_ROOT, BLOG_EN));
  if (posts.length < FLOOR) {
    console.error(
      `${RED}✗${NC} ${BLOG_EN}: ${posts.length} post(s), floor ${FLOOR}; the walk collapsed`
    );
    process.exitCode = 1;
    return;
  }
  const current = new Map<string, string>();
  for (const abs of posts) {
    const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/');
    const r = checkPost(readFileSync(abs, 'utf8'), parse, (p) =>
      existsSync(path.join(REPO_ROOT, p))
    );
    for (const f of r.findings) current.set(`${rel}:${f}`, f);
    for (const w of r.warnings) console.log(`${YELLOW}warn${NC} ${rel}: ${w}`);
  }
  const ids = [...current.keys()].sort(byCode);
  const baselinePath = path.join(REPO_ROOT, BASELINE_REL);
  if (process.argv.includes('--write-baseline')) {
    const ok = commitBaselineOnDisk({
      path: baselinePath,
      label: BASELINE_REL,
      noun: 'blog front matter finding',
      key: 'findings',
      note: [
        'Shrink-only: English blog posts missing the reader contract or a template section, seeded 2026-12-17.',
        `Read by ${GATE}. Drain with --write-baseline after fixing a post; it refuses to add.`,
      ],
      current: ids,
    });
    process.exitCode = ok ? 0 : 1;
    return;
  }
  const baseline: string[] = existsSync(baselinePath)
    ? (JSON.parse(readFileSync(baselinePath, 'utf8')).findings ?? [])
    : [];
  const v = compareIds(current, baseline);
  const summary = `${posts.length} English post(s), ${v.baselined} baselined finding(s)`;
  if (v.fresh.length === 0 && v.stale.length === 0) {
    console.log(`${GREEN}✓${NC} blog posts carry the reader contract (${summary})`);
    return;
  }
  console.error(`\n${RED}✗${NC} ${v.fresh.length} new finding(s), ${v.stale.length} stale:\n`);
  for (const { id } of v.fresh) console.error(`  NEW   ${id}`);
  for (const id of v.stale)
    console.error(`  STALE ${id}: fixed; drain with \`npx tsx ${GATE} --write-baseline\``);
  console.error(
    `\n${summary}\nThe template and the rules are in .claude/agents/www-blog.md. Do not add a finding to the baseline.`
  );
  process.exitCode = 1;
}

if (isEntryPoint(import.meta.filename)) void main();
