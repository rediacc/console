/**
 * Where the CLI reads curated advisories from (PLAN-ai-security-fixes-mobile Design F3, F6): the
 * account server's public signed feed, `GET /account/api/v1/advisories/feed?since=<cursor>`, and a
 * local store of feed files imported with `rdc advisory import <file>` (an air-gapped install, or a
 * server that cannot reach the feed). Both hold `SignedAdvisory` entries, and both are verified on
 * every read: a stored entry is re-verified before use, so an edited store file is refused the same
 * way a tampered feed is.
 *
 * Expected feed page: `{ advisories: SignedAdvisory[], nextCursor: string | null }`.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getStateDir } from '@rediacc/shared/paths';
import type { SigningKey } from '@rediacc/shared/subscription';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { type EntryVerdict, type VerifiedAdvisory, verifyAdvisoryEntry } from './trust.js';

export const FEED_PATH = '/account/api/v1/advisories/feed';
/** A feed that never ends is a server fault: stop after this many pages. */
const MAX_FEED_PAGES = 100;

export interface AdvisorySourceDeps {
  /** One feed page after `since` (absent: from the start). */
  fetchFeedPage: (since: string | undefined) => Promise<unknown>;
  /** The imported store file of the active config. */
  storePath: () => string;
  /** Trust keys; the shipped `SIGNING_KEYS` when absent. */
  keys?: readonly SigningKey[];
}

/** One refused entry: the id it claimed, where it came from and why. */
export interface RefusedEntry {
  id?: string;
  origin: 'feed' | 'store' | 'file';
  reason: 'malformed' | 'unknown-key' | 'signature';
}

export interface LoadedAdvisories {
  /** Verified advisories, one per id at its highest revision, sorted by id. */
  advisories: VerifiedAdvisory[];
  refused: RefusedEntry[];
  /** The feed failure, when the feed could not be read; the store still answers. */
  feedError?: string;
}

/** Every page of the feed, as raw entries. */
async function readFeed(deps: AdvisorySourceDeps): Promise<unknown[]> {
  const entries: unknown[] = [];
  let since: string | undefined;
  for (let page = 0; page < MAX_FEED_PAGES; page++) {
    const body = (await deps.fetchFeedPage(since)) as {
      advisories?: unknown;
      nextCursor?: unknown;
    } | null;
    if (!body || !Array.isArray(body.advisories)) {
      throw new Error('the advisory feed answered without an advisories list');
    }
    entries.push(...body.advisories);
    if (typeof body.nextCursor !== 'string' || body.nextCursor === '') return entries;
    since = body.nextCursor;
  }
  throw new Error(`the advisory feed did not end after ${MAX_FEED_PAGES} pages`);
}

interface StoreFile {
  version: 1;
  entries: unknown[];
}

/** The imported entries, raw; an absent store is empty, an unparseable one is a single `null` entry. */
export function readStore(path: string): unknown[] {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return [];
  }
  let parsed: Partial<StoreFile> | null;
  try {
    parsed = JSON.parse(raw) as Partial<StoreFile> | null;
  } catch {
    // A truncated or corrupt store is one refused (malformed) entry, so the feed and the other
    // reads still answer and the next import rewrites the file (review b2803e51.1).
    return [null];
  }
  return Array.isArray(parsed?.entries) ? parsed.entries : [];
}

function writeStore(path: string, entries: unknown[]): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ version: 1, entries } satisfies StoreFile, null, 2)}\n`, {
    mode: 0o600,
  });
  renameSync(tmp, path);
}

/** Keeps the highest revision of each id. */
function newest(into: Map<string, VerifiedAdvisory>, advisory: VerifiedAdvisory): void {
  const known = into.get(advisory.id);
  if (!known || advisory.revision > known.revision) into.set(advisory.id, advisory);
}

async function verifyAll(
  entries: unknown[],
  origin: RefusedEntry['origin'],
  keys: readonly SigningKey[] | undefined
): Promise<{ ok: VerifiedAdvisory[]; raw: unknown[]; refused: RefusedEntry[] }> {
  const ok: VerifiedAdvisory[] = [];
  const raw: unknown[] = [];
  const refused: RefusedEntry[] = [];
  for (const entry of entries) {
    const verdict: EntryVerdict = await verifyAdvisoryEntry(entry, keys);
    if (verdict.ok) {
      ok.push(verdict.advisory);
      raw.push(entry);
    } else {
      refused.push({ origin, reason: verdict.reason, ...(verdict.id && { id: verdict.id }) });
    }
  }
  return { ok, raw, refused };
}

/**
 * The verified advisories of the feed and the imported store. A feed that cannot be read is
 * reported, never treated as empty: the store answers alone and `feedError` says why.
 */
export async function loadAdvisories(deps: AdvisorySourceDeps): Promise<LoadedAdvisories> {
  const byId = new Map<string, VerifiedAdvisory>();
  const refused: RefusedEntry[] = [];
  let feedError: string | undefined;
  try {
    const feed = await verifyAll(await readFeed(deps), 'feed', deps.keys);
    for (const a of feed.ok) newest(byId, a);
    refused.push(...feed.refused);
  } catch (error) {
    feedError = error instanceof Error ? error.message : String(error);
  }
  const store = await verifyAll(readStore(deps.storePath()), 'store', deps.keys);
  for (const a of store.ok) newest(byId, a);
  refused.push(...store.refused);
  const advisories = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { advisories, refused, ...(feedError !== undefined && { feedError }) };
}

/** The entries of a feed file: a feed page, a bare list, or one entry. */
export function entriesOfFile(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  const page = parsed as { advisories?: unknown } | null;
  if (page && Array.isArray(page.advisories)) return page.advisories;
  return [parsed];
}

export interface ImportResult {
  imported: { id: string; revision: number }[];
  refused: RefusedEntry[];
  /** Ids already stored at the same or a newer revision. */
  unchanged: string[];
}

/**
 * Verifies every entry of a feed file and stores them. Fails closed: one refused entry refuses the
 * whole file and nothing is written, so a store never holds part of a file that did not verify.
 */
export async function importFeedFile(
  file: string,
  deps: Pick<AdvisorySourceDeps, 'storePath' | 'keys'>
): Promise<ImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new CliExitError(
      ERROR_CODES.VALIDATION_ERROR,
      t('advisory.importUnreadable', {
        file,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
  const entries = entriesOfFile(parsed);
  const checked = await verifyAll(entries, 'file', deps.keys);
  if (checked.refused.length > 0 || checked.ok.length === 0) {
    return { imported: [], refused: checked.refused, unchanged: [] };
  }
  const path = deps.storePath();
  const stored = readStore(path);
  const current = await verifyAll(stored, 'store', deps.keys);
  const byId = new Map<string, { advisory: VerifiedAdvisory; raw: unknown }>();
  current.ok.forEach((advisory, i) => {
    byId.set(advisory.id, { advisory, raw: current.raw[i] });
  });
  const imported: ImportResult['imported'] = [];
  const unchanged: string[] = [];
  checked.ok.forEach((advisory, i) => {
    const known = byId.get(advisory.id);
    if (known && known.advisory.revision >= advisory.revision) {
      unchanged.push(advisory.id);
      return;
    }
    byId.set(advisory.id, { advisory, raw: checked.raw[i] });
    imported.push({ id: advisory.id, revision: advisory.revision });
  });
  // Entries of the store that no longer verify are dropped on rewrite rather than carried forward.
  if (imported.length > 0) {
    const ids = [...byId.keys()].sort((a, b) => a.localeCompare(b));
    writeStore(
      path,
      ids.map((id) => byId.get(id)?.raw)
    );
  }
  return { imported, refused: [], unchanged };
}

/** The store file of a config: `<state dir>/advisories/<config>.json`. */
export function defaultStorePath(configName: string): string {
  return join(getStateDir(), 'advisories', `${configName}.json`);
}
