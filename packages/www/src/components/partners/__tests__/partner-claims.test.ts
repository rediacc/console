import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';

// private/account is a submodule that every lane checks out; a missing one fails here instead of skipping.
const account = (file: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../../../../private/account/src/${file}`, import.meta.url)),
    'utf8'
  );

function constant(file: string, name: string): number {
  const match = new RegExp(`const ${name} = (\\d+);`).exec(account(file));
  if (!match) throw new Error(`${name} is not a plain number in private/account/src/${file}`);
  return Number(match[1]);
}

/** A number of RESELLER_RULES, whose names are unique in it. */
function rule(name: string): number {
  const body =
    /RESELLER_RULES = \{([\s\S]*?)\n\};/.exec(account('pricing/reseller-terms.ts'))?.[1] ?? '';
  const found = [...body.matchAll(new RegExp(`\\b${name}: (\\d+)`, 'g'))];
  if (found.length !== 1) throw new Error(`${name} is not one plain number in RESELLER_RULES`);
  return Number(found[0][1]);
}

const exam = (name: string) => constant('services/exam.service.ts', name);
const pass = exam('PASS_THRESHOLD_STANDARD');
const pro = exam('PASS_THRESHOLD_PRO');
const questions = exam('EXAM_SIZE');
const validityMonths = exam('CERT_VALIDITY_MONTHS');
const protectionDays = rule('protectionDays');
const testDays = rule('maxDays');
const testsAtOnce = rule('maxAtOnce');
const tierCerts = rule('certificatesForLevel');
const testMachines = rule('machines');
const tracks = /examTrackSchema = z\.enum\(\[([^\]]+)\]\)/
  .exec(account('types/partner.ts'))?.[1]
  .match(/[a-z]+/g) as string[];

const words: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four' };
const page = en.pages.partners;
const text = JSON.stringify(page).toLowerCase();
const offline = en.pages.sectorPages.publicSector.bottomCta.description;

describe('partner page claims match the code', () => {
  it('states the real exam pass marks, size and validity', () => {
    const facts = page.certification.facts.join('\n');
    expect(facts).toContain(`Pass with ${pass} correct or more`);
    expect(facts).toContain(`${pro} or more earns the Pro certificate`);
    expect(facts).toContain(`${questions} questions`);
    expect(facts).toContain(`${validityMonths} months`);
    for (const match of text.matchAll(/(\d+) correct/g)) expect(Number(match[1])).toBe(pass);
  });

  it('names every exam track and counts them', () => {
    expect(page.certification.title).toContain(`${words[tracks.length]} tracks`);
    for (const track of tracks) {
      expect(page.certification.lede.toLowerCase()).toContain(track);
      expect(page.growth.items[2].body.toLowerCase()).toContain(track);
    }
    expect(text).not.toContain(`${words[tracks.length - 1]} tracks`);
    expect(text).not.toContain(`${words[tracks.length - 1]} short tracks`);
  });

  it('states the protection window and only what it protects', () => {
    expect(page.growth.items[0].body).toContain(`${protectionDays} days`);
    expect(page.growth.items[0].body).toContain('same customer');
    expect(text).not.toContain('undercut');
    expect(text).not.toContain('locked');
  });

  it('states the limits of a test license and whom it is for', () => {
    const { body } = page.growth.items[3];
    expect(body).toContain(`up to ${testDays} days`);
    expect(body).toContain(`${testsAtOnce} can run at the same time`);
    expect(body).toContain(`${testMachines} machines`);
    expect(body).toContain('one per customer');
    expect(body).toContain('seriously considering Enterprise');
    expect(text).not.toMatch(/\btrials?\b/i);
  });

  it('does not say certificates raise the tier by themselves', () => {
    expect(page.tiers.lede).toContain(`${words[tierCerts]} valid certificates`);
    expect(page.tiers.lede).toContain('We grant');
    expect(text).not.toMatch(/(moves?|move) (the team )?up the ladder|tier climbs/);
  });

  it('says that Rediacc sells directly too, without a minimum or a percentage', () => {
    for (const sentence of [page.stance, page.directory.status.empty, offline]) {
      expect(sentence).toContain('also sells directly');
    }
    expect(page.stance).toContain('registered');
    expect(page.stance).not.toMatch(/\d|%|percent/);
    expect(JSON.stringify(en)).not.toMatch(/only where no partner|where no partner (serves|does)/i);
    expect(text).not.toMatch(/\d+\s*(%|percent)/);
  });

  it('promises what the reseller agreement says, and takes the smallest order from the plans', () => {
    const [price, targets, numbers, direct] = page.promises.items.map(({ body }) => body);
    const agreement = readFileSync(
      fileURLToPath(
        new URL(
          '../../../../../../private/account/docs/partner-program/legal/reseller-agreement.html',
          import.meta.url
        )
      ),
      'utf8'
    )
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    expect(price).toContain('only a recommendation');
    expect(agreement).toContain('You alone set the prices for your customers');
    expect(targets).toContain('{{min}} licenses');
    expect(targets).toMatch(/no sales target and no territory/);
    expect(agreement).toMatch(/no sales target, no minimum purchase, no territory/);
    expect(numbers).toContain('win your customers for direct sales');
    expect(agreement).toContain('We do not use this data to win your customers for direct sales');
    expect(agreement).toContain('Nobody who sells for us sees your customer prices or your margin');
    expect(direct).toContain('also sells directly');
    expect(agreement).toMatch(/we also sell directly ?, to every customer and at our own prices/);
  });

  it('claims no local-currency invoicing, which nothing provides', () => {
    expect(text).not.toMatch(/local[ -]currency|invoice in your currency/);
  });
});
