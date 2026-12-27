/** The refusal of a command whose repository is not on the machine where the config has it. One text for every place that finds it. */

const MISSING = 'does not have its image.';

export const imageMissingText = (repository: string, machine: string): string =>
  `config places ${repository} on ${machine}, but ${machine} ${MISSING} A merge, a promote or a push that was cut off can have left it under another name: "rdc machine health ${machine}" says so. Otherwise run "rdc config reconcile", then retry.`;

/** An error that crossed the socket of the executor daemon has only its words left. */
export const saysImageMissing = (error: unknown): boolean =>
  error instanceof Error && error.message.includes(MISSING);
