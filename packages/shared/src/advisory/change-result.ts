/**
 * The wire shape of one machine-made change result (an apply, a rehearsal, a rollback), as renet's
 * `changeresult.Result` writes it (private/renet/pkg/changeresult/result.go) and the account ingests it
 * (PLAN-fu-foundation FD16).
 *
 * A result holds codes, hashes, GUIDs and numbers, never a sentence and never a clear name. Every object is
 * strict, a step's detail included, and every string field has exactly one of those shapes, so a field the
 * producer did not name, a clear name, or prose in a named field fails validation instead of reaching the audit
 * log. Keys are the Go JSON names.
 */

import { z } from 'zod';

/** The schema version a reader accepts; the Go side's `changeresult.Version`. */
export const CHANGE_RESULT_VERSION = 1;

const CODE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const HEX = /^[0-9a-f]{8,128}$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NUMBER = /^[0-9]{1,20}$/;

const code = z.string().regex(CODE);
const hex = z.string().regex(HEX);
/** `changeresult.NameHash`: the first 32 hex characters of a SHA-256. */
const nameHash = z.string().regex(/^[0-9a-f]{32}$/);
/** A full SHA-256 digest. */
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const count = z.string().regex(NUMBER);

/**
 * A step's detail, closed: exactly the keys renet's producers emit (`changeresult.DetailShapes` in
 * private/renet/pkg/changeresult/result.go, which carries the same list), each with its one value shape. An
 * unknown key is refused, so a clear name has no key to travel under; no key takes a free code, so a clear name
 * (`mail` is code-shaped) has no value shape to pass as. A named thing inside the repository (a compose service,
 * a cluster workload) travels as its `changeresult.NameHash`, never in the clear.
 */
const detailSchema = z.strictObject({
  /** Bytes a step copied or reserved. */
  bytes: count.optional(),
  /** Hex SHA-256 of the recipe a step applied. */
  recipe_sha256: sha256.optional(),
  /** Hash of the compose service a step concerns (`changeresult.NameHash`). */
  service_sha256: nameHash.optional(),
  /** Workloads a cluster step forked. */
  workloads: count.optional(),
  /** CronJobs a cluster step suspended. */
  suspended: count.optional(),
  /** Hash of the cluster workload a step concerns (`changeresult.NameHash`). */
  workload_sha256: nameHash.optional(),
});

const changeStepSchema = z.strictObject({
  code,
  outcome: code,
  commit: hex.optional(),
  detail: detailSchema.optional(),
});

export const changeResultSchema = z.strictObject({
  version: z.literal(CHANGE_RESULT_VERSION),
  kind: code,
  runtime: code,
  repo_guid: z.string().regex(GUID),
  /** Hex hash of the machine identity. */
  machine_id: hex,
  /** Hex SHA-256 of the recipe. */
  recipe_hash: hex.optional(),
  /** Unix seconds. */
  started_at: z.number().int().min(0),
  ended_at: z.number().int().min(0),
  outcome: code,
  /** Why a non-ok outcome, as a code. */
  reason: code.optional(),
  steps: z.array(changeStepSchema).max(200),
});
