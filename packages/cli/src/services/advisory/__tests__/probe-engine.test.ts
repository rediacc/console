import { describe, expect, it } from 'vitest';
import { ABSENT_MARKER, checkRepository, PACKAGE_MARKER, probeCommand } from '../probe-engine.js';
import { type VerifiedAdvisory, verifyAdvisoryEntry } from '../trust.js';
import {
  details,
  fakeRuntime,
  NGINX_ADVISORY,
  OPENSSH_ADVISORY,
  ok,
  testSigner,
} from './fixture.js';

async function verified(advisory = OPENSSH_ADVISORY): Promise<VerifiedAdvisory> {
  const signer = await testSigner();
  const verdict = await verifyAdvisoryEntry(await signer.sign(advisory), signer.keys);
  if (!verdict.ok) throw new Error(`fixture did not verify: ${verdict.reason}`);
  return verdict.advisory;
}

const sshPort = details({
  image: 'debian:12',
  ports: [{ containerPort: 22, hostIp: '0.0.0.0', hostPort: '2222' }],
});
const dpkg = (version: string): [string, ReturnType<typeof ok>] => [
  'dpkg-query',
  ok(`${PACKAGE_MARKER}install ok installed|${version}\n`),
];

describe('advisory probe engine', () => {
  it('reads a backported Debian build as fixed from the package database', async () => {
    const advisory = await verified();
    const runtime = fakeRuntime([
      {
        summary: { name: 'ssh-patched', image: 'debian:12' },
        details: sshPort,
        answers: [dpkg('1:9.2p1-2+deb12u3'), ['/lib/apk/db/installed', ok(`${ABSENT_MARKER}\n`)]],
      },
      {
        summary: { name: 'ssh-old', image: 'debian:12' },
        details: sshPort,
        answers: [dpkg('1:9.2p1-2+deb12u2'), ['/lib/apk/db/installed', ok(`${ABSENT_MARKER}\n`)]],
      },
    ]);
    const rows = await checkRepository(advisory, 'shell', runtime);
    expect(rows.map((r) => [r.container, r.version, r.affected, r.verdict])).toEqual([
      ['ssh-patched', '1:9.2p1-2+deb12u3', 'not-affected', 'unaffected'],
      ['ssh-old', '1:9.2p1-2+deb12u2', 'affected', 'exposed'],
    ]);
    expect(rows[1]?.reachable).toBe(true);
  });

  it('reads a distroless image through image-env when no shell answers', async () => {
    const advisory = await verified(NGINX_ADVISORY);
    const runtime = fakeRuntime([
      {
        summary: { name: 'web', image: 'nginx-distroless' },
        details: details({
          image: 'cgr.dev/chainguard/nginx',
          env: ['PATH=/usr/sbin', 'NGINX_VERSION=1.20.1'],
          labels: { 'traefik.enable': 'true' },
        }),
        // No answers: every exec fails the way a shell-less image does.
        answers: [],
      },
    ]);
    const [row] = await checkRepository(advisory, 'site', runtime);
    expect(row?.version).toBe('1.20.1');
    expect(row?.affected).toBe('affected');
    // The trigger file could not be read: unknown counts against the container, never for it.
    expect(row?.trigger).toBeNull();
    expect(row?.reachable).toBe(true);
    expect(row?.verdict).toBe('exposed');
    expect(row?.probes.find((p) => p.probe === 'bin')?.status).toBe('error');
  });

  it('gives vulnerable-unreachable when the trigger is absent', async () => {
    const advisory = await verified(NGINX_ADVISORY);
    const runtime = fakeRuntime([
      {
        summary: { name: 'web', image: 'nginx:1.20' },
        details: details({ env: ['NGINX_VERSION=1.20.1'], labels: { 'traefik.enable': 'true' } }),
        answers: [
          ['nginx/nginx.conf', ok('events {}\nhttp {\n  server { listen 80; }\n}\n')],
          ["'nginx' '-v'", ok('nginx version: nginx/1.20.1\n')],
        ],
      },
    ]);
    const [row] = await checkRepository(advisory, 'site', runtime);
    expect(row?.affected).toBe('affected');
    expect(row?.trigger).toBe(false);
    expect(row?.reachable).toBe(true);
    expect(row?.verdict).toBe('vulnerable-unreachable');
  });

  it('gives exposed when the trigger is configured and a route reaches the container', async () => {
    const advisory = await verified(NGINX_ADVISORY);
    const runtime = fakeRuntime([
      {
        summary: { name: 'web', image: 'nginx:1.20' },
        details: details({
          env: ['NGINX_VERSION=1.20.1'],
          labels: { 'rediacc.service_name': 'web', 'rediacc.service_port': '80' },
        }),
        answers: [['nginx/nginx.conf', ok('http {\n    resolver 1.1.1.1;\n}\n')]],
      },
    ]);
    const [row] = await checkRepository(advisory, 'site', runtime);
    expect(row?.trigger).toBe(true);
    expect(row?.probes.find((p) => p.probe === 'reach')).toMatchObject({
      status: 'reachable',
      via: ['route port 80'],
    });
    expect(row?.verdict).toBe('exposed');
  });

  it('counts a loopback-only published port as unreachable', async () => {
    const advisory = await verified();
    const runtime = fakeRuntime([
      {
        summary: { name: 'ssh', image: 'debian:12' },
        details: details({ ports: [{ containerPort: 22, hostIp: '127.0.10.5', hostPort: '22' }] }),
        answers: [dpkg('1:9.2p1-2'), ['/lib/apk/db/installed', ok(`${ABSENT_MARKER}\n`)]],
      },
    ]);
    const [row] = await checkRepository(advisory, 'shell', runtime);
    expect(row?.reachable).toBe(false);
    expect(row?.verdict).toBe('vulnerable-unreachable');
  });

  it('reads an Alpine build from the apk database', async () => {
    const advisory = await verified();
    const runtime = fakeRuntime([
      {
        summary: { name: 'ssh', image: 'alpine:3.20' },
        details: sshPort,
        answers: [
          ['dpkg-query', ok(`${ABSENT_MARKER}\n`)],
          ['/lib/apk/db/installed', ok(`${PACKAGE_MARKER}9.7_p1-r4\n`)],
        ],
      },
    ]);
    const [row] = await checkRepository(advisory, 'shell', runtime);
    expect(row?.version).toBe('9.7_p1-r4');
    expect(row?.verdict).toBe('unaffected');
  });

  it('calls a container with no trace of the component unaffected', async () => {
    const advisory = await verified();
    const runtime = fakeRuntime([
      {
        summary: { name: 'db', image: 'postgres:16' },
        details: details(),
        answers: [
          ['dpkg-query', ok(`${ABSENT_MARKER}\n`)],
          ['/lib/apk/db/installed', ok(`${ABSENT_MARKER}\n`)],
        ],
      },
    ]);
    const [row] = await checkRepository(advisory, 'db', runtime);
    expect(row?.affected).toBe('absent');
    expect(row?.verdict).toBe('unaffected');
  });

  it('never calls a container that no probe could read unaffected', async () => {
    const advisory = await verified();
    const runtime = fakeRuntime([
      { summary: { name: 'scratch', image: 'scratch-app' }, details: details(), answers: [] },
    ]);
    const [row] = await checkRepository(advisory, 'app', runtime);
    expect(row?.affected).toBe('unknown');
    expect(row?.verdict).toBe('unknown');
  });

  it('builds commands from the spec enums only, each value quoted', () => {
    const cmd = probeCommand({
      id: 'p',
      component: 'openssl',
      kind: 'package-version',
      manager: 'dpkg',
      package: 'libssl3',
    });
    expect(cmd).toContain("dpkg-query -W -f='RDC_PKG:${Status}|${Version}\\n' 'libssl3'");
    expect(
      probeCommand({
        id: 'c',
        component: 'nginx',
        kind: 'config-match',
        root: '/etc',
        path: 'nginx/conf.d/default.conf',
        pattern: 'x',
      })
    ).toBe(
      `test -e '/etc/nginx/conf.d/default.conf' || { echo ${ABSENT_MARKER}; exit 0; }; head -c 262144 '/etc/nginx/conf.d/default.conf'`
    );
    expect(
      probeCommand({ id: 'e', component: 'nginx', kind: 'exposure', ports: [], traefik: true })
    ).toBeNull();
  });
});
