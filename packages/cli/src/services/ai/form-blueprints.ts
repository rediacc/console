/**
 * What a form and the search know of the blueprints built into rdc: the questions of an offered app, and the words the install takes.
 * Empty until `blueprint install` exists (BP7 of agent/plans/PLAN-chat-app-installs.md), which fills it from its packages.
 */
import type { AsksOf } from '@rediacc/shared/ai/form-asks';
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
  asksOf: () => undefined,
  offered: () => [],
  searchable: () => [],
  reachOf: () => undefined,
};

/** The questions on the form of an install: the app's own, and last who will use it. */
export const formAsksOf: AsksOf = (app) => {
  const asks = formBlueprints.asksOf(app);
  return asks && [...asks, reachAsk(formBlueprints.reachOf(app))];
};
