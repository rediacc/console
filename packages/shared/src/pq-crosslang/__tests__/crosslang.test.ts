/**
 * The committed cross-language fixtures (generate.ts) verify in JS as they must in Go, each only
 * under its own purpose; `PQ_CROSSLANG_WRITE=1` rewrites `fixtures.json`. The reverse direction:
 * `go-signed.json`, written by renet's pqsig crosslang test, verifies here under the JS verifier.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fromBase64 } from '../../config-crypto/aes.js';
import {
  importMldsaPublicKey,
  MLDSA_CONTEXTS,
  type MldsaPurpose,
  mldsaKeyId,
  mldsaVerify,
} from '../../config-crypto/mldsa65.js';
import { buildPqCrosslangFixtures, type PqCrosslangFile } from '../generate.js';

const FIXTURES = fileURLToPath(new URL('../fixtures.json', import.meta.url));
const GO_SIGNED = fileURLToPath(new URL('../go-signed.json', import.meta.url));

function keyIdNamed(fixture: PqCrosslangFile['fixtures'][number]): string | undefined {
  let text = new TextDecoder().decode(fromBase64(fixture.message));
  if (fixture.shape === 'prefixed-json') text = text.slice(text.indexOf('\n') + 1);
  const value = JSON.parse(text) as Record<string, unknown>;
  const id = fixture.shape === 'spool-header' ? value.key_id : value.keyId;
  return typeof id === 'string' ? id : undefined;
}

async function checkFile(file: PqCrosslangFile): Promise<void> {
  const key = await importMldsaPublicKey(file.publicKey);
  expect(key.keyId).toBe(file.keyId);
  expect(await mldsaKeyId(fromBase64(file.publicKey))).toBe(file.keyId);
  expect(file.fixtures.map((f) => f.purpose).sort((a, b) => a.localeCompare(b))).toEqual(
    Object.keys(MLDSA_CONTEXTS).sort((a, b) => a.localeCompare(b))
  );
  for (const fixture of file.fixtures) {
    expect(fixture.context).toBe(MLDSA_CONTEXTS[fixture.purpose]);
    expect(keyIdNamed(fixture)).toBe(file.keyId);
    const message = fromBase64(fixture.message);
    const signature = fromBase64(fixture.signature);
    for (const purpose of Object.keys(MLDSA_CONTEXTS) as MldsaPurpose[]) {
      expect(await mldsaVerify(purpose, key, message, signature)).toBe(purpose === fixture.purpose);
    }
  }
}

describe('post-quantum cross-language fixtures', () => {
  it('writes fixtures.json when PQ_CROSSLANG_WRITE=1', async () => {
    if (process.env.PQ_CROSSLANG_WRITE !== '1') return;
    writeFileSync(FIXTURES, `${JSON.stringify(await buildPqCrosslangFixtures(), null, 2)}\n`);
  });

  it('the committed JS fixtures verify, each under its own purpose only', async () => {
    await checkFile(JSON.parse(readFileSync(FIXTURES, 'utf8')) as PqCrosslangFile);
  });

  it('a fresh build matches the committed key and messages', async () => {
    const committed = JSON.parse(readFileSync(FIXTURES, 'utf8')) as PqCrosslangFile;
    const fresh = await buildPqCrosslangFixtures();
    expect(fresh.publicKey).toBe(committed.publicKey);
    expect(fresh.fixtures.map((f) => f.message)).toEqual(committed.fixtures.map((f) => f.message));
  });

  it('the Go-signed fixtures verify under the JS verifier', async () => {
    expect(existsSync(GO_SIGNED)).toBe(true);
    await checkFile(JSON.parse(readFileSync(GO_SIGNED, 'utf8')) as PqCrosslangFile);
  });
});
