/**
 * The executor identity `rdc serve` signs session offers with, read from its environment.
 *
 * REDIACC_EXECUTOR_TARGET names the deployment (`eu`, `bench-eu`, ...; the proxy Worker sets it from
 * its REGION and ENVIRONMENT), REDIACC_EXECUTOR_IDENTITY_KEY carries the base64 PKCS8 Ed25519 key
 * for it (the proxy Worker's EXECUTOR_IDENTITY_KEY secret). A process with neither is the `dev`
 * target and signs with the public dev key, which only a local host's client accepts, but only a
 * daemon may fall back to it: a container executor is always deployed, so one booted without
 * REDIACC_EXECUTOR_TARGET refuses every open instead of signing as `dev`. A deployed
 * target with no key, or with a key that is not pinned for it, refuses every session open with a
 * coded error rather than sign offers every client would refuse. The `company` target (an Enterprise
 * company's `proxy-<c>`) holds its company's own key, which no client pins: each offer then carries
 * the regional certificate the account Worker hands over on the session open (sessions.ts).
 */
import {
  EXECUTOR_COMPANY_TARGET,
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

/** Where a target's key is supplied from, for the refusal a keyless executor answers. */
function keySource(target: string): string {
  return target === EXECUTOR_COMPANY_TARGET
    ? "the company's own key, drawn at onboarding and pushed as the proxy-<company> Worker secret EXECUTOR_IDENTITY_KEY (rediacc_ci.enterprise.secrets)"
    : `supplied at deploy from bws ${identityKeySecretName(target)}`;
}

/**
 * Resolve the identity once; the returned getter answers every open with the same identity or the
 * same refusal.
 */
export function serveExecutorIdentity(
  env: NodeJS.ProcessEnv = process.env,
  options: { container?: boolean } = {}
): () => Promise<ExecutorIdentity> {
  const named = env[EXECUTOR_TARGET_ENV]?.trim();
  const target = named || EXECUTOR_DEV_TARGET;
  const key = env[EXECUTOR_IDENTITY_KEY_ENV]?.trim();
  let resolved: Promise<ExecutorIdentity>;
  if (options.container && !named) {
    resolved = Promise.reject(
      new ExecutorIdentityError(
        `This container executor was booted without ${EXECUTOR_TARGET_ENV}, so it cannot tell which deployment it signs for and will not sign as the dev target. ` +
          `The proxy Worker sets ${EXECUTOR_TARGET_ENV} from its REGION and ENVIRONMENT; check its deploy.`,
        'EXECUTOR_IDENTITY_MISSING'
      )
    );
  } else if (key) {
    resolved = loadExecutorIdentity(key, target);
  } else if (target === EXECUTOR_DEV_TARGET) {
    resolved = loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, EXECUTOR_DEV_TARGET);
  } else {
    resolved = Promise.reject(
      new ExecutorIdentityError(
        `This executor runs as target "${target}" but holds no identity key, so it cannot sign a session a client would trust. ` +
          `Set ${EXECUTOR_IDENTITY_KEY_ENV} (the proxy Worker's EXECUTOR_IDENTITY_KEY secret, ${keySource(target)}).`,
        'EXECUTOR_IDENTITY_MISSING'
      )
    );
  }
  // Each open awaits the same promise; the rejection is observed there, not as an unhandled one at startup.
  resolved.catch(() => undefined);
  return () => resolved;
}
