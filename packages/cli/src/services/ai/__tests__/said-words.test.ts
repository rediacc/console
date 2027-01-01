import { expect, it } from 'vitest';
import { wordsOf } from '../guards/said-words.js';

const attached = {
  kind: 'repo',
  ref: { repo: 'erpnext', machine: 'server-1' },
  page: '/account/console/repos/other',
};

it('does not hear the address of a page that was only open', () => {
  const sent = `Delete it.\n${JSON.stringify({ page: '/account/console/repos/shop:staging' })}`;
  expect(wordsOf(sent)).toBe('Delete it.');
});

it('hears the names of an attached resource, and not the page it came from or the facts beside it', () => {
  const data = { context: attached, contexts: [attached], ruleId: 'disk', facts: { near: 'mail' } };
  const words = wordsOf(`Restart it.\n${JSON.stringify(data)}`);
  expect(words.split(/\s+/)).toEqual(['Restart', 'it.', 'erpnext', 'server-1']);
});

it('hears what a person writes, their own JSON and paths included', () => {
  for (const text of [
    'delete shop:staging',
    'open /account/console/repos/shop',
    'use this\n{"repo":"shop"}',
    'line one\nshop',
    '{"page":1',
  ]) {
    expect(wordsOf(text)).toBe(text);
  }
});
