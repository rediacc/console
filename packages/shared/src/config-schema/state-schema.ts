/**
 * The v3 `state` bucket — the STATUS half of the config (R2-F2).
 *
 * Everything mutable-at-runtime that must not bump the version counter or push
 * to a remote store lives here: datastore attach status, per-machine and
 * per-cluster observations, per-repo runtime (networkId, registryPort,
 * pushState, branching refs), the networkId forward counter, and the ACME cert
 * cache. Kept in its own module so schema/schemas.ts stays under its line
 * budget and the spec/status split reads at a glance.
 */

import { z } from 'zod';

const resourceName = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);

const tagName = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);

// `name` for a datastore, `name:tag` for a datastore fork (flat entries, matching the machine-side registry key `<parent>:<tag>`).
const datastoreRef = z
  .string()
  .min(1)
  .max(127)
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(:[a-z0-9]([a-z0-9-]*[a-z0-9])?)?$/);

const absolutePath = z.string().refine((v) => v.startsWith('/'), 'Must be an absolute path');

const AcmeCertCacheSchema = z.object({
  baseDomain: z.string(),
  updatedAt: z.string(),
  sourceMachine: z.string(),
  certCount: z.number().int(),
  certs: z.record(z.string(), z.string()),
  data: z.union([z.string(), z.array(z.string())]),
  rawSize: z.number().int(),
});

const ReflogEntrySchema = z.object({
  ref: z.string(),
  from: z.string().optional(),
  to: z.string(),
  at: z.string(),
  message: z.string().optional(),
});

const PushStateSchema = z.record(
  z.string(),
  z.object({
    verifiedBase: z.string().optional(),
    lastPushAt: z.string(),
    method: z.enum(['rsync', 'delta']),
  })
);

/**
 * A managed read-replica set (spec 05 §1 / R2-F17): replicate is CRUD-from-birth
 * managed state, NOT a fire-and-forget flag pile. `repo replicate status/remove`
 * read/act on this; `repo status` surfaces it.
 */
const ReplicaSetSchema = z.object({
  repo: z.string(),
  /**
   * `placing`: recorded before the first job and until the set is published, so a
   * set that stopped part-way resumes on a rerun and can be removed. Absent on a
   * set recorded before this field existed, which reads as `ready`.
   */
  phase: z.enum(['placing', 'ready']).optional(),
  /** The snapshot a refresh is rolling the replicas to, so a rerun resumes on it. */
  refreshing: z.string().optional(),
  /**
   * The repo's GUID — its STORAGE identity (#93 ruling: storage speaks GUID,
   * k8s objects speak name). `repo create` stores the repo folder and its
   * volume images under `<ds>/repos/<guid>`, so every renet storage verb
   * (datastore_volumes_open/close) and every generated PV path must use this;
   * `repo` above stays the k8s-facing name (namespace, Services, set name).
   */
  repoGuid: z.string().optional(),
  /**
   * The value of the label that every object of the set carries, and that its teardown goes by. It begins with the GUID, because a volume
   * lies in no namespace and the name of an app is not the only one of its kind in a cluster. Absent on a set of an earlier rdc: its label
   * is its name, and its objects lie in the namespace that has the name of the app.
   */
  label: z.string().optional(),
  datastore: z.string(),
  cluster: z.string(),
  /** Number of replicas + the fork datastore/mount + node per replica. */
  replicas: z.array(
    z.object({
      index: z.number().int(),
      /** The `<datastore>:<tag>` fork record key. */
      fork: z.string(),
      /** Machine the replica fork is attached to. */
      node: z.string(),
    })
  ),
  headless: z.boolean().optional(),
  /** Auto-refresh interval (e.g. "1h"); a reconciler re-clones one at a time. */
  refresh: z.string().optional(),
  /** The datastore snapshot the current forks clone from (refresh cycles it). */
  snapshot: z.string().optional(),
  createdAt: z.string(),
  refreshedAt: z.string().optional(),
});

/**
 * A managed canary set (spec 05 §2, release-ladder rung 2): a second Deployment
 * + Service on SHARED live data, traffic split by the Rediacc-proxy weight
 * annotation. Recorded from birth (R2-F17) so weight/status/remove operate on
 * known sets. `weight` mirrors the live annotation (0 = dark, 100 = the
 * blue/green flip); `undoSnapshot` is the latest rung-0 group snapshot taken
 * before a release-class mutation of this set.
 */
const CanarySetSchema = z.object({
  repo: z.string(),
  /** The repo's GUID, which is the namespace of the canary. Absent on one of an earlier rdc: it lies in the namespace that has the name of the app. */
  repoGuid: z.string().optional(),
  cluster: z.string(),
  /** The stable Service the canary splits traffic with. */
  service: z.string(),
  image: z.string(),
  port: z.number().int(),
  replicas: z.number().int(),
  weight: z.number().int().min(0).max(100),
  /** The latest rung-0 release-undo group snapshot name. */
  undoSnapshot: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});

export const StateSchema = z.object({
  datastores: z
    .record(
      datastoreRef,
      z.object({
        attachedTo: resourceName.optional(),
        // The machine that last held this datastore, recorded at detach. renet's registry row (the ceph pool/image record a relocation must ferry) survives only on that machine, so without this a DETACHED datastore cannot be attached anywhere else — the ferry has no source. Never cleared, only overwritten by the next detach.
        lastHolder: resourceName.optional(),
        writes: z.enum(['ceph', 'local']).optional(),
        mounted: z.boolean().optional(),
        mountPath: absolutePath.optional(),
        attachedAt: z.string().optional(),
        holders: z
          .object({
            loops: z.array(z.string()).optional(),
            dm: z.array(z.string()).optional(),
            volumes: z.array(z.string()).optional(),
          })
          .optional(),
      })
    )
    .optional(),

  machines: z
    .record(
      resourceName,
      z.object({
        lastSeenAt: z.string().optional(),
        renetVersion: z.string().optional(),
        /** The code the account server knows this machine by, as of its last license. */
        machineCode: z.string().optional(),
        /** Its codes before a reinstall. */
        earlierCodes: z.array(z.string()).optional(),
      })
    )
    .optional(),

  clusters: z
    .record(
      resourceName,
      z.object({
        memberIds: z.record(z.string(), z.array(z.number().int().min(1))).optional(),
        k3sVersion: z.string().optional(),
        nodes: z
          .record(
            resourceName,
            z.object({
              k3sVersion: z.string().optional(),
              lastSeenAt: z.string().optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),

  repos: z
    .record(
      resourceName,
      z.record(
        tagName,
        z.object({
          networkId: z.number().int().optional(),
          registryPort: z.number().int().min(21000).max(28999).optional(),
          // CDI device names granted to this repository (`rdc repo gpu grant`); a mirror of the machine's grant store, which stays the enforcement point.
          gpuDevices: z.array(z.string()).optional(),
          // The lifecycle grant of this repository (`rdc repo privilege grant`): root, and the paths its Rediaccfile's up() and down() may reach. A mirror of the machine's grant store, which stays the enforcement point.
          lifecycleRoot: z.boolean().optional(),
          lifecyclePaths: z.array(z.string()).optional(),
          pushState: PushStateSchema.optional(),
          // The machine that a move is taking it away from, and since when the config has the new place. It goes when the old machine has confirmed the move, so an app that has it can still need something there (services/repo/open-moves.ts).
          movedFrom: z.object({ machine: z.string(), at: z.string() }).optional(),
          headCommit: z.string().optional(),
          commitMessage: z.string().optional(),
          commitAuthor: z.string().optional(),
          commitParent: z.string().optional(),
          head: z.string().optional(),
          branches: z.record(z.string(), z.string()).optional(),
          reflog: z.array(ReflogEntrySchema).optional(),
        })
      )
    )
    .optional(),

  networkIds: z.object({ next: z.number().int().optional() }).optional(),
  certCache: z.record(z.string(), AcmeCertCacheSchema).optional(),

  /** The account server whose license contact the operator confirmed, asked at the first machine setup. */
  licenseContact: z.object({ server: z.string(), confirmedAt: z.string() }).optional(),

  /**
   * The Terms of Service acceptance the CLI gave for the anonymous Free License
   * (PLAN-terms-acceptance Design 5). Host-local like `networkIds`: written via
   * `updateState`, never pushed. Later FREE fetches send it again and the CLI asks
   * once more only when a newer material version is declared.
   */
  terms: z
    .object({
      version: z.string(),
      sha256: z.string(),
      acceptedAt: z.string(),
      method: z.enum(['cli-prompt', 'cli-flag-unattended']),
      /** The language the consent notice was shown in; absent in a record written before the field. A plain string, so a language this build does not know still reads. */
      language: z.string().optional(),
    })
    .optional(),

  /**
   * Host-local record of the last chunk-store backup activity per repo (keyed by
   * repo name). Written via `configFileStorage.updateState` so it never bumps the
   * version counter and is stripped from any push (R2-F2) — a scheduled run has no
   * CLI present and the server ledger is authoritative for billing; this is only
   * a local convenience surfaced by `rdc backup` reads. Same host-local doctrine
   * as `licenseRefresh`/`renetProvision`. All leaves are public runtime
   * observations, so none is committed.
   */
  backupRuns: z
    .record(
      z.string(),
      z.object({
        /** ISO timestamp of the last recorded run for this repo. */
        lastRunAt: z.string(),
        /** What produced this record. */
        // 'snapshot' is the chunk-store write path. 'backup' is the retired push-to-storage kind,
        // kept accepted so run histories written before the cutover still parse; nothing emits it. This enum and BackupRunKind
        // in packages/cli/src/services/backup/backup-runs-state.ts are the
        // same vocabulary declared twice; they must be changed together.
        kind: z.enum(['backup', 'snapshot', 'restore', 'verify']),
        /** Outcome verbatim (e.g. ok, failed, verified, mismatch, no-backup). */
        status: z.string(),
        /** Snapshot id involved, when the run addressed one. */
        snapshotId: z.string().optional(),
        /** Physical unique stored bytes as of the last read, when known. */
        storedBytes: z.number().int().optional(),
        /** Bytes added by the last backup run, when known. */
        addedBytes: z.number().int().optional(),
        /** Failure detail, when the run did not succeed. */
        error: z.string().optional(),
      })
    )
    .optional(),
  /**
   * Marks on cloud backups that still have to be taken back, by lineage GUID: `repo undelete` did not reach the account server.
   * Later commands send them (packages/cli/src/services/backup/open-mark-cancels.ts). `tried` is the last try without an answer.
   */
  openMarkCancels: z
    .record(z.string(), z.object({ since: z.string(), tried: z.string().optional() }))
    .optional(),
  /** Managed read-replica sets keyed by set name (spec 05 §1, R2-F17). */
  replicaSets: z.record(z.string(), ReplicaSetSchema).optional(),
  /** Managed canary sets keyed by set name (spec 05 §2, R2-F17). */
  canaries: z.record(z.string(), CanarySetSchema).optional(),
  reconciledAt: z.string().optional(),

  /**
   * Per-machine timestamp (epoch ms) of the last opportunistic repo-licence
   * refresh attempt, used only to rate-limit that attempt.
   *
   * Lives in the config's state bucket rather than a separate file on purpose:
   * a sidecar under the user's state dir made the CLI's behaviour depend on
   * machine-local litter that nothing else knew about, and it silently leaked
   * into tests — `local-executor.test.ts` passed on a developer box that had
   * run `rdc` recently and failed in CI, because the sidecar's presence
   * decided which code path ran.
   */
  licenseRefresh: z.record(z.string(), z.number()).optional(),

  /**
   * Per-machine (`host:port`) record of the last successful renet provision
   * and setup verification. Lets a fresh CLI process skip the cold path —
   * SHA-256 over the ~220MB dev binary plus the provision/verify SSH round
   * trips — when a recent process already proved this machine current.
   * Honored only when the recorded CLI version matches and the entry is
   * within TTL; any provision failure or explicit clearCache() drops it.
   * Written by older versions of rdc only: this one keeps it on the device (`renet/provision-state.ts`).
   */
  renetProvision: z
    .record(
      z.string(),
      z.object({
        /** CLI VERSION that performed the provision. */
        version: z.string(),
        /** Local renet binary hash that was verified remote. */
        hash: z.string(),
        /** Remote machine architecture (amd64/arm64). */
        arch: z.string(),
        /** Epoch ms of the last successful provision verification. */
        verifiedAt: z.number(),
        /** Epoch ms of the last successful machine-setup verification. */
        setupVerifiedAt: z.number().optional(),
        /**
         * Dev-mode source-binary fingerprint (stat, ~1ms). A rebuilt
         * bin/renet changes these and misses the cache, preserving the
         * "next rdc.sh run deploys your change" promise; dev VERSION is a
         * constant (0.0.0-dev), so version match alone cannot be trusted
         * there. Absent for SEA (embedded binary immutable per version).
         */
        srcMtimeMs: z.number().optional(),
        srcSize: z.number().optional(),
      })
    )
    .optional(),
});

type RdcState = z.infer<typeof StateSchema>;
type AcmeCertCache = z.infer<typeof AcmeCertCacheSchema>;
type ReplicaSet = z.infer<typeof ReplicaSetSchema>;
type CanarySet = z.infer<typeof CanarySetSchema>;
type ReflogEntry = z.infer<typeof ReflogEntrySchema>;

export type { AcmeCertCache, CanarySet, RdcState, ReflogEntry, ReplicaSet };
export type RepoRuntimeState = NonNullable<RdcState['repos']>[string][string];
