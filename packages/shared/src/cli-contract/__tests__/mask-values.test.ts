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

  it('leaves a value that is too short to be told from a word', () => {
    expect(maskParams(ENTRY, { cmd: 'echo admin' }, ['admin', ''])).toEqual({ cmd: 'echo admin' });
  });

  it('control: masking by name is unchanged, with values and without', () => {
    const params = { token: 'abc', cmd: `echo ${SECRET}`, 'api-token': 'x', count: 3, on: true };
    const byName = { token: MASKED, 'api-token': MASKED, count: 3, on: true };
    expect(maskParams(ENTRY, params)).toEqual({ ...byName, cmd: `echo ${SECRET}` });
    expect(maskParams(ENTRY, params, [SECRET])).toEqual({ ...byName, cmd: `echo ${MASKED}` });
  });
});
