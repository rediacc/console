/**
 * The `present` tool. A table of a command's result is asked for by the handle of that result and the fields it shows: the
 * executor fills the cells from what the command printed, so they are exact and the model does not write them out, and it
 * names the run, on whose card the page shows the table. Cells the model writes itself stay possible, for a table that no
 * single result holds.
 */
import { type AiPresentCard, AiPresentCardSchema } from '@rediacc/shared/cli-contract/wire';
import { type Tool, tool } from 'ai';
import { z } from 'zod';
import { queriedRows, ResultQueryInputSchema, valueAt } from './result-query.js';
import type { ResultScope } from './result-store.js';
import type { Json } from './result-view.js';
import type { FenceRedactor } from './untrusted.js';

const [TableSchema, StatusSchema, ChoicesSchema] = AiPresentCardSchema.options;
const query = ResultQueryInputSchema.pick({ where: true, sort: true, limit: true }).shape;

/** The most rows and characters of a cell that a card holds (the wire schema's own bounds). */
const ROWS_MAX = 200;
const CELL_MAX = 2000;

/** The field of a record that is its name: of an app, a server, a storage. */
const NAME_FIELD = 'name';

/** A table as the model asks for it: the fields of a result, or its own cells. */
const AskedTableSchema = TableSchema.omit({ run: true, rows: true }).extend({
  result: z.string().min(1).max(16).optional(),
  fields: z.array(z.string().min(1).max(200)).min(1).max(20).optional(),
  ...query,
  rows: TableSchema.shape.rows.optional(),
});
type AskedTable = z.infer<typeof AskedTableSchema>;

export const PresentInputSchema = z.strictObject({
  card: z.discriminatedUnion('type', [AskedTableSchema, StatusSchema, ChoicesSchema]),
});

const DESCRIPTION = [
  'Shows the user a structured answer: a table, a status line, or choice chips to pick from. Runs nothing.',
  "For a table of a command's result name its handle in result and in fields one field for each column, dotted for nested ones, and leave rows out: the cells are filled from the result. where, sort and limit work as in result_query. A short result is named too, and a field that the view says is the same in every row is a field like the others. Write rows only for a table that no single result holds.",
].join(' ');

/** What a table is filled from: the results of this conversation, read through its redactor. */
interface Held {
  results: ResultScope;
  redactor: FenceRedactor;
}

type Filled = { card: AiPresentCard; note?: string } | { problem: string };

/** One cell, or the fields to name in its place. */
function cellOf(value: Json | undefined, field: string): { text: string } | { problem: string } {
  if (value === null || value === undefined) return { text: '' };
  if (typeof value !== 'object') return { text: String(value).slice(0, CELL_MAX) };
  if (Array.isArray(value)) {
    const isPlain = value.every((one) => one === null || typeof one !== 'object');
    const text = isPlain ? value.map((one) => String(one ?? '')).join(', ') : String(value.length);
    return { text: text.slice(0, CELL_MAX) };
  }
  const inner = Object.keys(value).map((key) => `${field}.${key}`);
  return { problem: `${field} holds several values. Name one of them: ${inner.join(', ')}.` };
}

/** The cells of one row, or what to change about a field. */
function cellsOf(row: Json, fields: readonly string[]): { cells: string[] } | { problem: string } {
  const cells: string[] = [];
  for (const field of fields) {
    const cell = cellOf(valueAt(row, field), field);
    if ('problem' in cell) return cell;
    cells.push(cell.text);
  }
  return { cells };
}

/** The run of a result this conversation holds, as the page finds its card; none for any other handle. */
function runOf(results: ResultScope | undefined, handle: string | undefined) {
  const toolCallId = handle === undefined ? undefined : results?.get(handle)?.toolCallId;
  return toolCallId ? { toolCallId, handle } : undefined;
}

function filledTable(asked: AskedTable, { results, redactor }: Held): Filled {
  const { columns, fields = [], result: handle = '', where, sort } = asked;
  if (fields.length !== columns.length) {
    return { problem: `Name one field for each of the ${columns.length} columns.` };
  }
  const limit = Math.min(asked.limit ?? ROWS_MAX, ROWS_MAX);
  const found = queriedRows(results, { handle, select: fields, where, sort, limit }, redactor);
  if ('problem' in found) return found;
  const rows: string[][] = [];
  for (const row of found.rows) {
    const made = cellsOf(row, fields);
    if ('problem' in made) return made;
    rows.push(made.cells);
  }
  const run = runOf(results, handle);
  const nameColumn = fields.indexOf(NAME_FIELD);
  const filled = { filled: true as const, ...(nameColumn < 0 ? {} : { nameColumn }) };
  const isCut = asked.limit === undefined && found.total > rows.length;
  return {
    card: { type: 'table', columns, rows, ...(run ? { run: { ...run, ...filled } } : {}) },
    ...(isCut ? { note: `The table shows ${rows.length} of ${found.total} rows.` } : {}),
  };
}

/** The texts of the values of one record, those of a group in it included. */
function textsOf(record: Json, field = ''): string[] {
  const cell = cellOf(record, field);
  if ('text' in cell) return [cell.text];
  return Object.values(record as Record<string, Json>).flatMap((value) => textsOf(value));
}

/** Whether every row of a table that the model wrote has its cells from one record of a result. */
function isWrittenFrom(rows: readonly string[][], records: readonly Json[]): boolean {
  const known = records.map((record) => new Set(textsOf(record)));
  return rows.every((row) => {
    const cells = row.filter((cell) => cell !== '');
    return cells.length > 1 && known.some((texts) => cells.every((cell) => texts.has(cell)));
  });
}

/**
 * The result that the rows of the model are from when it names none: a short one it copies out by hand. The newest of one
 * command; rows that fit the results of two commands say nothing certain.
 */
function sourceOf(rows: readonly string[][], held: Held | undefined): string | undefined {
  if (!held || rows.length === 0) return undefined;
  const fitting = held.results.list().filter(({ handle }) => {
    const found = queriedRows(held.results, { handle }, held.redactor);
    return 'rows' in found && isWrittenFrom(rows, found.rows);
  });
  return new Set(fitting.map(({ tool: name }) => name)).size === 1
    ? fitting.at(-1)?.handle
    : undefined;
}

/** The table with the cells of the model, beside the run they are from. */
function writtenTable({ columns, rows, result }: AskedTable, held?: Held): Filled {
  if (!rows) return { problem: 'Name a result and its fields, or write the rows.' };
  const run = runOf(held?.results, result ?? sourceOf(rows, held));
  return { card: { type: 'table', columns, rows, ...(run ? { run } : {}) } };
}

/** The card a call shows, or what to change in it. */
export function presentedCard(input: unknown, held?: Held): Filled {
  const parsed = PresentInputSchema.safeParse(input);
  if (!parsed.success) return { problem: 'The card does not fit its schema.' };
  const { card } = parsed.data;
  if (card.type !== 'table') return { card };
  if (held && card.result !== undefined && card.fields) {
    const filled = filledTable(card, held);
    // What the model wrote stands in where the result cannot fill the table.
    if ('card' in filled || !card.rows) return filled;
  }
  return writtenTable(card, held);
}

/** A copy of a record without one field. */
const without = (record: object, field: string) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== field));

/** What the call answers: `card` is for the page, and the model reads the rest, which is nothing it could take for data. */
interface Shown {
  shown: boolean;
  problem?: string;
  note?: string;
  card?: AiPresentCard;
}

/** The tool of one turn; without `held` results a table has the cells of the model. */
export function presentTool(held?: Held): Tool<z.infer<typeof PresentInputSchema>, Shown> {
  return tool({
    description: DESCRIPTION,
    inputSchema: PresentInputSchema,
    execute: (input): Promise<Shown> => {
      const made = presentedCard(input, held);
      return Promise.resolve(
        'problem' in made ? { shown: false, ...made } : { shown: true, ...made }
      );
    },
    toModelOutput: ({ output }) => ({ type: 'json', value: without(output, 'card') }),
  });
}

/** The card of an answered call, or null for one that showed none. */
export function cardOfOutput(input: unknown, output: unknown): AiPresentCard | null {
  const told = (output ?? {}) as { shown?: boolean; card?: unknown };
  if (told.shown === false) return null;
  const shown = AiPresentCardSchema.safeParse(told.card);
  if (shown.success) return shown.data;
  const made = presentedCard(input);
  return 'card' in made ? made.card : null;
}

/** The input of an earlier call as the model could have written it: the run is the executor's word, which its schema refuses. */
export function askedCard(input: Record<string, unknown>): Record<string, unknown> {
  const { card } = input;
  if (typeof card !== 'object' || card === null || !Object.hasOwn(card, 'run')) return input;
  return { ...input, card: without(card, 'run') };
}
