/**
 * `npx tsx packages/mobile/scripts/mobile.ts android e2e`: the store app on this host's emulator, driven by Maestro
 * (PLAN-ai-security-fixes-mobile Design J8, box MO6).
 *
 * The run, in order, each step named in the output and the report:
 *   1. avd        the `rediacc-e2e` AVD from the pinned system image, under the mobile toolchain home
 *   2. emulator   booted headless and wiped (`-no-window -no-audio -no-snapshot -wipe-data -gpu swiftshader_indirect`)
 *   3. tls        a per-run CA and a leaf for `10.0.2.2.nip.io` (public DNS answers 10.0.2.2, the emulator's alias
 *                 for the host loopback); the CA is installed as a USER CA on the emulator (`adb root`), which only a
 *                 debuggable build trusts (app/src/debug/res/xml/network_security_config.xml)
 *   4. install    the debug APK and the test Credential Provider APK (android/test-provider), the provider enabled
 *                 as the credential service, so passkeys are software keys with PRF through hmac-secret
 *   5. servers    the throwaway account server (`rediacc_ci.testrun.start_account`, TEST_MODE, its RP ID the nip.io
 *                 name and MOBILE_ANDROID_CERT_SHA256 the debug APK's signing cert), the portal's Vite dev server,
 *                 and an https proxy in this process in front of both (the API path straight to the account server)
 *   6. flows      packages/mobile/e2e/*.yaml one by one: server pick, login (password plus TOTP), passkey
 *                 enrollment, PRF unlock after a cold start, and the approval page opened the way an alert's tap
 *                 opens it (an explicit VIEW intent carrying `<server>/account/approve/<id>`)
 * Every step after a failed one is reported as skipped, never as passed. Teardown always runs: the proxy, the Vite
 * server, the account server and the emulator are stopped, whatever failed. The Maestro output of each flow stays
 * under packages/mobile/e2e-report/<stamp>/.
 */

import { type ChildProcess, type SpawnSyncOptions, spawn, spawnSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const E2E_HOST = '10.0.2.2.nip.io';
export const AVD_NAME = 'rediacc-e2e';
export const E2E_EMAIL = 'e2e-mobile@rediacc.test';
/** The password `start_account` seeds (LOGIN_PHRASE in .ci/rediacc_ci/testrun/start_account.py). */
export const E2E_PASSWORD = 'E2eClusterLicensing123!';
const APP_ID = 'com.rediacc.app';
const NO_EMULATOR = 'no emulator';
const ROOT_PATH = '/';
const HTTP_BAD_GATEWAY = 502;
const PROVIDER = 'com.rediacc.testprovider/com.rediacc.testprovider.TestCredentialProviderService';

export interface E2eInputs {
  repo: string;
  pkg: string;
  env: NodeJS.ProcessEnv;
  appApk: string;
  providerApk: string;
  /** Leave the emulator and the servers running after the flows (`android e2e --keep`), to debug a failed step. */
  keep?: boolean;
}

export type StepStatus = 'passed' | 'failed' | 'skipped';
export interface StepResult {
  name: string;
  status: StepStatus;
  detail: string;
}

export type Hook = 'open-key-slots' | 'cold-start-key-slots' | 'open-approval';

/** The flows in run order; `before` names the runner hook that runs ahead of the flow. */
export const FLOWS: readonly { file: string; before: Hook | null }[] = [
  { file: '01-server-pick.yaml', before: null },
  { file: '02-login.yaml', before: null },
  { file: '03-passkey-enroll.yaml', before: 'open-key-slots' },
  { file: '04-prf-unlock.yaml', before: 'cold-start-key-slots' },
  { file: '05-approval.yaml', before: 'open-approval' },
];

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers (src/__tests__/android-e2e.test.ts)

/** `AA:BB:...` upper-case colon hex of a SHA-256 hex digest, the form MOBILE_ANDROID_CERT_SHA256 takes. */
export function colonHex(hex: string): string {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) throw new Error(`not a SHA-256 hex digest: ${hex}`);
  return (clean.match(/../g) ?? []).join(':').toUpperCase();
}

/** The first signer's SHA-256 digest from `apksigner verify --print-certs`. */
export function apksignerDigest(output: string): string {
  const m = /Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})/.exec(output);
  if (!m?.[1]) throw new Error('apksigner printed no SHA-256 digest for signer #1');
  return m[1].toLowerCase();
}

/** The server origin the app picks: https on the nip.io name and the proxy port. */
export function serverOrigin(port: number): string {
  return `https://${E2E_HOST}:${port}`;
}

/**
 * The proxy's upstream for a request path: the account server answers its API and the association files directly,
 * Vite serves the portal. The API never goes through Vite's own proxy, whose first answers can stall past the
 * app's 10 s read timeout while the dev server settles.
 */
export function upstreamFor(path: string): 'api' | 'web' {
  return path.startsWith('/account/api/') || path.startsWith('/.well-known/') ? 'api' : 'web';
}

/** `KEY=value` lines a tool prints (start_account), as a map; other lines are ignored. */
export function parseKeyLines(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (m?.[1]) out[m[1]] = m[2] ?? '';
  }
  return out;
}

/** The Maestro step lines of a flow's output (`<command>... COMPLETED|FAILED|WARNED|SKIPPED`). */
export function maestroSteps(output: string): string[] {
  return output
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /\.\.\. (COMPLETED|FAILED|WARNED|SKIPPED)$/.test(l));
}

/** 0 only when there is at least one step and every step passed. */
export function verdict(results: readonly StepResult[]): number {
  return results.length > 0 && results.every((r) => r.status === 'passed') ? 0 : 1;
}

export function formatReport(results: readonly StepResult[]): string {
  const width = Math.max(4, ...results.map((r) => r.name.length));
  const lines = results.map(
    (r) => `  ${r.status.toUpperCase().padEnd(7)} ${r.name.padEnd(width)}  ${r.detail}`
  );
  const passed = results.filter((r) => r.status === 'passed').length;
  return ['android e2e report:', ...lines, `${passed}/${results.length} step(s) passed`].join('\n');
}

// ---------------------------------------------------------------------------------------------------------------
// Process helpers

class StepError extends Error {}

function sh(cmd: string, args: string[], opts: SpawnSyncOptions = {}): string {
  const res = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
  if (res.error) throw new StepError(`${cmd}: ${res.error.message}`);
  if (res.status !== 0) {
    const tail = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n');
    throw new StepError(`${cmd} ${args.join(' ')} exited ${res.status ?? res.signal}\n${tail}`);
  }
  return String(res.stdout ?? '');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A child run that keeps the event loop free; stdout and stderr interleaved, as a terminal shows them. */
function spawnAsync(
  cmd: string,
  args: string[],
  opts: { env: NodeJS.ProcessEnv }
): Promise<{ status: number | null; signal: NodeJS.Signals | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: opts.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (c: Buffer) => {
      output += c.toString('utf8');
    });
    child.stderr.on('data', (c: Buffer) => {
      output += c.toString('utf8');
    });
    child.on('error', (e) =>
      resolve({ status: 127, signal: null, output: `${output}${e.message}` })
    );
    child.on('close', (status, signal) => resolve({ status, signal, output }));
  });
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(true)));
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

/** An even console port whose pair is free (the emulator takes port and port + 1). */
async function freeEmulatorPort(): Promise<number> {
  for (let p = 5600; p < 5680; p += 2) {
    if ((await portFree(p)) && (await portFree(p + 1))) return p;
  }
  throw new StepError('no free emulator console port in 5600-5680');
}

async function waitFor(what: string, timeoutMs: number, probe: () => Promise<boolean> | boolean) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      if (await probe()) return;
    } catch {
      // not ready yet
    }
    await sleep(2000);
  }
  throw new StepError(`${what} did not happen within ${Math.round(timeoutMs / 1000)}s`);
}

function httpStatus(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('timeout')));
  });
}

async function api(base: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}/account/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok)
    throw new StepError(`${method} ${path} answered HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as Record<string, unknown>;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killGroup(pid: number | undefined): void {
  if (!pid) return;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
}

function pgidOf(pid: string): number | undefined {
  const res = spawnSync('ps', ['-o', 'pgid=', '-p', pid], { encoding: 'utf8' });
  const n = Number.parseInt(String(res.stdout).trim(), 10);
  return Number.isFinite(n) && n > 1 ? n : undefined;
}

interface Facts {
  system_image: string;
  build_tools: string;
  android_user_home: string;
}

function toolchainFacts(repo: string, env: NodeJS.ProcessEnv): Facts {
  const out = sh('python3', ['-m', 'rediacc_ci.setup.mobile_toolchain', 'facts'], {
    cwd: repo,
    env: { ...env, PYTHONPATH: join(repo, '.ci') },
  });
  return JSON.parse(out) as Facts;
}

// ---------------------------------------------------------------------------------------------------------------
// The run

interface State {
  runDir: string;
  reportDir: string;
  serial?: string;
  emulator?: ChildProcess;
  vite?: ChildProcess;
  accountPid?: string;
  proxy?: https.Server;
  apiBase?: string;
  origin?: string;
  recoveryCode?: string;
}

export async function runAndroidE2e(inputs: E2eInputs): Promise<number> {
  const { env } = inputs;
  const facts = toolchainFacts(inputs.repo, env);
  const androidEnv: NodeJS.ProcessEnv = {
    ...env,
    ANDROID_USER_HOME: facts.android_user_home,
    ANDROID_AVD_HOME: join(facts.android_user_home, 'avd'),
  };
  const avdHome = androidEnv.ANDROID_AVD_HOME as string;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const st: State = {
    runDir: mkdtempSync(join(tmpdir(), 'rediacc-android-e2e-')),
    reportDir: join(inputs.pkg, 'e2e-report', stamp),
  };
  mkdirSync(st.reportDir, { recursive: true });
  const results: StepResult[] = [];
  let failed = false;

  const step = async (name: string, fn: () => Promise<string> | string) => {
    if (failed) {
      results.push({ name, status: 'skipped', detail: 'an earlier step failed' });
      console.log(`[e2e] SKIPPED ${name}`);
      return;
    }
    console.log(`[e2e] ${name} ...`);
    try {
      const detail = await fn();
      results.push({ name, status: 'passed', detail });
      console.log(`[e2e] PASSED ${name}: ${detail}`);
    } catch (err) {
      failed = true;
      const detail = err instanceof Error ? err.message : String(err);
      results.push({ name, status: 'failed', detail: detail.split('\n')[0] ?? detail });
      console.error(`[e2e] FAILED ${name}: ${detail}`);
    }
  };

  const adb = (...args: string[]) =>
    sh('adb', ['-s', st.serial ?? '', ...args], { env: androidEnv });
  const adbProbe = (...args: string[]) =>
    String(
      spawnSync('adb', ['-s', st.serial ?? '', ...args], { env: androidEnv, encoding: 'utf8' })
        .stdout
    ).trim();

  const open = (path: string) =>
    adb(
      'shell',
      'am',
      'start',
      '-n',
      `${APP_ID}/.MainActivity`,
      '-a',
      'android.intent.action.VIEW',
      '-d',
      `${st.origin}${path}`
    );

  async function hook(name: Hook): Promise<void> {
    const base = st.apiBase ?? '';
    if (name === 'open-key-slots') {
      // Adding a passkey slot needs a step-up; the TEST_MODE seam plants it on the live session.
      await api(base, 'POST', '/test/elevate', { email: E2E_EMAIL, method: 'passkey' });
      open('/account/config-storage/keys');
    } else if (name === 'cold-start-key-slots') {
      // A cold start drops the unlocked key, so the next unlock has to come from the passkey's PRF.
      adb('shell', 'am', 'force-stop', APP_ID);
      open('/account/config-storage/keys');
    } else {
      const seeded = await api(base, 'POST', '/test/seed-fix-approval', { email: E2E_EMAIL });
      open(`/account/approve/${String(seeded.approvalId)}`);
    }
  }

  async function teardown(): Promise<void> {
    if (inputs.keep) {
      console.log(
        `[e2e] --keep: left running: ${st.serial ?? NO_EMULATOR}, server ${st.origin ?? '-'}, account API ${st.apiBase ?? '-'}, run dir ${st.runDir}; stop with Ctrl-C`
      );
      await new Promise<void>((resolve) => process.once('SIGINT', () => resolve()));
      inputs.keep = false;
    }
    console.log('[e2e] teardown');
    if (st.proxy) {
      st.proxy.closeAllConnections();
      await new Promise<void>((resolve) => st.proxy?.close(() => resolve()));
    }
    if (st.vite) killGroup(st.vite.pid);
    if (st.accountPid) killGroup(pgidOf(st.accountPid) ?? Number(st.accountPid));
    if (st.serial) {
      spawnSync('adb', ['-s', st.serial, 'emu', 'kill'], { env: androidEnv, timeout: 30_000 });
    }
    const pid = st.emulator?.pid;
    if (pid) {
      const end = Date.now() + 30_000;
      while (Date.now() < end && alive(pid)) await sleep(1000);
      if (alive(pid)) killGroup(pid);
    }
    rmSync(st.runDir, { recursive: true, force: true });
  }

  try {
    await step('avd', () => {
      mkdirSync(avdHome, { recursive: true });
      if (existsSync(join(avdHome, `${AVD_NAME}.ini`))) {
        return `${AVD_NAME} exists (${facts.system_image})`;
      }
      sh(
        'avdmanager',
        ['create', 'avd', '-n', AVD_NAME, '-k', facts.system_image, '-d', 'pixel_6', '--force'],
        { env: androidEnv, input: 'no\n' }
      );
      return `created ${AVD_NAME} from ${facts.system_image}`;
    });

    await step('emulator', async () => {
      sh('adb', ['start-server'], { env: androidEnv });
      const port = await freeEmulatorPort();
      st.serial = `emulator-${port}`;
      st.emulator = spawn(
        'emulator',
        [
          '-avd',
          AVD_NAME,
          '-port',
          String(port),
          '-no-window',
          '-no-audio',
          '-no-snapshot',
          '-no-boot-anim',
          '-wipe-data',
          '-gpu',
          'swiftshader_indirect',
        ],
        { env: androidEnv, detached: true, stdio: 'ignore' }
      );
      await waitFor(
        `${st.serial} boot`,
        300_000,
        () => adbProbe('shell', 'getprop', 'sys.boot_completed') === '1'
      );
      // boot_completed comes before the network is up; a lookup made earlier fails and the WebView caches the miss.
      await waitFor(`${E2E_HOST} resolving on ${st.serial}`, 180_000, () =>
        /\b10\.0\.2\.2\b/.test(adbProbe('shell', 'ping', '-c', '1', '-W', '2', E2E_HOST))
      );
      return `${st.serial} booted, ${E2E_HOST} resolves to 10.0.2.2`;
    });

    await step('tls', async () => {
      const f = (n: string) => join(st.runDir, n);
      const ec = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes'];
      sh('openssl', [
        'req',
        '-x509',
        ...ec,
        '-keyout',
        f('ca.key'),
        '-out',
        f('ca.pem'),
        '-days',
        '2',
        '-subj',
        '/CN=Rediacc e2e CA (per run)',
        '-addext',
        'basicConstraints=critical,CA:TRUE',
        '-addext',
        'keyUsage=critical,keyCertSign,cRLSign',
      ]);
      sh('openssl', [
        'req',
        ...ec,
        '-keyout',
        f('leaf.key'),
        '-out',
        f('leaf.csr'),
        '-subj',
        `/CN=${E2E_HOST}`,
      ]);
      writeFileSync(
        f('leaf.ext'),
        `subjectAltName=DNS:${E2E_HOST}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\nkeyUsage=critical,digitalSignature\n`
      );
      sh('openssl', [
        'x509',
        '-req',
        '-in',
        f('leaf.csr'),
        '-CA',
        f('ca.pem'),
        '-CAkey',
        f('ca.key'),
        '-CAcreateserial',
        '-out',
        f('leaf.pem'),
        '-days',
        '2',
        '-extfile',
        f('leaf.ext'),
      ]);
      const hash = sh('openssl', [
        'x509',
        '-subject_hash_old',
        '-noout',
        '-in',
        f('ca.pem'),
      ]).trim();
      // adbd restarts as root; right after boot the first request can be refused ("closed"), so it is retried.
      await waitFor('adbd as root', 90_000, () => {
        spawnSync('adb', ['-s', st.serial ?? '', 'root'], { env: androidEnv, encoding: 'utf8' });
        spawnSync('adb', ['-s', st.serial ?? '', 'wait-for-device'], {
          env: androidEnv,
          timeout: 20_000,
        });
        return adbProbe('shell', 'id', '-u') === '0';
      });
      adb('push', f('ca.pem'), '/data/local/tmp/e2e-ca.pem');
      const dir = '/data/misc/user/0/cacerts-added';
      adb(
        'shell',
        `mkdir -p ${dir} && cp /data/local/tmp/e2e-ca.pem ${dir}/${hash}.0 && chown -R system:system ${dir} && chmod 755 ${dir} && chmod 644 ${dir}/${hash}.0 && restorecon -R ${dir}`
      );
      const fp = new X509Certificate(readFileSync(f('ca.pem'))).fingerprint256;
      return `user CA ${hash}.0 installed (${fp.slice(0, 23)}...)`;
    });

    await step('install', () => {
      adb('install', '-r', '-t', inputs.appApk);
      adb('install', '-r', '-t', inputs.providerApk);
      adb('shell', 'settings', 'put', 'secure', 'credential_service', PROVIDER);
      adb('shell', 'settings', 'put', 'secure', 'credential_service_primary', PROVIDER);
      const set = adb('shell', 'settings', 'get', 'secure', 'credential_service_primary').trim();
      if (set !== PROVIDER) throw new StepError(`credential_service_primary reads ${set}`);
      return `both APKs installed, credential service ${PROVIDER}`;
    });

    await step('servers', async () => {
      const apksigner = join(env.ANDROID_HOME ?? '', 'build-tools', facts.build_tools, 'apksigner');
      const certSha = colonHex(
        apksignerDigest(sh(apksigner, ['verify', '--print-certs', inputs.appApk], { env }))
      );
      const apiPort = await freePort();
      const vitePort = await freePort();
      const proxyPort = await freePort();
      st.origin = serverOrigin(proxyPort);
      st.apiBase = `http://127.0.0.1:${apiPort}`;
      const out = sh(
        'python3',
        [
          '-m',
          'rediacc_ci.testrun.start_account',
          '--port',
          String(apiPort),
          '--email',
          E2E_EMAIL,
          '--name',
          'e2e-mobile',
        ],
        {
          cwd: inputs.repo,
          timeout: 300_000,
          env: {
            ...env,
            PYTHONPATH: join(inputs.repo, '.ci'),
            RUNNER_TEMP: st.runDir,
            GITHUB_ENV: '',
            GITHUB_OUTPUT: '',
            WEBAUTHN_RP_ID: E2E_HOST,
            WEBAUTHN_RP_NAME: 'Rediacc',
            WEBAUTHN_ORIGIN: st.origin,
            PUBLIC_SITE_URL: st.origin,
            MOBILE_ANDROID_CERT_SHA256: certSha,
          },
        }
      );
      const pidFile = join(st.runDir, 'account-for-e2e.pid');
      if (existsSync(pidFile)) st.accountPid = readFileSync(pidFile, 'utf8').trim();
      if (!parseKeyLines(out).REDIACC_ACCOUNT_SERVER) {
        throw new StepError('start_account printed no REDIACC_ACCOUNT_SERVER');
      }
      const seeded = await api(st.apiBase, 'POST', '/test/seed-config-store', {
        email: E2E_EMAIL,
      });
      st.recoveryCode = String(seeded.recoveryCode ?? '');
      if (!st.recoveryCode.startsWith('RC1-')) {
        throw new StepError('seed-config-store returned no recovery code');
      }

      const web = join(inputs.repo, 'private/account/web');
      const vite = join(web, 'node_modules/.bin/vite');
      if (!existsSync(vite)) {
        throw new StepError('private/account/web has no node_modules; run npm ci there first');
      }
      st.vite = spawn(vite, ['--port', String(vitePort), '--strictPort', '--host', '127.0.0.1'], {
        cwd: web,
        env: { ...env, VITE_API_URL: st.apiBase },
        detached: true,
        stdio: 'ignore',
      });
      await waitFor(
        'the Vite dev server',
        120_000,
        async () => (await httpStatus(`http://127.0.0.1:${vitePort}/account/`)) === 200
      );

      st.proxy = https.createServer(
        {
          key: readFileSync(join(st.runDir, 'leaf.key')),
          cert: readFileSync(join(st.runDir, 'leaf.pem')),
        },
        (req, res) => {
          const port = upstreamFor(req.url ?? ROOT_PATH) === 'api' ? apiPort : vitePort;
          const up = http.request(
            {
              host: '127.0.0.1',
              port,
              path: req.url,
              method: req.method,
              headers: {
                ...req.headers,
                host: `127.0.0.1:${port}`,
                'x-forwarded-proto': 'https',
                'x-forwarded-host': req.headers.host ?? '',
              },
            },
            (r) => {
              res.writeHead(r.statusCode ?? HTTP_BAD_GATEWAY, r.headers);
              r.pipe(res);
            }
          );
          up.on('error', (e) => {
            res.writeHead(502);
            res.end(String(e));
          });
          req.pipe(up);
        }
      );
      await new Promise<void>((resolve) => st.proxy?.listen(proxyPort, '127.0.0.1', resolve));
      const info = await new Promise<string>((resolve, reject) => {
        https
          .get(
            {
              host: '127.0.0.1',
              port: proxyPort,
              servername: E2E_HOST,
              path: '/account/api/v1/.well-known/server-info',
              ca: readFileSync(join(st.runDir, 'ca.pem')),
              headers: { host: `${E2E_HOST}:${proxyPort}` },
            },
            (r) => {
              let b = '';
              r.on('data', (c) => {
                b += c;
              });
              r.on('end', () => resolve(b));
            }
          )
          .on('error', reject);
      });
      if ((JSON.parse(info) as { apiVersion?: number }).apiVersion !== 1) {
        throw new StepError(`server-info through the proxy: ${info.slice(0, 200)}`);
      }
      return `${st.origin} -> account :${apiPort}, portal :${vitePort}; app cert ${certSha.slice(0, 11)}...`;
    });

    for (const flow of FLOWS) {
      await step(`flow ${flow.file}`, async () => {
        if (flow.before) await hook(flow.before);
        // Async on purpose: the https proxy lives in this process, and a synchronous spawn would stall it for the
        // whole flow (the app's first request then times out).
        const res = await spawnAsync(
          'maestro',
          [
            '--device',
            st.serial ?? '',
            'test',
            '-e',
            `SERVER=${st.origin}`,
            '-e',
            `EMAIL=${E2E_EMAIL}`,
            '-e',
            `PASSWORD=${E2E_PASSWORD}`,
            '-e',
            `API=${st.apiBase}`,
            '-e',
            `RECOVERY=${st.recoveryCode}`,
            '--debug-output',
            join(st.reportDir, flow.file.replace(/\.yaml$/, '')),
            '--flatten-debug-output',
            join(inputs.pkg, 'e2e', flow.file),
          ],
          {
            env: {
              ...androidEnv,
              MAESTRO_CLI_NO_ANALYTICS: '1',
              MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED: 'true',
            },
          }
        );
        const text = res.output;
        writeFileSync(join(st.reportDir, `${flow.file}.log`), text);
        const lines = maestroSteps(text);
        for (const l of lines) console.log(`        ${l}`);
        if (res.status !== 0) {
          const bad =
            lines.find((l) => l.endsWith('FAILED')) ??
            text.trim().split('\n').slice(-3).join(' ').trim();
          throw new StepError(`maestro exited ${res.status ?? res.signal}: ${bad}`);
        }
        return `${lines.length} Maestro step(s) completed`;
      });
    }
  } finally {
    await teardown();
  }

  const report = formatReport(results);
  writeFileSync(join(st.reportDir, 'report.txt'), `${report}\n`);
  console.log(`\n${report}\nreport: ${st.reportDir}`);
  return verdict(results);
}
