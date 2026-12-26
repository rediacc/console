/**
 * Builds the brochures of packages/www/brochures into public/assets/<name>.pdf.
 *
 *   npm run build:brochures -w @rediacc/www                  all of them
 *   npm run build:brochures -w @rediacc/www -- <name> ...    only these
 *   ... -- --pictures <folder> <name>                        also one PNG of each page, to look at
 *
 * It needs the Chromium of playwright that is installed already and loads nothing from a network. The same input
 * gives the same file: the dates inside the PDF are the brochure's own date.
 *
 * It prints how full each page is. A page whose text does not fit stops the build; below 80 percent the page looks empty.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  brochureNames,
  PDF_DIR,
  readBrochure,
  renderHtml,
  sourceStamp,
  stampLine,
} from './lib/brochure-render.js';

const args = process.argv.slice(2);
const at = args.indexOf('--pictures');
const pictures = at === -1 ? null : args.splice(at, 2)[1];
const names = args.length > 0 ? args : brochureNames();

const browser = await chromium.launch();
let failed = false;
for (const name of names) {
  const brochure = readBrochure(name);
  const page = await browser.newPage();
  await page.setContent(renderHtml(brochure), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.emulateMedia({ media: 'print' });

  // The natural height of the content against the room of the page, before the free space is shared out.
  const fill = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.page > .body')].map((body) => {
      body.style.justifyContent = 'flex-start';
      const last = body.lastElementChild?.getBoundingClientRect().bottom ?? 0;
      const box = body.getBoundingClientRect();
      const wide = body.scrollWidth > body.clientWidth + 1;
      body.style.justifyContent = '';
      return { percent: Math.round((100 * (last - box.top)) / box.height), wide };
    })
  );
  const bad = fill.findIndex((f) => f.percent > 100 || f.wide);
  console.log(`${name}: pages filled ${fill.map((f) => `${f.percent}%`).join(', ')}`);
  if (bad !== -1) {
    console.error(`${name}: the text of page ${bad + 1} does not fit`);
    failed = true;
    await page.close();
    continue;
  }

  const pdf = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  });
  await page.close();
  const day = `D:${brochure.date.replaceAll('-', '')}000000+00'00'`;
  // Same length as Chromium's own dates, so no offset in the file moves.
  const raw = Buffer.from(pdf)
    .toString('latin1')
    .replace(/D:\d{14}\+00'00'/g, day);
  const file = path.join(PDF_DIR, `${name}.pdf`);
  fs.writeFileSync(file, raw + stampLine(sourceStamp(brochure)), 'latin1');

  if (pictures) {
    fs.mkdirSync(pictures, { recursive: true });
    const done = spawnSync('pdftoppm', ['-r', '90', '-png', file, path.join(pictures, name)]);
    if (done.status !== 0) throw new Error('pdftoppm failed; it is in the package poppler-utils');
  }
}
await browser.close();
if (failed) process.exitCode = 1;
