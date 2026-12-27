/**
 * The pattern rules of the redactor: the shape table, the secret-flag rule, the key-value rule
 * and the URL userinfo rule, each finding candidate regions of a text, plus the never-redact
 * list that keeps the names, ids, digests and public keys the model needs. The key-name test
 * reuses the shared rule (`namesSecret`, `isSensitiveKey`) the feedback scrubber and telemetry use.
 */

import { isSensitiveKey, namesSecret } from '@rediacc/shared/telemetry/utils';
import { innerSecrets } from './containers.js';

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
  // The end of a key whose first line was cut off, and lines of one without either: nobody reads those.
  {
    label: 'private-key',
    pattern:
      /(?<![A-Za-z0-9+/=])(?:[A-Za-z0-9+/=]{16,80}\r?\n){1,400}-----END (?:[A-Z0-9]+ ){0,4}PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    label: 'encoded-data',
    pattern:
      /(?:-----BEGIN [A-Z ]{0,40}(?:CERTIFICATE|PUBLIC KEY)-----\r?\n)?(?<![A-Za-z0-9+/=])(?:[A-Za-z0-9+/]{64}\r?\n){3,}(?:[A-Za-z0-9+/]{1,64}={0,2})?/g,
    // A certificate and a public key are for everybody, and lines of hex are checksums.
    accept: (value) => !value.startsWith('-----') && !/^[0-9a-f\s]+$/i.test(value),
  },
  // A file as `repo cat` leaves it in the record of its job, and any other text that long without a break.
  { label: 'file-content', pattern: /\bRDC_CAT_B64:([A-Za-z0-9+/=]+)/g, group: 1 },
  {
    label: 'encoded-data',
    pattern: /(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{1000,}={0,2}/g,
    accept: (value) => /\d/.test(value) && /[a-z]/.test(value) && /[A-Z]/.test(value),
  },
  { label: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{5,2048}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g },
  {
    label: 'bearer',
    pattern: /\bBearer[ \t]+([A-Za-z0-9._~+/=-]+)/gi,
    group: 1,
    accept: isBearerToken,
  },
  {
    label: 'basic-auth',
    pattern: /\bBasic[ \t]+([A-Za-z0-9+/]{8,}={0,2})/gi,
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
  'state',
  'status',
  'created',
  'updated',
  'enabled',
  'port',
  'source',
  'target',
  'uid',
  'gid',
]);

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** A word that names a secret by itself, where "key" may name a column or a cache entry as well. */
const PLAIN_SECRET = /pass(?:word|wd|phrase|code)?s?$|secret|token|credential/;

/** Whether `key` holds a word about a secret (its name, its file, its age) and not the secret. */
export function describesSecret(key: string): boolean {
  const words = keyWords(key);
  if (words.includes('public') || words.includes('pub')) return true;
  // "password_file" describes one; "user_password" is one, whose word before says whose it is.
  const last = words.findLastIndex((word) => PLAIN_SECRET.test(word));
  return words.slice(last + 1).some((word) => DESCRIBING_WORDS.has(word));
}

/** Whether `key` names secrets so plainly that a list or an object under it holds them. */
export const holdsSecrets = (key: string): boolean =>
  keyWords(key).some((word) => PLAIN_SECRET.test(word) && !NON_SECRET_PASS_WORDS.has(word)) &&
  !describesSecret(key);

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
  if (describesSecret(key)) return false;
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
export const NON_VALUES = new Set([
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

/** The name of a variable that holds the value elsewhere; one with a default in it (`${A:-x}`) shows that default. */
const REFERENCE =
  /^\$(?:\{\{[ \t]{0,8}([A-Za-z_][\w-]*(?:\.[\w-]+){0,8})[ \t]{0,8}\}\}|\{([A-Za-z_]\w*)\}|([A-Z]+(?:_[A-Z0-9]+)+))$/;

/** A name somebody chose: words in one spelling, with digits only beside an underscore or a dash. */
function isChosenName(name: string): boolean {
  const hasDigit = /\d/.test(name);
  const turns = name.match(/[a-z][A-Z]/g)?.length ?? 0;
  return name.length <= 64 && turns < 4 && (!hasDigit || /[_-]/.test(name));
}

/** Whether `value` only names a variable. A real value in its clothes, such as `${kR7vQ2mZx9Lw}`, is none. */
function isReference(value: string): boolean {
  const [, dotted, braced, bare] = REFERENCE.exec(value) ?? [];
  const name = dotted ?? braced ?? bare;
  return name?.split('.').every(isChosenName) === true;
}

/** What anybody may read: ids, digests, fingerprints, the words of a public key, the name of a variable. */
const OPEN_FORMS = [GUID, PREFIXED_DIGEST, SSH_FINGERPRINT, PUBLIC_KEY_WORD];

/** Where files of secrets and settings stand on a server. */
const KNOWN_ROOT = /^(?:~|\.\.?|\/(?:run\/secrets|etc|var|home|root|mnt|opt|usr|srv))\//;

/** Whether `value` is a path: under the plain name of a secret only one at a known place, since a password may begin with a slash. */
const isPath = (value: string, key?: string): boolean =>
  KNOWN_ROOT.test(value) ||
  (/^\/[\w.@-]+\/[\w.@/-]*$/.test(value) && (key === undefined || !holdsSecrets(key)));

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
  if (OPEN_FORMS.some((one) => one.test(value)) || isReference(value)) return true;
  if (isPath(value, key)) return true;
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
const USERINFO = /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@'"<>]{0,256}:([^\s/@'"<>]{1,1024})@/gi;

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

// The key may sit in matching quotes (JSON, Python dicts). A name longer than this is none, and the bound keeps a
// text without any pair from being read once for each of its words.
const KEY_HEAD =
  /(["']?)\b([A-Za-z_][A-Za-z0-9_.-]{0,127})\1[ \t\u00a0]*(?:={1,3}|:(?!=))(?!>)[ \t\u00a0]*/g;
// An auth scheme word ahead of a credential stays readable, only the credential is masked.
const VALUE =
  /"(?:\\.|[^"\\\n])*"|"[^"\n]*"|'(?:\\.|[^'\\\n])*'|'[^'\n]*'|(?:(?:Bearer|Basic|Digest|Token|Negotiate)[ \t]+)?[^\s,;&"'}\]]+/iy;
const SCHEME = /^(?:Bearer|Basic|Digest|Token|Negotiate)[ \t]+/i;
const SCHEME_WORD = /^(?:Bearer|Basic|Digest|Token|Negotiate)$/i;
/** A variable in the place of a value: `${A}`, `${{ secrets.A }}`. */
const REFERENCE_AHEAD = /\$\{(?:\{[^{}\n]{1,200}\}\}|[A-Za-z_]\w{0,127}\})(?=[,;]?(?:\s|$))/y;
const STUCK_VALUE = /\$\{[^\s"']*/y;
/** A list or an object, whose brackets are no part of a value. */
// A part that is hidden already is blank (redactor.ts), so a comma can come first.
const CONTAINER = /[[{]\s*(?:["'[\]{},\d-]|$)/y;

/** A pair's value as masking sees it: quotes and an auth scheme word stripped. */
interface PairValue {
  value: string;
  /** Where `value` starts in the text. */
  start: number;
}

/** The value of a pair at `at`; undefined where there is none, or a scheme word whose credential is masked already. */
function pairValueAt(text: string, at: number): PairValue | undefined {
  REFERENCE_AHEAD.lastIndex = at;
  const ahead = REFERENCE_AHEAD.exec(text)?.[0];
  if (ahead !== undefined) {
    return isReference(ahead) ? undefined : { value: ahead, start: at };
  }
  // What sticks to a variable belongs to the value: `${X}hunter2`.
  const reader = text.startsWith('${', at) ? STUCK_VALUE : VALUE;
  reader.lastIndex = at;
  const raw = reader.exec(text)?.[0];
  if (raw === undefined) return undefined;
  if (/^["']/.test(raw)) return { value: raw.slice(1, -1), start: at + 1 };
  if (SCHEME_WORD.test(raw) || /^\\+$/.test(raw)) return undefined;
  const skip = SCHEME.exec(raw)?.[0].length ?? 0;
  return { value: raw.slice(skip), start: at + skip };
}

/** Whether a pair is worth reading its value: its name may name a secret, or a short known value follows. */
function mayHoldSecret(
  key: string,
  ahead: string,
  secretNames: ReadonlySet<string>,
  shortValues: ReadonlySet<string>
): boolean {
  if (keyNamesSecret(key, 'x', secretNames)) return true;
  const word = /^["']?([^\s,;&"'}\]]*)/.exec(ahead)?.[1] ?? '';
  return shortValues.has(word);
}

const isContainer = (text: string, at: number): boolean => {
  CONTAINER.lastIndex = at;
  return CONTAINER.test(text);
};

/**
 * `KEY=value`, `key: value` and `"key": "value"` pairs whose key names a secret or a registered secret, or whose value
 * is a known value shorter than the exact-match minimum. After a pair whose key names nothing secret the reading goes
 * on at its value, so `Got: password=x` still masks `x`.
 */
export function keyValueCandidates(
  text: string,
  secretNames: ReadonlySet<string>,
  shortValues: ReadonlySet<string>
): Candidate[] {
  const out: Candidate[] = [];
  const head = new RegExp(KEY_HEAD.source, KEY_HEAD.flags);
  for (let match = head.exec(text); match; match = head.exec(text)) {
    const key = match[2] ?? '';
    const at = head.lastIndex;
    if (!mayHoldSecret(key, text.slice(at, at + 16), secretNames, shortValues)) continue;
    const found = secretsAt(text, at, key, secretNames, shortValues);
    for (const { start, end } of found.masked) {
      out.push({ start, end, label: 'key-value', priority: PRIORITY_CONTEXT });
    }
    head.lastIndex = found.next;
  }
  return out;
}

/** What is masked of the value at `at`, and where the reading goes on. */
function secretsAt(
  text: string,
  at: number,
  key: string,
  secretNames: ReadonlySet<string>,
  shortValues: ReadonlySet<string>
): { masked: { start: number; end: number }[]; next: number } {
  if (isContainer(text, at)) {
    if (!holdsSecrets(key)) return { masked: [], next: at };
    // Read once: a container inside it does not start a reading of its own.
    const { found: masked, end: next } = innerSecrets(text, at, key, secretNames);
    return { masked, next };
  }
  const found = pairValueAt(text, at);
  if (!found || found.value === '') return { masked: [], next: at };
  const { value, start } = found;
  if (!shortValues.has(value) && !isPairSecret(key, value, secretNames)) {
    return { masked: [], next: at };
  }
  const end = start + value.length;
  return { masked: [{ start, end }], next: end };
}

/** Whether `value` under the name `key` is a secret. */
export const isPairSecret = (
  key: string,
  value: string,
  secretNames: ReadonlySet<string>
): boolean => !isKeptValue(value, secretNames, key) && keyNamesSecret(key, value, secretNames);
