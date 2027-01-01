/** Single-quote a value for a POSIX shell string, so it reaches the command as one literal word. */
export const shellQuote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

/** Absolute path made of letters, digits, `/`, `.`, `_` and `-` only, with no `..` segment. */
export const isSafeAbsolutePath = (value: string): boolean =>
  /^\/[A-Za-z0-9._/-]*$/.test(value) && !value.split('/').includes('..');
