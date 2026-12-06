/**
 * The spellings of a secret a command may echo. This is the form path's spelling logic
 * (raw, base64, unpadded base64, base64url, URL-encoded) grown by the forms Design 1 of
 * PLAN-sma-secrets names: JSON-escaped, shell-quoted, and the base64 of the value with the
 * trailing newline `echo value | base64` adds. The form path's own copy in
 * serve/ai-chat-resume.ts is replaced by this module when the session redactor lands (SC3).
 */

/** The value single-quoted for a POSIX shell: `'it'\''s'`. */
function shellSingleQuoted(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** The value inside a POSIX double-quoted string: `\`, `"`, `$` and the backtick escaped. */
function shellDoubleEscaped(value: string): string {
  return value.replace(/[\\"$`]/g, (c) => `\\${c}`);
}

/** Every spelling of `secret`, distinct, non-empty, longest first. */
export function secretSpellings(secret: string): string[] {
  const bytes = Buffer.from(secret, 'utf8');
  const base64 = bytes.toString('base64');
  const withNewline = Buffer.from(`${secret}\n`, 'utf8').toString('base64');
  const spellings = [
    secret,
    base64,
    base64.replace(/=+$/, ''),
    bytes.toString('base64url'),
    withNewline,
    withNewline.replace(/=+$/, ''),
    encodeURIComponent(secret),
    JSON.stringify(secret).slice(1, -1),
    shellSingleQuoted(secret),
    shellDoubleEscaped(secret),
  ];
  return [...new Set(spellings.filter((s) => s !== ''))].sort((a, b) => b.length - a.length);
}
