/**
 * `result_query`: the model's way into a stored tool result (operator order 2026-11-30, assistant
 * context efficiency). A small structured DSL, evaluated in process over the parsed JSON: pick a
 * list by path, filter rows by field comparisons, project fields, sort, page, count or group. A
 * text result takes a case-insensitive substring filter or a line range. There is no expression
 * language, no regular expression from the model, no shell and no code: every operation is one of
 * the fixed verbs below, and a path segment can never reach a prototype.
 *
 * The answer is rendered within the same token budget as a first view (result-view.ts), and the
 * caller fences it, since the rows are still command output.
 *
 * Every query reads the stored copy through the session's redactor (PLAN-sma-secrets Design 2):
 * the store already holds the redacted output, and a value the session learned after it was stored
 * is masked again before any filter, grep or row reads it, so neither the answer nor a match count
 * reveals a known secret.
 */

import { AI_RESULT_QUERY_TOOL } from '@rediacc/shared/ai/suggestion';
import { z } from 'zod';
import type { ResultScope } from './result-store.js';
import {
  type Json,
  mainList,
  RESULT_TOKEN_BUDGET,
  renderTable,
  tableShape,
  unwrapEnvelope,
} from './result-view.js';
import type { FenceRedactor } from './untrusted.js';

/** A helper tool: it runs no command, so the page never shows it as one. */
export const RESULT_QUERY_TOOL = AI_RESULT_QUERY_TOOL;

const FieldSchema = z.string().min(1).max(200);

const OPS = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'exists', 'missing'] as const;

export const ResultQueryInputSchema = z.strictObject({
  handle: z.string().min(1).max(16),
  path: FieldSchema.optional(),
  where: z
    .array(
      z.strictObject({
        field: FieldSchema,
        op: z.enum(OPS),
        value: z.union([z.string().max(500), z.number(), z.boolean(), z.null()]).optional(),
      })
    )
    .max(10)
    .optional(),
  select: z.array(FieldSchema).max(30).optional(),
  sort: z.strictObject({ field: FieldSchema, desc: z.boolean().optional() }).optional(),
  offset: z.number().int().min(0).max(100_000).optional(),
  limit: z.number().int().min(1).max(500).optional(),
  count: z.boolean().optional(),
  groupBy: FieldSchema.optional(),
  grep: z.string().min(1).max(200).optional(),
  lines: z.strictObject({ from: z.number().int().min(1), to: z.number().int().min(1) }).optional(),
});

export const RESULT_QUERY_DESCRIPTION = [
  'Reads a stored tool result by its handle (r1, r2, ...) without re-running the command.',
  'Every command result arrives as a compact table with a handle; when a field, a row or a count is missing from it, query the handle instead of running the command again or asking for raw output.',
  'path picks a list inside the JSON (default: the main list); where filters rows (op: eq, ne, gt, gte, lt, lte, contains, exists, missing); select picks fields, dotted for nested ones (disk_space.use_percent);',
  'sort, offset and limit page; count answers the row count; groupBy counts rows per value.',
  'For a text result, grep keeps the lines containing a substring, and lines picks a range.',
].join(' ');

/** Lines a text page returns when the query names no limit. */
const TEXT_PAGE_LINES = 200;

/** Rows a table page returns when the query names no limit (the schema's own maximum). */
const TABLE_PAGE_ROWS = 500;

/** The answer when a result has no list to page and the query named no path. */
const NO_MAIN_LIST = 'The result holds no list; name one with path.';

const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

/** One step of a path: an own key of an object, or an index of an array. */
function step(at: Json | undefined, segment: string): Json | undefined {
  if (FORBIDDEN_SEGMENTS.has(segment) || at === null || typeof at !== 'object') return undefined;
  if (Array.isArray(at)) return /^[0-9]+$/.test(segment) ? at[Number(segment)] : undefined;
  return Object.hasOwn(at, segment) ? at[segment] : undefined;
}

/** The value at a dotted path: own keys and array indices only. */
export function valueAt(root: Json | undefined, path: string): Json | undefined {
  let at: Json | undefined = root;
  for (const segment of path.split('.')) at = step(at, segment);
  return at;
}

/** One validated query. */
interface Query extends z.infer<typeof ResultQueryInputSchema> {}

type Where = NonNullable<Query['where']>[number];

/** Byte-size units, so `1 TB` and `500 GB` compare by magnitude. */
const SIZE_UNITS: Record<string, number> = { b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, pb: 1e15 };

interface Measure {
  value: number;
  unit: string;
}

/** The number a value is written as, with an optional short unit (`72`, `-3.5`, `72%`, `10 GB`), or undefined for any other text. */
function measureOf(value: Json | undefined): Measure | undefined {
  if (typeof value === 'number') return { value, unit: '' };
  const match = /^(-?\d+(?:\.\d+)?)\s?([A-Za-z%]{0,4})$/.exec(String(value).trim());
  return match ? { value: Number.parseFloat(match[1]), unit: match[2].toLowerCase() } : undefined;
}

/** The two measures on one numeric scale, or undefined when their units differ and no size table joins them (`5 apples` against `5 pears` is text, not a tie). */
function commonScale(a: Measure, b: Measure): [number, number] | undefined {
  if (a.unit === b.unit) return [a.value, b.value];
  const scaleA = SIZE_UNITS[a.unit];
  const scaleB = SIZE_UNITS[b.unit];
  return scaleA !== undefined && scaleB !== undefined
    ? [a.value * scaleA, b.value * scaleB]
    : undefined;
}

function compare(a: Json | undefined, b: Json | undefined): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const measureA = measureOf(a);
  const measureB = measureOf(b);
  // "72%", "71%" and "9 GB", "1 TB" compare as numbers on one scale; names, dates ("2026-11-30 03:53:29") and mixed units compare as text.
  if (measureA && measureB && typeof b !== 'boolean') {
    const scale = commonScale(measureA, measureB);
    if (scale) return scale[0] - scale[1];
  }
  return String(a ?? '').localeCompare(String(b ?? ''));
}

const same = (value: Json | undefined, wanted: Where['value']): boolean =>
  value === wanted || String(value) === String(wanted);

const ORDERED: Record<string, (diff: number) => boolean> = {
  gt: (d) => d > 0,
  gte: (d) => d >= 0,
  lt: (d) => d < 0,
  lte: (d) => d <= 0,
};

function matches(row: Json, clause: Where): boolean {
  const value = valueAt(row, clause.field);
  const present = value !== undefined && value !== null;
  if (clause.op === 'exists') return present;
  if (clause.op === 'missing') return !present;
  if (clause.op === 'eq') return same(value, clause.value);
  if (clause.op === 'ne') return !same(value, clause.value);
  if (clause.op === 'contains') {
    return String(value ?? '')
      .toLowerCase()
      .includes(String(clause.value ?? '').toLowerCase());
  }
  return value !== undefined && ORDERED[clause.op](compare(value, clause.value));
}

/** The answer text of a query, or the refusal that explains what to change. */
export interface QueryAnswer {
  ok: boolean;
  text: string;
  rows?: number;
}

function textQuery(raw: string, input: Query, budget: number): QueryAnswer {
  let lines = raw.split('\n').map((line, index) => ({ line, number: index + 1 }));
  if (input.lines) {
    const { from, to } = input.lines;
    lines = lines.filter((l) => l.number >= from && l.number <= to);
  }
  if (input.grep) {
    const needle = input.grep.toLowerCase();
    lines = lines.filter((l) => l.line.toLowerCase().includes(needle));
  }
  if (input.count) return { ok: true, text: `lines: ${lines.length}`, rows: lines.length };
  const offset = input.offset ?? 0;
  const page = lines.slice(offset, offset + (input.limit ?? TEXT_PAGE_LINES));
  const out: string[] = [];
  let used = 0;
  for (const { line, number } of page) {
    const text = `${number}: ${line.slice(0, 500)}`;
    if (out.length > 0 && Math.ceil((used + text.length) / 4) > budget) break;
    out.push(text);
    used += text.length + 1;
  }
  const more = lines.length - offset - out.length;
  const tail =
    more > 0 ? [`[${more} more matching lines; page with offset ${offset + out.length}]`] : [];
  return {
    ok: true,
    text: [`lines: ${lines.length}`, ...out, ...tail].join('\n'),
    rows: lines.length,
  };
}

function listOf(json: Json, path: string | undefined): { list: Json[]; label: string } | string {
  const { body } = unwrapEnvelope(json);
  if (path === undefined) {
    const main = mainList(body);
    return main ?? NO_MAIN_LIST;
  }
  const picked = valueAt(json, path) ?? valueAt(body, path);
  if (picked === undefined) return `Nothing at path "${path}".`;
  if (Array.isArray(picked)) return { list: picked, label: path };
  // A map of objects (backups keyed by guid) reads as rows, its key in a `key` field.
  const entries = typeof picked === 'object' && picked !== null ? Object.entries(picked) : [];
  if (
    entries.length > 0 &&
    entries.every(([, v]) => typeof v === 'object' && v !== null && !Array.isArray(v))
  ) {
    return {
      list: entries.map(([key, v]) => ({ key, ...(v as Record<string, Json>) })),
      label: path,
    };
  }
  return { list: [picked], label: path };
}

/** Row counts per value of one field. */
function groupCounts(
  rows: readonly Json[],
  field: string,
  total: number,
  budget: number
): QueryAnswer {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = String(valueAt(row, field) ?? '(none)');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // Most frequent first, cut at the budget: a near-unique field would otherwise answer one line per row.
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const lines: string[] = [];
  let used = field.length + 8;
  for (const [key, n] of ranked) {
    const line = `${key.slice(0, 200)}\t${n}`;
    if (lines.length > 0 && Math.ceil((used + line.length) / 4) > budget) break;
    lines.push(line);
    used += line.length + 1;
  }
  const more = ranked.length - lines.length;
  const tail = more > 0 ? [`[${more} more values not shown; narrow with where]`] : [];
  return { ok: true, text: [`${field}\tcount`, ...lines, ...tail].join('\n'), rows: total };
}

function sortRows(rows: Json[], sort: Query['sort']): Json[] {
  if (!sort) return rows;
  const sign = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => compare(valueAt(a, sort.field), valueAt(b, sort.field)) * sign);
}

function project(rows: readonly Json[], select: readonly string[]): Json[] {
  return rows.map((row) => {
    const out: Record<string, Json> = {};
    for (const field of select) out[field] = valueAt(row, field) ?? null;
    return out;
  });
}

/** The most field names an answer about a wrong one lists. */
const FIELDS_LISTED = 30;

const isRecord = (value: Json | undefined): value is { [key: string]: Json } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The fields of one row, a nested object's under `key.`. */
function rowFields(row: { [key: string]: Json }): string[] {
  return Object.entries(row).flatMap(([key, value]) =>
    isRecord(value) ? Object.keys(value).map((inner) => `${key}.${inner}`) : [key]
  );
}

/** The fields of a list's rows, in first-seen order. */
const fieldsOf = (rows: readonly Json[]): string[] => [
  ...new Set(rows.filter(isRecord).flatMap(rowFields)),
];

/** The fields a query reads a value from; whether one is there at all is a fair question about any. */
function askedFields({ where, select, groupBy, sort }: Query): string[] {
  const compared = (where ?? []).filter(({ op }) => op !== 'exists' && op !== 'missing');
  return [
    ...compared.map(({ field }) => field),
    ...(groupBy ? [groupBy] : []),
    ...(sort ? [sort.field] : []),
    ...(select ?? []),
  ];
}

/**
 * What a query says of fields no row holds. Blank rows marked ok read as "the data is not there", so a
 * query only of such fields fails, and one that also names real fields answers with those.
 */
function unknownFields(rows: readonly Json[], input: Query): { names: string[]; text: string } {
  const fields = fieldsOf(rows);
  const names =
    fields.length === 0
      ? []
      : askedFields(input).filter((f) => rows.every((row) => valueAt(row, f) === undefined));
  const more = fields.length > FIELDS_LISTED ? `, (+${fields.length - FIELDS_LISTED} more)` : '';
  return {
    names,
    text: `No field ${[...new Set(names)].join(', ')} in this list. Its fields: ${fields.slice(0, FIELDS_LISTED).join(', ')}${more}.`,
  };
}

function missingHandle(results: ResultScope, handle: string): QueryAnswer {
  const held = results
    .list()
    .map((r) => r.handle)
    .join(', ');
  const which = held ? ` (held: ${held})` : '';
  return {
    ok: false,
    text: `No stored result ${handle} in this conversation${which}; it expired or never existed. Run the command again.`,
  };
}

/** The page of rows a query asks for, as a table within budget. */
function rowsAnswer(
  picked: { list: Json[]; label: string },
  rows: Json[],
  input: Query,
  budget: number
): QueryAnswer {
  const total = rows.length;
  const offset = input.offset ?? 0;
  const page = sortRows(rows, input.sort).slice(offset, offset + (input.limit ?? TABLE_PAGE_ROWS));
  const shape = tableShape(input.select ? project(page, input.select) : page);
  if (input.select) {
    // A projection keeps the asked order and every asked field, shared or not.
    shape.columns = [...input.select];
    shape.shared = [];
  }
  const table = renderTable(shape, {
    budget,
    handle: input.handle,
    label: `${picked.label} matching (of ${picked.list.length})`,
    offset,
  });
  const left = total - offset - page.length;
  const paging = left > 0 ? `\nmore rows: ${left}; page with offset ${offset + page.length}` : '';
  return { ok: true, text: `${table.text}${paging}`, rows: total };
}

/** `value` with every string in it, keys included, passed through `redactor`. */
function redactedJson(value: Json, redactor: FenceRedactor): Json {
  if (typeof value === 'string') return redactor.redact(value);
  if (Array.isArray(value)) return value.map((item) => redactedJson(item, redactor));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      redactor.redact(key),
      redactedJson(inner, redactor),
    ])
  );
}

/** Evaluate one query over a stored result, read through `redactor`. */
export function runResultQuery(
  results: ResultScope,
  asked: Query,
  redactor: FenceRedactor,
  budget = RESULT_TOKEN_BUDGET
): QueryAnswer {
  const stored = results.get(asked.handle);
  if (!stored) return missingHandle(results, asked.handle);
  if (stored.json === undefined) return textQuery(redactor.redact(stored.raw), asked, budget);
  const picked = pickedOf(redactedJson(stored.json, redactor), asked);
  if (typeof picked === 'string') return { ok: false, text: picked };
  const input = { ...asked, select: shownFields(picked.list, asked.select) };
  const unknown = unknownFields(picked.list, input);
  const known = input.select?.filter((field) => !unknown.names.includes(field)) ?? [];
  if (unknown.names.length > 0) {
    const onlySelected = askedFields({ ...input, select: [] }).every(
      (field) => !unknown.names.includes(field)
    );
    if (!onlySelected || known.length === 0) return { ok: false, text: unknown.text };
    const answer = answerOver(picked, { ...input, select: known }, budget);
    return { ...answer, text: `${answer.text}\n${unknown.text}` };
  }
  return answerOver(picked, input, budget);
}

/** The rows of a stored result that a query asks for, as they are, or why there are none to give. */
export function queriedRows(
  results: ResultScope,
  input: Query,
  redactor: FenceRedactor
): { rows: Json[]; total: number } | { problem: string } {
  const stored = results.get(input.handle);
  if (!stored) return { problem: missingHandle(results, input.handle).text };
  if (stored.json === undefined) return { problem: `${input.handle} is a text and has no fields.` };
  const picked = pickedOf(redactedJson(stored.json, redactor), input);
  if (typeof picked === 'string') return { problem: picked };
  const unknown = unknownFields(picked.list, input);
  if (unknown.names.length > 0) return { problem: unknown.text };
  const rows = picked.list.filter((row) => (input.where ?? []).every((c) => matches(row, c)));
  return {
    rows: sortRows(rows, input.sort).slice(0, input.limit ?? TABLE_PAGE_ROWS),
    total: rows.length,
  };
}

/** The one field of a list of plain values, under which its table shows them too. */
const PLAIN_FIELD = 'value';

/** Rows with fields to ask for: a list of plain values (addresses, tags) has one, `value`. */
const asRows = (list: readonly Json[]): Json[] =>
  list.some(isRecord) ? [...list] : list.map((value) => ({ [PLAIN_FIELD]: value }));

/** The fields to show. Of plain values there is one, whatever name or place in the list was asked for. */
const shownFields = (list: readonly Json[], select: Query['select']): Query['select'] =>
  select && fieldsOf(list).join() === PLAIN_FIELD ? [PLAIN_FIELD] : select;

/** The list a query asks about. A result that is one record is its own only row, for a query of the whole or of fields. */
function pickedOf(json: Json, input: Query): { list: Json[]; label: string } | string {
  const picked = listOf(json, input.path);
  const { body } = unwrapEnvelope(json);
  if (typeof picked !== 'string') return { ...picked, list: asRows(picked.list) };
  const asksRecord = Object.keys(input).every((key) => key === 'handle' || key === 'select');
  return asksRecord && isRecord(body) ? { list: [body], label: 'result' } : picked;
}

/** The rows, groups or count a query with real fields asks for. */
function answerOver(
  picked: { list: Json[]; label: string },
  input: Query,
  budget: number
): QueryAnswer {
  const rows = picked.list.filter((row) => (input.where ?? []).every((c) => matches(row, c)));
  if (input.groupBy) return groupCounts(rows, input.groupBy, rows.length, budget);
  if (input.count) return { ok: true, text: `count: ${rows.length}`, rows: rows.length };
  return rowsAnswer(picked, rows, input, budget);
}
