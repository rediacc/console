/**
 * The wire shape of one machine-made change result (an apply, a rehearsal, a rollback), as renet's
 * `changeresult.Result` writes it (private/renet/pkg/changeresult/result.go) and the account ingests it
 * (PLAN-fu-foundation FD16).
 *
 * A result holds codes, hashes, GUIDs and numbers, never a sentence and never a clear repository name. The
 * object is strict and every string field has one of those shapes, so a field the producer did not name, or
 * prose in a named one, fails validation instead of reaching the audit log. Keys are the Go JSON names.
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
/** A detail value is a code, a hex hash or a plain number: the three shapes that can never be a sentence. */
const detailValue = z.string().refine((v) => CODE.test(v) || HEX.test(v) || NUMBER.test(v));

/**
 * Detail keys that name a thing in the clear. A clear repository name is code-shaped (`mail`), so the value shape
 * cannot catch it; the key that would carry it is refused instead.
 */
const CLEAR_NAME_KEY =
  /^(repo|repository|repo[_-]?name|repository[_-]?name|name|path|image|host|hostname)$/;
const detailKey = code.refine((k) => !CLEAR_NAME_KEY.test(k));

const changeStepSchema = z.strictObject({
  code,
  outcome: code,
  commit: hex.optional(),
  detail: z.record(detailKey, detailValue).optional(),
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
