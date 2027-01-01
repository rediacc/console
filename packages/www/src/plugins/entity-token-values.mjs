import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';

/**
 * The value side of the `{{legalName}}`-style docs placeholder, shared by the remark plugin
 * (`remark-plan-limits.ts`, the rendered page) and the search-index generator. A docs page that states
 * the contracting entity writes the token, so no entity value is typed into a page and the
 * `check:ci-literal-sources` R6 rule finds none. The names are the ones `legal-tokens.ts` gives the legal pages.
 */
export const ENTITY_TOKEN_FIELDS = [
  'legalName',
  'registryCode',
  'registerName',
  'vatNumber',
  'registeredAddress',
  'addressLine1',
  'addressLine2',
];

const TOKEN_RE = new RegExp(`\\{\\{(${ENTITY_TOKEN_FIELDS.join('|')})\\}\\}`, 'g');

/**
 * Replace every entity token in `text` with the value of the generated entity record.
 * @param {string} text
 * @returns {string}
 */
export function resolveEntityTokens(text) {
  if (!text.includes('{{')) return text;
  return text.replace(TOKEN_RE, (_m, field) => LEGAL_ENTITY[field]);
}
