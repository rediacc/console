import { describe, expect, it } from 'vitest';
import { probeCommand } from '../probe-engine.js';
import { judgeSample, ProbeSampleError, parseProbeSample, sampleRuntime } from '../probe-sample.js';
import type { CuratedAdvisory } from '../schema.js';

/** nginx resolver off-by-one: upstream semver, a resolver trigger and an exposure probe. */
const NGINX: Pick<CuratedAdvisory, 'components' | 'affected' | 'probe'> = {
  components: ['nginx'],
  affected: [
    {
      component: 'nginx',
      package: { ecosystem: 'Upstream', name: 'nginx' },
      ranges: [
        {
          type: 'SEMVER',
          events: [{ introduced: '0.6.18' }, { fixed: '1.21.0' }],
        },
      ],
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
        id: 'resolver',
        component: 'nginx',
        kind: 'config-match',
        root: '/etc',
        path: 'nginx/nginx.conf',
        pattern: '^\\s*resolver\\s',
      },
      {
        id: 'reach',
        component: 'nginx',
        kind: 'exposure',
        ports: [],
        traefik: true,
      },
    ],
  },
};

const sample = (containers: unknown[]) => parseProbeSample(JSON.stringify({ containers }));

describe('judgeSample', () => {
  it('judges an exposed, a fixed, an unreadable and an nginx-less container the way a machine would', async () => {
    const rows = await judgeSample(
      NGINX,
      sample([
        {
          name: 'web-old',
          env: ['NGINX_VERSION=1.20.1'],
          labels: { 'traefik.enable': 'true' },
          outputs: { resolver: 'resolver 1.1.1.1;\n' },
        },
        { name: 'web-new', env: ['NGINX_VERSION=1.21.0'] },
        { name: 'unreadable', env: ['NGINX_VERSION=mainline'] },
        { name: 'none' },
      ])
    );
    expect(rows.map((r) => [r.container, r.version, r.verdict])).toEqual([
      ['web-old', '1.20.1', 'exposed'],
      ['web-new', '1.21.0', 'unaffected'],
      // A version that cannot be read is unknown, never unaffected.
      ['unreadable', null, 'unknown'],
      // No nginx at all: the component is absent.
      ['none', null, 'unaffected'],
    ]);
  });

  it('reads an unconfigured trigger as vulnerable-unreachable', async () => {
    const [row] = await judgeSample(
      NGINX,
      sample([
        {
          name: 'web',
          env: ['NGINX_VERSION=1.20.1'],
          ports: [{ containerPort: 80, hostIp: '0.0.0.0', hostPort: '8080' }],
          outputs: { resolver: 'server { listen 80; }\n' },
        },
      ])
    );
    expect(row?.verdict).toBe('vulnerable-unreachable');
    expect(row?.trigger).toBe(false);
    expect(row?.reachable).toBe(true);
  });

  it('answers only the commands the spec builds, keyed back to their probe id', async () => {
    const runtime = sampleRuntime(NGINX, sample([{ name: 'c', outputs: { resolver: 'x' } }]));
    const command = probeCommand(NGINX.probe.probes[1] as (typeof NGINX.probe.probes)[number]);
    expect(await runtime.exec('c', command as string)).toEqual({
      ok: true,
      exitCode: 0,
      output: 'x',
    });
    expect((await runtime.exec('c', 'id')).ok).toBe(false);
    expect((await runtime.exec('other', command as string)).ok).toBe(false);
  });

  it('reads no output in the sample as a failed command (exit 127), which changes the verdict', async () => {
    const runtime = sampleRuntime(NGINX, sample([{ name: 'c' }]));
    const command = probeCommand(NGINX.probe.probes[1] as (typeof NGINX.probe.probes)[number]);
    expect(await runtime.exec('c', command as string)).toEqual({
      ok: false,
      exitCode: 127,
      output: '',
    });
    // The same container with a config that lacks the trigger is vulnerable-unreachable; with no
    // output at all the failed trigger probe cannot clear it, so the verdict stays exposed.
    const env = ['NGINX_VERSION=1.20.1'];
    const labels = { 'traefik.enable': 'true' };
    const [answered] = await judgeSample(
      NGINX,
      sample([{ name: 'c', env, labels, outputs: { resolver: 'server { listen 80; }\n' } }])
    );
    const [silent] = await judgeSample(NGINX, sample([{ name: 'c', env, labels }]));
    expect(answered?.verdict).toBe('vulnerable-unreachable');
    expect(silent?.verdict).toBe('exposed');
  });

  it('answers every probe that builds the same command, whichever id the sample keys the output under', async () => {
    const twin = (id: string, pattern: string) => ({
      id,
      component: 'nginx',
      kind: 'config-match' as const,
      root: '/etc' as const,
      path: 'nginx/nginx.conf',
      pattern,
    });
    const advisory: typeof NGINX = {
      ...NGINX,
      probe: {
        version: 1,
        probes: [twin('first', 'resolver'), twin('second', 'listen')],
      },
    };
    const command = probeCommand(
      advisory.probe.probes[0] as (typeof advisory.probe.probes)[number]
    );
    expect(command).toBe(
      probeCommand(advisory.probe.probes[1] as (typeof advisory.probe.probes)[number])
    );
    for (const id of ['first', 'second']) {
      const runtime = sampleRuntime(
        advisory,
        sample([{ name: 'c', outputs: { [id]: 'listen 80;' } }])
      );
      expect(await runtime.exec('c', command as string)).toEqual({
        ok: true,
        exitCode: 0,
        output: 'listen 80;',
      });
    }
  });

  it('refuses a sample that is not JSON or not the sample shape', () => {
    expect(() => parseProbeSample('nope')).toThrow(ProbeSampleError);
    expect(() => parseProbeSample('{"containers":[]}')).toThrow(/malformed at containers/);
    expect(() => parseProbeSample('{"containers":[{"name":"c","extra":1}]}')).toThrow(
      ProbeSampleError
    );
  });
});
