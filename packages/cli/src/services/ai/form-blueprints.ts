/**
 * What a form and the search know of the app packages built into rdc: the questions of an offered app, the words the
 * install takes, and what people say for what an app does. An object, so that a test can put its own apps in place.
 */
import type { AsksOf } from '@rediacc/shared/ai/form-asks';
import { catalogue, findApp, installAsks, offeredWords } from '../blueprint/catalogue.js';
import { type AppReach, reachAsk } from './reach-guidance.js';

/** An app on offer as a search reads it; `saidAs` holds the words people use for what it does. */
export interface SearchableApp {
  app: string;
  name: string;
  does: string;
  saidAs: readonly string[];
}

export interface FormBlueprints {
  asksOf: AsksOf;
  offered: () => readonly string[];
  searchable: () => readonly SearchableApp[];
  /** What an app says about who should reach it; undefined where it says nothing. */
  reachOf: (app: string) => AppReach | undefined;
}

export const formBlueprints: FormBlueprints = {
  asksOf: (app) => installAsks(app),
  offered: () => offeredWords(),
  searchable: () =>
    catalogue()
      .filter(({ blueprint }) => !blueprint.notOffered)
      .map(({ slug, blueprint: { name, does, saidAs } }) => ({ app: slug, name, does, saidAs })),
  reachOf: (app) => findApp(app)?.blueprint.reach,
};

/** The questions on the form of an install: the app's own, and last who will use it. */
export const formAsksOf: AsksOf = (app) => {
  const asks = formBlueprints.asksOf(app);
  return asks && [...asks, reachAsk(formBlueprints.reachOf(app))];
};
