import { z } from 'zod';

/**
 * The longest run id: a `/v1/command` request id (the regex below) and an AI chat tool call's
 * `<conversationId>:<toolCallId>` (serve/ai-chat-tools.ts `toolRequestId`) both reach 200
 * characters, and the run index, its readers and the feedback audit events take the same bound,
 * so no id the executor records is refused by the store that keeps it.
 */
export const MAX_RUN_ID_CHARS = 200;

/** The most steps one run index row keeps (agent/plans/PLAN-console-run-timings.md Design 1). */
export const MAX_RUN_STEPS = 64;
/** The longest step name a run index row keeps; a longer one is cut to this. */
export const MAX_RUN_STEP_NAME_CHARS = 80;

/**
 * Where a step of a run spends its time (operator report 2026-12-01: a run showed renet time only):
 * the account server, the routing service (the proxy Worker and an executor cold start), the
 * executor, the network between the executor and the machine (SSH), and the machine itself.
 */
export const RUN_PLACES = ['account', 'routing', 'executor', 'network', 'machine'] as const;

export type RunPlace = (typeof RUN_PLACES)[number];

/** The latest start offset a step keeps: a week, far beyond any run, so a bad clock is refused. */
export const MAX_RUN_STEP_OFFSET_MS = 7 * 24 * 60 * 60 * 1000;

/** The longest error code a failed step carries, on the wire and in the run index (PLAN-run-animations D3, D4). */
export const MAX_RUN_ERROR_CODE_CHARS = 64;
/** The most retries a run index step counts; a higher count is stored as this. */
export const MAX_RUN_STEP_RETRIES = 16;
/** The most `run_data` keys a run index row keeps; later keys are dropped. */
export const MAX_RUN_DATA_KEYS = 16;
/** The longest `run_data` value a run index row keeps; a longer one is cut to this. */
export const MAX_RUN_DATA_VALUE_CHARS = 128;
/** The longest `run_data` value a `run_data` event carries. */
export const MAX_RUN_DATA_EVENT_VALUE_CHARS = 2048;
/** The longest `run_data` key, on the wire and in the run index. */
export const MAX_RUN_DATA_KEY_CHARS = 64;
/** The most items a `left_behind` report names, on the wire and in the run index. */
export const MAX_LEFT_BEHIND_ITEMS = 16;
/** The bounds of one `left_behind` item's fields and of the cleanup command. */
export const MAX_LEFT_BEHIND_MACHINE_CHARS = 128;
export const MAX_LEFT_BEHIND_OBJECT_CHARS = 256;
export const MAX_LEFT_BEHIND_STATE_CHARS = 32;
export const MAX_LEFT_BEHIND_CLEANUP_CHARS = 512;

/** A string cut to `max` characters before it is checked, so an over-long one is stored cut, never refused. */
function cutString(max: number) {
  return z.preprocess((v) => (typeof v === 'string' ? v.slice(0, max) : v), z.string().max(max));
}

/**
 * One timed step of a run as the run index stores it: renet's step name and duration, and a flag
 * for a step that carried a detail. The detail text itself never leaves the executor, since it can
 * name paths; nor does any output. A step may also carry its start, as milliseconds from the run's
 * origin (the account server's receipt of the request when the executor was told it, else the
 * run's start), and its place, so a reader draws every step on one time axis grouped by place.
 * Both are optional: a row recorded before they were kept has neither.
 *
 * A failed step may carry its error code, a step that was retried its retry count, and a transfer
 * step the bytes it moved (PLAN-run-animations D4). The code and the count are cut to their bounds,
 * never refused: a code past {@link MAX_RUN_ERROR_CODE_CHARS} is cut, a count past
 * {@link MAX_RUN_STEP_RETRIES} is stored as the bound. The byte total has no upper bound and must
 * already be a non-negative integer (`boundRunSteps` rounds it before the schema sees it).
 */
export const RunStepSchema = z.strictObject({
  name: z.string().min(1).max(MAX_RUN_STEP_NAME_CHARS),
  durationMs: z.number().int().nonnegative(),
  detail: z.literal(true).optional(),
  startedAtMs: z.number().int().nonnegative().max(MAX_RUN_STEP_OFFSET_MS).optional(),
  place: z.enum(RUN_PLACES).optional(),
  errorCode: cutString(MAX_RUN_ERROR_CODE_CHARS).optional(),
  retries: z
    .preprocess(
      (v) =>
        typeof v === 'number' && Number.isFinite(v)
          ? Math.min(MAX_RUN_STEP_RETRIES, Math.round(v))
          : v,
      z.number().int().nonnegative().max(MAX_RUN_STEP_RETRIES)
    )
    .optional(),
  bytesTotal: z.number().int().nonnegative().optional(),
});

type RunStep = z.infer<typeof RunStepSchema>;

export type { RunStep };

/**
 * A run's steps in the order their first report arrived, at most {@link MAX_RUN_STEPS}. Renet reports a
 * step when it finishes, so steps that overlap are stored in finish order; a reader that wants start
 * order sorts by `startedAtMs`.
 */
export const RunStepsSchema = z.array(RunStepSchema).max(MAX_RUN_STEPS);

/** A `run_data` key: a name, never a path or free text. */
export const RunDataKeySchema = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_.-]*$/)
  .max(MAX_RUN_DATA_KEY_CHARS);

/**
 * The real values a run reported (`run_data` events), as the run index row keeps them
 * (PLAN-run-animations D4): at most {@link MAX_RUN_DATA_KEYS} keys in report order, each value as text
 * cut to {@link MAX_RUN_DATA_VALUE_CHARS}. Over-cap input is cut, never refused: later keys are
 * dropped, a number or boolean is stored as its text, and an entry whose key is not a name or
 * whose value is neither text, number nor boolean is dropped. The keys reaching it were already
 * filtered by the overlay allowlist and masked (`allowRunData` in wire.ts).
 */
export const RunDataSchema = z.preprocess(
  (v) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(v)) {
      if (Object.keys(out).length >= MAX_RUN_DATA_KEYS) break;
      if (!RunDataKeySchema.safeParse(key).success) continue;
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        out[key] = String(value).slice(0, MAX_RUN_DATA_VALUE_CHARS);
      }
    }
    return out;
  },
  z
    .record(RunDataKeySchema, z.string().max(MAX_RUN_DATA_VALUE_CHARS))
    .refine((data) => Object.keys(data).length <= MAX_RUN_DATA_KEYS)
);

type RunData = z.infer<typeof RunDataSchema>;

export type { RunData };

/** One `left_behind` item as the run index row keeps it, each string cut to its bound. */
const RunLeftBehindItemSchema = z.strictObject({
  machine: cutString(MAX_LEFT_BEHIND_MACHINE_CHARS).optional(),
  object: cutString(MAX_LEFT_BEHIND_OBJECT_CHARS).pipe(z.string().min(1)),
  size: z.number().int().nonnegative().optional(),
  state: cutString(MAX_LEFT_BEHIND_STATE_CHARS).optional(),
});

/**
 * What a failed or cancelled run left behind, as the run index row keeps it (PLAN-run-animations
 * D4): whether the backend checked, at most {@link MAX_LEFT_BEHIND_ITEMS} items, and the cleanup
 * command. Over-cap input is cut, never refused: items past the bound are dropped and every string
 * is cut to its bound.
 */
export const RunLeftBehindSchema = z.strictObject({
  checked: z.boolean(),
  items: z.preprocess(
    (v) => (Array.isArray(v) ? v.slice(0, MAX_LEFT_BEHIND_ITEMS) : v),
    z.array(RunLeftBehindItemSchema).max(MAX_LEFT_BEHIND_ITEMS)
  ),
  cleanup: cutString(MAX_LEFT_BEHIND_CLEANUP_CHARS).optional(),
});

type RunLeftBehind = z.infer<typeof RunLeftBehindSchema>;

export type { RunLeftBehind };

/** A raw step report: a renet `step_done` event's name, duration and optional detail. */
export interface RawRunStep {
  name?: string;
  duration_ms?: number;
  detail?: string;
  /** The step's start as milliseconds from the run's origin, when the executor knows it. */
  start_offset_ms?: number;
  place?: RunPlace;
  /** A failed step's error code (a `step_done` event's `error_code`). */
  error_code?: string;
  /** How many times the step was retried (the count of its `step_retry` events). */
  retries?: number;
  /** The bytes the step moved (its last `step_progress` event's `bytes_total`). */
  bytes_total?: number;
}

function placeOf(value: unknown): RunPlace | undefined {
  return typeof value === 'string' && (RUN_PLACES as readonly string[]).includes(value)
    ? (value as RunPlace)
    : undefined;
}

function offsetOf(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const ms = Math.round(value);
  return ms >= 0 && ms <= MAX_RUN_STEP_OFFSET_MS ? ms : undefined;
}

/**
 * Fold raw step reports into the stored shape: a repeated name keeps its first position and takes
 * the latest duration, a name is cut to {@link MAX_RUN_STEP_NAME_CHARS}, a detail becomes the flag
 * and its text is dropped, a report without a name or a finite duration is skipped, and steps past
 * the {@link MAX_RUN_STEPS}th are dropped. Names are compared after the cut, so two long names that share
 * their first {@link MAX_RUN_STEP_NAME_CHARS} characters are one step: the later report's duration wins.
 */
export function boundRunSteps(reports: Iterable<RawRunStep>): RunStep[] {
  const byName = new Map<string, RunStep>();
  for (const report of reports) {
    const name = report.name?.trim().slice(0, MAX_RUN_STEP_NAME_CHARS);
    const ms = report.duration_ms;
    if (!name || typeof ms !== 'number' || !Number.isFinite(ms)) continue;
    const existing = byName.get(name);
    if (!existing && byName.size >= MAX_RUN_STEPS) continue;
    byName.set(name, foldedStep(name, ms, report, existing));
  }
  return [...byName.values()];
}

/**
 * One report folded over the step it repeats: the latest duration with the latest report's own start
 * and place, so a start always belongs to the duration beside it; a report without them keeps the
 * earlier ones.
 */
function foldedStep(
  name: string,
  ms: number,
  report: RawRunStep,
  existing: RunStep | undefined
): RunStep {
  const step: RunStep = { name, durationMs: Math.max(0, Math.round(ms)) };
  if (report.detail || existing?.detail) step.detail = true;
  const startedAtMs = offsetOf(report.start_offset_ms) ?? existing?.startedAtMs;
  if (startedAtMs !== undefined) step.startedAtMs = startedAtMs;
  const place = placeOf(report.place) ?? existing?.place;
  if (place) step.place = place;
  foldOutcome(step, report, existing);
  return step;
}

/**
 * The failure and transfer facts of a report folded onto its step (PLAN-run-animations D4): the error
 * code cut to {@link MAX_RUN_ERROR_CODE_CHARS}, the retry count held at {@link MAX_RUN_STEP_RETRIES},
 * and the bytes moved; a report without one keeps the earlier value.
 */
function foldOutcome(step: RunStep, report: RawRunStep, existing: RunStep | undefined): void {
  const errorCode = report.error_code?.slice(0, MAX_RUN_ERROR_CODE_CHARS) || existing?.errorCode;
  if (errorCode) step.errorCode = errorCode;
  const retries = countOf(report.retries, MAX_RUN_STEP_RETRIES) ?? existing?.retries;
  if (retries !== undefined) step.retries = retries;
  const bytesTotal = countOf(report.bytes_total) ?? existing?.bytesTotal;
  if (bytesTotal !== undefined) step.bytesTotal = bytesTotal;
}

/** A finite non-negative count rounded to an integer and held at `max`, else nothing. */
function countOf(value: unknown, max = Number.MAX_SAFE_INTEGER): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(max, Math.round(value));
}
