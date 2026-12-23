/**
 * Free-text scrubber for feedback reports.
 *
 * Pure and platform-agnostic: the CLI scrubs before preview and send, and the
 * account service re-runs it on every text field as defence in depth.
 */
import { isSensitiveKey, namesSecret } from '../telemetry/utils.js';

const TLDS =
  'com|net|org|io|dev|cloud|app|co|edu|gov|mil|int|info|biz|xyz|me|us|eu|uk|de|fr|nl|ch|se|no|fi|es|it|pl|ru|cn|jp|kr|in|br|ca|au|nz|tr|asia|online|site|tech|ai|sh';

const PEM = /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?(?:-----END [A-Z0-9 ]+-----|$)/g;
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>)\]]+/gi;
const EMAIL = /[^\s@'"<>]+@[^\s@'"<>]+\.[^\s@'"<>.,;:)]+/g;
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const PREFIXED_TOKEN = /\b(?:rdt_|sk-|ghp_|gho_|xox[abprs]-)[A-Za-z0-9_-]{8,}/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const LONG_RUN = /(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_-]{32,}={0,2}(?![A-Za-z0-9+/_=-])/g;
// The key may sit in matching quotes (JSON, Python dicts); an auth scheme word ahead of a credential is
// part of the value, so "Authorization: Bearer abc" masks the credential whatever its length.
const KEY_VALUE =
  /(["']?)\b([A-Za-z][A-Za-z0-9_.-]*)\1(\s*[=:]\s*)("[^"]*"|'[^']*'|(?:(?:Bearer|Basic|Digest|Token|Negotiate)\s+)?[^\s,;&"']+)/g;
const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g;
const IPV6_FULL = /\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi;
const IPV6_COMPRESSED =
  /(?<![0-9a-z:])(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6}(?![0-9a-z:])|(?<![0-9a-z:])(?:[0-9a-f]{1,4}:){1,7}:(?![0-9a-z:])|(?<![0-9a-z:])::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}(?![0-9a-z:])/gi;
const HOSTNAME = new RegExp(
  `\\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLDS}|local|lan|internal)\\b`,
  'gi'
);
const HOME_UNIX = /\/(?:home|Users)\/[^/\s'"]+/g;
const HOME_WIN = /[A-Za-z]:\\Users\\[^\\\s'"]+/gi;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ScrubOptions {
  /** Effective home directory to replace (for example os.homedir()). */
  homeDir?: string;
}

// A counter or size beside a secret-sounding word ("token_count") carries no secret, but only when the
// value is a number: "api_key_size: sk_live_..." still holds a credential.
const NUMERIC_VALUE = /^["']?\d[\d.,_]*["']?[}\])]*$/;

function isSecretKey(key: string, value: string): boolean {
  return NUMERIC_VALUE.test(value) ? isSensitiveKey(key) : namesSecret(key);
}

function scrubKeyValues(text: string): string {
  // A plain key's value is scanned again: in "Got: password=x" the "Got" pair would otherwise take
  // the password pair whole as its value and leave the secret in place.
  return text.replace(
    KEY_VALUE,
    (match, quote: string, key: string, sep: string, value: string) => {
      if (isSecretKey(key, value)) return `${quote}${key}${quote}${sep}<redacted>`;
      const inner = scrubKeyValues(value);
      return inner === value ? match : `${quote}${key}${quote}${sep}${inner}`;
    }
  );
}

/**
 * Redact only what is secret or names a person: keys, tokens, passwords and emails. Hosts, addresses,
 * ids and hashes stay readable, which an operator's own log lines need. URLs stay too, so a caller
 * whose URLs can carry a secret cuts their query first.
 */
export function scrubSecrets(input: string): string {
  let out = input;
  out = out.replace(PEM, '<pem>');
  out = out.replace(BEARER, '$1 <token>');
  out = out.replace(JWT, '<token>');
  out = out.replace(PREFIXED_TOKEN, '<token>');
  out = scrubKeyValues(out);
  return out.replace(EMAIL, '<email>');
}

/**
 * Redact tokens, keys, passwords, hostnames, IPs, emails, URLs and home paths.
 * Order matters: structured shapes go before the generic ones so that a URL is
 * replaced as a whole rather than piecewise.
 */
export function scrubText(input: string, options: ScrubOptions = {}): string {
  let out = input;
  out = out.replace(PEM, '<pem>');
  out = out.replace(URL_RE, '<url:host-redacted>');
  out = scrubSecrets(out);
  if (options.homeDir && options.homeDir.length > 1) {
    out = out.replace(new RegExp(escapeRegExp(options.homeDir), 'g'), '<home>');
  }
  out = out.replace(HOME_UNIX, '<home>').replace(HOME_WIN, '<home>');
  out = out.replace(IPV6_FULL, '<ip>').replace(IPV6_COMPRESSED, '<ip>');
  out = out.replace(IPV4, '<ip>');
  out = out.replace(HOSTNAME, '<host>');
  out = out.replace(LONG_RUN, '<token>');
  return out;
}
