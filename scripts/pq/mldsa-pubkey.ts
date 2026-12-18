/**
 * Prints the ML-DSA-65 public key of a seed: the base64 32-byte seed on stdin, the base64 raw
 * 1952-byte public key on stdout, nothing else. The PR-preview certifier driver
 * (rediacc_ci.deploy.preview_certify) sends this key as `delegatedMldsaPublicKey`, so the
 * DELEGATED_MLDSA65_SEED preview_signer generates never leaves the preview account
 * (agent/plans/PLAN-post-quantum.md S6). Needs Node 26 WebCrypto ML-DSA.
 *
 * Usage: printf '%s' "$SEED" | npx tsx scripts/pq/mldsa-pubkey.ts
 * Exit 0 with the key, 2 on an empty or invalid seed (the message never echoes the input).
 */
import { importMldsaSeed } from '../../packages/shared/src/config-crypto/mldsa65.js';

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8').trim();
}

export async function mldsaPublicKeyOf(seedBase64: string): Promise<string> {
  return (await importMldsaSeed(seedBase64)).publicKeyBase64;
}

async function main(): Promise<number> {
  const seed = await readStdin();
  if (!seed) {
    process.stderr.write('mldsa-pubkey: no seed on stdin\n');
    return 2;
  }
  try {
    process.stdout.write(`${await mldsaPublicKeyOf(seed)}\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`mldsa-pubkey: ${(err as Error).message}\n`);
    return 2;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
