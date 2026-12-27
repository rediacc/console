import { t } from '../i18n/index.js';

/** What `askConfirm` names in its refusal. */
export const CONFIRM_CONTEXT = 'Confirmation';

/**
 * The refusal of a prompt nobody can answer: the same words with and without `--proxy`. The question of a confirmation is
 * part of it, so whoever passes `--yes` next, a script or an AI, has read what for. `--yes` gives no value, so without a
 * question it is not named.
 */
export function promptRefusal(context: string, question?: string): string {
  const refusal = `${context} required but stdin is not a TTY.`;
  if (question === undefined) return refusal;
  return `${refusal} The question is:\n${question}\nUse --yes to auto-confirm. It answers yes to every question of this command. ${t('errors.personRunsElse')}`;
}
