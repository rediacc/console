import { describe, expect, it } from 'vitest';
import {
  apksignerDigest,
  colonHex,
  FLOWS,
  formatReport,
  maestroSteps,
  parseKeyLines,
  serverOrigin,
  upstreamFor,
  verdict,
} from '../../scripts/android-e2e.js';

const DIGEST = '8cfb471818a729bec114b0458a42348c24db5d4b5b3bfd1dad038260768609f5';

describe('android e2e runner', () => {
  it('turns the apksigner digest into the colon hex MOBILE_ANDROID_CERT_SHA256 takes', () => {
    const out = `Signer #1 certificate DN: CN=Android Debug\nSigner #1 certificate SHA-256 digest: ${DIGEST}\nSigner #1 certificate SHA-1 digest: a600\n`;
    expect(apksignerDigest(out)).toBe(DIGEST);
    expect(colonHex(DIGEST)).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    expect(colonHex(DIGEST).startsWith('8C:FB:47')).toBe(true);
    expect(() => apksignerDigest('no signer here')).toThrow();
    expect(() => colonHex('abc')).toThrow();
  });

  it('serves the app an https origin on the nip.io name and sends the API paths straight to the account server', () => {
    expect(serverOrigin(8443)).toBe('https://10.0.2.2.nip.io:8443');
    expect(upstreamFor('/.well-known/assetlinks.json')).toBe('api');
    expect(upstreamFor('/account/api/v1/.well-known/server-info')).toBe('api');
    expect(upstreamFor('/account/assets/index.js')).toBe('web');
    expect(upstreamFor('/account/')).toBe('web');
  });

  it('reads the KEY=value lines start_account prints and ignores the rest', () => {
    const got = parseKeyLines(
      '→ Seeding...\nREDIACC_ACCOUNT_SERVER=http://127.0.0.1:4931\nE2E_ACCOUNT_API_TOKEN=rdt_x\n'
    );
    expect(got).toEqual({
      REDIACC_ACCOUNT_SERVER: 'http://127.0.0.1:4931',
      E2E_ACCOUNT_API_TOKEN: 'rdt_x',
    });
  });

  it('keeps only the Maestro step lines', () => {
    const out =
      'Running on x\n > Flow login\nTap on "Continue"... COMPLETED\nAssert that "Verify" is visible... FAILED\n╭──╮\n';
    expect(maestroSteps(out)).toEqual([
      'Tap on "Continue"... COMPLETED',
      'Assert that "Verify" is visible... FAILED',
    ]);
  });

  it('passes only when every step passed, and never on an empty run', () => {
    const ok = { name: 'avd', status: 'passed' as const, detail: '' };
    expect(verdict([ok])).toBe(0);
    expect(verdict([])).toBe(1);
    expect(verdict([ok, { name: 'flow', status: 'skipped', detail: '' }])).toBe(1);
    expect(verdict([ok, { name: 'flow', status: 'failed', detail: 'x' }])).toBe(1);
    expect(formatReport([ok, { name: 'flow x', status: 'failed', detail: 'boom' }])).toContain(
      '1/2 step(s) passed'
    );
  });

  it('runs the five flows of Design J8 in order, each hook ahead of the flow that needs it', () => {
    expect(FLOWS.map((f) => f.file)).toEqual([
      '01-server-pick.yaml',
      '02-login.yaml',
      '03-passkey-enroll.yaml',
      '04-prf-unlock.yaml',
      '05-approval.yaml',
    ]);
    expect(FLOWS.map((f) => f.before)).toEqual([
      null,
      null,
      'open-key-slots',
      'cold-start-key-slots',
      'open-approval',
    ]);
  });
});
