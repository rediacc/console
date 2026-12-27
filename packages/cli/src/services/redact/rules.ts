/**
 * The pattern rules of the redactor: the shape table, the secret-flag rule, the key-value rule
 * and the URL userinfo rule, each finding candidate regions of a text, plus the never-redact
 * list that keeps the names, ids, digests and public keys the model needs. The key-name test
 * reuses the shared rule (`namesSecret`, `isSensitiveKey`) the feedback scrubber and telemetry use.
 */
import { isSensitiveKey, namesSecret } from '@rediacc/shared/telemetry/utils';

/** A region of the scanned text to mask, with the label its placeholder carries. */
export interface Candidate {
  start: number;
  end: number;
  label: string;
  /** Exact values outrank shapes, which outrank the key-value and flag rules. */
  priority: number;
}

export const PRIORITY_EXACT = 3;
const PRIORITY_SHAPE = 2;
export const PRIORITY_CONTEXT = 1;

interface Shape {
  label: string;
  pattern: RegExp;
  /** The capture group to mask; the whole match when omitted. */
  group?: number;
  /** A further test of the masked text; the match is kept when omitted. */
  accept?: (masked: string) => boolean;
}

/** `Basic <base64>` is a credential only when it decodes to `user:password`. */
function isBasicCredential(value: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const decoded = Buffer.from(value, 'base64').toString('utf8');
  return /^[\x20-\x7e]+:[\x20-\x7e]*$/.test(decoded);
}

/** A bearer token carries a digit or a token punctuation mark, unlike a plain word after "Bearer". */
function isBearerToken(value: string): boolean {
  return value.length >= 12 && /[0-9._~+/=-]/.test(value);
}

/**
 * High-confidence token shapes. Public material (PEM public keys and certificates, Stripe
 * publishable keys, SSH public keys) is deliberately absent.
 */
const SHAPES: readonly Shape[] = [
  {
    label: 'private-key',
    pattern:
      /-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?(?:-----END \1-----|$)/g,
  },
  { label: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g },
  {
    label: 'bearer',
    pattern: /\bBearer[ \t]+([A-Za-z0-9._~+/=-]+)/g,
    group: 1,
    accept: isBearerToken,
  },
  {
    label: 'basic-auth',
    pattern: /\bBasic[ \t]+([A-Za-z0-9+/]{8,}={0,2})/g,
    group: 1,
    accept: isBasicCredential,
  },
  { label: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  {
    label: 'github-token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g,
  },
  { label: 'slack-token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { label: 'stripe-key', pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { label: 'stripe-webhook-secret', pattern: /\bwhsec_[A-Za-z0-9]{24,}/g },
  { label: 'api-key', pattern: /\bsk-(?:proj-|ant-(?:api\d\d-)?)?[A-Za-z0-9_-]{20,}/g },
  { label: 'gitlab-token', pattern: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { label: 'rediacc-token', pattern: /\brdt_[A-Za-z0-9_-]{16,}/g },
  { label: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}/g },
  { label: 'npm-token', pattern: /\bnpm_[A-Za-z0-9]{36}/g },
  {
    label: 'password-hash',
    pattern:
      /\$apr1\$[./0-9A-Za-z]{1,8}\$[./0-9A-Za-z]{22}|\$2[aby]?\$\d{2}\$[./A-Za-z0-9]{53}|\$[56]\$(?:rounds=\d+\$)?[./0-9A-Za-z]{1,16}\$[./0-9A-Za-z]{43,86}|\{SHA\}[A-Za-z0-9+/]{27}=/g,
  },
];

/** "requirepass", "masterpass", "pass": a word closing in "pass" names a password, bar these. */
const NON_SECRET_PASS_WORDS = new Set([
  'bypass',
  'compass',
  'overpass',
  'surpass',
  'trespass',
  'underpass',
]);

/**
 * A word in a key that says the value describes a secret rather than being one: its name, id,
 * digest, mode or location. "secret_name", "keyId" and "ssh_pub_key" are kept.
 */
const DESCRIBING_WORDS = new Set([
  'name',
  'id',
  'digest',
  'fingerprint',
  'fp',
  'mode',
  'type',
  'kind',
  'path',
  'file',
  'dir',
  'public',
  'pub',
  'version',
  'expiry',
  'expire',
  'expires',
  'ttl',
  'algorithm',
  'alg',
  'scope',
  'hint',
  'label',
  'field',
  'url',
  'endpoint',
  'host',
  'user',
  'username',
]);

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Words that name a secret here and are too short or too common for the shared list. */
const SECRET_SHORT_WORDS = new Set(['pw', 'salt', 'pepper']);

/** Does `key` name a secret, judged with the value it holds? */
export function keyNamesSecret(
  key: string,
  value: string,
  secretNames: ReadonlySet<string>
): boolean {
  const lower = key.toLowerCase();
  if (
    secretNames.has(lower) ||
    (lower.startsWith('rediacc_secret_') && secretNames.has(lower.slice(15)))
  ) {
    return true;
  }
  const words = keyWords(key);
  if (words.some((w) => DESCRIBING_WORDS.has(w))) return false;
  if (/^\d[\d.,_]*$/.test(value)) return isSensitiveKey(key);
  return (
    namesSecret(key) ||
    words.some(
      (w) => SECRET_SHORT_WORDS.has(w) || (w.endsWith('pass') && !NON_SECRET_PASS_WORDS.has(w))
    )
  );
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIXED_DIGEST = /^(?:sha1|sha224|sha256|sha384|sha512|md5|blake2b|blake3):[0-9a-f]{16,}$/i;
const SSH_FINGERPRINT = /^(?:SHA256|MD5):[A-Za-z0-9+/:=]{16,}$/;
const PUBLIC_KEY_WORD =
  /^(?:ssh-(?:rsa|dss|ed25519|ed448)|ecdsa-sha2-nistp\d+|sk-ssh-ed25519@openssh\.com)$/;
const ENV_NAME = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;
/** A bare key whose value, in a secret listing, is the secret's name: `{"key": "DB_PASSWORD"}`. */
const BARE_NAME_KEY = /^(?:key|keys|secret|secrets)$/i;
const NON_VALUES = new Set([
  '',
  'true',
  'false',
  'null',
  'none',
  'nil',
  'undefined',
  'yes',
  'no',
  '***',
  '__redacted__',
  '<redacted>',
]);

/**
 * The never-redact list as it applies to a value under a secret-sounding key: GUIDs, digests,
 * fingerprints, public key words, paths, the placeholders and markers of other redactors, and
 * a secret name (a registered one, or an env-name shape under a bare `key` such as
 * `"key": "DB_PASSWORD"`).
 */
export function isKeptValue(
  value: string,
  secretNames: ReadonlySet<string>,
  key?: string
): boolean {
  if (NON_VALUES.has(value.toLowerCase())) return true;
  if (value.startsWith('<redacted') || value.startsWith('⟦secret:')) return true;
  if (GUID.test(value) || PREFIXED_DIGEST.test(value) || SSH_FINGERPRINT.test(value)) return true;
  if (PUBLIC_KEY_WORD.test(value)) return true;
  if (/^(?:\/|~\/|\.\.?\/)/.test(value)) return true;
  if (secretNames.has(value.toLowerCase())) return true;
  if (key !== undefined && BARE_NAME_KEY.test(key) && ENV_NAME.test(value)) return true;
  return false;
}

/** The candidate one shape match yields, or null when its accept test refuses it. */
function shapeCandidate(shape: Shape, match: RegExpMatchArray): Candidate | null {
  const whole = match[0];
  const masked = shape.group === undefined ? whole : match[shape.group];
  if (!masked || (shape.accept && !shape.accept(masked))) return null;
  const start = (match.index ?? 0) + (shape.group === undefined ? 0 : whole.lastIndexOf(masked));
  return { start, end: start + masked.length, label: shape.label, priority: PRIORITY_SHAPE };
}

/** Every shape-table match in `text`. */
export function shapeCandidates(text: string): Candidate[] {
  return SHAPES.flatMap((shape) =>
    [...text.matchAll(shape.pattern)]
      .map((match) => shapeCandidate(shape, match))
      .filter((c): c is Candidate => c !== null)
  );
}

/** `scheme://user:PASSWORD@host`: the password part only. */
const USERINFO = /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"<>]*:([^\s/@'"<>]+)@/gi;

export function userinfoCandidates(text: string): Candidate[] {
  const out: Candidate[] = [];
  for (const match of text.matchAll(USERINFO)) {
    const password = match[1]!;
    const start = match.index + match[0].length - 1 - password.length;
    out.push({
      start,
      end: start + password.length,
      label: 'url-password',
      priority: PRIORITY_CONTEXT,
    });
  }
  return out;
}

/** A command-line flag with a secret-sounding name and its value: `--requirepass X`, `--token=X`. */
const SECRET_FLAG =
  /(?<![\w-])--([A-Za-z][A-Za-z0-9-]*)(=|[ \t]+)("[^"\n]*"|'[^'\n]*'|[^\s"',;]+)/g;

export function flagCandidates(text: string, secretNames: ReadonlySet<string>): Candidate[] {
  const out: Candidate[] = [];
  for (const match of text.matchAll(SECRET_FLAG)) {
    const [whole, flag, , rawValue] = match as unknown as [string, string, string, string];
    const quoted = /^["']/.test(rawValue);
    const value = quoted ? rawValue.slice(1, -1) : rawValue;
    if (value.startsWith('-') || isKeptValue(value, secretNames)) continue;
    if (!keyNamesSecret(flag, value, secretNames)) continue;
    const start = match.index + whole.length - rawValue.length + (quoted ? 1 : 0);
    out.push({ start, end: start + value.length, label: 'flag-value', priority: PRIORITY_CONTEXT });
  }
  return out;
}

// The key may sit in matching quotes (JSON, Python dicts); an auth scheme word ahead of a
// credential stays readable, only the credential is masked.
const KEY_VALUE =
  /(["']?)\b([A-Za-z_][A-Za-z0-9_.-]*)\1([ \t]*[=:][ \t]*)("[^"\n]*"|'[^'\n]*'|(?:(?:Bearer|Basic|Digest|Token|Negotiate)[ \t]+)?[^\s,;&"'}\]]+)/g;
const SCHEME = /^(?:Bearer|Basic|Digest|Token|Negotiate)[ \t]+/;
const SCHEME_WORD = /^(?:Bearer|Basic|Digest|Token|Negotiate)$/;

/** A pair's value as masking sees it: quotes and an auth scheme word stripped. */
interface PairValue {
  value: string;
  /** Offset of `value` inside the raw matched value. */
  skip: number;
  /** A bare scheme word with no credential after it. */
  schemeOnly: boolean;
}

function pairValueOf(rawValue: string): PairValue {
  if (/^["']/.test(rawValue)) return { value: rawValue.slice(1, -1), skip: 1, schemeOnly: false };
  const scheme = SCHEME.exec(rawValue);
  if (scheme) {
    return { value: rawValue.slice(scheme[0].length), skip: scheme[0].length, schemeOnly: false };
  }
  return { value: rawValue, skip: 0, schemeOnly: SCHEME_WORD.test(rawValue) };
}

/**
 * `KEY=value`, `key: value` and `"key": "value"` pairs whose key names a secret or a registered
 * secret, or whose value is a known value shorter than the exact-match minimum. A pair whose key
 * names nothing secret has its value scanned again, so `Got: password=x` still masks `x`.
 */
export function keyValueCandidates(
  text: string,
  secretNames: ReadonlySet<string>,
  shortValues: ReadonlySet<string>,
  offset = 0
): Candidate[] {
  const out: Candidate[] = [];
  for (const match of text.matchAll(KEY_VALUE)) {
    const [whole, , key, , rawValue] = match as unknown as [string, string, string, string, string];
    const { value, skip, schemeOnly } = pairValueOf(rawValue);
    // A scheme word whose credential is already masked (or absent) is not itself a value.
    if (value === '' || schemeOnly) continue;
    const start = offset + match.index + whole.length - rawValue.length + skip;
    const secret =
      shortValues.has(value) ||
      (!isKeptValue(value, secretNames, key) && keyNamesSecret(key, value, secretNames));
    if (secret) {
      out.push({
        start,
        end: start + value.length,
        label: 'key-value',
        priority: PRIORITY_CONTEXT,
      });
    } else {
      out.push(...keyValueCandidates(value, secretNames, shortValues, start));
    }
  }
  return out;
}
