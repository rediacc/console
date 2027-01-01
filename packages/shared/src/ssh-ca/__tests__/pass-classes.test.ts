/**
 * Pass classes and source ranges per class (PLAN-machine-access-approvals MA4, ruling R1): a
 * console pass runs only the renet entry from the executor's ranges, a device certificate grants
 * no login, and each class carries only its own ranges.
 */

import { describe, expect, it } from 'vitest';
import {
  AUTHORITY_LINE_PRINCIPALS,
  authorityLineRanges,
  CONSOLE_FORCE_COMMAND,
  DEVICE_FORCE_COMMAND,
  formatPublicKeyLine,
  generateEd25519KeyPair,
  overlappingRanges,
  type PassKind,
  parseCertificate,
  parseRange,
  passSourceRanges,
  passWindows,
  presignPasses,
} from '../index.js';

const ORG = ['10.0.0.0/8'] as const;
const EXECUTOR = ['198.51.100.0/24'] as const;

async function presignOne(
  kind: PassKind,
  principal: string,
  consoleSourceRanges: readonly string[] = EXECUTOR
) {
  const authority = await generateEd25519KeyPair();
  const key = await generateEd25519KeyPair();
  const [pass] = await presignPasses({
    authorityPrivateKey: authority.privateKey,
    authorityPublicKey: authority.publicKey,
    sourceRanges: ORG,
    consoleSourceRanges,
    windows: passWindows(new Date(), 1),
    keys: [{ passKeyId: 'k', kind, principal, publicKey: formatPublicKeyLine(key.publicKey) }],
  });
  return parseCertificate(pass?.certificate ?? '', authority.publicKey);
}

describe('pass classes', () => {
  it('a console pass names the console principal, forces the renet entry, grants nothing and carries only the executor ranges', async () => {
    const c = await presignOne('console', 'console:u-1');
    expect(c.principals).toEqual(['console:u-1', 'rediacc-console']);
    expect(c.forceCommand).toBe(CONSOLE_FORCE_COMMAND);
    expect(c.extensions).toEqual([]);
    expect(c.sourceAddress).toEqual(EXECUTOR);
  });

  it('a member pass carries only the organization ranges, never the executor ones', async () => {
    const m = await presignOne('member', 'member:u-1');
    expect(m.sourceAddress).toEqual(ORG);
    expect(m.sourceAddress).not.toContain(EXECUTOR[0]);
  });

  it('a device certificate grants no login: an unlisted principal, a forced false, no extension, no range', async () => {
    const d = await presignOne('device', 'device:u-1');
    expect(d.principals).toEqual(['device:u-1', 'rediacc-device']);
    expect(AUTHORITY_LINE_PRINCIPALS).not.toContain('rediacc-device');
    expect(d.forceCommand).toBe(DEVICE_FORCE_COMMAND);
    expect(d.extensions).toEqual([]);
    expect(d.sourceAddress).toEqual([]);
  });

  it('a device certificate carries no range even when the pass server lists one for its key', async () => {
    const authority = await generateEd25519KeyPair();
    const key = await generateEd25519KeyPair();
    const [pass] = await presignPasses({
      authorityPrivateKey: authority.privateKey,
      authorityPublicKey: authority.publicKey,
      sourceRanges: ORG,
      consoleSourceRanges: EXECUTOR,
      windows: passWindows(new Date(), 1),
      keys: [
        {
          passKeyId: 'k',
          kind: 'device',
          principal: 'device:u-1',
          publicKey: formatPublicKeyLine(key.publicKey),
          sourceRanges: ORG,
        },
      ],
    });
    const d = await parseCertificate(pass?.certificate ?? '', authority.publicKey);
    expect(d.sourceAddress).toEqual([]);
  });

  it('a console pass with no executor range is refused, never signed unrestricted', async () => {
    await expect(presignOne('console', 'console:u-1', [])).rejects.toThrow(
      /executor source ranges/
    );
  });

  it('the machine line lists the console class', () => {
    expect(AUTHORITY_LINE_PRINCIPALS).toEqual([
      'rediacc-member',
      'rediacc-job',
      'rediacc-agent',
      'rediacc-console',
    ]);
  });
});

describe('source ranges per class', () => {
  const ranges = { sourceRanges: ORG, consoleSourceRanges: EXECUTOR };

  it('each kind carries its class ranges', () => {
    expect(passSourceRanges('member', ranges)).toEqual(ORG);
    expect(passSourceRanges('job', ranges)).toEqual(ORG);
    expect(passSourceRanges('agent', ranges)).toEqual(ORG);
    expect(passSourceRanges('console', ranges)).toEqual(EXECUTOR);
    expect(passSourceRanges('device', ranges)).toEqual([]);
  });

  it('the line names every class range, or none while the organization has none', () => {
    expect(authorityLineRanges(ranges)).toEqual([...ORG, ...EXECUTOR]);
    expect(authorityLineRanges({ sourceRanges: ORG })).toEqual(ORG);
    expect(authorityLineRanges({ consoleSourceRanges: EXECUTOR })).toEqual([]);
  });

  it('finds overlapping ranges in either family and passes disjoint ones', () => {
    expect(overlappingRanges(['10.0.0.0/8'], ['10.1.2.3'])).toEqual(['10.0.0.0/8', '10.1.2.3']);
    expect(overlappingRanges(['10.0.0.0/8'], ['11.0.0.0/8'])).toBeNull();
    expect(overlappingRanges(['2001:db8::/32'], ['2001:db8:1::/48'])).toEqual([
      '2001:db8::/32',
      '2001:db8:1::/48',
    ]);
    expect(overlappingRanges(['2001:db8::/32'], ['2001:db9::/32'])).toBeNull();
    expect(overlappingRanges(['0.0.0.0/0'], ['::/0'])).toBeNull();
  });

  it('a range that does not parse is never reported disjoint', () => {
    expect(overlappingRanges(['10.0.0.0/8'], ['::ffff:10.1.2.3'])).not.toBeNull();
    expect(overlappingRanges(['10.0.0.0/33'], ['11.0.0.0/8'])).not.toBeNull();
  });

  it('parses a range into its first and last address', () => {
    expect(parseRange('192.168.1.7/24')).toEqual({
      v6: false,
      start: 0xc0a80100n,
      end: 0xc0a801ffn,
    });
    expect(parseRange('::1')).toEqual({ v6: true, start: 1n, end: 1n });
    expect(parseRange('300.0.0.0/8')).toBeNull();
    expect(parseRange('10.0.0.0/33')).toBeNull();
    expect(parseRange('1:2:3:4:5:6:7:8:9')).toBeNull();
  });
});
