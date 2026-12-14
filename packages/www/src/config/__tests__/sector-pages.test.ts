import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { solutionSampleChat } from '../../components/live/solution-sample-chat';
import { SECTOR_ROW_PICTURES, sectorRowsOf } from '../../components/solution-pages/rows-sectors';
import { sampleChats, WORRY_MAX } from '../../data/sample-chats';
import en from '../../i18n/translations/en.json';
import { SECTOR_PAGES, sectorContentPath } from '../sector-pages';
import { INDUSTRIES_LIVE, liveSectors, SECTORS } from '../sectors';

/** The scaffold's stub line in every sector's copy: a page that still carries it must not ship. */
const PLACEHOLDER = 'This page is being written.';

const chatsDir = fileURLToPath(new URL('../../data/sample-chats/sectors/', import.meta.url));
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

/** Why a sector's copy is not ready to ship: the stub line, or a missing part of the persona object set. */
function readinessProblems(content: Record<string, unknown> | undefined): string[] {
  if (!content) return ['no copy in the catalog'];
  const problems: string[] = [];
  if (JSON.stringify(content).includes(PLACEHOLDER))
    problems.push('carries the scaffold placeholder');
  for (const part of ['meta', 'hero', 'howItWorks', 'references', 'bottomCta', 'card', 'worry']) {
    if (!content[part]) problems.push(`no ${part}`);
  }
  const rows = Object.keys((content.rows ?? {}) as object).length;
  if (rows < 3 || rows > 4) problems.push(`${rows} rows, not 3 or 4`);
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

  it('refuses a stub, and a page short of rows (the readiness check itself)', () => {
    const ready = {
      meta: {},
      hero: { title: 'x' },
      howItWorks: {},
      references: {},
      bottomCta: {},
      card: {},
      worry: 'x',
      rows: { a: {}, b: {}, c: {} },
    };
    expect(readinessProblems(ready)).toEqual([]);
    expect(readinessProblems({ ...ready, hero: { line: PLACEHOLDER } })).toEqual([
      'carries the scaffold placeholder',
    ]);
    expect(readinessProblems({ ...ready, rows: { a: {} } })).toEqual(['1 rows, not 3 or 4']);
    expect(readinessProblems(undefined)).toEqual(['no copy in the catalog']);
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

  it('links its closing band to a page of this site or an external URL', () => {
    const { href, external } = config.secondary;
    expect(external ? /^https:\/\//.test(href) : href.startsWith('/')).toBe(true);
    expect(config.secondary.labelKey).toBe(
      `pages.sectorPages.${config.contentKey}.bottomCta.secondary`
    );
  });
});
