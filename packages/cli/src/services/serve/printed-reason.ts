/** The message of the failure in the JSON answer a command printed (utils/errors.ts outputJsonError), or an empty text. */
export function printedReason(stdout: string): string {
  try {
    const answer = JSON.parse(stdout) as { errors?: { message?: unknown }[] | null } | null;
    const message = answer?.errors?.[0]?.message;
    return typeof message === 'string' ? message.trim() : '';
  } catch {
    return '';
  }
}
