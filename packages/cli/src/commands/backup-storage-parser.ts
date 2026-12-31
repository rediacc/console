/**
 * Parsers for what the backup-storage verbs print.
 *
 * Split out of backup-storage.ts, which is a Commander registration file: these
 * are pure functions over captured stdout with no CLI, network, or config
 * dependency, which is what makes them directly testable. They live beside the
 * command rather than under services/ for the same reason
 * datastore-prune-parser.ts does -- the parsing IS the command's contract with
 * renet's output, and it belongs next to the caller that owns that contract.
 */

/** The verdict `renet backup verify` prints, when it can be recovered. */
export interface VerifyVerdict {
  status: string;
  level?: string;
  checkedCells?: number;
}

/** The last line of `stdout` with a JSON object that `isIt` takes. */
function lastObject(
  stdout: string | undefined,
  isIt: (o: Record<string, unknown>) => boolean
): object | undefined {
  let found: object | undefined;
  for (const line of (stdout ?? '').split('\n')) {
    const start = line.indexOf('{');
    if (start === -1) continue;
    try {
      const parsed: unknown = JSON.parse(line.slice(start));
      if (parsed && typeof parsed === 'object' && isIt(parsed as Record<string, unknown>)) {
        found = parsed;
      }
    } catch {
      // Not JSON, or a partial line. Keep scanning; a stray log line must not
      // hide a verdict that appears later in the buffer.
    }
  }
  return found;
}

/**
 * Recover the verify verdict from the verb's captured stdout.
 *
 * renet emits one JSON object, but it can arrive with relay prefixes or log
 * lines around it, so this scans for the LAST line that parses and carries a
 * `status` rather than assuming the whole buffer is JSON. Returns undefined
 * rather than throwing: a verdict we cannot parse must not turn a successful
 * verification into a crash, and the caller falls back to the exit code.
 */
export function parseVerifyVerdict(stdout: string | undefined): VerifyVerdict | undefined {
  return lastObject(stdout, (o) => 'status' in o) as VerifyVerdict | undefined;
}

/** Every word that `renet backup snapshot` has for how a run ended. */
const SNAPSHOT_ENDS: ReadonlySet<unknown> = new Set([
  'stored',
  'unchanged',
  'skipped',
  'planned',
  'failed',
  'stopped',
  'hook-failed',
  'quota-refused',
  'identity-changed',
  'deadline-exceeded',
  'seed-started',
]);

/** What `renet backup snapshot` answers of a run, as far as every reader needs it. */
export interface SnapshotEnd {
  guid: string;
  status: string;
  snapshotId?: string;
}

/** The answer of a `backup snapshot`: the last line that is one. Undefined when the machine gave none, and then nothing is known of the run. */
export function readSnapshotEnd(stdout: string | undefined): SnapshotEnd | undefined {
  return lastObject(
    stdout,
    (o) =>
      typeof o.guid === 'string' &&
      SNAPSHOT_ENDS.has(o.status) &&
      (o.status !== 'stored' || typeof o.snapshotId === 'string')
  ) as SnapshotEnd | undefined;
}

/** One filesystem object as `renet backup browse` reports it. */
interface BrowseEntry {
  path: string;
  type: string;
  size: number;
  modTime: string;
}

/** The listing plus what it is a listing OF. */
export interface BrowseListing {
  source: string;
  entries: BrowseEntry[];
  truncated: boolean;
  totalSize: number;
  /** Where a stored snapshot's listing was walked: `staged` (exact) or `live-mount` (near the capture, may differ slightly). Absent on a local browse. */
  listingSource?: string;
}

/** True when a stored snapshot's listing came from the live mount rather than the staged image, so it may differ slightly from what a restore returns. */
export function isLiveMountListing(listing: BrowseListing): boolean {
  return listing.listingSource === 'live-mount';
}

/**
 * Candidate JSON payloads on one line of captured output.
 *
 * TWO shapes, and the second is the one that cost this wave a CI round: a
 * verb's stdout can arrive WRAPPED inside a log line as
 * `msg="[backup_browse] {...}"` with the quotes escaped, in which case scanning
 * for a bare `{` finds the brace but JSON.parse chokes on the escapes.
 */
function browseJsonCandidates(line: string): string[] {
  const out: string[] = [];
  const wrapped = /msg="\[[a-z_]+\] (\{.*?\})"\s*$/.exec(line);
  if (wrapped) {
    // JSON.parse the quoted span rather than replaceAll('\\"', '"').
    //
    // The naive unescape handled ONLY escaped quotes, so a filename containing a newline or a backslash -- both legal on Linux -- came back as invalid JSON. It failed safe (parseBrowseResult returns undefined, browse names the error), but "fails safe" here means REFUSING a repository that is perfectly fine, and the operator would have no way to tell that from a real fault.
    // Wrapping the span in quotes and parsing it as a JSON string literal applies the same unescaping rules the writer used, for every escape rather than one of them.
    try {
      out.push(JSON.parse(`"${wrapped[1]}"`) as string);
    } catch {
      // Not a decodable string literal: fall through to the bare-JSON attempt below rather than discarding the line.
    }
  }
  const start = line.indexOf('{');
  if (start !== -1) out.push(line.slice(start));

  return out;
}

/** True when a parsed value is shaped like a browse listing and not another verb's record. */
function isBrowseListing(parsed: unknown): parsed is BrowseListing {
  return (
    parsed !== null &&
    typeof parsed === 'object' &&
    'entries' in parsed &&
    'source' in parsed &&
    Array.isArray((parsed as BrowseListing).entries)
  );
}

/**
 * Recover the listing from the verb's captured stdout.
 *
 * Handles both shapes browseJsonCandidates produces -- the bare object and the
 * one wrapped inside an escaped log line -- and narrows with isBrowseListing so
 * another verb's JSON record on the same buffer cannot be mistaken for a
 * listing.
 *
 * Returns undefined rather than throwing, so an unparseable buffer surfaces as
 * a named error instead of a stack trace.
 */
export function parseBrowseResult(stdout: string | undefined): BrowseListing | undefined {
  if (!stdout) return undefined;
  let found: BrowseListing | undefined;
  for (const raw of stdout.split('\n')) {
    for (const candidate of browseJsonCandidates(raw.trim())) {
      try {
        const parsed: unknown = JSON.parse(candidate);
        if (isBrowseListing(parsed)) found = parsed;
      } catch {
        // Not JSON, or a partial line. Keep scanning: a stray log line must not hide a listing that appears later in the buffer.
      }
    }
  }

  return found;
}

/** What `renet backup restore` measured, as its one JSON record carries it. Fields a renet predating a stat omit come back undefined. */
export interface RestoreStats {
  snapshotId?: string;
  cellsTotal?: number;
  cellsZero?: number;
  cellsKnown?: number;
  cellsPunched?: number;
  chunksWanted?: number;
  chunksFetched?: number;
  chunksReused?: number;
  bytesFetched?: number;
  cellBytes?: number;
  seed?: string;
  seedGuid?: string;
  seedsSkipped?: string[];
  seedProbeBytes?: number;
  /** `restored`, `restored-damaged` or `failed`, as the record's status carries it. */
  status?: string;
  /** Why a restore failed or was placed with a caveat; for a failure it names a kept staged copy. */
  reason?: string;
  /** `verified` when the restored inventory resolved to the root the snapshot's manifest records; `absent` for a manifest that carries none. */
  cellsRoot?: string;
  /** Whether a test-open proved the image opens: `opened`, `refused`, or `not-available`. */
  passphraseCheck?: 'opened' | 'refused' | 'not-available';
  /** A salvage restore's holes, by byte range. */
  badCells?: SalvageBadCell[];
}

/** One cell a `--salvage` restore left as a hole. */
interface SalvageBadCell {
  cell: number;
  offset: number;
  length: number;
  hash?: string;
  reason?: string;
  inLuksHeader?: boolean;
}

function isRestoreRecord(parsed: unknown): parsed is RestoreStats {
  return (
    parsed !== null &&
    typeof parsed === 'object' &&
    'cellsTotal' in parsed &&
    'chunksFetched' in parsed
  );
}

/**
 * Recover the restore record from the verb's captured stdout, scanning for the LAST line that has
 * the restore shape (as parseBrowseResult does for a listing). Undefined when the buffer carries no
 * record, so a restore that succeeded still reports success without the numbers.
 */
export function parseRestoreStats(stdout: string | undefined): RestoreStats | undefined {
  if (!stdout) return undefined;
  let found: RestoreStats | undefined;
  for (const raw of stdout.split('\n')) {
    for (const candidate of browseJsonCandidates(raw.trim())) {
      try {
        const parsed: unknown = JSON.parse(candidate);
        if (isRestoreRecord(parsed)) found = parsed;
      } catch {
        // Not JSON, or a partial line: keep scanning.
      }
    }
  }
  return found;
}

/** What `renet backup compare` prints: a restored copy held to the source's anchor. */
export interface CompareRecord {
  status: 'identical' | 'different' | 'failed';
  reason?: string;
  /** The snapshot the anchor holds NOW; the copy is only comparable when it was restored from this one. */
  anchorSnapshotId?: string;
  imageBytes?: number;
  cellsRoot?: string;
  anchorCellsRoot?: string;
  differingCells?: number[];
  /** What the copy was held to: the source's anchor file, or the inventory of the snapshot it was restored from (the anchor moved past it). Absent from an older renet, which only holds to the anchor. */
  heldTo?: 'anchor' | 'snapshot';
  /** The snapshot the verdict is about: the anchor's, or on the snapshot path the restored one. */
  snapshotId?: string;
  /** The restored snapshot's inventory root, set on the snapshot path; `cellsRoot` equals it for an identical copy. */
  snapshotCellsRoot?: string;
}

/** The object a candidate line parses to, or undefined for anything else (a partial line, a scalar). */
function parseObject(candidate: string): object | undefined {
  try {
    const parsed: unknown = JSON.parse(candidate);
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The LAST JSON object in captured stdout that `accept` takes, bare or inside a log line; undefined when none is. */
function lastRecord<T>(
  stdout: string | undefined,
  accept: (parsed: object) => boolean
): T | undefined {
  let found: T | undefined;
  for (const raw of (stdout ?? '').split('\n')) {
    for (const candidate of browseJsonCandidates(raw.trim())) {
      const parsed = parseObject(candidate);
      if (parsed && accept(parsed)) found = parsed as T;
    }
  }
  return found;
}

/** True when the object carries every named key and its `status` is one of `statuses`. */
function hasStatus(parsed: object, keys: string[], statuses: string[]): boolean {
  const record = parsed as Record<string, unknown>;
  return keys.every((k) => k in record) && statuses.includes(String(record.status));
}

export function parseCompareRecord(stdout: string | undefined): CompareRecord | undefined {
  return lastRecord<CompareRecord>(stdout, (p) =>
    hasStatus(p, ['against', 'status'], ['identical', 'different', 'failed'])
  );
}

/** What `renet backup repair` prints: what went back, what the store already held, what this machine cannot supply. */
export interface RepairRecord {
  status: 'repaired' | 'partial' | 'failed';
  reason?: string;
  snapshotId?: string;
  uploaded?: string[];
  /** The store answered 412: an object is still at the key, and it may be the bad one. */
  alreadyPresent?: string[];
  unrepairable?: { hash: string; reason: string }[];
  bytesUploaded?: number;
}

export function parseRepairRecord(stdout: string | undefined): RepairRecord | undefined {
  return lastRecord<RepairRecord>(stdout, (p) =>
    hasStatus(p, ['guid', 'status'], ['repaired', 'partial', 'failed'])
  );
}
