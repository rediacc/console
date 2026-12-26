import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { solutionSampleChat } from '../../components/live/solution-sample-chat';
import { SECTOR_ROW_PICTURES, sectorRowsOf } from '../../components/solution-pages/rows-sectors';
import {
  SECTOR_PROOF_FIELDS,
  sectorBandLinks,
  sectorContactHref,
  sectorProofHref,
  sectorProofItems,
} from '../../components/solution-pages/sector-proof';
import { sampleChats, WORRY_MAX } from '../../data/sample-chats';
import en from '../../i18n/translations/en.json';
import { SECTOR_PAGES, sectorContentPath } from '../sector-pages';
import { INDUSTRIES_LIVE, liveSectors, SECTORS } from '../sectors';

/** The scaffold's stub line in every sector's copy: a page that still carries it must not ship. */
const PLACEHOLDER = 'This page is being written.';

const pagesDir = fileURLToPath(new URL('../../pages/[lang]/', import.meta.url));
const chatsDir = fileURLToPath(new URL('../../data/sample-chats/sectors/', import.meta.url));
const docsDir = fileURLToPath(new URL('../../content/docs/en/', import.meta.url));
const diagramDir = fileURLToPath(new URL('../../assets/images/diagrams/', import.meta.url));
const fixturesDir = fileURLToPath(
  new URL(
    '../../../../../private/account/ui/src/run-animations/families/fixtures/',
    import.meta.url
  )
);

const subtree = (path: string): Record<string, unknown> | undefined =>
  path
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en) as
    | Record<string, unknown>
    | undefined;

/** The certifications text must say plainly that there is no certification yet (operator decision 2026-12-14). */
const NO_CERTIFICATION = /\bno\b[^.]*\bISO 27001\b[^.]*\bSOC 2\b[^.]*\bC5\b/i;

const PROOF_FIELDS: readonly string[] = SECTOR_PROOF_FIELDS.map((spec) => spec.field);

/**
 * What is wrong with a sector's proof block (SPSectorProof.astro, one shape on every page): a required field without
 * its text, a certifications text that does not say there is none, a field the shape does not have (the retired
 * `title` and `items` included: the heading and the labels are shared now).
 */
function proofProblems(proof: unknown): string[] {
  if (!proof || typeof proof !== 'object') return ['proof is not one text per field'];
  const copy = proof as Record<string, unknown>;
  return [
    ...SECTOR_PROOF_FIELDS.flatMap((spec) => fieldProblem(spec, copy[spec.field])),
    ...Object.keys(copy)
      .filter((key) => !PROOF_FIELDS.includes(key))
      .map((key) => `proof.${key} is not a proof field`),
    ...certificationProblem(copy.certifications),
  ];
}

/** A required field without its text (an optional one may be left out). */
function fieldProblem(spec: (typeof SECTOR_PROOF_FIELDS)[number], text: unknown): string[] {
  if (text === undefined && 'optional' in spec) return [];
  return typeof text === 'string' && text ? [] : [`proof.${spec.field} has no text`];
}

function certificationProblem(text: unknown): string[] {
  return typeof text === 'string' && !NO_CERTIFICATION.test(text)
    ? ['proof.certifications does not say there is no ISO 27001, SOC 2 or C5 certification']
    : [];
}

/** Whether an internal link (`/{lang}/x`, `/x`, `/{lang}/docs/<slug>`) is a page of this site; an https link passes. */
function routeExists(href: string): boolean {
  if (href.startsWith('https://')) return true;
  const path = sectorProofHref('en', href)
    .replace(/^\/en\//, '')
    .replace(/[#?].*$/, '');
  const doc = /^docs\/(.+)$/.exec(path)?.[1];
  if (doc) return existsSync(`${docsDir}${doc}.md`) || existsSync(`${docsDir}${doc}.mdx`);
  return existsSync(`${pagesDir}${path}.astro`) || existsSync(`${pagesDir}${path}/index.astro`);
}

/**
 * Why a sector's copy is not ready to ship: the stub line, a missing part of the persona object set, or a missing
 * sector part (the plain "what it is" line, the proof block, the closing band's contact label).
 */
function readinessProblems(content: Record<string, unknown> | undefined): string[] {
  if (!content) return ['no copy in the catalog'];
  const problems: string[] = [];
  if (JSON.stringify(content).includes(PLACEHOLDER))
    problems.push('carries the scaffold placeholder');
  for (const part of ['meta', 'hero', 'howItWorks', 'references', 'bottomCta', 'card', 'worry']) {
    if (!content[part]) problems.push(`no ${part}`);
  }
  problems.push(...sectorPartProblems(content));
  const rows = Object.keys((content.rows ?? {}) as object).length;
  if (rows < 3 || rows > 4) problems.push(`${rows} rows, not 3 or 4`);
  return problems;
}

/** The parts only a sector page has: the "what it is" line, the proof block, the band's contact label. */
function sectorPartProblems(content: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (typeof content.whatItIs !== 'string' || !content.whatItIs) problems.push('no whatItIs');
  if (content.proof) problems.push(...proofProblems(content.proof));
  else problems.push('no proof');
  const contact = (content.bottomCta as { contact?: { label?: unknown } } | undefined)?.contact;
  if (typeof contact?.label !== 'string' || !contact.label) problems.push('no bottomCta.contact');
  return problems;
}

describe('the sector registry (src/config/sectors.ts)', () => {
  it('has one config, one row-picture map and one chat per sector, under the same key', () => {
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(SECTOR_PAGES).sort(byName)).toEqual(SECTORS.map((s) => s.slug).sort(byName));
    for (const { slug, key } of SECTORS) {
      const config = SECTOR_PAGES[slug];
      expect(config?.contentKey, slug).toBe(key);
      expect(SECTOR_ROW_PICTURES[`pages.sectorPages.${key}`], slug).toBeDefined();
      expect(existsSync(`${chatsDir}${slug}.json`), slug).toBe(true);
    }
    expect(Object.keys(SECTOR_ROW_PICTURES)).toHaveLength(SECTORS.length);
  });

  it('builds only published sectors in production and every sector on the dev server', () => {
    expect(liveSectors(false)).toEqual(SECTORS.filter((s) => s.published));
    expect(liveSectors(true)).toEqual(SECTORS);
    // The islands' build-time switch agrees with the list (this suite runs with the dev flag on).
    expect(INDUSTRIES_LIVE).toBe(liveSectors().length > 0);
  });

  it('ships a sector only with its own copy, the full object set and its own chat', () => {
    for (const sector of SECTORS.filter((s) => s.published)) {
      const config = SECTOR_PAGES[sector.slug];
      if (!config) throw new Error(sector.slug);
      expect(readinessProblems(subtree(sectorContentPath(config))), sector.slug).toEqual([]);
      const file = JSON.parse(readFileSync(`${chatsDir}${sector.slug}.json`, 'utf8'));
      expect('messages' in file, `${sector.slug}: still the scaffold's ref chat`).toBe(true);
    }
  });

  it('refuses a stub, a page short of rows or of its sector parts (the readiness check itself)', () => {
    const proof = {
      certifications: 'Rediacc holds no ISO 27001, SOC 2 or C5 certification today.',
      company: 'x',
      dpa: 'x',
      sla: 'x',
      support: 'x',
      references: 'x',
      exit: 'x',
    };
    const ready = {
      meta: {},
      hero: { title: 'x' },
      whatItIs: 'x',
      howItWorks: {},
      references: {},
      bottomCta: { contact: { label: 'x' } },
      card: {},
      worry: 'x',
      proof,
      rows: { a: {}, b: {}, c: {} },
    };
    expect(readinessProblems(ready)).toEqual([]);
    expect(readinessProblems({ ...ready, proof: { ...proof, offlineUpdates: 'x' } })).toEqual([]);
    const { whatItIs: droppedWhatItIs, proof: droppedProof, ...bare } = ready;
    expect(readinessProblems({ ...bare, bottomCta: {} })).toEqual([
      'no whatItIs',
      'no proof',
      'no bottomCta.contact',
    ]);
    const { company: droppedCompany, ...noCompany } = proof;
    expect(
      readinessProblems({
        ...ready,
        proof: { ...noCompany, certifications: 'Certified.', title: 'x', items: [] },
      })
    ).toEqual([
      'proof.company has no text',
      'proof.title is not a proof field',
      'proof.items is not a proof field',
      'proof.certifications does not say there is no ISO 27001, SOC 2 or C5 certification',
    ]);
    expect(readinessProblems({ ...ready, hero: { line: PLACEHOLDER } })).toEqual([
      'carries the scaffold placeholder',
    ]);
    expect(readinessProblems({ ...ready, rows: { a: {} } })).toEqual(['1 rows, not 3 or 4']);
    expect(readinessProblems(undefined)).toEqual(['no copy in the catalog']);
  });
});

describe('the proof block and the closing band (one shape on every sector page)', () => {
  it('links every proof field that has a page to a page of this site', () => {
    for (const spec of SECTOR_PROOF_FIELDS) {
      if ('href' in spec) expect(routeExists(spec.href), spec.href).toBe(true);
    }
  });

  it('lists the fields a copy writes in the fixed order, with the shared labels and links, none empty', () => {
    const items = sectorProofItems(
      'de',
      { exit: 'e', certifications: 'c', dpa: 'd', references: '' },
      (field) => `label:${field}`
    );
    expect(items).toEqual([
      { field: 'certifications', label: 'label:certifications', text: 'c' },
      {
        field: 'dpa',
        label: 'label:dpa',
        text: 'd',
        href: '/de/data-processing-agreement',
      },
      {
        field: 'exit',
        label: 'label:exit',
        text: 'e',
        href: '/de/docs/architecture-storage',
      },
    ]);
  });

  it('has a shared label for every field and the shared heading in the catalog', () => {
    const labels = subtree('pages.industries.proof.labels');
    for (const field of PROOF_FIELDS) expect(labels?.[field], field).toBeTypeOf('string');
    expect(subtree('pages.industries.proof')?.title).toBeTypeOf('string');
  });

  it('ends every band with the same small links: on-premises pricing (a team size preset), then the partner directory', () => {
    const links = sectorBandLinks('fr', (key) => key);
    expect(links.map((l) => l.href)).toEqual(['/fr/pricing#teams', '/fr/partners/find']);
    for (const link of links) expect(routeExists(link.href.replace(/^\/fr/, ''))).toBe(true);
  });
});

describe.each(Object.entries(SECTOR_PAGES))('sector page %s', (slug, config) => {
  it('plays its own chat with its own short first-person worry', () => {
    const hero = config.template.hero;
    if (hero.kind !== 'chat') throw new Error(`${slug} has no hero chat`);
    expect(hero.chat).toBe(slug);
    const chat = solutionSampleChat(hero.chat, sampleChats);
    expect(chat?.intent, slug).toBeDefined();
    const { en: worry, key } = config.worry;
    expect(key).toBe(`pages.sectorPages.${config.contentKey}.worry`);
    expect(worry.length).toBeLessThanOrEqual(WORRY_MAX);
    expect(worry).toMatch(/\b(I|I'm|my|me|we|us|our)\b/i);
    expect(worry).not.toMatch(/\d+\s*%|—|–/);
    expect(worry, `${slug} repeats the chat's worry`).not.toBe(chat?.intent?.worry);
  });

  it('draws a mechanism picture that exists, when it names one', () => {
    const picture = config.mechanism;
    if (!picture) return;
    if (picture.kind === 'diagram') {
      expect(existsSync(`${diagramDir}${picture.slug}.svg`), slug).toBe(true);
      return;
    }
    if (!existsSync(fixturesDir)) return;
    const base = `${fixturesDir}${picture.family}/${picture.fixture}`;
    expect(existsSync(`${base}.json`) || existsSync(`${base}.ts`), base).toBe(true);
  });

  it('maps only rows that exist on its page, each resolving to its own picture once', () => {
    const path = sectorContentPath(config);
    const rows = sectorRowsOf('en', path, config.mechanism);
    for (const rowKey of Object.keys(SECTOR_ROW_PICTURES[path] ?? {})) {
      expect(rows.find((r) => r.key === rowKey)?.picture, `${path}.rows.${rowKey}`).toBeDefined();
    }
    const drawn = rows.flatMap((r) => {
      const p = r.picture;
      if (!p) return [];
      return [p.kind === 'run' ? JSON.stringify(p.still) : p.slug];
    });
    expect(new Set(drawn).size, path).toBe(drawn.length);
  });

  it('writes a proof block that passes, once it has one', () => {
    const proof = subtree(`${sectorContentPath(config)}.proof`);
    if (proof) expect(proofProblems(proof), slug).toEqual([]);
  });

  it('leads its closing band with the contact page, the sector named in the query', () => {
    expect(sectorContactHref('de', slug)).toBe(`/de/contact?interest=${slug}`);
    expect(existsSync(`${pagesDir}contact.astro`)).toBe(true);
  });

  it('links its closing band to a page of this site or an external URL', () => {
    const { href, external } = config.secondary;
    expect(external ? /^https:\/\//.test(href) : href.startsWith('/')).toBe(true);
    expect(config.secondary.labelKey).toBe(
      `pages.sectorPages.${config.contentKey}.bottomCta.secondary`
    );
  });
});
