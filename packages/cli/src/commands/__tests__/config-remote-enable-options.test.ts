/** The `enable` flags reach finalize through enableOptions: --name passes through, an omitted one defaults to the config's own name. */

import { describe, expect, it } from 'vitest';
import { enableOptions } from '../config-remote.js';

describe('enableOptions', () => {
  it('passes --name through', () => {
    expect(enableOptions({ name: 'prod' }, 'cfg').name).toBe('prod');
  });

  it('defaults an omitted name to the config name', () => {
    expect(enableOptions({}, 'cfg').name).toBe('cfg');
  });

  it('control: force and config id are carried, and an absent config id is not', () => {
    expect(enableOptions({ force: true, configId: 'x' }, 'cfg')).toMatchObject({
      force: true,
      configId: 'x',
    });
    expect('configId' in enableOptions({}, 'cfg')).toBe(false);
    expect(enableOptions({}, 'cfg').force).toBe(false);
  });
});
