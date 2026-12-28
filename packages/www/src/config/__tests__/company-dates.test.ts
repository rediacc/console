import { expect, it } from 'vitest';
import { COMPANY_REGISTERED_ON } from '../company-dates';

it('knows the day on which the company of the legal record was registered', () => {
  // Undefined means that the record names another company: look its date up in the public register.
  expect(COMPANY_REGISTERED_ON).toBe('2025-11-03');
});
