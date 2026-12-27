import { describe, expect, it } from 'vitest';
import {
  compareOpenness,
  EXPOSURE_KINDS,
  EXPOSURE_SOURCES,
  EXPOSURE_STATES,
  isMoreOpen,
  parseExposureRow,
} from '../state.js';

const row = (over: Record<string, unknown> = {}) => ({
  machine: 'server-1',
  repository: 'shop',
  guid: 'b0a4a7f0-0000-4000-8000-000000000001',
  address: 'shop.server-1.example.com',
  kind: 'http',
  state: 'public',
  source: 'app',
  ...over,
});

describe('a row', () => {
  it('reads every state, source and kind as it stands', () => {
    for (const state of EXPOSURE_STATES)
      expect(parseExposureRow(row({ state }))).toEqual(row({ state }));
    for (const source of EXPOSURE_SOURCES)
      expect(parseExposureRow(row({ source }))).toEqual(row({ source }));
    for (const kind of EXPOSURE_KINDS)
      expect(parseExposureRow(row({ kind }))).toEqual(row({ kind }));
  });

  it.each([
    ['state', { state: 'half-open' }],
    ['source', { source: 'robot' }],
    ['kind', { kind: 'quic' }],
  ])('counts as closed when its %s is not known, and says which field', (field, over) => {
    const read = parseExposureRow(row(over));
    expect(read.state).toBe('closed');
    expect(read.unread).toEqual([field]);
  });

  it('names every field it could not read', () => {
    expect(parseExposureRow(row({ state: 'x', source: 'y', kind: 'z' })).unread).toEqual([
      'kind',
      'state',
      'source',
    ]);
  });

  it.each(['tcp', 'udp'])('never reads a login on a %s port as public', (kind) => {
    const read = parseExposureRow(row({ kind, state: 'login' }));
    expect(read).toMatchObject({ state: 'closed', unread: ['state'] });
  });

  it('keeps who set it, for how long, and what stays open', () => {
    const full = row({
      copyOf: 'shop',
      repository: 'shop:test',
      by: 'anna',
      since: '2026-12-27T14:00:00Z',
      until: '2026-12-27T15:00:00Z',
      stillPublic: ['/hook'],
      advisories: { open: 2, worst: 'exposed' },
    });
    expect(parseExposureRow(full)).toEqual(full);
  });

  it.each(['machine', 'repository', 'guid', 'address', 'state'])(
    'is refused without its %s',
    (key) => {
      const { [key]: _left, ...rest } = row() as Record<string, unknown>;
      expect(() => parseExposureRow(rest)).toThrow();
    }
  );
});

describe('the order', () => {
  it('goes from closed over private and login to public', () => {
    const mixed = ['public', 'closed', 'login', 'private'] as const;
    expect([...mixed].sort(compareOpenness)).toEqual(['closed', 'private', 'login', 'public']);
  });

  it('asks for a passkey only towards more open', () => {
    expect(isMoreOpen('login', 'public')).toBe(true);
    expect(isMoreOpen('closed', 'private')).toBe(true);
    expect(isMoreOpen('public', 'closed')).toBe(false);
    expect(isMoreOpen('login', 'login')).toBe(false);
  });
});
