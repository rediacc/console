import { expect, it } from 'vitest';
import { flattenRow, tableShape } from '../result-view.js';

it('shows the values of a short list, not their number', () => {
  expect(flattenRow({ id: 'RDC-1', cves: ['CVE-2026-31337'] })).toEqual({
    id: 'RDC-1',
    cves: 'CVE-2026-31337',
  });
  expect(flattenRow({ ports: [80, 443], tags: [] })).toEqual({ ports: '80, 443', tags: '' });
  expect(flattenRow({ infra: { domains: ['a.example', 'b.example'] } })).toEqual({
    'infra.domains': 'a.example, b.example',
  });
});

it('counts the rest of a long list, and a list of objects', () => {
  const many = Array.from({ length: 40 }, (_, i) => `CVE-2026-${10000 + i}`);
  const { cves } = flattenRow({ cves: many });
  expect(cves).toBe('CVE-2026-10000, CVE-2026-10001, CVE-2026-10002 (+37 more)');
  expect(flattenRow({ containers: [{ name: 'web' }, { name: 'db' }] })).toEqual({
    containers: '[2]',
  });
  expect(flattenRow({ notes: ['x'.repeat(200)] })).toEqual({ notes: '[1]' });
});

it('a list that differs between rows is a column of its own', () => {
  const { columns, shared } = tableShape([
    { id: 'RDC-1', cves: ['CVE-2026-31337'], kev: false },
    { id: 'RDC-2', cves: ['CVE-2026-24242'], kev: false },
  ]);
  expect(columns).toContain('cves');
  expect(shared).toEqual([['kev', 'false']]);
});
