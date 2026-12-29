/**
 * The compact view of one tool result (operator order 2026-11-30, assistant context efficiency).
 *
 * A command's printed output used to reach the model whole, cut to 16 KB as a head and a tail, so
 * a 43 KB `repo list` lost its middle rows and the model guessed the rest. The view replaces that:
 * a JSON output becomes a table of the fields that tell rows apart, with the row count, the fields
 * every row shares written once, and the dropped fields named; a text output keeps its head and
 * tail by whole lines with the omitted line count. Every view fits a token budget, and anything it
 * leaves out stays reachable through the stored result's handle (result-store.ts) and the
 * `result_query` tool (result-query.ts). Nothing here fences: the caller fences the view.
 */

import {
  isPartLeftEnvelope,
  isProblemsEnvelope,
  isWarningsEnvelope,
} from '@rediacc/shared/cli-contract/run-outcome';

/** The default per-result budget, in estimated tokens. */
export const RESULT_TOKEN_BUDGET = 1500;

/** Estimated tokens of `text`: four characters a token, the usual English and JSON average. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** A JSON value parsed from a tool output. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** What a view says about its result, besides the text. */
export interface ResultView {
  kind: 'table' | 'json' | 'text';
  /** The view text the model reads (unfenced). */
  text: string;
  /**
   * Row count of the main table. A JSON outline or a text output has no rows: counting its lines
   * made the page's card say "42 rows" of a health report (worklist 3b7bc3fd).
   */
  rows?: number;
  /** Whether the view left anything out that the handle still holds. */
  partial: boolean;
}

/** The first line of a warnings-only result's view. */
export const WARNINGS_ONLY_NOTE =
  'outcome: warnings only; the command ran and its findings below are warnings to report, not a failure';

/** The first line of the view of a command that did its work and left something for a person. */
export const PART_LEFT_NOTE =
  'outcome: done, and something is left; the command did what it was asked for, so do not run it again. What is left, and the commands for it, stand below';

/** The first line of the view of a check that ran to its end and found problems. */
export const PROBLEMS_FOUND_NOTE =
  'outcome: the check ran to its end and found problems; tell the user what it found, and do not run it again for the same answer';

/** The envelope keys `rdc --output json` wraps every answer in. */
const ENVELOPE_KEYS = ['success', 'command', 'data'] as const;

/** The header label of a table whose caller names none. */
const DEFAULT_ROWS_LABEL = 'rows';

/** Keys whose values are long locators or counters a reader rarely needs first. */
const NOISY_KEY = /(^|_)(path|guid|uuid|usec|id)$|^(image_path|mount_path|name_source)$/;

/** Keys that name a row, kept first and never dropped. */
const NAME_KEY = /^(name|repo|repository|machine|id|title|key)$/;

/** Keys that say a row's state, kept right after the name. */
const STATE_KEY = /(status|state|running|mounted|health|enabled|error|fork)/;

/** Keys that size or count a row, kept after the state. */
const MEASURE_KEY = /(size_human|_count$|percent|^count$|^total$|free|used$)/;

/** Keys whose per-value row counts a table header states: state flags and kinds. */
const COUNT_KEY =
  /(^is_|^has_|status|state|running|mounted|health|enabled|fork|^type$|^kind$|^role$|^verdict$|^severity$)/;

/** The most distinct values a column may hold for its counts to be stated. */
const COUNT_MAX_VALUES = 4;

/** The most columns whose counts a table header states. */
const COUNT_MAX_COLUMNS = 4;

/** The most columns a first view shows: a concise answer first, the rest a query away. */
export const VIEW_MAX_COLUMNS = 10;

/** The longest cell a row-cut table keeps, in characters. */
const CELL_MAX_CHARS = 100;

/** An object with more keys than this, or object-valued keys, is outlined by its size, not its values. */
const OUTLINE_MAX_KEYS = 8;

function isObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The parsed JSON of `text`, or undefined when it is not one JSON document. */
export function parseJson(text: string): Json | undefined {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined;
  try {
    return JSON.parse(trimmed) as Json;
  } catch {
    return undefined;
  }
}

/** The body of an `rdc` JSON envelope, or the value itself when it carries none. */
export function unwrapEnvelope(value: Json): { body: Json; notes: string[] } {
  if (!isObject(value) || !ENVELOPE_KEYS.every((key) => Object.hasOwn(value, key))) {
    return { body: value, notes: [] };
  }
  return { body: value.data ?? null, notes: envelopeNotes(value) };
}

/**
 * The notes of an envelope: `success: false` and its non-empty error and warning lists. A
 * warnings-only result (exit 1 for its warning findings) is no failure: its first note says so,
 * and its exit-1 error is left out.
 */
function envelopeNotes(value: { [key: string]: Json }): string[] {
  const warningsOnly = isWarningsEnvelope(value);
  const notes: string[] = [];
  if (warningsOnly) notes.push(WARNINGS_ONLY_NOTE);
  else if (isPartLeftEnvelope(value)) notes.push(PART_LEFT_NOTE);
  else if (isProblemsEnvelope(value)) notes.push(PROBLEMS_FOUND_NOTE);
  else if (value.success === false) notes.push('success: false');
  for (const key of warningsOnly ? ['warnings'] : ['errors', 'warnings']) {
    const list = value[key];
    if (Array.isArray(list) && list.length > 0) notes.push(`${key}: ${JSON.stringify(list)}`);
  }
  return notes;
}

/** The longest text a list of plain values takes in a cell before the rest is counted, in characters. */
const LIST_MAX_CHARS = 60;

/**
 * A list as one cell. Plain values are shown: a count alone hid what was asked for (a CVE id read as
 * `[1]`). A long list shows its first values and counts the rest, and a list of objects is counted.
 */
function listCell(list: readonly Json[]): string {
  if (list.length === 0) return '';
  if (list.some((item) => typeof item === 'object' && item !== null)) return `[${list.length}]`;
  const shown: string[] = [];
  for (const item of list) {
    const next = [...shown, cell(item)];
    if (next.join(', ').length > LIST_MAX_CHARS) break;
    shown.push(cell(item));
  }
  if (shown.length === 0) return `[${list.length}]`;
  const more = list.length - shown.length;
  return more > 0 ? `${shown.join(', ')} (+${more} more)` : shown.join(', ');
}

/** The plain fields and lists of one nested object under `prefix.`; deeper objects are left out. */
function flattenInner(
  prefix: string,
  value: { [key: string]: Json },
  into: Record<string, string>
) {
  for (const [inner, innerValue] of Object.entries(value)) {
    if (Array.isArray(innerValue)) into[`${prefix}.${inner}`] = listCell(innerValue);
    else if (!isObject(innerValue)) into[`${prefix}.${inner}`] = cell(innerValue);
  }
}

/** A row flattened one level: `disk_space.use_percent`; a list becomes one cell. */
export function flattenRow(row: Json): Record<string, string> {
  if (!isObject(row)) return { value: cell(row) };
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (isObject(value)) flattenInner(key, value, flat);
    else if (Array.isArray(value)) flat[key] = listCell(value);
    else flat[key] = cell(value);
  }
  return flat;
}

/** One cell's text: no tabs or newlines, so a row stays one TSV line. */
function cell(value: Json | undefined): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.replaceAll(/[\t\r\n]+/g, ' ');
}

function columnRank(key: string, all: ReadonlySet<string>): number {
  if (NAME_KEY.test(key)) return 0;
  if (STATE_KEY.test(key)) return 1;
  // A raw number with a `_human` twin is the twin's duplicate.
  if (all.has(`${key}_human`)) return 5;
  if (MEASURE_KEY.test(key)) return 2;
  if (NOISY_KEY.test(key) || key.includes('.')) return 4;
  return 3;
}

/** The table of an array of rows: columns in rank order, the shared values apart. */
export interface TableShape {
  rows: Record<string, string>[];
  columns: string[];
  shared: [string, string][];
}

/** Every key of `rows`, in first-seen order. */
function keysOf(rows: readonly Record<string, string>[]): string[] {
  const all = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) all.add(key);
  return [...all];
}

export function tableShape(list: readonly Json[]): TableShape {
  const rows = list.map(flattenRow);
  const seen = keysOf(rows);
  const all = new Set(seen);
  const shared: [string, string][] = [];
  const varying: string[] = [];
  for (const key of seen) {
    const first = rows[0]?.[key] ?? '';
    const constant = rows.length > 1 && rows.every((row) => (row[key] ?? '') === first);
    if (constant) shared.push([key, first]);
    else varying.push(key);
  }
  const order = varying
    .map((key, index) => ({ key, index, rank: columnRank(key, all) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.key);
  return { rows, columns: order, shared };
}

function tsv(columns: readonly string[], rows: readonly Record<string, string>[]): string {
  return [
    columns.join('\t'),
    ...rows.map((row) => columns.map((c) => row[c] ?? '').join('\t')),
  ].join('\n');
}

/** How the rendered table steers the model to the rest. */
function queryHint(handle: string | undefined): string {
  return handle
    ? `Query handle ${handle} with result_query for other fields, rows or counts.`
    : 'Run the command again with narrower options for the rest.';
}

interface RenderOptions {
  budget: number;
  handle?: string;
  label?: string;
  offset?: number;
  maxColumns?: number;
}

/** At most eight names of a list, the rest counted. */
function capped(names: readonly string[]): string {
  const more = names.length > 8 ? `, (+${names.length - 8} more)` : '';
  return `${names.slice(0, 8).join(', ')}${more}`;
}

function headerOf(shape: TableShape, label: string | undefined): string[] {
  const header = [`${label ?? DEFAULT_ROWS_LABEL}: ${shape.rows.length}`];
  if (shape.shared.length > 0) {
    header.push(`same in every row: ${capped(shape.shared.map(([k, v]) => `${k}=${v}`))}`);
  }
  const counts = valueCounts(shape);
  if (counts.length > 0) {
    header.push(`counts over all ${shape.rows.length} rows: ${counts.join('; ')}`);
  }
  return header;
}

/** The `value=count` pairs of one column over every row, most frequent first; null past {@link COUNT_MAX_VALUES} values. */
function countsOf(rows: readonly Record<string, string>[], column: string): string | null {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = row[column] ?? '';
    const key = value === '' ? '(empty)' : value;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (counts.size > COUNT_MAX_VALUES) return null;
  }
  const pairs = [...counts].sort((a, b) => b[1] - a[1]).map(([value, n]) => `${value}=${n}`);
  return `${column} ${pairs.join(', ')}`;
}

/**
 * Per-value row counts of the state and flag columns that vary, computed over every row before
 * any row or column is cut. A model asked "how many forks" counted the `is_fork` cells of the rows
 * it was shown and answered a number its own result contradicted (rdc feedback bench
 * fbd7bb1d568c); the count it needs is stated here, exact, so it never has to tally cells.
 */
export function valueCounts(shape: TableShape): string[] {
  if (shape.rows.length < 2) return [];
  const lines: string[] = [];
  // A fork column first: "how many forks" is the count the defect got wrong.
  const candidates = shape.columns.filter((column) => COUNT_KEY.test(column));
  const ordered = [
    ...candidates.filter((column) => column.includes('fork')),
    ...candidates.filter((column) => !column.includes('fork')),
  ];
  for (const column of ordered) {
    if (lines.length >= COUNT_MAX_COLUMNS) break;
    const line = countsOf(shape.rows, column);
    if (line !== null) lines.push(line);
  }
  return lines;
}

function droppedNote(shape: TableShape, columns: readonly string[]): string[] {
  const dropped = shape.columns.filter((c) => !columns.includes(c));
  return dropped.length > 0 ? [`fields not shown: ${capped(dropped)}`] : [];
}

/** The widest column set whose full table fits, or null when even the narrowest does not. */
function fittingColumns(shape: TableShape, header: string[], options: RenderOptions) {
  let columns = shape.columns.slice(0, options.maxColumns ?? shape.columns.length);
  const floor = Math.max(2, columns.filter((c) => NAME_KEY.test(c)).length);
  for (;;) {
    const text = [...header, ...droppedNote(shape, columns), tsv(columns, shape.rows)].join('\n');
    if (estimateTokens(text) <= options.budget) return { columns, text };
    if (columns.length <= floor) return { columns, text: null };
    columns = columns.slice(0, -1);
  }
}

/** One row as a tab-separated line, each cell cut at {@link CELL_MAX_CHARS}; `cut` says a cell was. */
function cutRow(row: Record<string, string>, columns: string[]): { line: string; cut: boolean } {
  let cut = false;
  const line = columns
    .map((c) => {
      const value = row[c] ?? '';
      if (value.length <= CELL_MAX_CHARS) return value;
      cut = true;
      return `${value.slice(0, CELL_MAX_CHARS)}...`;
    })
    .join('\t');
  return { line, cut };
}

/**
 * The table text within `budget` tokens: every row when the name-and-state columns fit, columns
 * dropped from the least useful end first, then rows cut, each cut stated with its count.
 */
export function renderTable(
  shape: TableShape,
  options: RenderOptions
): { text: string; partial: boolean } {
  const header = headerOf(shape, options.label);
  const { columns, text } = fittingColumns(shape, header, options);
  const note = droppedNote(shape, columns);
  if (text !== null) {
    const partial = note.length > 0;
    return { text: partial ? `${text}\n${queryHint(options.handle)}` : text, partial };
  }
  // Even the narrowest table is over budget: cut rows, never mid-row.
  const lines: string[] = [];
  const cuts: boolean[] = [];
  for (const row of shape.rows) {
    // One row with a very long field must not break the budget: cells are cut.
    const { line, cut: cutHere } = cutRow(row, columns);
    const candidate = [...header, columns.join('\t'), ...lines, line].join('\n');
    // The range line and the hint after the rows take about 40 tokens.
    if (estimateTokens(candidate) > options.budget - 40 && lines.length > 0) break;
    lines.push(line);
    cuts.push(cutHere);
  }
  // Only a row that is shown counts: a row the budget drops cuts nothing the reader sees.
  const clipped = cuts.some(Boolean);
  const start = options.offset ?? 0;
  const cut = clipped ? ` Long cells are cut at ${CELL_MAX_CHARS} characters.` : '';
  const range = `showing rows ${start + 1}-${start + lines.length} of ${start + shape.rows.length}.${cut}`;
  return {
    text: [
      ...header,
      ...note,
      columns.join('\t'),
      ...lines,
      `${range} ${queryHint(options.handle)}`,
    ].join('\n'),
    partial: true,
  };
}

/** The main row list of a JSON body: the body itself, or its largest array of objects. */
export function mainList(body: Json): { list: Json[]; label: string } | null {
  if (Array.isArray(body)) return { list: body, label: 'rows' };
  if (!isObject(body)) return null;
  let best: { list: Json[]; label: string } | null = null;
  for (const [key, value] of Object.entries(body)) {
    if (Array.isArray(value) && value.some(isObject)) {
      if (!best || value.length > best.list.length) best = { list: value, label: key };
    }
  }
  return best;
}

/** One outline line of a nested object: its values when small and flat, its size otherwise. */
function outlineObject(key: string, value: { [key: string]: Json }): string {
  const keys = Object.keys(value);
  if (keys.length > OUTLINE_MAX_KEYS || Object.values(value).some(isObject)) {
    const more = keys.length > 3 ? ', ...' : '';
    return `${key}: {${keys.length} entries: ${keys.slice(0, 3).join(', ')}${more}} (query path ${key})`;
  }
  const flat = Object.entries(flattenRow(value)).map(([k, v]) => `${k}=${v}`);
  return `${key}: ${flat.join(', ')}`;
}

/** The scalar fields of an object body, one `key: value` line each, nested objects summarized. */
function outline(body: { [key: string]: Json }, skip: string | undefined): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(body)) {
    if (key === skip) continue;
    if (Array.isArray(value)) lines.push(`${key}: [${value.length} items]`);
    else if (isObject(value)) lines.push(outlineObject(key, value));
    else lines.push(`${key}: ${cell(value)}`);
  }
  return lines;
}

/** Head and tail lines within `room` characters, the head taking two lines for each tail line. */
function headAndTail(lines: readonly string[], room: number): { head: string[]; tail: string[] } {
  const head: string[] = [];
  const tail: string[] = [];
  let used = 0;
  let i = 0;
  let j = lines.length - 1;
  while (i <= j) {
    const takeHead = head.length <= tail.length * 2;
    const line = lines[takeHead ? i : j].slice(0, 500);
    if (used + line.length + 1 > room) break;
    used += line.length + 1;
    if (takeHead) head.push(line);
    else tail.unshift(line);
    if (takeHead) i += 1;
    else j -= 1;
  }
  return { head, tail };
}

/** Whole lines from the head and the tail of `lines` within `budget`, the omitted count stated; no row count. */
function headTailLines(lines: readonly string[], budget: number, handle?: string): ResultView {
  const all = lines.join('\n');
  if (estimateTokens(all) <= budget) {
    return { kind: 'text', text: all, partial: false };
  }
  const { head, tail } = headAndTail(lines, budget * 4 - 200);
  const omitted = lines.length - head.length - tail.length;
  const hint = handle
    ? `query handle ${handle} with result_query (grep or lines) for the rest`
    : 'narrow the command for the rest';
  const marker = `[${omitted} of ${lines.length} lines omitted here; ${hint}]`;
  return { kind: 'text', text: [...head, marker, ...tail].join('\n'), partial: true };
}

/** The view of a body that holds a row list: its other fields outlined, then the table. */
function tableView(
  body: Json,
  main: { list: Json[]; label: string },
  budget: number,
  prefix: string,
  handle?: string
): ResultView {
  const rest = isObject(body) ? outline(body, main.label) : [];
  const restText = rest.length > 0 ? `${rest.join('\n')}\n` : '';
  const table = renderTable(tableShape(main.list), {
    budget: Math.max(Math.min(budget, 200), budget - estimateTokens(prefix + restText)),
    label: main.label,
    maxColumns: VIEW_MAX_COLUMNS,
    ...(handle ? { handle } : {}),
  });
  return {
    kind: 'table',
    text: `${prefix}${restText}${table.text}`,
    rows: main.list.length,
    partial: table.partial,
  };
}

/** A JSON body within budget: as a table when it holds one, else compact JSON or an outline. */
export function viewOfJson(
  body: Json,
  budget: number,
  handle?: string,
  notes: string[] = []
): ResultView {
  const main = mainList(body);
  const prefix = notes.length > 0 ? `${notes.join('\n')}\n` : '';
  if (main && main.list.length > 0) return tableView(body, main, budget, prefix, handle);
  const compact = JSON.stringify(body);
  if (estimateTokens(prefix + compact) <= budget) {
    return { kind: 'json', text: prefix + compact, partial: false };
  }
  if (isObject(body)) {
    const view = headTailLines(outline(body, undefined), budget, handle);
    return { ...view, kind: 'json', text: prefix + view.text, partial: true };
  }
  return { ...headTailLines(compact.split(','), budget, handle), kind: 'json' };
}

/** The view of one printed tool output within `budget` estimated tokens. */
export function viewOf(
  output: string,
  options: { budget?: number; handle?: string } = {}
): ResultView {
  const budget = options.budget ?? RESULT_TOKEN_BUDGET;
  const parsed = parseJson(output);
  if (parsed === undefined) return headTailLines(output.split('\n'), budget, options.handle);
  const { body, notes } = unwrapEnvelope(parsed);
  return viewOfJson(body, budget, options.handle, notes);
}
