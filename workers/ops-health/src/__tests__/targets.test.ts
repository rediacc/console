import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import regions from '../../../../regions.json';
import { loadTargets, parseTargetFile, regionEndpoints } from '../targets';

const valid = {
  version: 1,
  probes: [
    { id: 'smtps', kind: 'banner-465', host: 'mail.example.test' },
    { id: 'imaps', kind: 'tls', host: 'mail.example.test', port: 993 },
    { id: 'web', kind: 'https', host: 'app.example.test', path: '/' },
  ],
  dnsbl: { ip: '192.0.2.10', zones: ['bl.example.test', 'zen.spamhaus.org'] },
};

describe('loadTargets', () => {
  it('an absent OPS_HEALTH_TARGETS is the targets probe unknown', () => {
    const load = loadTargets(undefined);
    expect(load.status.state).toBe('unknown');
    expect(load.probes).toEqual([]);
  });

  it('an unparseable OPS_HEALTH_TARGETS is the targets probe unknown', () => {
    expect(loadTargets('{not json').status.state).toBe('unknown');
    expect(loadTargets(JSON.stringify({ version: 2, probes: [] })).status.state).toBe('unknown');
  });

  it('a valid file is green and expands dnsbl zones into probes', () => {
    const load = loadTargets(JSON.stringify(valid));
    expect(load.status.state).toBe('green');
    expect(load.probes.map((p) => p.id)).toEqual([
      'smtps',
      'imaps',
      'web',
      'dnsbl:bl.example.test',
      'dnsbl:zen.spamhaus.org',
    ]);
    expect(load.probes[3]).toMatchObject({ kind: 'dnsbl-over-DoH', ip: '192.0.2.10' });
  });

  it('an unknown kind is kept so its probe can answer unknown', () => {
    const load = loadTargets(
      JSON.stringify({
        version: 1,
        probes: [{ id: 'x', kind: 'smtp-25', host: 'mail.example.test' }],
      })
    );
    expect(load.status.state).toBe('green');
    expect(load.probes[0].kind).toBe('smtp-25');
  });
});

describe('parseTargetFile refusals', () => {
  const cases: [string, unknown][] = [
    [
      'duplicate id',
      {
        version: 1,
        probes: [
          { id: 'a', kind: 'tls', host: 'h.test' },
          { id: 'a', kind: 'tls', host: 'h.test' },
        ],
      },
    ],
    ['reserved id', { version: 1, probes: [{ id: 'mailer', kind: 'tls', host: 'h.test' }] }],
    [
      'region id',
      { version: 1, probes: [{ id: 'health:account-eu', kind: 'tls', host: 'h.test' }] },
    ],
    ['bad port', { version: 1, probes: [{ id: 'a', kind: 'tls', host: 'h.test', port: 70000 }] }],
    ['host with a path', { version: 1, probes: [{ id: 'a', kind: 'tls', host: 'h.test/x' }] }],
    ['bad dnsbl ip', { version: 1, probes: [], dnsbl: { ip: '999.1.1.1', zones: [] } }],
    ['probes missing', { version: 1 }],
  ];
  for (const [name, doc] of cases) {
    it(name, () => {
      expect(() => parseTargetFile(JSON.stringify(doc))).toThrow();
    });
  }
});

describe('regionEndpoints', () => {
  it('builds the account and proxy health endpoint of every region', () => {
    const endpoints = regionEndpoints([{ id: 'eu', domain: 'eu.example.test' }]);
    expect(endpoints).toEqual([
      {
        id: 'health:account-eu',
        kind: 'health-endpoint',
        host: 'eu.example.test',
        path: '/account/api/v1/health',
      },
      {
        id: 'health:proxy-eu',
        kind: 'health-endpoint',
        host: 'proxy.eu.example.test',
        path: '/v1/health',
      },
      {
        id: 'account-api-eu',
        kind: 'session-gate',
        host: 'eu.example.test',
        path: '/account/api/v1/portal/me',
      },
    ]);
  });

  it('adds the bench account probe for a row that carries a bench host', () => {
    const endpoints = regionEndpoints([
      { id: 'eu', domain: 'eu.example.test', bench: { host: 'bench-eu.example.test' } },
    ]);
    expect(endpoints.find((e) => e.id === 'bench-account-api-eu')).toEqual({
      id: 'bench-account-api-eu',
      kind: 'session-gate',
      host: 'bench-eu.example.test',
      path: '/account/api/v1/portal/me',
    });
  });

  it('covers all of regions.json: health, proxy, and the account route behind the middleware', () => {
    const endpoints = regionEndpoints();
    const ids = endpoints.map((e) => e.id);
    for (const row of regions.regions) {
      expect(ids).toEqual(
        expect.arrayContaining([
          `health:account-${row.id}`,
          `health:proxy-${row.id}`,
          `account-api-${row.id}`,
          `bench-account-api-${row.id}`,
        ])
      );
    }
    expect(ids.length).toBe(regions.regions.length * 4);
  });

  it('a target file may not reuse an account-api id', () => {
    const file = { version: 1, probes: [{ id: 'account-api-eu', kind: 'tls', host: 'h.test' }] };
    expect(() => parseTargetFile(JSON.stringify(file))).toThrow(/reserved/);
  });

  it('a target file may not reuse any id regionEndpoints builds', () => {
    for (const { id } of regionEndpoints()) {
      const file = { version: 1, probes: [{ id, kind: 'tls', host: 'h.test' }] };
      expect(() => parseTargetFile(JSON.stringify(file)), id).toThrow(/reserved/);
    }
  });

  // Review f29af784.3: the checkIds doc comment named only `health:` after `account-api-` and `bench-account-api-` joined the refusals.
  it('the checkIds doc comment names every reserved prefix', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../targets.ts', import.meta.url).href),
      'utf8'
    );
    const list = /const RESERVED_PREFIXES = \[([^\]]*)\]/.exec(source);
    const doc = /\/\*\*([^*]|\*(?!\/))*\*\/\s*function checkIds\(/.exec(source);
    expect(list, 'RESERVED_PREFIXES is not a literal array in targets.ts').not.toBeNull();
    expect(doc, 'checkIds has no doc comment').not.toBeNull();
    const prefixes = [...(list?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(prefixes.length).toBeGreaterThan(0);
    for (const prefix of prefixes) expect(doc?.[0], prefix).toContain(`\`${prefix}\``);
  });
});
