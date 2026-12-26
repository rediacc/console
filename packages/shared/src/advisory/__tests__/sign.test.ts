import { describe, expect, it } from 'vitest';
import { canonicalize } from '../../incident/canonical.js';
import { generateKeyPair } from '../../subscription/crypto.js';
import { type CuratedAdvisory, curatedAdvisorySchema } from '../schema.js';
import {
  ADVISORY_SIGNATURE_PREFIX,
  advisorySigningBytes,
  importAdvisoryPrivateKey,
  importAdvisoryPublicKey,
  signAdvisory,
  verifySignedAdvisory,
} from '../sign.js';

const FIXTURE_ADVISORY: CuratedAdvisory = {
  id: 'RDC-2026-0001',
  revision: 1,
  title: 'nginx resolver off-by-one',
  summary: 'A crafted DNS response can corrupt worker memory when a resolver is configured.',
  severity: 'high',
  cvss: '8.1',
  kev: false,
  broadcast: false,
  sourceIds: ['CVE-2021-23017'],
  components: ['nginx'],
  affected: [
    {
      component: 'nginx',
      package: { ecosystem: 'Debian:11', name: 'nginx' },
      ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.18.0-6.1' }] }],
    },
  ],
  probe: {
    version: 1,
    probes: [
      { id: 'pkg', component: 'nginx', kind: 'package-version', manager: 'dpkg', package: 'nginx' },
      {
        id: 'resolver',
        component: 'nginx',
        kind: 'config-match',
        root: '/etc',
        path: 'nginx/nginx.conf',
        pattern: '^\\s*resolver\\s',
      },
      { id: 'reach', component: 'nginx', kind: 'exposure', ports: [], traefik: true },
    ],
  },
  fixPrompt: 'Upgrade nginx to the fixed Debian build; the trigger needs a resolver directive.',
  publishedAt: '2026-12-01T15:00:00Z',
  withdrawnAt: null,
};

async function keys() {
  const pair = await generateKeyPair();
  return {
    priv: await importAdvisoryPrivateKey(pair.privateKey),
    pub: await importAdvisoryPublicKey(pair.publicKey),
  };
}

describe('advisory signatures', () => {
  it('the fixture advisory is well formed', () => {
    expect(curatedAdvisorySchema.safeParse(FIXTURE_ADVISORY).success).toBe(true);
  });

  it('signs over the rediacc-advisory-v1 prefix and the canonical form', () => {
    const bytes = new TextDecoder().decode(advisorySigningBytes(FIXTURE_ADVISORY));
    expect(ADVISORY_SIGNATURE_PREFIX).toBe('rediacc-advisory-v1\n');
    expect(bytes).toBe(`rediacc-advisory-v1\n${canonicalize(FIXTURE_ADVISORY)}`);
  });

  it('round-trips and is independent of key order', async () => {
    const { priv, pub } = await keys();
    const signed = await signAdvisory(FIXTURE_ADVISORY, priv, 'k1');
    expect(await verifySignedAdvisory(signed, pub)).toEqual(FIXTURE_ADVISORY);
    const reordered = JSON.parse(JSON.stringify(signed)) as typeof signed;
    const { id, ...rest } = reordered.advisory;
    reordered.advisory = { ...rest, id } as CuratedAdvisory;
    expect(await verifySignedAdvisory(reordered, pub)).not.toBeNull();
  });

  it('refuses a feed advisory with one flipped byte', async () => {
    const { priv, pub } = await keys();
    const signed = await signAdvisory(FIXTURE_ADVISORY, priv, 'k1');
    const tampered = { ...signed, advisory: { ...signed.advisory, severity: 'low' as const } };
    expect(await verifySignedAdvisory(tampered, pub)).toBeNull();
    const sig = atob(signed.signature);
    const flipped = btoa(String.fromCharCode(sig.charCodeAt(0) ^ 1) + sig.slice(1));
    expect(await verifySignedAdvisory({ ...signed, signature: flipped }, pub)).toBeNull();
    const fixPrompt = `${signed.advisory.fixPrompt.slice(0, -1)}!`;
    expect(
      await verifySignedAdvisory({ ...signed, advisory: { ...signed.advisory, fixPrompt } }, pub)
    ).toBeNull();
  });

  it('refuses a signature over the bare canonical form (no prefix), so a payload of another kind cannot pass', async () => {
    const { priv, pub } = await keys();
    const bare = new TextEncoder().encode(canonicalize(FIXTURE_ADVISORY));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, priv, bare));
    let s = '';
    for (const b of sig) s += String.fromCharCode(b);
    const entry = { advisory: FIXTURE_ADVISORY, signature: btoa(s), keyId: 'k1' };
    expect(await verifySignedAdvisory(entry, pub)).toBeNull();
  });

  it('refuses another key, a malformed entry and a spec carrying a command', async () => {
    const a = await keys();
    const b = await keys();
    const signed = await signAdvisory(FIXTURE_ADVISORY, a.priv, 'k1');
    expect(await verifySignedAdvisory(signed, b.pub)).toBeNull();
    expect(await verifySignedAdvisory({ ...signed, signature: 'x' }, a.pub)).toBeNull();
    expect(await verifySignedAdvisory(null, a.pub)).toBeNull();
    const withCommand = JSON.parse(JSON.stringify(signed)) as {
      advisory: { probe: { probes: Record<string, unknown>[] } };
    };
    (withCommand.advisory.probe.probes[0] as Record<string, unknown>).command = 'id';
    expect(await verifySignedAdvisory(withCommand, a.pub)).toBeNull();
    await expect(
      signAdvisory({ ...FIXTURE_ADVISORY, revision: 0 }, a.priv, 'k1')
    ).rejects.toThrow();
  });
});
