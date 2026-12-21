#!/usr/bin/env tsx
/**
 * No BUILT www page may point a solution video at the site itself.
 *
 * WHY THIS EXISTS. Solution videos are served from R2 (media.rediacc.com) and nowhere else.
 * They used to be copied into `packages/www/public/assets/videos/solutions/` first, and the
 * resolver preferred that copy whenever it existed, so a build run on a machine that held one
 * emitted `/assets/videos/solutions/...` URLs, and the copy itself rode into the build output.
 * Since 2026-12-21 the copy is gone (the growth pipeline publishes from its originals) and the
 * site-relative URL exists only under `astro dev`, answered by the dev-only Vite plugin
 * (packages/www/src/plugins/vite-growth-video.ts) and chosen only when
 * `import.meta.env.DEV === true` (packages/www/src/utils/solution-video.ts). A production page
 * naming that path would be a broken player: the deployed worker has no such file.
 *
 * So the subject is the OUTPUT, `packages/www/dist`: no `*.html` may contain
 * `/assets/videos/solutions/`, and no file may sit under `dist/assets/videos/solutions/` (a
 * stale public/ copy that Astro would ship). VACUITY: the dist must hold at least 13 pages
 * (one home per locale) and at least one of them must reference a solution video in its
 * CDN form (`videos/solutions/`), or the scan proved nothing about solution pages.
 *
 * Usage:
 *   npx tsx scripts/gates/check-dist-solution-videos.ts [--selftest]
 *
 * ---- gate ----
 * step: Solution videos point at the CDN
 * needs: node
 * selftest: true
 * lane: quality-www-build
 * slow: true
 * ---- end gate ----
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { globSync } from 'glob';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, summarizeControls } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { refuseFindings } from '../lib/findings-report.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
// THE SEAM, driven by distControls() below: SOLUTION_VIDEOS_DIST points the scan at a scratch
// dist so a planted reference never touches the real build output.
const DIST = process.env.SOLUTION_VIDEOS_DIST ?? path.join(ROOT, 'packages/www/dist');
// VACUITY FLOOR: every one of the 13 locales builds at least its own home page.
const MIN_PAGES = 13;
const LOCAL_PATH = '/assets/videos/solutions/';
const CDN_KEY = 'videos/solutions/';

/** The site-relative solution-video URLs in one page, deduplicated, first-seen order. */
export function localRefsIn(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/\/assets\/videos\/solutions\/[^\s"'&<>)\\]*/g)) found.add(m[0]);
  return [...found];
}

/** Does the page reference a solution video at all, in any form other than the local one? */
export function cdnRefIn(html: string): boolean {
  return html.split(LOCAL_PATH).join('').includes(CDN_KEY);
}

function controls(): ControlCase[] {
  const cases: [string, string, string, boolean][] = [
    // [name, html, expected local refs, expected cdn ref]
    [
      'CONTROL: a site-relative landscape URL in island props fires',
      '<astro-island props="{&quot;landscape&quot;:[0,&quot;/assets/videos/solutions/en/home.mp4&quot;]}">',
      '/assets/videos/solutions/en/home.mp4',
      false,
    ],
    [
      'CONTROL: a poster in a plain attribute fires',
      '<img src="/assets/videos/solutions/de/x.poster.jpg">',
      '/assets/videos/solutions/de/x.poster.jpg',
      false,
    ],
    [
      'SILENT: the CDN form is the correct one and counts toward the vacuity floor',
      '<video src="https://media.rediacc.com/videos/solutions/en/home.mp4">',
      '',
      true,
    ],
    ['SILENT: a page with no video has neither', '<p>Rediacc</p>', '', false],
    [
      'SILENT: a tutorial video path is not a solution video',
      '<video src="/assets/tutorials/video/en/a.mp4">',
      '',
      false,
    ],
  ];
  return cases.map(([name, html, want, wantCdn]) => {
    const got = localRefsIn(html).join(',');
    const cdn = cdnRefIn(html);
    return {
      name,
      ok: got === want && cdn === wantCdn,
      detail: `got ${JSON.stringify(got)} cdn=${cdn}, want ${JSON.stringify(want)} cdn=${wantCdn}`,
    };
  });
}

/**
 * The mutation run: the real gate, as a process, over a scratch dist. A planted local reference
 * must exit 1 naming it; a planted file under dist/assets/videos/solutions must exit 1; a clean
 * dist must exit 0; a dist with no CDN reference must exit 1 VACUOUS. Skipped in the child's own
 * run (SOLUTION_VIDEOS_DIST set), which would otherwise spawn itself forever.
 */
function distControls(): ControlCase[] {
  if (process.env.SOLUTION_VIDEOS_DIST !== undefined) return [];
  const good = '<video src="https://media.rediacc.com/videos/solutions/en/home.mp4">';
  const run = (html: string, opts: { pages?: number; shipFile?: boolean } = {}) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'solution-videos-dist-'));
    try {
      mkdirSync(path.join(dir, 'en'), { recursive: true });
      writeFileSync(path.join(dir, 'en', 'index.html'), html);
      for (let i = 1; i < (opts.pages ?? MIN_PAGES); i++)
        writeFileSync(path.join(dir, 'en', `filler-${i}.html`), '<p>Rediacc</p>');
      if (opts.shipFile) {
        mkdirSync(path.join(dir, 'assets/videos/solutions/en'), { recursive: true });
        writeFileSync(path.join(dir, 'assets/videos/solutions/en/home.mp4'), 'x');
      }
      return spawnSync('npx', ['tsx', import.meta.filename], {
        encoding: 'utf8',
        env: { ...process.env, SOLUTION_VIDEOS_DIST: dir },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const planted = '/assets/videos/solutions/en/zzz-control.mp4';
  const bad = run(`${good}<video src="${planted}">`);
  const shipped = run(good, { shipFile: true });
  const clean = run(good);
  const noCdn = run('<p>Rediacc</p>');
  const thin = run(good, { pages: MIN_PAGES - 1 });
  const out = (r: ReturnType<typeof run>) => `${r.stdout}${r.stderr}`;
  return [
    {
      name: 'CONTROL: the gate process exits 1 and names a local reference planted in a scratch dist',
      ok: bad.status === 1 && out(bad).includes(planted),
      detail: `status ${bad.status}`,
    },
    {
      name: 'CONTROL: a file shipped under dist/assets/videos/solutions exits 1 and is named',
      ok: shipped.status === 1 && out(shipped).includes('assets/videos/solutions/en/home.mp4'),
      detail: `status ${shipped.status}`,
    },
    {
      name: 'SILENT: the gate process exits 0 on a clean scratch dist',
      ok: clean.status === 0,
      detail: `status ${clean.status}`,
    },
    {
      name: 'CONTROL: a dist with no CDN solution-video reference exits 1 and says VACUOUS',
      ok: noCdn.status === 1 && out(noCdn).includes('VACUOUS'),
      detail: `status ${noCdn.status}`,
    },
    {
      name: 'CONTROL: a scratch dist one page under the floor exits 1 and says VACUOUS',
      ok: thin.status === 1 && out(thin).includes('VACUOUS'),
      detail: `status ${thin.status}`,
    },
  ];
}

function main(): void {
  const selftestOnly = process.argv.includes('--selftest');
  console.log('solution-video dist gate controls');
  const rc = summarizeControls([...controls(), ...distControls()]);
  if (rc !== 0) {
    console.error('controls failed; the gate cannot be trusted');
    process.exit(1);
  }
  if (selftestOnly) process.exit(0);

  if (!existsSync(DIST)) {
    console.error(
      `${RED}✗${NC} ${path.relative(ROOT, DIST)} does not exist. Build first: npm run build:www`
    );
    process.exit(1);
  }
  const pages = globSync('**/*.html', { cwd: DIST, absolute: true });
  if (pages.length < MIN_PAGES) {
    console.error(
      `${RED}✗${NC} VACUOUS: ${pages.length} html page(s) under ${path.relative(ROOT, DIST)}, floor ${MIN_PAGES}; the gate verified nothing.`
    );
    process.exit(1);
  }

  const findings: string[] = [];
  let withCdn = 0;
  for (const page of [...pages].sort((a, b) => a.localeCompare(b))) {
    const html = readFileSync(page, 'utf8');
    for (const ref of localRefsIn(html)) findings.push(`${path.relative(DIST, page)}: ${ref}`);
    if (cdnRefIn(html)) withCdn++;
  }
  for (const file of globSync('assets/videos/solutions/**/*', { cwd: DIST, nodir: true })) {
    findings.push(`${file}: shipped in the build (a stale public/ copy)`);
  }
  if (findings.length > 0) {
    refuseFindings({
      header: `\n${RED}✗${NC} ${findings.length} site-relative solution-video reference(s) in the build:\n`,
      items: findings,
      limit: 40,
      remedy: [
        '\nA production page must name the CDN (media.rediacc.com/videos/solutions/...). The',
        'site-relative path exists only under `astro dev` (packages/www/src/utils/solution-video.ts,',
        'growthServes). Delete any packages/www/public/assets/videos/solutions/ copy and rebuild.',
      ],
    });
  }
  if (withCdn === 0) {
    console.error(
      `${RED}✗${NC} VACUOUS: no built page references a solution video (${CDN_KEY}); the scan proved nothing about solution pages.`
    );
    process.exit(1);
  }
  console.log(
    `${GREEN}✓${NC} ${pages.length} built page(s), ${withCdn} with a solution video: every one points at the CDN.`
  );
}

if (isEntryPoint(import.meta.filename)) main();
