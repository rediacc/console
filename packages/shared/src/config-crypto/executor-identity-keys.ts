/**
 * The pinned executor identity keys: the Ed25519 public keys an executor signs its session offers
 * with, shipped in the web bundle and the CLI so neither takes an executor's key from the network.
 *
 * Each key signs for the targets it lists and no other: a target is the deployment an executor runs
 * in (`eu`, `us`, `asia`, `bench-eu`, `bench-us`, `bench-asia`, `dev`, or `company`), resolved on the
 * verifying side from the host it talks to (executor-identity.ts `executorTargetForHost`). The
 * private halves are Worker secrets per target (EXECUTOR_IDENTITY_KEY on the proxy Worker, supplied
 * at deploy from the bws names `EXECUTOR_IDENTITY_KEY_<TARGET>`), handed to the executor as
 * REDIACC_EXECUTOR_IDENTITY_KEY. A `company` executor holds its company's own key, which no client
 * pins: its offers carry a certificate from a pinned regional root (`EXECUTOR_CERT_ROOTS` below).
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

/**
 * The target class of an Enterprise company's executor: any host that is not a region, bench or
 * local host. No company key is pinned; a company executor's offer carries a certificate from its
 * region's root (executor-cert.ts), and `keyId` is EXECUTOR_COMPANY_KEY_ID.
 */
export const EXECUTOR_COMPANY_TARGET = 'company';

/** The `keyId` of every company executor offer: the key itself travels in the certificate. */
export const EXECUTOR_COMPANY_KEY_ID = 'company';

/**
 * A regional executor-certificate root: the Ed25519 key a region's signer certifies company
 * executor keys with (docs/DESIGN-EXECUTOR-SIGNER.md). The private half is the signer secret
 * EXECUTOR_CERT_ROOT, supplied at deploy from the bws name `EXECUTOR_CERT_ROOT_<REGION>`
 * (`EXECUTOR_CERT_ROOT_BENCH_EU` for `bench-eu`).
 *
 * Rotation of a root, per region: add the new public key here as `root-<region>-<n+1>` beside the
 * old one and ship the web bundle and the CLI; replace the bws value and redeploy the region's
 * signer, whose certificates then name the new root; once every certificate under the old root has
 * expired (30 days) and no client older than the first step is served, remove the old entry.
 */
export interface ExecutorCertRoot {
  /** Key identifier, carried in a certificate's `rootKeyId`. */
  keyId: string;
  /** The region the root certifies for (`eu`, `bench-eu`, ...); a certificate naming another is refused. */
  region: string;
  /** The target classes this root vouches for: only `company`. */
  targets: readonly string[];
  /** Base64 SPKI Ed25519 public key, or the base64 raw 1952-byte ML-DSA-65 public key. */
  publicKeySpki: string;
}

/** Every pinned executor-certificate root. A certificate naming a root absent here is refused. */
export const EXECUTOR_CERT_ROOTS: readonly ExecutorCertRoot[] = [
  {
    keyId: 'root-eu-1',
    region: 'eu',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAAlzCViMicbNTXzLpKLsUyTAiqZV7av0ZQPecvvZH5mA=',
  },
  {
    keyId: 'root-us-1',
    region: 'us',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAZERdSeF2VT8UYactw+kXIxKAZSNtF0ggcj6H0dd2yWA=',
  },
  {
    keyId: 'root-asia-1',
    region: 'asia',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEA69Qpdi0sNtxuSWsFl4Y7VQmlIFAxVnqb8Q1xbAwDmR0=',
  },
  {
    keyId: 'root-bench-eu-1',
    region: 'bench-eu',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAhDQnhEKCNUh306E1ZcxFsBiajsGUpOTRxcDy0CiWevc=',
  },
  {
    keyId: 'root-bench-us-1',
    region: 'bench-us',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAEBOlRqH0aRptc2j2azSSnTaAo2PC3Vkq9boGsiYiZ1k=',
  },
  {
    keyId: 'root-bench-asia-1',
    region: 'bench-asia',
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: 'MCowBQYDK2VwAyEAq08u+GRjWbdqHZSnlCU1kWHsgpWdB/kOnxZMoj6gNE8=',
  },
];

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

/**
 * Company executor keys withdrawn before their certificates expire (docs/DESIGN-EXECUTOR-SIGNER.md):
 * the base64 SPKI of each. A certificate for a key listed here is refused whatever root signed it.
 * An entry is added when one company's key is known stolen, ships with the web bundle and the CLI,
 * and is removed once every certificate for that key has expired (30 days after the last issue).
 */
export const EXECUTOR_REVOKED_COMPANY_KEYS: readonly string[] = [];
