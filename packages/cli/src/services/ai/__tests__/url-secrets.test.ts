/** What opens an address stays out of an error text; the address itself is told. */
import { expect, it } from 'vitest';
import { withoutUrlSecrets } from '../url-secrets.js';

it.each([
  ['no route to https://user:pw@host.test:8443/v1', 'no route to https://host.test:8443/v1'],
  ['GET http://host.test/v1?key=abc&x=1 failed', 'GET http://host.test/v1 failed'],
  ['"https://token@host.test/v1?a=b"', '"https://host.test/v1"'],
  // Controls: an address without a secret, a mail address and a question stay as they are.
  ['no route to https://host.test/v1', 'no route to https://host.test/v1'],
  ['write to help@host.test, will you?', 'write to help@host.test, will you?'],
  ['https://host.test/@scope/name', 'https://host.test/@scope/name'],
])('%s', (text, told) => {
  expect(withoutUrlSecrets(text)).toBe(told);
});
