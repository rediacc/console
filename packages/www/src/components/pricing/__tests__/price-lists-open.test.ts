/** Which price lists the website offers: the answer of the account server, and what happens without one. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { loadOpenLists } from '../../../utils/open-lists';
import { visitor } from './price-lists-test-kit';

describe('the lists that are switched on', () => {
  const answer = (body: unknown, ok = true) =>
    vi.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) })) as never;

  it('open the currency field of the menu', async () => {
    const { place } = visitor('HU');
    await place.ready();
    await loadOpenLists(place, answer({ lists: ['huf', 'usd'] }));
    expect(place.state().currency).toMatchObject({ currency: 'huf', open: ['huf', 'eur', 'usd'] });
    place.chooseCurrency('usd');
    expect(place.state().currency.currency).toBe('usd');
  });

  it('begin with the one that the server names where the usual one does not arrive', async () => {
    const { place } = visitor('RS');
    await place.ready();
    const lists = ['eur', 'usd', 'gbp'];
    await loadOpenLists(place, answer({ lists, firstLists: { RS: 'eur' } }));
    expect(place.state().currency).toMatchObject({ currency: 'eur', open: ['eur', 'usd'] });
  });

  it('stand in the field of the answer that the account server sends', () => {
    const dto = new URL('../../../../../../private/account/src/dto/vat.dto.ts', import.meta.url);
    const [, answer = ''] = readFileSync(dto, 'utf8').split('export const publicVatResponse');
    expect(answer).toContain('lists: z.array(z.enum(LIST_CURRENCIES))');
  });

  it('are none without an answer that names one', async () => {
    for (const [body, ok] of [
      [{ lists: [] }, true],
      [{ lists: ['xyz'] }, true],
      [{}, true],
      [{ lists: ['gbp'] }, false],
    ] as const) {
      const { place } = visitor('GB');
      await place.ready();
      await loadOpenLists(place, answer(body, ok));
      expect(place.state().currency.open).toEqual(['eur']);
    }
  });

  it('are asked for again after the server did not answer', async () => {
    const { place } = visitor('GB');
    const answers = [
      { ok: false, json: () => Promise.resolve({}) },
      { ok: true, json: () => Promise.resolve({ lists: ['gbp'] }) },
    ];
    const fetchImpl = vi.fn(() => Promise.resolve(answers.shift())) as never;
    await loadOpenLists(place, fetchImpl);
    expect(place.currencyFor('GB').currency).toBe('eur');
    await loadOpenLists(place, fetchImpl);
    expect(place.currencyFor('GB').currency).toBe('gbp');
    await loadOpenLists(place, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('are asked for when the menu opens, and no page without prices carries their tables', () => {
    const read = (path: string) =>
      readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');
    expect(read('components/place-menu/PlacePanel.tsx')).toContain('loadOpenLists(');
    // The menu stands on every page; the nine tables would come along, now or behind an import().
    for (const path of [
      'components/PlaceMenu.tsx',
      'components/place-menu/PlacePanel.tsx',
      'utils/place-store.ts',
      'utils/open-lists.ts',
    ]) {
      expect(read(path), path).not.toMatch(/subscription\/(?:price-lists|eur-prices|constants)'/);
    }
  });
});
