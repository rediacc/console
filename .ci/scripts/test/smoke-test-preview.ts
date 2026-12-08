/**
 * License smoke test against a live preview Worker deployment.
 *
 * Validates the full licensing chain end-to-end:
 * 1. Worker health check
 * 2. Server-info E2E key discovery
 * 3. License status via encrypted tunnel
 * 4. Repo license issuance via encrypted tunnel
 * 5. Ed25519 signature verification of the issued license
 * 6. Payload field validation
 *
 * Required env:
 *   PREVIEW_URL               https://<preview name>.<preview subdomain>.workers.dev (from rediacc_ci.deploy.preview_host)
 *   SMOKE_TEST_TOKEN           API token seeded into preview D1
 *   ACCOUNT_ED25519_PUBLIC_KEY Ed25519 public key (SPKI base64) for signature verification
 */

import {
  type E2eResponseEnvelope,
  importX25519PublicKey,
  openResponse,
  sealRequest,
} from '@rediacc/shared/e2e';
import {
  computePublicKeyId,
  type DelegationCert,
  importPublicKey,
  type SignedRepoLicense,
  verifySignature,
} from '@rediacc/shared/subscription';
import { WK_RELEASES_ORIGIN } from '../../../packages/shared/src/config/well-known.generated.js';

const RELEASES_HOST = new URL(WK_RELEASES_ORIGIN).host;
const PREVIEW_URL = process.env.PREVIEW_URL;
const TOKEN = process.env.SMOKE_TEST_TOKEN;
const ED25519_PUBLIC_KEY = process.env.ACCOUNT_ED25519_PUBLIC_KEY;

if (!PREVIEW_URL || !TOKEN || !ED25519_PUBLIC_KEY) {
  console.error('Missing required env: PREVIEW_URL, SMOKE_TEST_TOKEN, ACCOUNT_ED25519_PUBLIC_KEY');
  process.exit(1);
}

// This guard proves all three are strings from here on, but TypeScript does not carry that narrowing across a closure boundary: every use below sits inside a step function, and there the declared type is still `string | undefined`. The three `!` assertions further down restate what this guard already enforced. They are erased at runtime -- do not replace them with `?? ''` or a
// default, which would let a missing variable reach the network instead of exiting here.

const TEST_MACHINE_ID = 'a'.repeat(64); // deterministic 64-char hex
const TEST_CLIENT_MACHINE_ID = 'b'.repeat(64);
const TEST_REPO_GUID = '00000000-0000-4000-8000-000000000001';

let passed = 0;
let failed = 0;

function ok(name: string): void {
  passed++;
  console.log(`  ✓ ${name}`);
}

function fail(name: string, error: unknown): void {
  failed++;
  console.error(`  ✗ ${name}: ${error instanceof Error ? error.message : String(error)}`);
}

// ── Step 1: Health check ─────────────────────────────────────────────

// Retried, because a single sample of a globally-propagated Worker is not a measurement of whether it is healthy.
//
// Measured on run 31193040761: wait-for-preview-worker.sh had just declared "health + server-info both serving, 3 consecutive probes", and this call -- the very next step, seconds later, to the SAME endpoint -- returned HTTP 400.
// Probing it by hand afterwards returned 200 with {"status":"ok"}. Cloudflare
// was mid-propagation, and one unlucky sample failed the whole job, since the caller exits on a health failure.
//
// This does NOT weaken the check: the assertion is unchanged and a worker that is genuinely unhealthy still fails, three times over, in ~6 seconds. It removes a single-sample flake, which is the opposite of a suppression -- a one-shot probe of an eventually-consistent edge was the weak version.
const HEALTH_ATTEMPTS = 3;
const HEALTH_RETRY_MS = 2000;

// One probe. The assertion, unchanged and unretried.
async function probeHealth(): Promise<void> {
  const resp = await fetch(`${PREVIEW_URL}/account/api/v1/health`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const body = (await resp.json()) as { status: string };
  if (body.status !== 'ok') throw new Error(`status: ${body.status}`);
}

async function checkHealth(): Promise<void> {
  let last: unknown;
  for (let attempt = 1; attempt <= HEALTH_ATTEMPTS; attempt++) {
    try {
      await probeHealth();
      return;
    } catch (e) {
      last = e;
      if (attempt < HEALTH_ATTEMPTS) await new Promise((r) => setTimeout(r, HEALTH_RETRY_MS));
    }
  }
  throw new Error(
    `${last instanceof Error ? last.message : String(last)} ` +
      `(after ${HEALTH_ATTEMPTS} attempts ${HEALTH_RETRY_MS}ms apart)`
  );
}

// ── Step 2: Server-info ──────────────────────────────────────────────

interface ServerInfo {
  e2e?: { keys?: { keyId: string; publicKeySpki: string }[] };
  apiVersion?: number;
  environment?: string;
  updateChannel?: string;
}

async function getServerInfo(): Promise<ServerInfo> {
  const resp = await fetch(`${PREVIEW_URL}/account/api/v1/.well-known/server-info`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as ServerInfo;
}

// ── Step 3-5: Tunnel request ─────────────────────────────────────────

async function tunnelRequest(
  serverKey: CryptoKey,
  keyId: string,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; data: unknown }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${TOKEN}`,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const { envelope, aesKey } = await sealRequest(
    serverKey,
    keyId,
    method,
    path,
    headers,
    body ?? null
  );

  const resp = await fetch(`${PREVIEW_URL}/account/api/v1/tunnel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(envelope),
  });

  if (!resp.ok) {
    const errorBody = await resp.text();
    throw new Error(`Tunnel HTTP ${resp.status}: ${errorBody}`);
  }

  const responseEnvelope = (await resp.json()) as E2eResponseEnvelope;
  const { status, body: responseBody } = await openResponse(aesKey, responseEnvelope);
  return { status, data: responseBody ? JSON.parse(responseBody) : null };
}

// ── Main ─────────────────────────────────────────────────────────────

/** Everything the tunnel steps need from server-info. */
interface E2eContext {
  serverKey: CryptoKey;
  keyId: string;
  serverInfo: ServerInfo;
}

// Step 1: Health
async function stepHealth(): Promise<void> {
  try {
    await checkHealth();
    ok('Health check (GET /health)');
  } catch (e) {
    fail('Health check', e);
    process.exit(1); // Can't continue without a healthy worker
  }
}

// Step 2: Server-info + E2E key
async function stepServerInfo(): Promise<E2eContext> {
  try {
    const serverInfo = await getServerInfo();
    if (!serverInfo.e2e?.keys?.length) throw new Error('No E2E keys in server-info');
    const key = serverInfo.e2e.keys[0];
    const serverKey = await importX25519PublicKey(key.publicKeySpki);
    ok(`Server-info (E2E key: ${key.keyId}, env: ${serverInfo.environment})`);
    return { serverKey, keyId: key.keyId, serverInfo };
  } catch (e) {
    fail('Server-info', e);
    process.exit(1);
  }
}

// Step 2b: the preview must not identify as production.
//
// ASSERTED, not printed, because printing is precisely how this stayed broken. envSchema defaults ENVIRONMENT to 'production' and nothing set it for preview deploys, so every PR preview reported environment 'production' and updateChannel 'stable'. The line above printed that wrong value on every single run and nobody read it. Meanwhile the same worker rewrites the install.sh it
// serves to channel pr-N, so 'stable' here would send a CLI installed from this hostname to a different channel on its first update.
function stepPreviewIdentity(serverInfo: ServerInfo): void {
  try {
    if (serverInfo.environment !== 'preview') {
      throw new Error(`environment is "${serverInfo.environment}", expected "preview"`);
    }
    // A null channel is not this check's business: Step 7 below already reports an unparseable PREVIEW_URL once, and comparing against null here would report the same fault a second time in a much more confusing shape.
    const expected = extractChannel(PREVIEW_URL!);
    if (expected !== null && serverInfo.updateChannel !== expected) {
      throw new Error(`updateChannel is "${serverInfo.updateChannel}", expected "${expected}"`);
    }
    ok(`Preview identity (environment: preview, updateChannel: ${serverInfo.updateChannel})`);
  } catch (e) {
    fail('Preview identity', e);
  }
}

// Step 3: License status via tunnel
async function stepLicenseStatus({ serverKey, keyId }: E2eContext): Promise<void> {
  try {
    const { status, data } = await tunnelRequest(
      serverKey,
      keyId,
      'GET',
      '/account/api/v1/licenses/status'
    );
    if (status >= 400) throw new Error(`Inner HTTP ${status}: ${JSON.stringify(data)}`);
    const result = data as { subscriptionId?: string; planCode?: string; status?: string };
    if (!result.subscriptionId) throw new Error('Missing subscriptionId');
    if (!result.planCode) throw new Error('Missing planCode');
    ok(`License status (plan: ${result.planCode}, status: ${result.status})`);
  } catch (e) {
    fail('License status', e);
  }
}

// Step 4: Issue repo license via tunnel
async function stepIssueLicense({
  serverKey,
  keyId,
}: E2eContext): Promise<SignedRepoLicense | null> {
  try {
    const { status, data } = await tunnelRequest(
      serverKey,
      keyId,
      'POST',
      '/account/api/v1/licenses/activate-repo',
      {
        machineId: TEST_MACHINE_ID,
        clientMachineId: TEST_CLIENT_MACHINE_ID,
        repositoryGuid: TEST_REPO_GUID,
        kind: 'grand',
        requestedSizeGb: 1,
      }
    );
    if (status >= 400) throw new Error(`Inner HTTP ${status}: ${JSON.stringify(data)}`);
    const result = data as {
      license?: SignedRepoLicense;
    };
    if (!result.license?.payload) throw new Error('Missing license.payload');
    if (!result.license?.signature) throw new Error('Missing license.signature');
    if (!result.license?.publicKeyId) throw new Error('Missing license.publicKeyId');
    const signedLicense = result.license as SignedRepoLicense;
    ok(`Repo license issued (keyId: ${signedLicense.publicKeyId})`);
    return signedLicense;
  } catch (e) {
    fail('Repo license issuance', e);
    return null;
  }
}

// Step 5: Verify the licence the way renet does for a delegated licence. A preview signs with its own delegated key, so the licence is verified under the delegated public key its embedded certificate names, and that certificate must chain to the production public key (ED25519_PUBLIC_KEY, read from the secret store). A licence signed by the production key directly is refused: a preview holds no such key.
async function stepVerifySignature(signedLicense: SignedRepoLicense): Promise<void> {
  try {
    const masterId = await computePublicKeyId(ED25519_PUBLIC_KEY!);
    if (signedLicense.publicKeyId === masterId) {
      throw new Error('licence is signed by the production key, not a delegated preview key');
    }
    const certBlob = signedLicense.delegationCert;
    if (!certBlob) throw new Error('licence embeds no delegation certificate');
    if (certBlob.publicKeyId !== masterId) {
      throw new Error(`certificate key id ${certBlob.publicKeyId} is not the production key id`);
    }
    await importPublicKey(masterId, ED25519_PUBLIC_KEY!);
    if (!(await verifySignature(certBlob))) {
      throw new Error('certificate does not verify under the production public key');
    }
    const cert = JSON.parse(atob(certBlob.payload)) as DelegationCert;
    const delegatedId = await computePublicKeyId(cert.delegatedPublicKey);
    if (delegatedId !== signedLicense.publicKeyId) {
      throw new Error('licence key id is not the fingerprint of the certificate delegated key');
    }
    await importPublicKey(delegatedId, cert.delegatedPublicKey);
    if (!(await verifySignature(signedLicense))) {
      throw new Error('licence does not verify under the delegated key');
    }
    const payload = JSON.parse(atob(signedLicense.payload)) as { subscriptionId?: string };
    if (payload.subscriptionId !== cert.subscriptionId) {
      throw new Error('licence and certificate name different subscriptions');
    }
    if (!/^pv-[a-z]+-[a-z]+-[a-z]+-[0-9a-f]{8}$/.test(cert.subscriptionId)) {
      throw new Error('certificate subscription is not a preview (pv-) subscription');
    }
    ok(`Delegated licence chains to the production key (keyId: ${delegatedId})`);
  } catch (e) {
    fail('Signature verification', e);
  }
}

// Step 6: Decode and validate payload fields
function stepValidatePayload(signedLicense: SignedRepoLicense): void {
  try {
    const payload = JSON.parse(atob(signedLicense.payload)) as Record<string, unknown>;
    const checks = [
      ['machineId', payload.machineId === TEST_MACHINE_ID],
      ['repositoryGuid', payload.repositoryGuid === TEST_REPO_GUID],
      ['kind', payload.kind === 'grand'],
      ['planCode', typeof payload.planCode === 'string' && (payload.planCode as string).length > 0],
      [
        'hardExpiresAt',
        typeof payload.hardExpiresAt === 'string' &&
          new Date(payload.hardExpiresAt as string).getTime() > Date.now(),
      ],
      ['issuedAt', typeof payload.issuedAt === 'string'],
      [
        'maxRepositorySizeGb',
        typeof payload.maxRepositorySizeGb === 'number' &&
          (payload.maxRepositorySizeGb as number) > 0,
      ],
    ] as const;
    const failures = checks.filter(([, ok]) => !ok).map(([name]) => name);
    if (failures.length > 0) throw new Error(`Invalid fields: ${failures.join(', ')}`);
    ok(`Payload fields valid (plan: ${payload.planCode}, expires: ${payload.hardExpiresAt})`);
  } catch (e) {
    fail('Payload validation', e);
  }
}

// ── Step 7: Channel rewrite assertions ───────────────────────────── The preview worker must rewrite install.sh/install.ps1 to bake the PR-N channel into the CLI defaults it hands out. Without this, users visiting a PR preview download the stable CLI instead of the preview build — the exact regression this test exists to catch.
async function stepChannelRewrite(): Promise<void> {
  const expectedChannel = extractChannel(PREVIEW_URL!);
  if (!expectedChannel) {
    fail('Channel extraction', new Error(`Could not parse channel from ${PREVIEW_URL}`));
    return;
  }

  await checkInstallSh(expectedChannel);
  await checkInstallPs1(expectedChannel);
  await checkMarketingHtml(expectedChannel);
}

/**
 * The backup quota page must actually be IN the deployment.
 *
 * `04-testing-and-local-loop.md:96` claimed this smoke already existed. It did
 * not: this file matched neither "backup" nor "quota", so
 * `private/account/web/src/pages/BackupStorage.tsx` (routed at
 * `router.tsx:269`) shipped with no preview coverage at all, and the handoff
 * checklist ticked a wave on the strength of it.
 *
 * Fetching the route and asserting HTTP 200 would prove almost nothing: the
 * portal is a single-page app, so every path under /account returns the same
 * shell whether or not the page was built. The check that means something is
 * that the SERVED BUNDLE still contains the route, because a page dropped from
 * the build takes its route string with it.
 */
/**
 * True when any of `srcs` is a served bundle whose text contains `needle`.
 *
 * Split out of stepQuotaPageShipped so that function stays under the cognitive
 * complexity ceiling: the fetch-and-scan loop nests a continue and a break
 * inside a loop inside a try, and that nesting was the whole of the overage
 * (measured 11 against the 10 allowed when workers/, .ci/ and eslint-rules/
 * entered the lint scope on 2026-09-06). Extracting it costs nothing at runtime
 * and leaves each half describable in one sentence.
 *
 * A bundle that will not fetch is skipped rather than fatal: the shell routinely
 * references cross-origin or already-evicted chunks, and one unreachable script
 * is not evidence that the route is missing. Only an exhausted list is.
 */
async function anyBundleMentions(srcs: string[], needle: string): Promise<boolean> {
  for (const src of srcs) {
    const url = src.startsWith('http') ? src : `${PREVIEW_URL}${src}`;
    const js = await fetch(url);
    if (!js.ok) continue;
    if ((await js.text()).includes(needle)) return true;
  }
  return false;
}

async function stepQuotaPageShipped(): Promise<void> {
  try {
    const shell = await fetch(`${PREVIEW_URL}/account/backup-storage`);
    if (!shell.ok) throw new Error(`route returned HTTP ${shell.status}`);
    const html = await shell.text();

    // Every module the shell pulls in; the route lives in the router chunk.
    const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    if (srcs.length === 0) throw new Error('the shell referenced no scripts at all');

    if (!(await anyBundleMentions(srcs, 'backup-storage'))) {
      throw new Error(
        'no served bundle mentions the backup-storage route: the quota page is not in this deployment'
      );
    }
    ok('Backup quota page is in the deployed bundle (/account/backup-storage)');
  } catch (e) {
    fail('Backup quota page shipped', e);
  }
}

async function main(): Promise<void> {
  console.log(`\nLicense Smoke Test: ${PREVIEW_URL}\n`);

  await stepHealth();

  const context = await stepServerInfo();
  stepPreviewIdentity(context.serverInfo);
  await stepLicenseStatus(context);

  const signedLicense = await stepIssueLicense(context);
  if (signedLicense) {
    await stepVerifySignature(signedLicense);
    stepValidatePayload(signedLicense);
  }

  await stepChannelRewrite();
  await stepQuotaPageShipped();

  // Summary
  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

function extractChannel(url: string): string | null {
  const host = new URL(url).hostname;
  const m = host.match(/^([^.]+)\./);
  return m ? m[1] : null;
}

async function checkInstallSh(expectedChannel: string): Promise<void> {
  try {
    const resp = await fetch(`${PREVIEW_URL}/install.sh`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.text();
    if (!body.includes(`REDIACC_CHANNEL:-${expectedChannel}`)) {
      throw new Error(`install.sh default channel is not ${expectedChannel}`);
    }
    // Belt-and-suspenders: the rewrite must REPLACE :-edge, not merely add
    // a second line. If both remain, a user who sets REDIACC_CHANNEL before
    // piping to bash would be safe, but the default path silently picks
    // edge again.
    if (expectedChannel !== 'edge' && body.includes('REDIACC_CHANNEL:-edge')) {
      throw new Error('install.sh still contains REDIACC_CHANNEL:-edge; rewrite is partial');
    }
    if (!body.includes(`REDIACC_SERVER_URL:-${PREVIEW_URL}}`)) {
      throw new Error(`install.sh default server URL is not ${PREVIEW_URL}`);
    }
    ok(`install.sh baked to channel=${expectedChannel}`);
  } catch (e) {
    fail('install.sh channel rewrite', e);
  }
}

async function checkInstallPs1(expectedChannel: string): Promise<void> {
  try {
    const resp = await fetch(`${PREVIEW_URL}/install.ps1`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.text();
    if (!body.includes(`} else { "${expectedChannel}" }`)) {
      throw new Error(`install.ps1 default channel is not ${expectedChannel}`);
    }
    ok(`install.ps1 baked to channel=${expectedChannel}`);
  } catch (e) {
    fail('install.ps1 channel rewrite', e);
  }
}

async function checkMarketingHtml(expectedChannel: string): Promise<void> {
  // The install page renders BINARY_COMMANDS, DOCKER_COMMANDS, and package
  // manager snippets. The worker rewrites `releases.rediacc.com/<fmt>/stable`
  // → `.../<expectedChannel>` and `rdc:stable` → `rdc:<expectedChannel>`
  // for every channel-scoped URL baked at build time.
  try {
    const resp = await fetch(`${PREVIEW_URL}/install`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const body = await resp.text();
    const stale = [
      `${RELEASES_HOST}/cli/stable/`,
      `${RELEASES_HOST}/npm/stable/`,
      `${RELEASES_HOST}/apt/stable`,
      `${RELEASES_HOST}/rpm/stable`,
      `${RELEASES_HOST}/apk/stable`,
      `${RELEASES_HOST}/archlinux/stable`,
      'rdc:stable',
    ];
    const leaked = stale.filter((s) => body.includes(s));
    if (leaked.length > 0) {
      throw new Error(`Marketing HTML still references stable: ${leaked.join(', ')}`);
    }
    ok(`Marketing /install rewritten to channel=${expectedChannel}`);
  } catch (e) {
    fail('Marketing HTML channel rewrite', e);
  }
}

main().catch((e) => {
  console.error('Smoke test crashed:', e);
  process.exit(1);
});
