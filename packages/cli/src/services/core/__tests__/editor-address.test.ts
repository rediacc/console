import { describe, expect, it } from 'vitest';
import { editorAddress } from '../vscode-server-remote.js';

describe('where the editor of an app listens', () => {
  it.each([
    ['2816', '127.0.11.1'],
    ['133568', '127.2.9.193'],
  ])('network %s: its first address, %s', (networkId, address) => {
    expect(editorAddress(networkId)).toBe(address);
  });

  it.each([[undefined], [''], ['x'], ['16777216'], ['-2']])(
    'refuses the network %s',
    (networkId) => {
      expect(() => editorAddress(networkId)).toThrow();
    }
  );
});
