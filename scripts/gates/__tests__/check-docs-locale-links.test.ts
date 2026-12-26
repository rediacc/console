/**
 * scripts/gates/check-docs-locale-links.ts end to end over a fixture tree: the gate's real run (runGate) with its real
 * walker, index and planted-defect control, against files written into a temporary root.
 *
 *   npx tsx scripts/gates/__tests__/check-docs-locale-links.test.ts
 *
 * Folded into the gate's `--selftest`. Run with tsx, not vitest: the repository root's vitest.config.mjs refuses every
 * root run by design.
 *
 *   clean       a fixture of all site locales whose links all name their own locale: rc 0
 *   planted     a link to the English page in a Korean page: rc 1, the file, the line, the rule and the fix named
 *   every       a wrong-locale link planted into each site locale in turn: rc 1 every time, so no locale is skipped
 *   fallback    a link to the English page of a slug the file's locale lacks: rc 0; the same link to a German page: rc 1
 *   dead        an own-locale link to a slug the locale lacks: rc 1
 *   structure   a directory that is not a site locale, a site locale without a directory, a stray file: rc 1 each
 *   floors      a tree below the real floors, and a tree with no link to plant into: rc 1, the walk named
 *   blinded     an index that cannot see the planted link: the control reports it
 *   cli         the real script with --root reads the fixture and applies the real floors
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, SITE_LOCALES } from '@rediacc/locales';
import {
  CONTENT_REL,
  type Floors,
  loadIndex,
  PAGES_REL,
  plantControl,
  runGate,
  scanTree,
} from '../check-docs-locale-links.ts';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TINY: Floors = { docsFiles: 1, blogFiles: 1, links: 1, routes: 1 };

let failures = 0;
let passed = 0;
function check(label: string, ok: boolean, detail: string): void {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (ok) passed++;
  else {
    failures++;
    console.log(
      detail
        .split('\n')
        .slice(-15)
        .map((l) => `        ${l}`)
        .join('\n')
    );
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-locale-links-'));
const at = (...p: string[]) => path.join(tmp, ...p);
const put = (rel: string, body: string) => {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), body);
};
const docs = (loc: string, file: string) => `${CONTENT_REL}/docs/${loc}/${file}`;

/** Every site locale holds docs a, b and the .mdx tutorial t, blog p; only the default locale holds docs only-en. */
function build(): void {
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const l of SITE_LOCALES) {
    put(
      docs(l, 'a.md'),
      `# A\n\nSee [b](/${l}/docs/b), [the tutorial](/${l}/docs/t#step) and [pricing](/${l}/pricing).\n`
    );
    put(docs(l, 'b.md'), `# B\n\n[a](/${l}/docs/a) and [post](/${l}/blog/p)\n`);
    put(docs(l, 't.mdx'), `# T\n\n<a href="/${l}/docs/a">a</a>\n`);
    put(`${CONTENT_REL}/blog/${l}/p.md`, `# P\n\n[a](/${l}/docs/a)\n`);
  }
  put(docs(DEFAULT_LOCALE, 'only-en.md'), '# Only English\n');
  put(`${PAGES_REL}/pricing.astro`, 'export const getStaticPaths = getLanguagePaths;\n');
  put(`${PAGES_REL}/install.astro`, 'export const getStaticPaths = getLanguagePaths;\n');
  put(`${PAGES_REL}/[slug].astro`, 'export const getStaticPaths = getLanguagePaths;\n');
  put(`${PAGES_REL}/custom.astro`, 'export const getStaticPaths = () => [];\n');
}

function run(floors: Floors = TINY): { rc: number; out: string } {
  const lines: string[] = [];
  const rc = runGate({ root: tmp, floors, write: (l) => lines.push(l) });
  return { rc, out: lines.join('\n') };
}

const append = (rel: string, line: string) => fs.appendFileSync(at(rel), `${line}\n`);

try {
  build();
  const clean = run();
  check(
    'a fixture whose every link names its own locale passes and prints its shape',
    clean.rc === 0 && clean.out.includes('control fired'),
    `rc=${clean.rc}\n${clean.out}`
  );

  append(docs('ko', 'a.md'), '[x](/en/docs/b#frag)');
  const planted = run();
  check(
    'a link to the English page in a Korean page fails, naming file, line, rule and fix',
    planted.rc === 1 &&
      planted.out.includes(`${docs('ko', 'a.md')}:4`) &&
      planted.out.includes('[own-page-exists]') &&
      planted.out.includes('write /ko/docs/b#frag'),
    `rc=${planted.rc}\n${planted.out}`
  );
  build();

  for (const l of SITE_LOCALES) {
    const wrong = SITE_LOCALES.find((x) => x !== l) as string;
    append(docs(l, 'b.md'), `[x](/${wrong}/docs/a)`);
    const r = run();
    check(
      `locale ${l} is scanned: a link to ${wrong} fails`,
      r.rc === 1 && r.out.includes(`${docs(l, 'b.md')}:`),
      `rc=${r.rc}\n${r.out}`
    );
    build();
  }

  append(`${CONTENT_REL}/blog/tr/p.md`, '[x](/en/docs/a)');
  const blog = run();
  check(
    'a wrong-locale link in a blog post fails',
    blog.rc === 1 && blog.out.includes(`${CONTENT_REL}/blog/tr/p.md`),
    `rc=${blog.rc}\n${blog.out}`
  );
  build();

  append(docs('ja', 't.mdx'), '<a href="/en/docs/a">x</a>');
  const mdx = run();
  check(
    'a wrong-locale href in an .mdx page fails',
    mdx.rc === 1 && mdx.out.includes(docs('ja', 't.mdx')),
    `rc=${mdx.rc}\n${mdx.out}`
  );
  build();

  append(docs('ko', 'a.md'), '[x](/en/docs/only-en)');
  const fallback = run();
  check(
    'the English fallback for a page the locale lacks passes',
    fallback.rc === 0,
    `rc=${fallback.rc}\n${fallback.out}`
  );
  append(docs('ko', 'a.md'), '[y](/de/docs/only-en)');
  const german = run();
  check(
    'a German page is no fallback for a Korean page',
    german.rc === 1 && german.out.includes('[fallback-not-default]'),
    `rc=${german.rc}\n${german.out}`
  );
  build();

  append(docs('ko', 'a.md'), '[x](/ko/docs/only-en)');
  const dead = run();
  check(
    'an own-locale link to a slug the locale lacks fails as dead, naming the fallback',
    dead.rc === 1 && dead.out.includes('[dead-target]') && dead.out.includes('/en/docs/only-en'),
    `rc=${dead.rc}\n${dead.out}`
  );
  build();

  append(docs('ko', 'a.md'), '[x](/en/docs/nowhere)');
  const nowhere = run();
  check(
    'the English fallback to a page English lacks fails',
    nowhere.rc === 1 && nowhere.out.includes('[dead-target]'),
    `rc=${nowhere.rc}\n${nowhere.out}`
  );
  build();

  append(docs('ko', 'a.md'), '[x](/en/custom)');
  const unmodelled = run();
  check(
    'a route not served to every locale is reported, never skipped',
    unmodelled.rc === 1 && unmodelled.out.includes('[unmodelled-route]'),
    `rc=${unmodelled.rc}\n${unmodelled.out}`
  );
  build();

  put(docs('xx', 'a.md'), '# X\n');
  const unknownDir = run();
  check(
    'a docs directory that is not a site locale is a hard error naming it',
    unknownDir.rc === 1 && unknownDir.out.includes('docs/xx is not a site locale directory'),
    `rc=${unknownDir.rc}\n${unknownDir.out}`
  );
  build();

  put(`${CONTENT_REL}/blog/xx/p.md`, '# X\n');
  const unknownBlog = run();
  check(
    'a blog directory that is not a site locale is a hard error naming it',
    unknownBlog.rc === 1 && unknownBlog.out.includes('blog/xx is not a site locale directory'),
    `rc=${unknownBlog.rc}\n${unknownBlog.out}`
  );
  build();

  fs.rmSync(at(CONTENT_REL, 'docs', 'ru'), { recursive: true });
  const missingLocale = run();
  check(
    'a site locale without a docs directory is a hard error naming it',
    missingLocale.rc === 1 && missingLocale.out.includes('docs/ru holds no .md or .mdx entry'),
    `rc=${missingLocale.rc}\n${missingLocale.out}`
  );
  build();

  put(`${CONTENT_REL}/docs/README.md`, '# stray\n');
  const stray = run();
  check(
    'a stray file next to the locale directories is a hard error',
    stray.rc === 1 && stray.out.includes('docs/README.md is not a site locale directory'),
    `rc=${stray.rc}\n${stray.out}`
  );
  build();

  const floored = run();
  const realFloors = run({ docsFiles: 1500, blogFiles: 100, links: 5000, routes: 10 });
  check(
    'a tree below the floors fails as a broken walk',
    floored.rc === 0 && realFloors.rc === 1 && realFloors.out.includes('the walk broke'),
    `rc=${realFloors.rc}\n${realFloors.out}`
  );

  for (const l of SITE_LOCALES) {
    for (const f of ['a.md', 'b.md', 't.mdx']) put(docs(l, f), '# no links\n');
  }
  const noLinks = run();
  check(
    'a tree with no link to plant into fails instead of passing green',
    noLinks.rc === 1,
    `rc=${noLinks.rc}\n${noLinks.out}`
  );
  build();

  const index = loadIndex(tmp);
  const scan = scanTree(tmp, index);
  const sighted = plantControl(index, scan, 'docs');
  const blinded = plantControl({ ...index, locales: ['ko'] }, scan, 'docs');
  check(
    'the plant control is silent when the instrument sees and speaks when it is blinded',
    sighted.length === 0 && blinded.length > 0,
    `sighted=${JSON.stringify(sighted)} blinded=${JSON.stringify(blinded)}`
  );

  append(docs('ko', 'a.md'), '[x](/en/docs/b)');
  const tsx = path.join(REPO, 'node_modules/.bin/tsx');
  const cli = spawnSync(
    tsx,
    [path.join(REPO, 'scripts/gates/check-docs-locale-links.ts'), '--root', tmp],
    { encoding: 'utf8', cwd: REPO }
  );
  check(
    'the script reads the tree --root names and applies the real floors',
    cli.status === 1 && `${cli.stderr}${cli.stdout}`.includes('the walk broke'),
    `rc=${cli.status}\n${cli.stderr}${cli.stdout}`
  );
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ncheck-docs-locale-links: ${passed} passed, ${failures} failed`);
process.exitCode = failures === 0 ? 0 : 1;
