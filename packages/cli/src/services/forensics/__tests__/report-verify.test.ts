/**
 * `rdc forensics verify --report` under both report key kinds (PLAN-post-quantum S6): an Ed25519
 * SPKI key and an ML-DSA-65 key, whose signature covers canonical bytes naming its `keyId` under
 * `rediacc/report/v1`. A changed signature fails at `signature` for either kind.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  generateMldsaSeed,
  importMldsaSeed,
  mldsaSign,
} from '@rediacc/shared/config-crypto/mldsa65';
import { type CanonicalValue, canonicalBytes } from '@rediacc/shared/incident';
import { describe, expect, it } from 'vitest';
import type { ForensicsClient, ReportKey, ReportRecord } from '../client.js';
import { verifyReportFile } from '../report.js';

const b64 = (bytes: Uint8Array | ArrayBuffer) =>
  Buffer.from(new Uint8Array(bytes)).toString('base64');

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Buffer.from(digest).toString('hex');
}

async function check(report: Record<string, unknown>, key: ReportKey, signature: string) {
  const bytes = canonicalBytes(report as CanonicalValue);
  const record = {
    id: 'rep-1',
    stage: 'early-warning',
    sha256: await sha256Hex(bytes),
    signature,
    keyId: key.keyId,
  } as unknown as ReportRecord;
  const client = {
    reportRecord: () => Promise.resolve(record),
    reportKey: () => Promise.resolve(key),
  } as unknown as ForensicsClient;
  const file = join(mkdtempSync(join(tmpdir(), 'report-verify-')), 'report.json');
  writeFileSync(file, JSON.stringify(report));
  return verifyReportFile(client, file, 'rep-1');
}

describe('verifyReportFile', () => {
  it('verifies an ML-DSA-65 report, and refuses a changed signature', async () => {
    const key = await importMldsaSeed(generateMldsaSeed());
    const report = { stage: 'early-warning', incident: 'inc-1', keyId: key.keyId };
    const signature = b64(await mldsaSign('report', key, canonicalBytes(report)));
    const reportKey = {
      algorithm: 'ML-DSA-65',
      publicKey: key.publicKeyBase64,
      keyId: key.keyId,
    } as const;
    expect(await check(report, reportKey, signature)).toMatchObject({ valid: true });
    const other = b64(await mldsaSign('advisory', key, canonicalBytes(report)));
    expect(await check(report, reportKey, other)).toMatchObject({
      valid: false,
      reason: 'signature',
    });
  });

  it('keeps verifying an Ed25519 report (control)', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const report = { stage: 'early-warning', incident: 'inc-1' };
    const signature = b64(
      await crypto.subtle.sign(
        'Ed25519',
        pair.privateKey,
        canonicalBytes(report) as Uint8Array<ArrayBuffer>
      )
    );
    const reportKey = {
      algorithm: 'Ed25519',
      publicKey: b64(await crypto.subtle.exportKey('spki', pair.publicKey)),
      keyId: 'k1',
    } as const;
    expect(await check(report, reportKey, signature)).toMatchObject({ valid: true });
  });
});
