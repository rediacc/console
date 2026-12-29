import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { describe, expect, it } from 'vitest';
import { truncateHeadTail, UNTRUSTED_OUTPUT_LIMIT_BYTES } from '../../ai/untrusted.js';
import { createRedactor, type KnownSecret, placeholderOf } from '../redactor.js';
import { secretSpellings } from '../spellings.js';
import {
  CLOUD_TOKEN,
  DB_PASSWORD,
  LEAK_CASES,
  LUKS_CREDENTIAL,
  NEVER_REDACT,
  SHORT_SECRET,
  SPLIT_STREAMS,
} from './corpus.js';

const KNOWN: KnownSecret[] = [
  { value: DB_PASSWORD, label: 'repo/shop/secrets/DB_PASSWORD' },
  { value: CLOUD_TOKEN, label: 'cloud/hetzner/apiToken' },
  { value: LUKS_CREDENTIAL, label: 'repo/shop/credential' },
  { value: SHORT_SECRET, label: 'repo/shop/secrets/PIN' },
];

function sessionRedactor() {
  return createRedactor({ secrets: KNOWN, secretNames: ['DB_PASSWORD', 'PIN', 'LICENSE_SEAT'] });
}

describe('the leak corpus', () => {
  for (const leak of LEAK_CASES) {
    it(`masks every secret in: ${leak.name}`, () => {
      const out = sessionRedactor().redact(leak.printed);
      for (const secret of leak.secrets) expect(out).not.toContain(secret);
      for (const kept of leak.kept) expect(out).toContain(kept);
      expect(out).toContain('⟦secret:');
    });
  }

  it('masks a bare known value that no shape or key rule catches', () => {
    expect(sessionRedactor().redact(`${DB_PASSWORD}\n`)).toBe(
      `${placeholderOf('repo/shop/secrets/DB_PASSWORD')}\n`
    );
  });

  it('masks the password part of URL userinfo only', () => {
    const out = createRedactor().redact('remote smb://backup:Gq7wPz3xNc@nas.lan/share');
    expect(out).toBe(`remote smb://backup:${placeholderOf('url-password')}@nas.lan/share`);
  });

  it('keeps the auth scheme word ahead of a credential', () => {
    const out = createRedactor().redact('Authorization: Basic YWRtaW46c2VjcmV0cGFzcw==');
    expect(out).toContain('Authorization: Basic ⟦secret:');
    expect(out).not.toContain('YWRtaW46c2VjcmV0cGFzcw');
  });
});

describe('the spellings of a known value', () => {
  it('masks every spelling the form path matched, plus JSON-escaped and shell-quoted forms', () => {
    const bytes = Buffer.from(LUKS_CREDENTIAL, 'utf8');
    const spelled = [
      LUKS_CREDENTIAL,
      bytes.toString('base64'),
      bytes.toString('base64').replace(/=+$/, ''),
      bytes.toString('base64url'),
      encodeURIComponent(LUKS_CREDENTIAL),
      JSON.stringify(LUKS_CREDENTIAL).slice(1, -1),
      `'${LUKS_CREDENTIAL.replace(/'/g, `'\\''`)}'`,
      Buffer.from(`${LUKS_CREDENTIAL}\n`, 'utf8').toString('base64'),
    ];
    for (const spelling of spelled) expect(secretSpellings(LUKS_CREDENTIAL)).toContain(spelling);
    const redactor = sessionRedactor();
    for (const spelling of spelled) {
      const out = redactor.redact(`echo [${spelling}] done`);
      expect(out, spelling).not.toContain(spelling);
      expect(out).toContain('echo [');
      expect(out).toContain('] done');
    }
  });

  it.each([
    ['a quote', "harbour'lantern"],
    ['a line break', 'harbour\nlantern'],
    ['a control character', 'harbour\u001blantern'],
    ['all of them and a backslash', "harbour'\\\n\tlan\u0007tern"],
  ])('masks a value with %s on the line shown for a command', (_, value) => {
    const redactor = createRedactor({ secrets: [{ value, label: 'repo/shop/secrets/WORD' }] });
    for (const text of [value, `echo ${value} | cat`, `echo ${value} \u001b[0m`, `it's ${value}`]) {
      const shown = redactor.redact(
        cliLineOf({ pathKey: 'repo exec', params: { user: text }, positionals: { cmd: text } })
      );
      expect(shown).not.toMatch(/harbour|tern/);
      expect(shown.split(placeholderOf('repo/shop/secrets/WORD'))).toHaveLength(3);
    }
  });

  it('orders spellings longest first so a longer spelling is never cut by a shorter one', () => {
    const list = secretSpellings(LUKS_CREDENTIAL);
    for (let i = 1; i < list.length; i++)
      expect(list[i - 1]!.length).toBeGreaterThanOrEqual(list[i]!.length);
  });
});

describe('the minimum length and registered secret names', () => {
  it('does not mask a short known value standing alone', () => {
    expect(sessionRedactor().redact(`build ${SHORT_SECRET} ok`)).toBe(`build ${SHORT_SECRET} ok`);
  });

  it('masks a short known value in a KEY=value position, whatever the key', () => {
    const out = sessionRedactor().redact(`APP_CODE=${SHORT_SECRET}\n`);
    expect(out).not.toContain(SHORT_SECRET);
    expect(out).toContain('APP_CODE=');
  });

  it('masks the value of every registered secret name, however the name sounds', () => {
    const out = sessionRedactor().redact(
      `LICENSE_SEAT=plainvalue42\n{"LICENSE_SEAT": "other-value-9"}\nREDIACC_SECRET_LICENSE_SEAT=x7x7x7x7`
    );
    expect(out).not.toContain('plainvalue42');
    expect(out).not.toContain('other-value-9');
    expect(out).not.toContain('x7x7x7x7');
    expect(out).toContain('LICENSE_SEAT=');
    expect(out).toContain('"LICENSE_SEAT": ');
  });

  it('a registered name standing as a value (a secret list) is kept', () => {
    const listing = '{"key":"LICENSE_SEAT","mode":"file"}';
    expect(sessionRedactor().redact(listing)).toBe(listing);
  });
});

describe('the never-redact control', () => {
  for (const text of NEVER_REDACT) {
    it(`passes unchanged: ${text.slice(0, 60)}`, () => {
      expect(sessionRedactor().redact(text)).toBe(text);
    });
  }

  it('an empty redactor passes ordinary output unchanged', () => {
    const plain = 'NAME   STATUS   PORTS\nweb    running  127.0.11.2:8080->80/tcp\n';
    expect(createRedactor().redact(plain)).toBe(plain);
  });
});

describe('spans over the input', () => {
  it('names each masked region of the raw text with its label', () => {
    const raw = `a ${DB_PASSWORD} b ${CLOUD_TOKEN}`;
    const { text, spans } = sessionRedactor().redactWithSpans(raw);
    expect(spans).toEqual([
      { start: 2, end: 2 + DB_PASSWORD.length, label: 'repo/shop/secrets/DB_PASSWORD' },
      {
        start: 5 + DB_PASSWORD.length,
        end: 5 + DB_PASSWORD.length + CLOUD_TOKEN.length,
        label: 'cloud/hetzner/apiToken',
      },
    ]);
    for (const span of spans)
      expect(KNOWN.map((k) => k.value)).toContain(raw.slice(span.start, span.end));
    expect(text).toBe(
      `a ${placeholderOf('repo/shop/secrets/DB_PASSWORD')} b ${placeholderOf('cloud/hetzner/apiToken')}`
    );
  });

  it('merges overlapping matches into one span so no half of a secret survives', () => {
    const { spans, text } = sessionRedactor().redactWithSpans(
      `DATABASE_URL=postgres://shop:${DB_PASSWORD}@db:5432/shop`
    );
    expect(spans).toHaveLength(1);
    expect(text).not.toContain(DB_PASSWORD.slice(0, 6));
  });
});

describe('the value list grows and is never narrowed', () => {
  it('a value added later is masked from then on', () => {
    const redactor = createRedactor();
    expect(redactor.redact(`v=${CLOUD_TOKEN.toLowerCase()}`)).toContain(CLOUD_TOKEN.toLowerCase());
    redactor.addSecrets([{ value: CLOUD_TOKEN.toLowerCase(), label: 'late' }]);
    expect(redactor.redact(`v ${CLOUD_TOKEN.toLowerCase()}`)).toBe(`v ${placeholderOf('late')}`);
  });

  it('holds no public way to read the values back', () => {
    const redactor = sessionRedactor();
    expect(JSON.stringify(redactor)).not.toContain(DB_PASSWORD);
    expect(String(redactor)).not.toContain(DB_PASSWORD);
    expect(Object.keys(redactor)).toEqual([]);
  });
});

describe('redaction before truncation', () => {
  it('a value straddling the 16 KiB cut is masked whole before the cut', () => {
    const half = Math.floor(UNTRUSTED_OUTPUT_LIMIT_BYTES / 2);
    for (const offset of [-DB_PASSWORD.length + 1, -3, 0, 3]) {
      const filler = 'x'.repeat(half + offset - 1);
      const raw = `${filler} ${DB_PASSWORD} ${'y'.repeat(UNTRUSTED_OUTPUT_LIMIT_BYTES * 2)}`;
      const cut = truncateHeadTail(sessionRedactor().redact(raw));
      for (let len = 6; len <= DB_PASSWORD.length; len++) {
        expect(cut).not.toContain(DB_PASSWORD.slice(0, len));
        expect(cut).not.toContain(DB_PASSWORD.slice(-len));
      }
    }
  });

  it('a value at the tail boundary is masked whole too', () => {
    const raw = `${'a'.repeat(UNTRUSTED_OUTPUT_LIMIT_BYTES * 3)} ${DB_PASSWORD} ${'b'.repeat(UNTRUSTED_OUTPUT_LIMIT_BYTES / 2 - 12)}`;
    const cut = truncateHeadTail(sessionRedactor().redact(raw));
    expect(cut).not.toContain(DB_PASSWORD.slice(-8));
  });
});

/**
 * The consumer's contract: output arrives in chunks, each arrival is added to the buffer, and the
 * redactor masks the buffer as it stands (the fence never redacts a lone chunk). Returns the
 * masked buffer after every arrival.
 */
function maskedAfterEachArrival(
  redactor: ReturnType<typeof sessionRedactor>,
  chunks: readonly string[]
): string[] {
  let buffer = '';
  return chunks.map((chunk) => {
    buffer += chunk;
    return redactor.redact(buffer);
  });
}

/** True when `text` holds the whole secret or a run of at least 6 characters from either end of it. */
function leaksFragment(text: string, secret: string): boolean {
  for (let len = 6; len <= secret.length; len++) {
    if (text.includes(secret.slice(0, len)) || text.includes(secret.slice(-len))) return true;
  }
  return false;
}

/** The defect a streaming consumer must not have: each chunk masked alone, then joined. */
function maskedChunkByChunk(
  redactor: ReturnType<typeof sessionRedactor>,
  chunks: readonly string[]
): string {
  return chunks.map((chunk) => redactor.redact(chunk)).join('');
}

/**
 * The secrets a first arrival (the text up to `cut`) still shows whole. The one exemption is an unterminated URL
 * password that ends exactly at the cut: it cannot be recognised before its '@' arrives. A complete secret of any
 * other shape that ends at the cut is not exempt.
 */
function exposedAtFirstArrival(
  whole: string,
  secrets: readonly string[],
  cut: number,
  intermediate: string
): string[] {
  return secrets.filter((secret) => {
    const start = whole.indexOf(secret);
    const endsAtCut = start + secret.length === cut;
    const unterminatedUrlPassword = endsAtCut && /:\/\/[^\s/@:]+:$/.test(whole.slice(0, start));
    return !unterminatedUrlPassword && intermediate.includes(secret);
  });
}

/**
 * One two-chunk split of `stream`: asserts the streamed path against `reference`, and says whether
 * masking each chunk alone leaks a fragment at this cut.
 */
function checkSplit(
  stream: (typeof SPLIT_STREAMS)[number],
  reference: string,
  cut: number
): boolean {
  const whole = stream.whole;
  const chunks = [whole.slice(0, cut), whole.slice(cut)];
  const arrivals = maskedAfterEachArrival(sessionRedactor(), chunks);
  const last = arrivals[arrivals.length - 1]!;
  expect(last, `cut ${cut}`).toBe(reference);
  // The intermediate arrival never exposes a whole secret, except an unterminated URL password at the cut.
  expect(
    exposedAtFirstArrival(whole, stream.secrets, cut, arrivals[0]!),
    `cut ${cut} first arrival`
  ).toEqual([]);
  // The final arrival leaks no fragment either.
  for (const secret of stream.secrets)
    expect(leaksFragment(last, secret), `cut ${cut}`).toBe(false);
  const naive = maskedChunkByChunk(sessionRedactor(), chunks);
  return stream.secrets.some((secret) => leaksFragment(naive, secret));
}

describe('a secret split across chunks of a stream', () => {
  const passthrough = { redact: (text: string) => text } as ReturnType<typeof sessionRedactor>;
  const firstArrival = (
    stream: (typeof SPLIT_STREAMS)[number],
    cut: number,
    redactor: typeof passthrough
  ) => maskedAfterEachArrival(redactor, [stream.whole.slice(0, cut), stream.whole.slice(cut)])[0]!;

  it('control: the first-arrival check fails for a consumer that masks nothing', () => {
    const stream = SPLIT_STREAMS[0]!;
    const secret = stream.secrets[0]!;
    const cut = stream.whole.indexOf(secret) + secret.length + 1;
    const intermediate = firstArrival(stream, cut, passthrough);
    expect(exposedAtFirstArrival(stream.whole, stream.secrets, cut, intermediate)).toEqual([
      secret,
    ]);
  });

  it('control: a complete non-URL secret that ends at the cut is not exempt', () => {
    const stream = SPLIT_STREAMS[0]!;
    const secret = stream.secrets[0]!;
    const cut = stream.whole.indexOf(secret) + secret.length;
    const intermediate = firstArrival(stream, cut, passthrough);
    expect(exposedAtFirstArrival(stream.whole, stream.secrets, cut, intermediate)).toEqual([
      secret,
    ]);
  });

  it('control: an unterminated URL password at the cut is the one exemption', () => {
    const stream = SPLIT_STREAMS.find((candidate) => candidate.name.startsWith('a URL password'))!;
    const secret = stream.secrets[0]!;
    const cut = stream.whole.indexOf(secret) + secret.length;
    const intermediate = firstArrival(stream, cut, passthrough);
    expect(intermediate).toContain(secret);
    expect(exposedAtFirstArrival(stream.whole, stream.secrets, cut, intermediate)).toEqual([]);
  });

  for (const stream of SPLIT_STREAMS) {
    it(`is masked whole at every split point: ${stream.name}`, () => {
      const whole = stream.whole;
      const reference = sessionRedactor().redact(whole);
      for (const secret of stream.secrets) expect(reference).not.toContain(secret);
      let leakedChunkByChunk = false;
      for (let cut = 1; cut < whole.length; cut++) {
        if (checkSplit(stream, reference, cut)) leakedChunkByChunk = true;
      }
      // Control: the per-chunk path leaks at some cut, so the comparison above can fail.
      expect(leakedChunkByChunk, 'masking each chunk alone must leak at some cut').toBe(true);
    });

    it(`is masked whole when cut into three chunks: ${stream.name}`, () => {
      const whole = stream.whole;
      const reference = sessionRedactor().redact(whole);
      const step = Math.max(1, Math.floor(whole.length / 12));
      for (let first = 1; first < whole.length; first += step) {
        for (let second = first + 1; second < whole.length; second += step) {
          const chunks = [whole.slice(0, first), whole.slice(first, second), whole.slice(second)];
          const arrivals = maskedAfterEachArrival(sessionRedactor(), chunks);
          expect(arrivals[2], `cuts ${first},${second}`).toBe(reference);
        }
      }
    });
  }
});

/** A seeded generator, so a property failure reproduces from its seed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRAGMENTS = [
  ' ',
  '\n',
  '=',
  ': ',
  '"',
  "'",
  'PASSWORD',
  'token',
  'host',
  'db.internal',
  '://',
  'user:',
  '@',
  'Bearer ',
  'sk_live_',
  'AKIA',
  'ABCDEFGHIJKLMNOP',
  '--requirepass ',
  '{"secret": ',
  '}',
  '⟦secret:x⟧',
  '7f3c9a2e-1b4d-4e8f-9a6c-2d5e8f1a3b7c',
  'LICENSE_SEAT',
] as const;

/** A random text of fragments, spellings of known values and the short secret, from `seed`. */
function randomText(seed: number, spellings: readonly string[]): string {
  const next = rng(seed);
  const pick = (list: readonly string[]) => list[Math.floor(next() * list.length)]!;
  let text = '';
  const parts = 3 + Math.floor(next() * 25);
  for (let i = 0; i < parts; i++) {
    const roll = next();
    if (roll < 0.15) text += pick(spellings);
    else if (roll < 0.25) text += SHORT_SECRET;
    else text += pick(FRAGMENTS);
  }
  return text;
}

describe('properties', () => {
  it('redact(redact(x)) == redact(x) and no known value or spelling survives', () => {
    const values = KNOWN.map((k) => k.value).filter((v) => v.length >= 6);
    const spellings = values.flatMap(secretSpellings);
    for (let seed = 1; seed <= 400; seed++) {
      const text = randomText(seed, spellings);
      const redactor = sessionRedactor();
      const once = redactor.redact(text);
      expect(redactor.redact(once), `seed ${seed}: ${JSON.stringify(text)}`).toBe(once);
      for (const spelling of spellings) expect(once, `seed ${seed}`).not.toContain(spelling);
    }
  });

  it('redact(redact(x)) == redact(x) over every corpus text', () => {
    const texts = [
      ...LEAK_CASES.map((leak) => leak.printed),
      ...SPLIT_STREAMS.map((stream) => stream.whole),
      ...NEVER_REDACT,
    ];
    for (const text of texts) {
      const redactor = sessionRedactor();
      const once = redactor.redact(text);
      expect(redactor.redact(once), JSON.stringify(text.slice(0, 60))).toBe(once);
      expect(redactor.redactWithSpans(once).spans).toEqual([]);
    }
  });

  it('a 4 MiB output with hundreds of known values stays cheap', () => {
    const secrets: KnownSecret[] = Array.from({ length: 300 }, (_, i) => ({
      value: `val-${i.toString(36)}-${'Qz8'.repeat(4)}-${i}`,
      label: `v${i}`,
    }));
    const redactor = createRedactor({ secrets });
    const line = 'container web running 127.0.11.2:8080 /var/lib/app ok\n';
    const big = `${line.repeat(Math.ceil((4 * 1024 * 1024) / line.length))}${secrets[299]!.value}`;
    const started = performance.now();
    const out = redactor.redact(big);
    const elapsed = performance.now() - started;
    expect(out.endsWith(placeholderOf('v299'))).toBe(true);
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('the fence key', () => {
  it('is not changed by a write into the returned key or into the key it was given', () => {
    const given = Buffer.alloc(32, 3);
    const redactor = createRedactor({ fenceKey: given });
    redactor.fenceKey.fill(0);
    given.fill(9);
    expect(Buffer.from(redactor.fenceKey).equals(Buffer.alloc(32, 3))).toBe(true);
  });

  it('keeps the key it is given', () => {
    const key = Buffer.alloc(32, 3);
    expect(Buffer.from(createRedactor({ fenceKey: key }).fenceKey).equals(key)).toBe(true);
  });

  it('draws a fresh 32-byte key per redactor when none is given', () => {
    const a = createRedactor().fenceKey;
    const b = createRedactor().fenceKey;
    expect(a.byteLength).toBe(32);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});
