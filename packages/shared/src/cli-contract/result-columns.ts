/**
 * Merged column sets for table-shaped command results.
 *
 * A web console draws a list result generically; some results read better with
 * their fields merged into fewer columns (a repository's name, fork marker and
 * state are three fields, one glance). Those sets are DATA, keyed by the command
 * path, so no UI file names a command: the console asks `resultColumnSet` with the
 * command it ran and gets the set or nothing.
 *
 * A key is the space-joined command path, optionally followed by the flag that
 * selects the result shape (`machine status --repositories`). The `kind` of a
 * column picks one of a few generic cell drawings; its other properties name the
 * row fields it reads, as dotted paths into the row.
 */
import data from './data/result-columns.json' with { type: 'json' };

const DEFAULT_SIZE_UNIT = 'B';

/** The row's name, with the fork marker. */
export interface NameColumn {
  id: string;
  kind: 'name';
  name: string;
  fork: string;
}

/** What the row is doing: running containers, idle, or not mounted. */
export interface StateColumn {
  id: string;
  kind: 'state';
  containers: string;
  mounted: string;
  docker: string;
  fork: string;
}

/** A used / size figure with a bar. `used` may be a bytes number or text such as `5.9G`. */
export interface UsageColumn {
  id: string;
  kind: 'usage';
  used: string;
  size: string;
}

export type ResultColumn = NameColumn | StateColumn | UsageColumn;

export interface ResultColumnSet {
  /** The key of the result object holding the rows. */
  rowsAt: string;
  /** The row field that identifies a row. */
  rowId: string;
  /** The generated interface the row fields are read from (list-types.generated.ts). */
  rowType: string;
  /** The row count a 256 KiB result can hold: the declared bound of the table. */
  maxRows: number;
  columns: ResultColumn[];
}

export const RESULT_COLUMNS: Readonly<Record<string, ResultColumnSet>> = data as Record<
  string,
  ResultColumnSet
>;

/** The command path of a key: the words before the first flag. */
export function commandPathOf(key: string): string {
  return key
    .split(' ')
    .filter((word) => !word.startsWith('--'))
    .join(' ');
}

/** The flags of a key, long names without the dashes. */
export function flagsOf(key: string): string[] {
  return key
    .split(' ')
    .filter((word) => word.startsWith('--'))
    .map((word) => word.slice(2));
}

/**
 * Every column set that applies to a command, whatever flag selects it. The caller
 * picks the one whose `rowsAt` the result carries.
 */
export function resultColumnSets(pathKey: string): ResultColumnSet[] {
  return Object.entries(RESULT_COLUMNS)
    .filter(([key]) => commandPathOf(key) === pathKey)
    .map(([, set]) => set);
}

/** The column set for the rows a command result carries at `rowsAt`, or undefined. */
export function resultColumnSet(pathKey: string, rowsAt: string): ResultColumnSet | undefined {
  return resultColumnSets(pathKey).find((set) => set.rowsAt === rowsAt);
}

/** The value at a dotted path of a row, undefined when any step is missing. */
export function fieldAt(row: unknown, path: string): unknown {
  let current: unknown = row;
  for (const step of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[step];
  }
  return current;
}

const SIZE_UNITS: Record<string, number> = { B: 0, K: 1, M: 2, G: 3, T: 4, P: 5 };

/**
 * A size as bytes: a number is bytes already, text such as `5.9G` or `12 GiB` is
 * read in binary units (the way `df -h` prints them). Anything else is null.
 */
export function sizeBytes(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string') return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*([BKMGTP])?(?:i?B)?\s*$/i.exec(value);
  if (!match) return null;
  const exponent = SIZE_UNITS[(match[2] ?? DEFAULT_SIZE_UNIT).toUpperCase()];
  return Math.round(Number(match[1]) * 1024 ** exponent);
}

/**
 * Throw when a set names a command the contract lacks. The check the tests and any
 * loader run, so a renamed command cannot leave a set that silently never applies.
 */
export function assertResultColumnKeys(
  sets: Readonly<Record<string, ResultColumnSet>>,
  pathKeys: ReadonlySet<string>
): void {
  for (const key of Object.keys(sets)) {
    const path = commandPathOf(key);
    if (!pathKeys.has(path)) {
      throw new Error(
        `result-columns: "${key}" names no command ("${path}" is not in the contract)`
      );
    }
  }
}
