/** A table of a result is filled by the executor, so its numbers are those of the command (operator's idea, 2026-12-28). */
import { describe, expect, it } from 'vitest';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import { askedCard, cardOfOutput, PresentInputSchema, presentedCard } from '../present-table.js';
import { ResultStore } from '../result-store.js';

const REPOS = [
  {
    name: 'mail',
    running: true,
    disk: { total: '15.6G', used: '9G' },
    tags: ['a', 'b'],
    note: null,
  },
  { name: 'shop', running: false, disk: { total: '4G', used: '1G' }, tags: [], note: null },
];
const store = new ResultStore();
const put = (data: unknown, toolCallId = 'call-1') =>
  store.put('s', {
    ...{ tool: 'repo_list', toolCallId, input: {}, status: 'ok' },
    raw: JSON.stringify({ success: true, command: 'repo list', data }),
  }).handle;
const handle = put(REPOS);
const held = {
  redactor: createSessionRedactor(),
  results: {
    put: (entry: Parameters<ResultStore['put']>[1]) => store.put('s', entry),
    get: (name: string) => store.get('s', name),
    list: () => store.list('s'),
  },
};
const ask = (card: object) => presentedCard({ card: { type: 'table', ...card } }, held);
const run = { toolCallId: 'call-1', handle, filled: true };

describe('a table of a result', () => {
  it('has the cells of the result, and names its run', () => {
    const asked = { columns: ['App', 'Runs', 'Size', 'Tags', 'Note'], result: handle };
    expect(ask({ ...asked, fields: ['name', 'running', 'disk.total', 'tags', 'note'] })).toEqual({
      card: {
        ...{ type: 'table', columns: asked.columns, run: { ...run, nameColumn: 0 } },
        rows: [
          ['mail', 'true', '15.6G', 'a, b', ''],
          ['shop', 'false', '4G', '', ''],
        ],
      },
    });
  });

  it('says which column holds the name, wherever it stands, and none when the table does not show it', () => {
    const columnOf = (fields: string[]) =>
      (ask({ columns: fields, fields, result: handle }) as { card: { run: object } }).card.run;
    expect(columnOf(['running', 'name'])).toEqual({ ...run, nameColumn: 1 });
    expect(columnOf(['running', 'note'])).toEqual(run);
  });

  it('is still read by a page that does not know a newer field of its run', () => {
    const card = { type: 'table', columns: ['App'], rows: [['mail']] };
    const output = { shown: true, card: { ...card, run: { ...run, fromTheFuture: 1 } } };
    expect(cardOfOutput({}, output)).toEqual({ ...card, run });
  });

  it('takes an order, a filter and a number of rows', () => {
    const asked = { columns: ['App'], fields: ['name'], result: handle };
    const rowsOf = (more: object) =>
      (ask({ ...asked, ...more }) as { card: { rows: unknown } }).card.rows;
    expect(rowsOf({ sort: { field: 'disk.total' } })).toEqual([['shop'], ['mail']]);
    expect(rowsOf({ where: [{ field: 'running', op: 'eq', value: true }] })).toEqual([['mail']]);
    expect(rowsOf({ limit: 1 })).toEqual([['mail']]);
  });

  it.each([
    [
      'a field that is not there',
      { fields: ['nam'] },
      /No field nam .* Its fields: name, running, disk\.total/,
    ],
    [
      'a field with several values',
      { fields: ['disk'] },
      /disk holds several values.*disk\.total, disk\.used/,
    ],
    [
      'another number of fields than columns',
      { fields: ['name', 'note'] },
      /one field for each of the 1 columns/,
    ],
    ['a result that is gone', { fields: ['name'], result: 'r99' }, /No stored result r99/],
    ['no fields and no rows', {}, /Name a result and its fields/],
  ])('says what to change for %s', (_what, more, said) => {
    expect(ask({ columns: ['App'], result: handle, ...more })).toEqual({
      problem: expect.stringMatching(said),
    });
  });

  it('falls back to the cells of the model, which do not count as those of the result', () => {
    const rows = [['mail']];
    const card = { type: 'table', columns: ['App'], rows };
    const link = { toolCallId: 'call-1', handle };
    expect(ask({ columns: ['App'], fields: ['nam'], result: handle, rows })).toEqual({
      card: { ...card, run: link },
    });
    expect(ask({ columns: ['App'], result: handle, rows })).toEqual({
      card: { ...card, run: link },
    });
    expect(ask({ columns: ['App'], result: 'r99', rows })).toEqual({ card });
    expect(ask({ columns: ['App'], rows })).toEqual({ card });
  });

  it('names a run by the word of the executor alone, never by that of the model', () => {
    const rows = [['99 GB']];
    const claim = { columns: ['Size'], rows, run: { toolCallId: 'call-9', filled: true } };
    expect(ask(claim)).toEqual({ problem: 'The card does not fit its schema.' });
    expect(cardOfOutput({ card: { type: 'table', ...claim } }, undefined)).toBeNull();
    // A result of another conversation is an unknown one here.
    const other = store.put('other', {
      ...{ tool: 'repo_list', toolCallId: 'call-other', input: {}, status: 'ok' },
      raw: JSON.stringify([{ name: 'theirs' }]),
    });
    for (let count = 0; count < 3; count += 1) put([], `filler-${count}`);
    const foreign = {
      ...held.results,
      get: (name: string) => store.get('s2', name),
      list: () => [],
    };
    const card = { type: 'table', columns: ['A'], result: other.handle, rows };
    const made = presentedCard({ card }, { ...held, results: foreign });
    expect(made).toEqual({ card: { type: 'table', columns: ['A'], rows } });
  });

  it('says when the table is shorter than the result', () => {
    const many = put(
      Array.from({ length: 250 }, (_, index) => ({ name: `app-${index}` })),
      'call-2'
    );
    const made = ask({ columns: ['App'], fields: ['name'], result: many });
    expect(made).toMatchObject({ note: 'The table shows 200 of 250 rows.' });
  });

  it('masks a value the session has learned since', () => {
    const redactor = createSessionRedactor({
      secrets: [{ value: 'tok-9f8e7d6c5b4a', label: 'x' }],
    });
    const secret = put([{ name: 'tok-9f8e7d6c5b4a' }], 'call-3');
    const made = presentedCard(
      { card: { type: 'table', columns: ['A'], fields: ['name'], result: secret } },
      { ...held, redactor }
    );
    expect(JSON.stringify(made)).not.toContain('tok-9f8e7d6c5b4a');
  });
});

describe('the card of a call', () => {
  const input = { card: { type: 'table', columns: ['App'], rows: [['mail']] } };

  it('is the one the tool answered with, else the one that was asked for, and none for a refused one', () => {
    const card = { ...input.card, rows: [['shop']], run };
    expect(cardOfOutput(input, { shown: true, card })).toEqual(card);
    expect(cardOfOutput(input, undefined)).toEqual(input.card);
    expect(cardOfOutput(input, { shown: false, problem: 'x' })).toBeNull();
  });

  it('reads in a later turn as the model could have written it', () => {
    const later = askedCard({ card: { ...input.card, run } });
    expect(later).toEqual(input);
    expect(PresentInputSchema.safeParse(later).success).toBe(true);
    expect(PresentInputSchema.safeParse({ card: { ...input.card, run } }).success).toBe(false);
  });
});

describe('rows that the model copied out without a word about the result', () => {
  const scope = (entries: [tool: string, id: string, data: unknown][]) => {
    const own = new ResultStore();
    const results = {
      put: (entry: Parameters<ResultStore['put']>[1]) => own.put('t', entry),
      get: (name: string) => own.get('t', name),
      list: () => own.list('t'),
    };
    for (const [tool, toolCallId, data] of entries)
      results.put({ tool, toolCallId, input: {}, status: 'ok', raw: JSON.stringify(data) });
    return { results, redactor: createSessionRedactor() };
  };
  const SHOPS = {
    source: 'config',
    repositories: [{ name: 'shop', machine: 'm1', kind: 'original' }],
  };
  const written = (rows: string[][], from: ReturnType<typeof scope>) =>
    (
      presentedCard({ card: { type: 'table', columns: ['App', 'Machine'], rows } }, from) as {
        card: { run?: object };
      }
    ).card.run;

  it('go to the newest run of the command they are from, and do not count as filled', () => {
    const from = scope([
      ['repo_list', 'old', SHOPS],
      ['machine_list', 'other', [{ name: 'm1', ip: '10.0.0.1' }]],
      ['repo_list', 'new', SHOPS],
    ]);
    expect(written([['shop', 'm1']], from)).toEqual({ toolCallId: 'new', handle: 'r3' });
  });

  it('control: a cell of its own, one from another row, a single cell and two commands name no run', () => {
    const two = { repositories: [...SHOPS.repositories, { name: 'mail', machine: 'm2' }] };
    const from = scope([['repo_list', 'a', two]]);
    expect(written([['shop', 'soon m1']], from)).toBeUndefined();
    expect(written([['shop', 'm2']], from)).toBeUndefined();
    expect(written([['shop', '']], from)).toBeUndefined();
    const both = scope([
      ['repo_list', 'a', SHOPS],
      ['repo_status', 'b', SHOPS],
    ]);
    expect(written([['shop', 'm1']], both)).toBeUndefined();
  });
});
