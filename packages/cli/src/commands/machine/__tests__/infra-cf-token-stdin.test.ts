/**
 * `machine infra set --cf-dns-token -` reads the token from stdin (review 06a7632e.1); a literal
 * value is still taken as the token.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stdin = vi.hoisted(() => ({ readStdinValue: vi.fn() }));
vi.mock('../../../utils/stdin.js', () => stdin);

import { withStdinCfDnsToken } from '../infra.js';

describe('withStdinCfDnsToken', () => {
  beforeEach(() => stdin.readStdinValue.mockReset());

  it('reads the token from stdin for `-`, trimmed', async () => {
    stdin.readStdinValue.mockResolvedValue('  cf-secret \n');
    expect(await withStdinCfDnsToken({ cfDnsToken: '-', certEmail: 'a@b.co' })).toEqual({
      cfDnsToken: 'cf-secret',
      certEmail: 'a@b.co',
    });
  });

  it('refuses an empty stdin token', async () => {
    stdin.readStdinValue.mockResolvedValue('  ');
    await expect(withStdinCfDnsToken({ cfDnsToken: '-' })).rejects.toThrow(/cannot be empty/);
  });

  it('keeps a literal value and never touches stdin (control)', async () => {
    expect(await withStdinCfDnsToken({ cfDnsToken: 'literal-token' })).toEqual({
      cfDnsToken: 'literal-token',
    });
    expect(await withStdinCfDnsToken({})).toEqual({});
    expect(stdin.readStdinValue).not.toHaveBeenCalled();
  });
});
