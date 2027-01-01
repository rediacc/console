import { describe, expect, it } from 'vitest';
import { safeUrl } from '../safe-url';

describe('safeUrl', () => {
  it('passes http and https URLs through normalised', () => {
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeUrl('http://example.com')).toBe('http://example.com/');
  });

  it('refuses javascript, data, file and relative values', () => {
    for (const v of [
      'javascript:alert(1)',
      'data:text/html,x',
      'file:///etc/passwd',
      '/relative',
      'not a url',
    ]) {
      expect(safeUrl(v)).toBeNull();
    }
  });

  it('refuses null and empty', () => {
    expect(safeUrl(null)).toBeNull();
    expect(safeUrl('')).toBeNull();
  });
});
