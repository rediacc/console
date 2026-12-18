/**
 * Writes the PQ1 known-answer fixtures and their sources.json manifest.
 *
 *   npx tsx src/pq-kat/__tests__/tools/build-fixtures.ts           # upstream vectors only
 *   npx tsx src/pq-kat/__tests__/tools/build-fixtures.ts --suite   # also mint a new rediacc suite
 *
 * Every upstream file is fetched at a pinned tag or commit and refused unless its
 * sha256 equals the pin below; the extract rule is recorded beside it. The rediacc
 * suite is minted once with Node's native WebCrypto (encapsulation and hedged
 * signing are randomised, so a re-mint changes every byte); without `--suite` the
 * committed suite is kept and only re-hashed.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  aeadKey,
  aeadName,
  hex,
  KEM_XWING,
  keySchedule,
  MLDSA,
  type ModernSubtle,
  nonceFor,
  SEAL_VERSION,
  type SuiteFixture,
  type SuiteSeal,
  type SuiteSig,
  toHex,
  XWING,
} from '../kat-core.js';
import {
  assertNodeFloor,
  COMMITTED_FIXTURES,
  type SourceEntry,
  type SourcesManifest,
} from '../kat-fixtures.js';

interface Upstream {
  id: string;
  file: string;
  url: string;
  upstreamSha256: string;
  extract: string;
  pick: (raw: string) => unknown;
}

/** The upstream content as fetched; the repo formatter may re-lay it out, so `sha256` can differ from `upstreamSha256`. */
const verbatim = (raw: string) => raw;

const UPSTREAM: Upstream[] = [
  {
    id: 'xwing-draft-11',
    file: 'xwing-draft-connolly-cfrg-xwing-kem-11.json',
    url: 'https://raw.githubusercontent.com/dconnolly/draft-connolly-cfrg-xwing-kem/draft-connolly-cfrg-xwing-kem-11/spec/test-vectors.json',
    upstreamSha256: '409efe197550b22985b4a0419418a0c5f2c2b193426c55bd998399ec8d3e614d',
    extract:
      'verbatim content laid out by biome (upstream bytes identical in the -05 through -11 tags)',
    pick: verbatim,
  },
  {
    id: 'xwing-draft-04',
    file: 'xwing-draft-connolly-cfrg-xwing-kem-04.json',
    url: 'https://raw.githubusercontent.com/dconnolly/draft-connolly-cfrg-xwing-kem/draft-connolly-cfrg-xwing-kem-04/spec/test-vectors.json',
    upstreamSha256: '480c16a9ca55c9112ef471c209554b3ddc1cc2c4ad05caecd4bc651223f8c2fe',
    extract:
      'verbatim content laid out by biome; a revision probe a -05+ implementation must not reproduce',
    pick: verbatim,
  },
  {
    id: 'hpke-pq-draft-05',
    file: 'hpke-pq-draft-ietf-hpke-pq-05-mlkem768x25519.json',
    url: 'https://raw.githubusercontent.com/hpkewg/hpke-pq/draft-ietf-hpke-pq-05/test-vectors.json',
    upstreamSha256: '35c59f4a0132e5631e50ac039d8ca3a72e99f5e92dfd94d45338d6ae243f613c',
    extract: 'entries with kem_id 25722 (0x647a, MLKEM768-X25519), fields unchanged',
    pick: (raw) => (JSON.parse(raw) as { kem_id: number }[]).filter((v) => v.kem_id === KEM_XWING),
  },
  {
    id: 'acvp-mldsa65-sigver',
    file: 'acvp-ml-dsa-65-sigver-fips204-external-pure.json',
    url: 'https://raw.githubusercontent.com/usnistgov/ACVP-Server/c719d09ba78c58c8a2083f0967c23fafb2e088bc/gen-val/json-files/ML-DSA-sigVer-FIPS204/internalProjection.json',
    upstreamSha256: '4854f7925098fab1a5d934ad9d18c7173588257fded326749977630d5fe9173a',
    extract:
      'testGroups where parameterSet=ML-DSA-65, signatureInterface=external, preHash=pure, externalMu=false; per test: tcId testPassed reason pk message context signature (sk dropped)',
    pick: (raw) => {
      const d = JSON.parse(raw) as {
        testGroups: {
          parameterSet: string;
          signatureInterface: string;
          preHash: string;
          externalMu: boolean;
          tests: Record<string, unknown>[];
        }[];
      };
      const groups = d.testGroups.filter(
        (g) =>
          g.parameterSet === 'ML-DSA-65' &&
          g.signatureInterface === 'external' &&
          g.preHash === 'pure' &&
          g.externalMu === false
      );
      if (groups.length !== 1)
        throw new Error(`expected one ML-DSA-65 external pure group, found ${groups.length}`);
      return groups[0]!.tests.map((t) => ({
        tcId: t.tcId,
        testPassed: t.testPassed,
        reason: t.reason,
        pk: t.pk,
        message: t.message,
        context: t.context,
        signature: t.signature,
      }));
    },
  },
];

const SUITE_FILE = 'rediacc-suite.json';
const sha256 = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const subtle = crypto.subtle as unknown as ModernSubtle & {
  encapsulateBits(
    a: { name: string },
    k: CryptoKey
  ): Promise<{ sharedKey: ArrayBuffer; ciphertext: ArrayBuffer }>;
  encrypt(a: object, k: CryptoKey, d: BufferSource): Promise<ArrayBuffer>;
};

async function seal(
  seed: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  pt: Uint8Array
): Promise<string> {
  const priv = await subtle.importKey('raw-seed', seed as BufferSource, { name: XWING }, true, [
    'decapsulateBits',
  ]);
  const pub = await subtle.getPublicKey(priv, ['encapsulateBits']);
  const { sharedKey, ciphertext } = await subtle.encapsulateBits({ name: XWING }, pub);
  const ctx = await keySchedule(subtle, new Uint8Array(sharedKey), KEM_XWING, 1, 2, info);
  const k = await aeadKey(subtle, 2, ctx.key, 'encrypt');
  const ct = await subtle.encrypt(
    { name: aeadName(2), iv: nonceFor(ctx.baseNonce, 0), additionalData: aad, tagLength: 128 },
    k,
    pt as BufferSource
  );
  return toHex(new Uint8Array([SEAL_VERSION])) + toHex(ciphertext) + toHex(ct);
}

async function mintSuite(): Promise<SuiteFixture> {
  const enc = new TextEncoder();
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const info = enc.encode('rediacc/kat/v2');
  // S1: aad = 0x02 || the v1 binding of the site, here a stand-in job binding.
  const aad = new Uint8Array([
    SEAL_VERSION,
    ...enc.encode('job:kat-nightly|repo:00000000-0000-4000-8000-000000000001'),
  ]);
  const pt = enc.encode('rediacc PQ1 known-answer plaintext');
  const blob = await seal(seed, info, aad, pt);
  const emptyBlob = await seal(seed, info, aad, new Uint8Array(0));
  const base = { seed: toHex(seed), info: toHex(info), aad: toHex(aad) };
  const b = hex(blob);
  const flippedAad = new Uint8Array(aad);
  flippedAad[aad.length - 1]! ^= 0x01;
  const v1 = new Uint8Array(b);
  v1[0] = 0x01;
  const seals: SuiteSeal[] = [
    {
      id: 'seal-text',
      ...base,
      blob,
      pt: toHex(pt),
      expect: 'open',
      reason: 'S1 v2 seal of a short text',
    },
    {
      id: 'seal-empty',
      ...base,
      blob: emptyBlob,
      pt: '',
      expect: 'open',
      reason: 'S1 v2 seal of an empty plaintext',
    },
    {
      id: 'reject-aad-flip',
      ...base,
      aad: toHex(flippedAad),
      blob,
      expect: 'reject',
      reason: 'last aad byte flipped',
    },
    {
      id: 'reject-info',
      ...base,
      info: toHex(enc.encode('rediacc/kat/v3')),
      blob,
      expect: 'reject',
      reason: 'info names another seal type',
    },
    {
      id: 'reject-version-01',
      ...base,
      blob: toHex(v1),
      expect: 'reject',
      reason: 'version byte 0x01',
    },
    {
      id: 'reject-truncated-enc',
      ...base,
      blob: toHex(b.subarray(0, 1 + 1000)),
      expect: 'reject',
      reason: 'blob cut inside enc',
    },
  ];

  const sk = await subtle.importKey(
    'raw-seed',
    crypto.getRandomValues(new Uint8Array(32)),
    { name: MLDSA },
    true,
    ['sign']
  );
  const pk = toHex(await subtle.exportKey('raw-public', await subtle.getPublicKey(sk, ['verify'])));
  const sign = async (context: Uint8Array, msg: Uint8Array) =>
    toHex(await subtle.sign({ name: MLDSA, context } as { name: string }, sk, msg as BufferSource));
  const ctx = enc.encode('rediacc/kat/v1');
  const msg = enc.encode('{"kid":"kat","payload":"rediacc PQ1 known-answer message"}');
  const sig = await sign(ctx, msg);
  const sigEmpty = await sign(new Uint8Array(0), msg);
  const flippedMsg = new Uint8Array(msg);
  flippedMsg[0]! ^= 0x01;
  const s = { pk, message: toHex(msg), context: toHex(ctx) };
  const signatures: SuiteSig[] = [
    {
      id: 'sig-context',
      ...s,
      signature: sig,
      expect: 'valid',
      reason: 'S6 context rediacc/kat/v1',
    },
    {
      id: 'sig-empty-context',
      ...s,
      context: '',
      signature: sigEmpty,
      expect: 'valid',
      reason: 'empty context',
    },
    {
      id: 'reject-wrong-context',
      ...s,
      context: toHex(enc.encode('rediacc/kat/v2')),
      signature: sig,
      expect: 'invalid',
      reason: 'signed under rediacc/kat/v1, verified under rediacc/kat/v2',
    },
    {
      id: 'reject-missing-context',
      ...s,
      context: '',
      signature: sig,
      expect: 'invalid',
      reason: 'signed under a context, verified under none',
    },
    {
      id: 'reject-message-flip',
      ...s,
      message: toHex(flippedMsg),
      signature: sig,
      expect: 'invalid',
      reason: 'first message byte flipped',
    },
  ];
  return {
    kem: 'MLKEM768-X25519 (0x647a)',
    kdf: 'HKDF-SHA256 (0x0001)',
    aead: 'AES-256-GCM (0x0002)',
    seals,
    signatures,
  };
}

async function fetchUpstream(u: Upstream, dir: string): Promise<void> {
  const res = await fetch(u.url);
  if (!res.ok) throw new Error(`${u.url}: HTTP ${res.status}`);
  const raw = await res.text();
  const got = sha256(raw);
  if (got !== u.upstreamSha256)
    throw new Error(`${u.url}: sha256 ${got}, pinned ${u.upstreamSha256}`);
  const picked = u.pick(raw);
  writeFileSync(
    join(dir, u.file),
    typeof picked === 'string' ? picked : `${JSON.stringify(picked)}\n`
  );
}

/** The repo formatter owns JSON layout; the pins hash the formatted bytes, so a repo-wide format changes nothing. */
function formatFixtures(dir: string): void {
  const root = join(dir, '..', '..', '..', '..', '..', '..');
  execFileSync('npx', ['biome', 'format', '--write', dir], { cwd: root, stdio: 'ignore' });
}

async function main() {
  assertNodeFloor();
  const dir = COMMITTED_FIXTURES;
  const manifestPath = join(dir, 'sources.json');
  const prev = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, 'utf8')) as SourcesManifest)
    : null;
  for (const u of UPSTREAM) await fetchUpstream(u, dir);
  const suitePath = join(dir, SUITE_FILE);
  const mint = process.argv.includes('--suite') || !existsSync(suitePath);
  if (mint) writeFileSync(suitePath, `${JSON.stringify(await mintSuite())}\n`);
  formatFixtures(dir);
  const hashOf = (file: string) => sha256(readFileSync(join(dir, file)));
  const entries: SourceEntry[] = UPSTREAM.map((u) => ({
    id: u.id,
    file: u.file,
    url: u.url,
    upstreamSha256: u.upstreamSha256,
    extract: u.extract,
    sha256: hashOf(u.file),
  }));
  const prevSuite = prev?.sources.find((e) => e.id === 'rediacc-suite');
  entries.push({
    id: 'rediacc-suite',
    file: SUITE_FILE,
    url: null,
    upstreamSha256: null,
    extract:
      mint || !prevSuite
        ? `minted by tools/build-fixtures.ts --suite on Node ${process.versions.node} (native WebCrypto); S1 seals and S6 signatures with committed negatives`
        : prevSuite.extract,
    sha256: hashOf(SUITE_FILE),
  });
  const manifest: SourcesManifest = { sources: entries, platforms: prev?.platforms ?? {} };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  formatFixtures(dir);
  process.stdout.write(entries.map((e) => `${e.sha256}  ${e.file}\n`).join(''));
}

await main();
