const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A header dump with every live session value cut out: the named session cookie's value and the `rdc_vscode` token a redirect carries (reviews f5a181ed.1, f5a181ed.2). Assertion messages print this, never the dump itself. */
export function redactGateDump(dump: string, sessionCookie: string): string {
  return dump
    .replace(new RegExp(`(${escapeRegExp(sessionCookie)}=)[^;\\s]*`, 'g'), '$1<redacted>')
    .replace(/(rdc_vscode=)[^&\s"']*/g, '$1<redacted>');
}
