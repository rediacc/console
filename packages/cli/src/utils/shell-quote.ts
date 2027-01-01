/**
 * POSIX single-quote escaping, for building a remote shell command safely. The one implementation
 * lives in @rediacc/shared/utils/shell-quote, so the probe engine the CLI and the account server share
 * (shared advisory/probe-engine.ts) quotes exactly as every CLI call site does.
 */
export { shellQuote } from '@rediacc/shared/utils/shell-quote';
