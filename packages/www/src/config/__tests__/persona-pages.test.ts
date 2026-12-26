import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { solutionSampleChat, withWorry } from '../../components/live/solution-sample-chat';
import { MECHANISM_PICTURES, mechanismOf } from '../../components/solution-pages/mechanism';
import { sectorBandLinks } from '../../components/solution-pages/sector-proof';
import { sampleChats, WORRY_MAX } from '../../data/sample-chats';
import en from '../../i18n/translations/en.json';
import { PERSONA_PAGES } from '../persona-pages';
import { SOLUTION_PAGES } from '../solution-pages';

const personas = Object.entries(PERSONA_PAGES);
const diagramDir = fileURLToPath(new URL('../../assets/images/diagrams/', import.meta.url));
const fixturesDir = fileURLToPath(
  new URL(
    '../../../../../private/account/ui/src/run-animations/families/fixtures/',
    import.meta.url
  )
);

/** Whether a family's fixture file exists (true when the private fixtures are not checked out). */
const hasFixture = (family: string, fixture: string): boolean =>
  !existsSync(fixturesDir) ||
  existsSync(`${fixturesDir}${family}/${fixture}.json`) ||
  existsSync(`${fixturesDir}${family}/${fixture}.ts`);

describe('persona pages', () => {
  it.each(personas)('%s plays a chat with its own short first-person worry', (slug, config) => {
    const hero = config.template.hero;
    if (hero.kind !== 'chat') throw new Error(`${slug} has no hero chat`);
    const chat = solutionSampleChat(hero.chat, sampleChats);
    expect(chat?.intent, slug).toBeDefined();
    const { en: worry, key } = config.worry;
    expect(key).toBe(`pages.personaPages.${config.contentKey}.worry`);
    expect(worry.length).toBeLessThanOrEqual(WORRY_MAX);
    expect(worry).toMatch(/\b(I|I'm|my|me|we|us)\b/);
    expect(worry).not.toMatch(/\d+\s*%|\u2014|\u2013/);
    expect(worry, `${slug} repeats the solution's worry`).not.toBe(chat?.intent?.worry);
  });

  it('tells the chat with the persona worry: alternates dropped, the result kept', () => {
    const chat = solutionSampleChat('vulnerability-management', sampleChats);
    if (!chat?.intent) throw new Error('no chat');
    const { alternates: droppedAlternates, ...intent } = chat.intent;
    const told = withWorry({ ...chat, intent: { ...intent, alternates: ['x'] } }, 'My worry');
    expect(told.intent).toEqual({ ...intent, worry: 'My worry' });
    expect(told.intent?.alternates).toBeUndefined();
  });
});

/** Every page subtree of the catalog: solution and persona pages. */
const pagePaths = [
  ...Object.values(SOLUTION_PAGES).map((c) => `pages.solutionPages.${c.contentKey}`),
  ...Object.values(PERSONA_PAGES).map((c) => `pages.personaPages.${c.contentKey}`),
];

const subtree = (path: string): Record<string, unknown> | undefined =>
  path
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en) as
    | Record<string, unknown>
    | undefined;

describe('the per-page mechanism (fact-check section C, operator direction 2026-12-14)', () => {
  it.each(pagePaths)(
    '%s has its own picture, and its note resolves when the catalog has one',
    (path) => {
      const picture = MECHANISM_PICTURES[path];
      expect(picture, path).toBeDefined();
      if (picture?.kind === 'run') {
        expect(hasFixture(picture.family, picture.fixture), path).toBe(true);
      } else {
        const key = picture?.diagramKey ?? '';
        expect(existsSync(`${diagramDir}${picture?.slug}.svg`), path).toBe(true);
        expect(
          (en.visual.diagrams as Record<string, { alt?: string }>)[key]?.alt,
          path
        ).toBeTruthy();
      }
      const raw = subtree(path)?.mechanism as { note?: string } | undefined;
      const mechanism = mechanismOf('en', path);
      if (!raw) {
        expect(mechanism).toBeUndefined();
        return;
      }
      expect(mechanism).toEqual({ note: raw.note, picture });
      expect(mechanism?.note).not.toMatch(/\u2014|\u2013/);
    }
  );

  it('names no picture for a page that does not exist', () => {
    const pages = new Set(pagePaths);
    expect(Object.keys(MECHANISM_PICTURES).filter((path) => !pages.has(path))).toEqual([]);
  });
});

describe('pricing links on team, sector and persona pages preset a team size (PLAN-pricing-audience-tabs.md PT4)', () => {
  const sources = (dir: string) =>
    readdirSync(fileURLToPath(new URL(dir, import.meta.url)), { recursive: true })
      .map(String)
      .filter((file) => /\.(ts|tsx|astro)$/.test(file) && !file.includes('__tests__'))
      .map((file) => ({
        file: `${dir}${file}`,
        text: readFileSync(fileURLToPath(new URL(`${dir}${file}`, import.meta.url)), 'utf8'),
      }));

  it('every persona pricing link presets a team size (#teams)', () => {
    const links = personas
      .map(([slug, config]) => [slug, config.secondary.href] as const)
      .filter(([, href]) => /\/pricing\b/.test(href));
    expect(links.length).toBeGreaterThan(0);
    for (const [slug, href] of links) expect(href, slug).toBe('/pricing#teams');
  });

  it('every sector band pricing link presets a team size (#teams)', () => {
    const [pricing] = sectorBandLinks('de', (key) => key);
    expect(pricing.href).toBe('/de/pricing#teams');
  });

  it('no solution-page component or template config links /pricing without #teams', () => {
    const files = [
      ...sources('../../components/solution-pages/'),
      ...sources('../solution-templates/'),
      ...sources('../sector-pages/'),
      {
        file: '../persona-pages.ts',
        text: readFileSync(fileURLToPath(new URL('../persona-pages.ts', import.meta.url)), 'utf8'),
      },
    ];
    const found: string[] = [];
    for (const { file, text } of files) {
      for (const line of text.split('\n')) {
        // A link: a quoted or templated href ending in /pricing, not a comment and not a stylesheet import.
        const m = /['"`][^'"`\s]*\/pricing(?=[#?'"`])([^'"`\s]*)['"`]/.exec(line);
        if (!m || /^\s*(\*|\/\/|import )/.test(line)) continue;
        found.push(`${file}: ${m[0]}`);
        expect(m[1], `${file}: ${line.trim()}`).toMatch(/^#teams/);
      }
    }
    // The links the test knows about: the CEO persona and the sector band.
    expect(found.length).toBeGreaterThanOrEqual(2);
  });
});
