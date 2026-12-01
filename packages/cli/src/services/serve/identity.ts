/**
 * The executor identity `rdc serve` signs session offers with, read from its environment.
 *
 * REDIACC_EXECUTOR_TARGET names the deployment (`eu`, `bench-eu`, ...; the proxy Worker sets it from
 * its REGION and ENVIRONMENT), REDIACC_EXECUTOR_IDENTITY_KEY carries the base64 PKCS8 Ed25519 key
 * for it (the proxy Worker's EXECUTOR_IDENTITY_KEY secret). A process with neither is the `dev`
 * target and signs with the public dev key, which only a local host's client accepts. A deployed
 * target with no key, or with a key that is not pinned for it, refuses every session open with a
 * coded error rather than sign offers every client would refuse.
 */
import {
  EXECUTOR_DEV_TARGET,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  type ExecutorIdentity,
  ExecutorIdentityError,
  loadExecutorIdentity,
} from '@rediacc/shared/config-crypto';

export const EXECUTOR_TARGET_ENV = 'REDIACC_EXECUTOR_TARGET';
export const EXECUTOR_IDENTITY_KEY_ENV = 'REDIACC_EXECUTOR_IDENTITY_KEY';

/** The bws entry a target's key comes from: `EXECUTOR_IDENTITY_KEY_BENCH_EU` for `bench-eu`. */
export function identityKeySecretName(target: string): string {
  return `EXECUTOR_IDENTITY_KEY_${target.toUpperCase().replaceAll('-', '_')}`;
}

/**
 * Resolve the identity once; the returned getter answers every open with the same identity or the
 * same refusal.
 */
export function serveExecutorIdentity(
  env: NodeJS.ProcessEnv = process.env
): () => Promise<ExecutorIdentity> {
  const target = env[EXECUTOR_TARGET_ENV]?.trim() || EXECUTOR_DEV_TARGET;
  const key = env[EXECUTOR_IDENTITY_KEY_ENV]?.trim();
  let resolved: Promise<ExecutorIdentity>;
  if (key) {
    resolved = loadExecutorIdentity(key, target);
  } else if (target === EXECUTOR_DEV_TARGET) {
    resolved = loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, EXECUTOR_DEV_TARGET);
  } else {
    resolved = Promise.reject(
      new ExecutorIdentityError(
        `This executor runs as target "${target}" but holds no identity key, so it cannot sign a session a client would trust. ` +
          `Set ${EXECUTOR_IDENTITY_KEY_ENV} (the proxy Worker's EXECUTOR_IDENTITY_KEY secret, supplied at deploy from bws ${identityKeySecretName(target)}).`,
        'EXECUTOR_IDENTITY_MISSING'
      )
    );
  }
  // Each open awaits the same promise; the rejection is observed there, not as an unhandled one at startup.
  resolved.catch(() => undefined);
  return () => resolved;
}
