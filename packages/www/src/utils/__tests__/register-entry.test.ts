import { describe, expect, it } from 'vitest';
import { registerEntryUrlOf } from '../register-entry';

describe('registerEntryUrlOf', () => {
  it('links the Estonian register for an Estonian company with a number', () => {
    expect(
      registerEntryUrlOf({ legalName: 'Example OÜ', countryCode: 'EE', registryCode: '12345678' })
    ).toBe('https://ariregister.rik.ee/eng/company/12345678/Example-O%C3%9C');
  });

  it('links nothing for another country or without a number', () => {
    expect(
      registerEntryUrlOf({ legalName: 'Example Ltd', countryCode: 'XX', registryCode: 'FIX 1234' })
    ).toBeUndefined();
    expect(registerEntryUrlOf({ legalName: 'Example OÜ', countryCode: 'EE' })).toBeUndefined();
  });
});
