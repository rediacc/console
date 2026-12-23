/** The refusal of a prompt nobody can answer: the same words with and without `--proxy`. */
export function promptRefusal(context: string): string {
  return `${context} required but stdin is not a TTY. Use --yes to auto-confirm.`;
}

/** What `askConfirm` names in its refusal. */
export const CONFIRM_CONTEXT = 'Confirmation';
