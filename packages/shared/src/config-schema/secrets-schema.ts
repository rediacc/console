/**
 * The per-repo secrets map: entry and key schemas, the size caps and the aggregate cap
 * (split out of schemas.ts, which stays under the max-lines budget).
 */

import { z } from 'zod';
import { utf8ByteLength } from './primitives.js';

// Per-repo secrets. Two delivery modes:
//   env  → injected as REDIACC_SECRET_<KEY> in the renet shell (compose `${VAR}`).
// file → tmpfs file at /var/run/rediacc/net-<networkId>/secrets/<KEY> on the target machine, referenced by Docker compose `secrets:` block. Fork isolation: a fork never receives the parent's value; its map holds only the keys whose per-key fork policy opts in (`placeholder` or `test-value`, see forkSecrets), and is empty by default.
const SECRET_KEY_REGEX = /^[A-Z][A-Z0-9_]*$/;

// Size caps (gate C11, merged with spec 05). The config file is atomically rewritten and remote-pushed WHOLE on every mutation, and each mode materializes as one k8s Secret object per repo namespace (~1 MiB apiserver cap), so anything larger is a file the data plane should carry.
export const SECRET_ENV_VALUE_MAX_BYTES = 32 * 1024; // 32 KiB per env value
export const SECRET_FILE_VALUE_MAX_BYTES = 256 * 1024; // 256 KiB per file value
export const SECRET_AGGREGATE_MAX_BYTES = 512 * 1024; // 512 KiB per repo per mode

/** What a fork gets for one key (PLAN-fu-secrets FK4, ruling F8'): nothing, a marker value, or the key's own test value. */
export const SECRET_FORK_POLICIES = ['none', 'placeholder', 'test-value'] as const;
export type SecretForkPolicy = (typeof SECRET_FORK_POLICIES)[number];

/** The value a `placeholder` key carries in a fork: the prefix and the key name, never derived from the parent value. */
export const FORK_PLACEHOLDER_PREFIX = 'rediacc-fork-placeholder:';

export const SecretEntrySchema = z
  .object({
    mode: z.enum(['env', 'file']),
    value: z.string().min(1, 'Secret value cannot be empty'),
    fork: z.enum(SECRET_FORK_POLICIES).optional(),
    testValue: z.string().min(1, 'Test value cannot be empty').optional(),
  })
  .superRefine((entry, ctx) => {
    if (entry.fork === 'test-value' && entry.testValue === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['testValue'],
        message: 'A test-value fork policy needs a test value.',
      });
    }
    if (entry.testValue !== undefined && entry.fork !== 'test-value') {
      ctx.addIssue({
        code: 'custom',
        path: ['testValue'],
        message: 'A test value is only kept under the test-value fork policy.',
      });
    }
    const bytes = utf8ByteLength(entry.value);
    const cap = entry.mode === 'env' ? SECRET_ENV_VALUE_MAX_BYTES : SECRET_FILE_VALUE_MAX_BYTES;
    if (entry.testValue !== undefined && utf8ByteLength(entry.testValue) > cap) {
      ctx.addIssue({
        code: 'custom',
        path: ['testValue'],
        message: `Test value exceeds the ${entry.mode}-mode cap of ${cap} bytes.`,
      });
    }
    if (bytes > cap) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: `Secret value is ${bytes} bytes; the ${entry.mode}-mode cap is ${cap} bytes. Carry larger payloads on the data plane, not in config.`,
      });
    }
  });

export const SecretKeySchema = z
  .string()
  .min(1)
  .max(64, 'Secret key must be 64 characters or fewer')
  .regex(SECRET_KEY_REGEX, 'Secret key must be UPPER_SNAKE_CASE (uppercase letter then [A-Z0-9_])');

export const SecretsRecordSchema = z
  .record(SecretKeySchema, SecretEntrySchema)
  .superRefine((rec, ctx) => {
    let envTotal = 0;
    let fileTotal = 0;
    for (const entry of Object.values(rec)) {
      const bytes = utf8ByteLength(entry.value);
      if (entry.mode === 'env') envTotal += bytes;
      else fileTotal += bytes;
    }
    if (envTotal > SECRET_AGGREGATE_MAX_BYTES) {
      ctx.addIssue({
        code: 'custom',
        message: `env-mode secrets total ${envTotal} bytes; the per-repo aggregate cap is ${SECRET_AGGREGATE_MAX_BYTES} bytes.`,
      });
    }
    if (fileTotal > SECRET_AGGREGATE_MAX_BYTES) {
      ctx.addIssue({
        code: 'custom',
        message: `file-mode secrets total ${fileTotal} bytes; the per-repo aggregate cap is ${SECRET_AGGREGATE_MAX_BYTES} bytes.`,
      });
    }
  });

/** The policy of one entry; an entry with none recorded is `none`. */
export function secretForkPolicy(entry: { fork?: SecretForkPolicy }): SecretForkPolicy {
  return entry.fork ?? 'none';
}

type ForkSecretEntry = {
  mode: 'env' | 'file';
  value: string;
  fork?: SecretForkPolicy;
  testValue?: string;
};

/**
 * The secrets map a new fork registers with: `placeholder` keys get a marker value, `test-value` keys their test
 * value, every other key is left out. The parent's value never reaches the result. `undefined` when no key opts in.
 */
export function forkSecrets(
  parent: Readonly<Record<string, ForkSecretEntry>> | undefined
): Record<string, { mode: 'env' | 'file'; value: string }> | undefined {
  const out: Record<string, { mode: 'env' | 'file'; value: string }> = {};
  for (const [key, entry] of Object.entries(parent ?? {})) {
    const policy = secretForkPolicy(entry);
    if (policy === 'placeholder') {
      out[key] = {
        mode: entry.mode,
        value: `${FORK_PLACEHOLDER_PREFIX}${key}`,
      };
    } else if (policy === 'test-value' && entry.testValue !== undefined) {
      out[key] = { mode: entry.mode, value: entry.testValue };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
