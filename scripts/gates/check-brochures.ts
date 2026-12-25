#!/usr/bin/env tsx
/**
 * check-brochures: the PDF brochures of the website say only what has a source, and each PDF belongs to its text.
 *
 * WHY THIS EXISTS. The first brochures were printed from texts outside this repository. They held numbers that no source
 * said, commands that `rdc` never had, and promises that the product does not keep, and no check read them. Now the text
 * of each brochure is packages/www/brochures/<name>.json, and this gate holds it:
 *
 *   numbers      a sentence with a number has a source mark, or the number is a product fact with its place in the repo.
 *   sources      every source is used and has a title, a publisher, a year, an https address and the day it was read.
 *   words        no promise of the forbidden list, no competitor by name, no long dash.
 *   commands     every rdc command and option is in the command contract.
 *   length       at most 4 pages for "-exec" and 6 for "-cto".
 *   current      the PDF in public/assets carries the hash of the text, the template, the pictures and the site's tokens.
 *
 * WHAT IT CANNOT SEE. Whether the page behind a source really says the sentence, and numbers written as words.
 *
 * Usage: npx tsx scripts/gates/check-brochures.ts [--selftest]
 *
 * ---- gate ----
 * step: Brochures are sourced and current
 * needs: node
 * selftest: true
 * lane: quality-content
 * ---- end gate ----
 */
import process from 'node:process';
import {
  type Brochure,
  brochureNames,
  readBrochure,
} from '../../packages/www/scripts/lib/brochure-render.js';
import { pdfFindings, textFindings } from '../../packages/www/scripts/lib/brochure-rules.js';
import { GREEN, NC, RED } from '../lib/console.js';
import { type ControlCase, requireControls } from '../lib/controls.js';
import { refuseFindings } from '../lib/findings-report.js';

/** One planted defect per rule, in a copy of a real brochure. */
function controls(name: string): ControlCase[] {
  const good = readBrochure(name);
  const withText = (lead: string): Brochure => ({
    ...good,
    pages: good.pages.map((page, n) => (n === 0 ? { ...page, lead } : page)),
  });
  const findings = (lead: string): string =>
    textFindings(name, withText(lead))
      .filter((f) => f.includes(lead) || f.startsWith('the text holds') || f.startsWith('command'))
      .join('\n');
  return [
    {
      name: 'a number without a source is refused',
      ok: findings('It saves 90 days.').includes('without a source'),
    },
    {
      name: 'a forbidden promise is refused',
      ok: findings('Rediacc never sees your key.').includes('never sees'),
    },
    {
      name: 'an unknown command is refused',
      ok: findings('Run `rdc nothing make`.').includes('unknown-command'),
    },
    { name: 'CONTROL: a plain sentence passes', ok: findings('Ask who has it.') === '' },
    {
      name: 'a PDF of another text is refused',
      ok: pdfFindings(name, withText('Another text.')).length > 0,
    },
  ];
}

function main(argv: string[]): number {
  const names = brochureNames();
  if (names.length === 0) {
    console.error(`${RED}\u2717${NC} VACUOUS: packages/www/brochures holds no brochure`);
    return 1;
  }
  requireControls('brochures: one planted defect per rule', () => controls(names[0]));
  if (argv.includes('--selftest')) return 0;

  const findings = names.flatMap((name) => {
    const brochure = readBrochure(name);
    return [...textFindings(name, brochure), ...pdfFindings(name, brochure)].map(
      (f) => `${name}: ${f}`
    );
  });
  if (findings.length === 0) {
    console.log(
      `${GREEN}\u2713${NC} ${names.length} brochures: numbers, sources, words, commands, length and PDFs`
    );
    return 0;
  }
  return refuseFindings({
    header: `${RED}\u2717${NC} ${findings.length} finding(s) in the brochures:`,
    items: findings,
    limit: 40,
    remedy:
      'Fix packages/www/brochures/<name>.json, then build the PDF. Never add a source nobody has read.',
  });
}

process.exit(main(process.argv.slice(2)));
