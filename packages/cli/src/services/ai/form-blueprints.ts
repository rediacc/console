/**
 * What a form and the search know of the blueprints built into rdc: the questions of an offered app, and the words the install takes.
 * Empty until `blueprint install` exists (BP7 of agent/plans/PLAN-chat-app-installs.md), which fills it from its packages.
 */
import type { AsksOf } from '@rediacc/shared/ai/form-asks';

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
}

export const formBlueprints: FormBlueprints = {
  asksOf: () => undefined,
  offered: () => [],
  searchable: () => [],
};
