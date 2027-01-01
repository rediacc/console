import { describe, expect, it } from 'vitest';
import { errorToAttributes } from '../error-attributes.js';

const TOKEN = 'rdt_0123456789abcdef0123';

describe('errorToAttributes', () => {
  it('scrubs the message and the stack', () => {
    const sent = errorToAttributes(new TypeError(`refused ${TOKEN} of a.person@example.com`));
    expect(sent['error.type']).toBe('TypeError');
    expect(sent['error.message']).toContain('refused');
    expect(sent['error.stack']).toContain('refused');
    expect(JSON.stringify(sent)).not.toMatch(/rdt_|a\.person/);
  });

  it('scrubs a thrown value that is not an error', () => {
    expect(errorToAttributes(`refused ${TOKEN}`)['error.message']).not.toContain('rdt_');
  });

  it('cleans before it cuts, so a secret at the cut is still recognised', () => {
    const error = new Error('x');
    error.stack = `${'a '.repeat(495)}${TOKEN}`;
    expect(errorToAttributes(error)['error.stack']).not.toContain('rdt_');
    expect(errorToAttributes(error)['error.stack'].length).toBeLessThanOrEqual(1000);
  });

  it('uses the cleaner of the caller', () => {
    expect(errorToAttributes(new Error('abc'), () => 'cleaned')['error.message']).toBe('cleaned');
  });
});
