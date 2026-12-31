/**
 * First-sight ledger for upstreams whose own date is a BUILD date, not the date the package
 * became installable (agent/plans/PLAN-ciquick-gate-contract.md K5).
 *
 * packages.msys2.org reports `build_date`, the instant the package was built; the package reached
 * the repository index days later (libzstd 1.6.0-1: built 2026-11-24, indexed 2026-11-28). Aging a
 * pin by the build date let a late-indexed package skip the release-age window. The window must run
 * from the first instant THIS repo saw the version in the index, so the read records that instant
 * here and ages the version from max(build date, first sight): a package built long ago that first
 * appears today is deferred; one whose recorded first sight is past the window is stale.
 *
 * The ledger is one per computer, `~/.cache/rediacc/pins/first-seen.json` (`computerLedger`), so a gate
 * run never writes the tracked tree and every checkout tells the same day: on 2026-12-31 the clean
 * copy of the full check demanded four versions it had seen at 20:57 the evening before, and
 * `pins bump` in the main checkout, which saw them at 00:05, refused them until the next day. A checkout with no ledger file (every fresh CI checkout) has no history, decided once
 * when the ledger is opened: for that whole run every version it has never seen ages from its build
 * date plus INDEX_LAG_MS, so a stale pin still fails there (review 10b1d669.1), and the sightings the
 * run records are the history the next run on that checkout reads. Without the lag a checkout with no
 * history is up to four days stricter than one that has seen the index.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FIRST_SEEN_REL = '.ci/cache/pins/first-seen.json';

export interface FirstSeenLedger {
  /** The recorded first sight of `key` in epoch ms, or null when the key was never seen. */
  get(key: string): number | null;
  /** Record the first sight of `key`; an existing record is never moved. */
  record(key: string, ms: number): void;
  /** True when the ledger holds history (its file exists). A fresh checkout has none, and a version it has never seen then ages by its build date (review 10b1d669.1: otherwise a CI checkout, which starts empty every run, would defer every msys2 pin forever). */
  known(): boolean;
}

/** How long a package can take from its build to the index: libzstd 1.6.0-1 took four days. */
export const INDEX_LAG_MS = 4 * 24 * 60 * 60 * 1000;

/** The ledger that all checkouts of this computer share. */
export function computerLedger(env: NodeJS.ProcessEnv = process.env): FirstSeenLedger {
  const base = env['XDG_CACHE_HOME'] || path.join(env['HOME'] || os.homedir(), '.cache');
  return ledgerAt(path.join(base, 'rediacc', 'pins', 'first-seen.json'));
}

/** A ledger over the file under `root`, for the controls. */
export function fileLedger(root: string): FirstSeenLedger {
  return ledgerAt(path.join(root, FIRST_SEEN_REL));
}

/** An unreadable or malformed file reads as empty. */
function ledgerAt(file: string): FirstSeenLedger {
  const load = (): Record<string, string> => {
    try {
      const doc: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
      return doc !== null && typeof doc === 'object' && !Array.isArray(doc)
        ? (doc as Record<string, string>)
        : {};
    } catch {
      return {};
    }
  };
  // History is decided ONCE, when the ledger is opened (review 003fe02e.1): the first unseen key's record() creates the file, and re-reading existence afterwards would give every later unseen key of the same fresh run a history it never had.
  const history = fs.existsSync(file);
  return {
    known() {
      return history;
    },
    get(key) {
      const at = Date.parse(load()[key] ?? '');
      return Number.isNaN(at) ? null : at;
    },
    record(key, ms) {
      const doc = load();
      if (Date.parse(doc[key] ?? '') > 0) return;
      doc[key] = new Date(ms).toISOString();
      // tree-write: safe the ledger is under ~/.cache, or under a folder of a control, never the tracked tree
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Written beside the target and renamed over it (review 10b1d669.2), so a concurrent reader never sees half a file.
      const tmp = `${file}.${process.pid}.tmp`;
      // tree-write: safe the ledger is under ~/.cache, or under a folder of a control, never the tracked tree
      fs.writeFileSync(tmp, `${JSON.stringify(doc, null, 2)}\n`);
      // tree-write: safe the ledger is under ~/.cache, or under a folder of a control, never the tracked tree
      fs.renameSync(tmp, file);
    },
  };
}

/**
 * The instant a version's release age runs from: the later of its build date and the first time the
 * index was seen to serve it. First sight is recorded now when the ledger has none. A null build
 * date stays null (an unknown age fails closed in the core).
 */
export function indexedAtMs(
  ledger: FirstSeenLedger,
  key: string,
  buildMs: number | null,
  nowMs: number
): number | null {
  if (buildMs === null) return null;
  let seen = ledger.get(key);
  if (seen === null) {
    // No history when the ledger was opened (a fresh checkout, CI): age from the latest day the index can have got it, for the whole run, even after an earlier key's record() created the file, so the gate can still fail there. With history, the version is first seen now.
    const history = ledger.known();
    // The sight a no-history run records is the instant it ages from: recording `now` would make the next run on this checkout age the same version from today, one package with two publish dates (2026-12-04 on the first run, 2026-12-06 on every later one).
    if (!history) {
      const indexed = buildMs + INDEX_LAG_MS;
      ledger.record(key, indexed);
      return indexed;
    }
    ledger.record(key, nowMs);
    seen = nowMs;
  }
  // A sight that is the build date itself was recorded by a run without history, before the lag was counted.
  return seen === buildMs ? buildMs + INDEX_LAG_MS : Math.max(buildMs, seen);
}
