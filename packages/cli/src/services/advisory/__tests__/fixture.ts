/**
 * Shared fixtures of the advisory tests: a throwaway signing key, signed advisories, and a fake
 * container runtime that answers each engine-built command from a script and records every call.
 */
import {
  type CuratedAdvisory,
  importAdvisoryPrivateKey,
  type SignedAdvisory,
  signAdvisory,
} from '@rediacc/shared/advisory';
import { generateKeyPair, type SigningKey } from '@rediacc/shared/subscription';
import type {
  ContainerDetails,
  ContainerRuntime,
  ContainerSummary,
  ExecOutcome,
} from '../probe-engine.js';

export interface TestSigner {
  keys: SigningKey[];
  sign: (advisory: CuratedAdvisory) => Promise<SignedAdvisory>;
}

export async function testSigner(keyId = 'test-1'): Promise<TestSigner> {
  const pair = await generateKeyPair();
  const priv = await importAdvisoryPrivateKey(pair.privateKey);
  return {
    keys: [{ keyId, publicKeySpki: pair.publicKey }],
    sign: (advisory) => signAdvisory(advisory, priv, keyId),
  };
}

/** OpenSSH regreSSHion (CVE-2024-6387): Debian 12 fixed in a backported build, upstream from 9.8p1. */
export const OPENSSH_ADVISORY: CuratedAdvisory = {
  id: 'RDC-2026-0002',
  revision: 1,
  title: 'OpenSSH signal handler race (regreSSHion)',
  summary: 'A signal handler race in sshd allows unauthenticated remote code execution as root.',
  severity: 'critical',
  cvss: '8.1',
  kev: false,
  broadcast: true,
  sourceIds: ['CVE-2024-6387'],
  components: ['openssh'],
  affected: [
    {
      component: 'openssh',
      package: { ecosystem: 'Debian:12', name: 'openssh' },
      ranges: [
        { type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1:9.2p1-2+deb12u3' }] },
      ],
    },
    {
      component: 'openssh',
      package: { ecosystem: 'Alpine:v3.20', name: 'openssh' },
      ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '9.7_p1-r4' }] }],
    },
  ],
  probe: {
    version: 1,
    probes: [
      {
        id: 'pkg',
        component: 'openssh',
        kind: 'package-version',
        manager: 'dpkg',
        package: 'openssh-server',
      },
      {
        id: 'apk',
        component: 'openssh',
        kind: 'package-version',
        manager: 'apk',
        package: 'openssh-server',
      },
      { id: 'reach', component: 'openssh', kind: 'exposure', ports: [22], traefik: false },
    ],
  },
  fixPrompt: 'Upgrade openssh-server to the fixed distribution build.',
  publishedAt: '2026-12-01T15:00:00Z',
  withdrawnAt: null,
};

/** nginx with a trigger: a distroless image carries the version in NGINX_VERSION. */
export const NGINX_ADVISORY: CuratedAdvisory = {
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
      package: { ecosystem: 'Upstream', name: 'nginx' },
      ranges: [{ type: 'SEMVER', events: [{ introduced: '0.6.18' }, { fixed: '1.21.0' }] }],
    },
  ],
  probe: {
    version: 1,
    probes: [
      {
        id: 'env',
        component: 'nginx',
        kind: 'image-env',
        variable: 'NGINX_VERSION',
        match: '^(\\d+\\.\\d+\\.\\d+)',
      },
      {
        id: 'bin',
        component: 'nginx',
        kind: 'binary-version',
        binary: 'nginx',
        arg: '-v',
        match: 'nginx/(\\d+\\.\\d+\\.\\d+)',
      },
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
  fixPrompt: 'Upgrade nginx to 1.21.0 or later.',
  publishedAt: '2026-12-01T15:00:00Z',
  withdrawnAt: null,
};

/** One scripted container: its listing, inspect record and an answer per command substring. */
export interface FakeContainer {
  summary: ContainerSummary;
  details: ContainerDetails | null;
  /** First entry whose key occurs in the command answers it; no match is a shell-less failure. */
  answers: [string, ExecOutcome][];
}

export function fakeRuntime(containers: FakeContainer[]): ContainerRuntime & { calls: string[] } {
  const calls: string[] = [];
  const find = (name: string): FakeContainer => {
    const c = containers.find((x) => x.summary.name === name);
    if (!c) throw new Error(`no container ${name}`);
    return c;
  };
  return {
    calls,
    listContainers: () => {
      calls.push('list');
      return Promise.resolve(containers.map((c) => c.summary));
    },
    inspect: (name) => {
      calls.push(`inspect ${name}`);
      return Promise.resolve(find(name).details);
    },
    exec: (name, command) => {
      calls.push(`exec ${name} ${command}`);
      const hit = find(name).answers.find(([k]) => command.includes(k));
      return Promise.resolve(
        hit?.[1] ?? {
          ok: false,
          exitCode: 127,
          output:
            'OCI runtime exec failed: exec: "/bin/sh": stat /bin/sh: no such file or directory',
        }
      );
    },
  };
}

export const ok = (output: string): ExecOutcome => ({ ok: true, exitCode: 0, output });

export const details = (overrides: Partial<ContainerDetails> = {}): ContainerDetails => ({
  image: 'example:latest',
  env: [],
  labels: {},
  ports: [],
  ...overrides,
});
