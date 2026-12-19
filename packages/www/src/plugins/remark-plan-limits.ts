import type { Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';
import { resolveEntityTokens } from './entity-token-values.mjs';
import { PLAN_LIMIT_FIELDS, planLimitValue, resolvePlanLimits } from './plan-limit-values.mjs';

/**
 * Resolves `{{limit:<PLAN>.<field>}}` in docs prose to the number in the one plan-limit table
 * (packages/shared/src/subscription/plan-limit-table.ts), so a docs page that uses a placeholder
 * never carries a digit that can drift. (The en.json pricing cells are typed copy, held to the table by a test.) An unknown plan or field throws and fails the build.
 * It also resolves the contracting entity's tokens (`{{legalName}}`, `{{registryCode}}`, `{{registerName}}`, `{{vatNumber}}`, `{{registeredAddress}}`, `{{addressLine1}}`, `{{addressLine2}}`) from the generated entity record. The resolution lives in `./plan-limit-values.mjs`, which the search-index generator shares.
 */

export { PLAN_LIMIT_FIELDS, planLimitValue };

export function remarkPlanLimits() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text) => {
      node.value = resolveEntityTokens(resolvePlanLimits(node.value));
    });
  };
}
