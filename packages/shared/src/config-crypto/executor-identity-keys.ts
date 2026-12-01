/**
 * The pinned executor identity keys: the Ed25519 public keys an executor signs its session offers
 * with, shipped in the web bundle and the CLI so neither takes an executor's key from the network.
 *
 * Each key signs for the targets it lists and no other: a target is the deployment an executor runs
 * in (`eu`, `us`, `asia`, `bench-eu`, `bench-us`, `bench-asia`, or `dev`), resolved on the
 * verifying side from the host it talks to (executor-identity.ts `executorTargetForHost`). The
 * private halves are Worker secrets per target (EXECUTOR_IDENTITY_KEY on the proxy Worker, supplied
 * at deploy from the bws names `EXECUTOR_IDENTITY_KEY_<TARGET>`), handed to the executor as
 * REDIACC_EXECUTOR_IDENTITY_KEY.
 *
 * Rotation, per target:
 * 1. Generate a new pair and add its public key here as `<target>-<n+1>` beside the old one; ship
 *    the web bundle and the CLI.
 * 2. Replace the bws value and redeploy that target's proxy: its executors sign with the new key.
 * 3. Once no client older than step 1 is served, remove the old entry.
 */

export interface ExecutorIdentityKey {
  /** Key identifier, carried in a signed offer's `keyId`. */
  keyId: string;
  /** The targets this key may sign for. */
  targets: readonly string[];
  /** Base64 SPKI Ed25519 public key. */
  publicKeySpki: string;
}

/** The development target: an executor on a local host (`localhost`, `*.localhost`, a loopback address). */
export const EXECUTOR_DEV_TARGET = 'dev';

/** Every pinned executor identity key. A key named by an offer and absent here is refused. */
export const EXECUTOR_IDENTITY_KEYS: readonly ExecutorIdentityKey[] = [
  {
    keyId: 'eu-1',
    targets: ['eu'],
    publicKeySpki: 'MCowBQYDK2VwAyEAVIpFrxYrK19YWwVZLiEGqme1cZX4SOBX3mLrxxjwMo0=',
  },
  {
    keyId: 'us-1',
    targets: ['us'],
    publicKeySpki: 'MCowBQYDK2VwAyEAE++5K8F6PxRNz4ekHsbxfGvbYCYYf1B2b0Th+zVnkRI=',
  },
  {
    keyId: 'asia-1',
    targets: ['asia'],
    publicKeySpki: 'MCowBQYDK2VwAyEAeX9s666G5phc8fOWcHiYjEhhddYWSPGN8gKLXWybTsg=',
  },
  {
    keyId: 'bench-eu-1',
    targets: ['bench-eu'],
    publicKeySpki: 'MCowBQYDK2VwAyEAB7Hj1hVQ4xCyjAY8ltdRqLZ+FbUXny4JN0+GSDuidoI=',
  },
  {
    keyId: 'bench-us-1',
    targets: ['bench-us'],
    publicKeySpki: 'MCowBQYDK2VwAyEAwqV+60Uq5b3w6GpUuMFuUL0GSS7PUPg09vsQY9OecK4=',
  },
  {
    keyId: 'bench-asia-1',
    targets: ['bench-asia'],
    publicKeySpki: 'MCowBQYDK2VwAyEAnsaV4BVOWl7YvRoXck9X0ZiaVR/8fDQoQG/RMwlKgu0=',
  },
  {
    keyId: 'dev-1',
    targets: [EXECUTOR_DEV_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAvl2bFdXQFh7CHzRQ7eMhVQ1TWxmLV99e0OMn7QFeyNk=',
  },
];

/**
 * The private half of `dev-1`, base64 PKCS8, PUBLIC BY DESIGN. It signs only for the `dev` target,
 * which a verifier expects only from a local host, so knowing it opens nothing on a deployed target.
 * A local `rdc serve` and the account Worker's TEST_MODE mock sign with it; no deployed executor does.
 */
export const EXECUTOR_IDENTITY_DEV_PRIVATE_KEY =
  'MC4CAQAwBQYDK2VwBCIEIE70nImIvwS1tH5ZPALyx8dHasCHplx+Q/EAfC2XykjB';
