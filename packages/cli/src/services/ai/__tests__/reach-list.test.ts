/** The list of what can be reached, as an AI reads it: cut to the caller, the most open first, and never a way to open. */

import { type ExposureRow, parseExposureRow } from '@rediacc/shared/exposure';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { REACH_TOOL, reachText, reachTool, rowsWithin } from '../tools/reach-list.js';

const row = (over: Partial<ExposureRow>): ExposureRow => ({
  ...{ machine: 'web1', repository: 'shop', guid: 'g-1', address: 'shop.example.com' },
  ...{ kind: 'http', state: 'public', source: 'app' },
  ...over,
});
const ROWS: ExposureRow[] = [
  row({ repository: 'wiki', address: 'wiki.example.com', state: 'login', source: 'default' }),
  row({ by: 'anna@example.com' }),
  row({
    ...{ repository: 'shop:trial', copyOf: 'shop', address: 'shop-fork-trial.example.com' },
    ...{ state: 'closed', source: 'person', by: 'anna@example.com' },
  }),
  row({ repository: 'mail', address: '25/tcp', kind: 'tcp' }),
  row({
    ...{ machine: 'db1', repository: 'ledger', address: 'ledger.internal.example.com' },
    ...{ state: 'private', source: 'person' },
  }),
  row({
    ...{ repository: 'chat', address: 'chat.example.com', stillPublic: ['/hook'] },
    advisories: { open: 2, worst: 'exposed' },
  }),
];
const read = (rows: ExposureRow[], limits?: Parameters<typeof reachText>[1]) =>
  JSON.parse(reachText(rows, limits));

describe('the rows a caller may see', () => {
  it('are all of them without a limit', () => {
    expect(rowsWithin(ROWS, undefined)).toEqual(ROWS);
  });

  it('are those of its machine, and the text names no other', () => {
    const text = reachText(ROWS, { machines: ['db*'] });
    expect(JSON.parse(text).addresses.map(({ app }: { app: string }) => app)).toEqual(['ledger']);
    for (const word of ['web1', 'shop', 'wiki', 'mail', 'chat']) expect(text).not.toContain(word);
    expect(JSON.parse(text).total).toEqual({ private: 1 });
  });

  it('are those of its apps: an original by its name, a copy only by its own', () => {
    const names = (repos: string[]) =>
      rowsWithin(ROWS, { repos }).map(({ repository }) => repository);
    expect(names(['shop'])).toEqual(['shop']);
    expect(names(['shop:trial'])).toEqual(['shop:trial']);
    expect(names(['shop*'])).toEqual(['shop', 'shop:trial']);
    expect(names([])).toEqual([]);
  });

  it('say nothing of an original outside, nor who set a state', () => {
    const [copy] = rowsWithin(ROWS, { repos: ['shop:trial'] });
    expect(copy).not.toHaveProperty('copyOf');
    expect(JSON.stringify(rowsWithin(ROWS, { repos: ['shop*'] }))).not.toContain('anna');
    expect(rowsWithin(ROWS, { repos: ['shop*'] })[1]?.copyOf).toBe('shop');
  });

  it('a machine and an app both have to fit', () => {
    expect(rowsWithin(ROWS, { machines: ['db1'], repos: ['shop'] })).toEqual([]);
  });
});

describe('the answer', () => {
  it('starts with what is open, a known hole first, and says why in words', () => {
    const { addresses, total } = read(ROWS);
    expect(addresses.map(({ app }: { app: string }) => app)).toEqual([
      ...['chat', 'mail', 'shop', 'wiki', 'ledger', 'shop:trial'],
    ]);
    expect(total).toEqual({ public: 3, login: 1, private: 1, closed: 1 });
    expect(addresses[0]).toMatchObject({ openSecurityHoles: 2, stillPublic: ['/hook'] });
    expect(addresses[1]).toMatchObject({ kind: 'tcp', address: '25/tcp' });
    expect(addresses[3].why).toContain('default');
  });

  it('what this version cannot read stands first and is said to be possibly open, never closed', () => {
    const rows = [
      row({}),
      parseExposureRow({ ...row({ repository: 'odd' }), state: 'half-open' }),
      parseExposureRow({ ...row({ repository: 'moon' }), source: 'moon' }),
      parseExposureRow({ ...row({ repository: 'port', kind: 'tcp' }), state: 'login' }),
    ];
    const { addresses, total, meaning } = read(rows);
    // The one whose reason alone is not known keeps its state.
    expect(total).toEqual({ unknown: 2, public: 2 });
    expect(addresses.map(({ state }: { state: string }) => state)).toEqual([
      ...['unknown', 'unknown', 'public', 'public'],
    ]);
    expect(addresses.find(({ app }: { app: string }) => app === 'moon').why).toContain('not know');
    expect(meaning.unknown).toContain('may be open');
    expect(JSON.stringify(addresses)).not.toMatch(/closed|half-open/);
  });

  it('tells an AI that only the person opens, and names what a login breaks', () => {
    expect(read(ROWS).note).toMatch(/user alone.*never offer/);
    expect(read(ROWS).note).toContain('phone apps');
  });

  it('is short for many apps and says how many are missing', () => {
    const many = Array.from({ length: 90 }, (_, n) => row({ repository: `app${n}` }));
    const text = reachText(many, undefined);
    expect(JSON.parse(text).notShown).toBe(30);
    expect(text.length).toBeLessThan(12_000);
  });

  it('is one sentence where nothing has an address', () => {
    expect(read([]).addresses).toEqual([]);
  });
});

it('the tool hands out the cut list, fenced as text of others', async () => {
  const tools = reachTool({
    rows: () => Promise.resolve(ROWS),
    limits: { machines: ['db1'] },
    redactor: createRedactor(),
  });
  const run = tools[REACH_TOOL]?.execute;
  const result = await run?.({}, { toolCallId: 'c', messages: [] } as never);
  const { output } = result as { output: string };
  expect(output).toContain('ledger');
  expect(output).not.toContain('shop');
  expect(output).toMatch(/UNTRUSTED/);
});
