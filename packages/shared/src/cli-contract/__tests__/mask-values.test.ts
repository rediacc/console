/** Known secret values inside a free text: masked where they stand, with the rest of the text kept. */
import { describe, expect, it } from 'vitest';
import { MASKED, maskParams } from '../mask.js';
import type { ContractCommand } from '../types.js';

const ENTRY = {
  options: [{ long: 'token', sensitive: true }, { long: 'cmd' }, { long: 'env' }],
  positionals: [{ name: 'ref' }],
} as unknown as ContractCommand;
const SECRET = 'hunter2-hunter2';

describe('maskParams with the values of the session', () => {
  it('masks a known value inside a free text and keeps the rest of the command', () => {
    const params = { cmd: `mysql -u root -p${SECRET} -e "select 1"`, ref: 'shop' };
    expect(maskParams(ENTRY, params, [SECRET])).toEqual({
      cmd: `mysql -u root -p${MASKED} -e "select 1"`,
      ref: 'shop',
    });
  });

  it('masks every place, in lists and objects too', () => {
    const params = { env: [`A=${SECRET}`, { note: `${SECRET} and ${SECRET}` }] };
    expect(maskParams(ENTRY, params, [SECRET])).toEqual({
      env: [`A=${MASKED}`, { note: `${MASKED} and ${MASKED}` }],
    });
  });

  it('masks the longer of two values first, so no rest of it is left', () => {
    const params = { cmd: `x ${SECRET}-long y` };
    expect(maskParams(ENTRY, params, [SECRET, `${SECRET}-long`])).toEqual({
      cmd: `x ${MASKED} y`,
    });
  });

  it('masks a short value where it stands alone or behind a one-letter option, and not inside a word', () => {
    const masked = (cmd: string, ...secrets: string[]) => maskParams(ENTRY, { cmd }, secrets).cmd;
    expect(masked('login admin', 'admin', '')).toBe(`login ${MASKED}`);
    expect(masked('mysql -p1234 --pin=1234 "1234"', '1234')).toBe(
      `mysql -p${MASKED} --pin=${MASKED} "${MASKED}"`
    );
    expect(masked('administrator 12345 x-p1234', 'admin', '1234')).toBe(
      'administrator 12345 x-p1234'
    );
    // A value is text, never a pattern.
    expect(masked('echo a.c abc', 'a.c')).toBe(`echo ${MASKED} abc`);
    expect(masked('echo a$&b($1) x', 'a$&b($1)')).toBe(`echo ${MASKED} x`);
  });

  it('masks a number that is, or holds, a known value, and leaves every other one a number', () => {
    const params = { env: [1234, 98765432, 7], count: 1234, on: true };
    expect(maskParams(ENTRY, params, ['1234', '765432'])).toEqual({
      env: [MASKED, MASKED, 7],
      count: MASKED,
      on: true,
    });
  });

  it('control: masking by name is unchanged, with values and without', () => {
    const params = { token: 'abc', cmd: `echo ${SECRET}`, 'api-token': 'x', count: 3, on: true };
    const byName = { token: MASKED, 'api-token': MASKED, count: 3, on: true };
    expect(maskParams(ENTRY, params)).toEqual({ ...byName, cmd: `echo ${SECRET}` });
    expect(maskParams(ENTRY, params, [SECRET])).toEqual({ ...byName, cmd: `echo ${MASKED}` });
  });
});
