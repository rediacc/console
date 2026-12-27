/**
 * What a form knows of the blueprints built into rdc: the questions of an offered app, and the words the install takes.
 * Empty until `blueprint install` exists (BP7 of agent/plans/PLAN-chat-app-installs.md), which fills it from its packages.
 */
import type { AsksOf } from '@rediacc/shared/ai/form-asks';

export interface FormBlueprints {
  asksOf: AsksOf;
  offered: () => readonly string[];
}

export const formBlueprints: FormBlueprints = { asksOf: () => undefined, offered: () => [] };
