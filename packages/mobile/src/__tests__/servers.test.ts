import { describe, expect, it } from 'vitest';
import { WK_PRODUCT_DOMAIN } from '../../../shared/src/config/well-known.generated.js';
import {
  type HttpGet,
  MAX_SAVED_SERVERS,
  normalizeServerUrl,
  PRESET_SERVERS,
  parseSaved,
  pickerEntries,
  portalUrl,
  probeServer,
  rememberServer,
  SERVER_INFO_PATH,
} from '../servers.js';

/** The preset origins, composed as servers.ts composes them. */
const origin = (region: string): string => `https://${region}.${WK_PRODUCT_DOMAIN}`;
const EU = origin('eu');
const US = origin('us');
const ASIA = origin('asia');

describe('normalizeServerUrl', () => {
  it('reduces a typed address to an https origin', () => {
    expect(normalizeServerUrl('rediacc.example.com')).toEqual({
      ok: true,
      origin: 'https://rediacc.example.com',
    });
    expect(normalizeServerUrl('  https://Rediacc.Example.com:8443/account/x?y#z ')).toEqual({
      ok: true,
      origin: 'https://rediacc.example.com:8443',
    });
  });
  it('refuses empty, insecure and non-web input', () => {
    expect(normalizeServerUrl('')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeServerUrl('http://rediacc.example.com')).toEqual({
      ok: false,
      reason: 'insecure',
    });
    expect(normalizeServerUrl('javascript:alert(1)')).toEqual({ ok: false, reason: 'invalid' });
    expect(normalizeServerUrl('ftp://rediacc.example.com')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(normalizeServerUrl('https://user:pw@rediacc.example.com')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(normalizeServerUrl('https://')).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('presets and saved servers', () => {
  it('offers the three cloud regions on the product domain', () => {
    expect(PRESET_SERVERS.map((s) => s.origin)).toEqual([EU, US, ASIA]);
    expect(portalUrl(EU)).toBe(`${EU}/account/`);
  });
  it('moves the picked custom server to the front, never stores presets, and caps the list', () => {
    let saved = rememberServer([], 'https://a.example.com');
    saved = rememberServer(saved, 'https://b.example.com');
    saved = rememberServer(saved, 'https://a.example.com');
    expect(saved.map((s) => s.origin)).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(rememberServer(saved, EU)).toHaveLength(2);
    for (let i = 0; i < 20; i++) saved = rememberServer(saved, `https://s${i}.example.com`);
    expect(saved).toHaveLength(MAX_SAVED_SERVERS);
    expect(pickerEntries(saved).slice(0, 3)).toEqual(PRESET_SERVERS);
  });
  it('drops stored entries that are not clean https origins', () => {
    const raw = JSON.stringify([
      { origin: 'https://ok.example.com' },
      { origin: 'http://insecure.example.com' },
      { origin: 'https://ok.example.com/path' },
      { origin: 'https://ok.example.com' },
      { origin: EU },
      'junk',
    ]);
    expect(parseSaved(raw).map((s) => s.origin)).toEqual(['https://ok.example.com']);
    expect(parseSaved('not json')).toEqual([]);
    expect(parseSaved(null)).toEqual([]);
  });
});

describe('probeServer', () => {
  const answer =
    (status: number, data: unknown): HttpGet =>
    () =>
      Promise.resolve({ status, data });

  it('accepts a server reporting the supported apiVersion', async () => {
    const seen: string[] = [];
    const get: HttpGet = (url) => {
      seen.push(url);
      return Promise.resolve({ status: 200, data: { apiVersion: 1, environment: 'production' } });
    };
    await expect(probeServer(EU, get)).resolves.toEqual({
      ok: true,
      origin: EU,
      environment: 'production',
    });
    expect(seen).toEqual([`${EU}${SERVER_INFO_PATH}`]);
  });
  it('parses a JSON string body (the native HTTP stack may return text)', async () => {
    const res = await probeServer('https://x.example.com', answer(200, '{"apiVersion":1}'));
    expect(res.ok).toBe(true);
  });
  it('names why a server is refused', async () => {
    expect(await probeServer('https://x.example.com', answer(404, ''))).toMatchObject({
      ok: false,
      reason: 'not-rediacc',
    });
    expect(await probeServer('https://x.example.com', answer(200, '<html>'))).toMatchObject({
      reason: 'not-rediacc',
    });
    expect(
      await probeServer('https://x.example.com', answer(200, { apiVersion: 2 }))
    ).toMatchObject({
      reason: 'api-version',
      detail: '2',
    });
    const down: HttpGet = () => Promise.reject(new Error('ENOTFOUND'));
    expect(await probeServer('https://x.example.com', down)).toMatchObject({
      reason: 'unreachable',
      detail: 'ENOTFOUND',
    });
  });
});
