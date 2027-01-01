import { describe, expect, it } from 'vitest';
import { isCurrentVaultClient, VAULT_CLIENT_VERSION } from '../vault-client.js';

/** The header decides whether a page may change a vault key: anything but a plain current number is an old page. */
describe('isCurrentVaultClient', () => {
  it('takes this version and a later one', () => {
    for (const version of [VAULT_CLIENT_VERSION, VAULT_CLIENT_VERSION + 1, 9999]) {
      expect(isCurrentVaultClient(String(version)), String(version)).toBe(true);
    }
  });

  it('refuses a missing, empty, older, malformed or oversized one', () => {
    const older = String(VAULT_CLIENT_VERSION - 1);
    const refused = [
      undefined,
      '',
      ' ',
      '0',
      older,
      '-2',
      '+2',
      '2.0',
      '2.5',
      '2e3',
      '0x2',
      ' 2',
      '2 ',
      '2\n',
      '2, 1',
      'two',
      'NaN',
      'Infinity',
      '٢',
      '10000',
      '9'.repeat(400),
    ];
    for (const value of refused) expect(isCurrentVaultClient(value), String(value)).toBe(false);
  });
});
