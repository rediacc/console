import { describe, expect, it } from 'vitest';
import { solutionSampleChat } from '../../components/live/solution-sample-chat';
import { sampleChats } from '../../data/sample-chats';
import en from '../../i18n/translations/en.json';
import { SOLUTION_PAGES } from '../solution-pages';
import { TEMPLATE_GROUPS } from '../solution-templates';

const templated = Object.entries(SOLUTION_PAGES).filter(([, c]) => c.template);

/** The solution page template (SolutionTemplate.astro): what a page needs to switch to it by data. */
describe('solution page template', () => {
  it('is on for at least the pilot', () => {
    expect(templated.map(([slug]) => slug)).toContain('environment-cloning');
  });

  it.each(templated)('%s has a hero chat that resolves, with the page intent', (slug, config) => {
    const hero = config.template?.hero;
    if (hero?.kind !== 'chat') return;
    const chat = solutionSampleChat(hero.chat, sampleChats);
    expect(chat, slug).toBeDefined();
    expect(chat?.intent?.worry, slug).toBeTruthy();
    const recents = (en as unknown as { visual: { shell: { recents: Record<string, string> } } })
      .visual.shell.recents;
    expect(recents[hero.recent.key], slug).toBeTruthy();
  });

  it('lists each page in at most one group file, and only real solution slugs', () => {
    const seen = new Map<string, number>();
    TEMPLATE_GROUPS.forEach((group, index) => {
      for (const slug of Object.keys(group)) {
        expect(seen.has(slug), `${slug} is in two group files`).toBe(false);
        expect(SOLUTION_PAGES[slug], `${slug} is not a solution page`).toBeDefined();
        seen.set(slug, index);
      }
    });
  });

  it.each(templated)('%s drops the parts the template does not render', (_slug, config) => {
    for (const gone of ['costCalculator', 'benefits', 'downloadShort'] as const) {
      expect(config.sections).not.toContain(gone);
    }
  });

  it('resolves a ref chat to the shared chat carrying the page intent', () => {
    const chat = solutionSampleChat('environment-cloning', sampleChats);
    expect(chat?.id).toBe('fork-a-repo');
    expect(chat?.intent?.worry).toBe('I need a real copy of production to work on today');
    expect(solutionSampleChat('no-such-page', sampleChats)).toBeUndefined();
  });
});
