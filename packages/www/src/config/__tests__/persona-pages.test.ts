import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { solutionSampleChat, withWorry } from '../../components/live/solution-sample-chat';
import { MECHANISM_PICTURES, mechanismOf } from '../../components/solution-pages/mechanism';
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
