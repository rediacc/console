/** The ready-made apps that fit the words of a search: a wish such as "a warning when the site is down" names no command. */
import { Bm25, tokens } from '@rediacc/shared/mcp/knowledge/bm25';
import { formBlueprints, type SearchableApp } from '../form-blueprints.js';

/** The most apps one search names. */
const APPS_SHOWN = 2;
/** An app holds at least this share of the words that say what is wanted. */
const ENOUGH = 0.5;
/** Words of the wish to have an app, and the everyday words of rdc: they say nothing about which app is wanted. */
const WISH = new Set(
  tokens(
    'blueprint install installing setup set up app application self hosted own new ready made create add server machine repository service container compose'
  )
);

const subjectOf = (text: string): string[] => tokens(text).filter((word) => !WISH.has(word));

/**
 * One word in common is chance ("vault status" and a status page): the search holds a whole phrase of the app, which
 * is its name or what people say for it, or two words of its description.
 */
function fits(wanted: ReadonlySet<string>, { name, does, saidAs }: SearchableApp): boolean {
  const holds = (phrase: string) => {
    const words = subjectOf(phrase);
    return words.length > 0 && words.every((word) => wanted.has(word));
  };
  const own = new Set(subjectOf([name, does, ...saidAs].join('\n')));
  return [name, ...saidAs].some(holds) || [...wanted].filter((word) => own.has(word)).length > 1;
}

/** The apps on offer that fit `query`, best first, each as the model reads it. */
export function appHits(query: string, apps = formBlueprints.searchable()): string[] {
  const words = new Set(subjectOf(query));
  const wanted = [...words].join(' ');
  const ranker = new Bm25(
    apps.map(({ name, does, saidAs }) => [name, name, does, ...saidAs].join('\n'))
  );
  return ranker
    .rank(wanted)
    .filter((at) => ranker.coverage(wanted, at) >= ENOUGH)
    .flatMap((at) => apps[at] ?? [])
    .filter((app) => fits(words, app))
    .slice(0, APPS_SHOWN)
    .map(({ app, does }) => `${app}: ${does}`);
}
