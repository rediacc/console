import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';
import { describe, expect, it } from 'vitest';
import { ENTITY_TOKEN_FIELDS, resolveEntityTokens } from '../entity-token-values.mjs';

describe('resolveEntityTokens', () => {
  it('replaces every entity token with the generated record value', () => {
    for (const field of ENTITY_TOKEN_FIELDS as (keyof typeof LEGAL_ENTITY)[]) {
      expect(resolveEntityTokens(`a {{${field}}} b`)).toBe(`a ${LEGAL_ENTITY[field]} b`);
    }
  });

  it('leaves text with no token, and an unknown token, untouched', () => {
    expect(resolveEntityTokens('plain')).toBe('plain');
    expect(resolveEntityTokens('{{nope}} {{limit:FREE.x}}')).toBe('{{nope}} {{limit:FREE.x}}');
  });
});
