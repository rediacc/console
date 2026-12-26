/**
 * The one search over our public knowledge: every CLI command and the English docs, as built by
 * packages/ai-knowledge/scripts/build-search-index.ts. The AI chat and both MCP servers answer from it, so they
 * say the same. It holds no data of a customer. The index is read once, when somebody first searches.
 */
import { createKnowledgeSearch, type KnowledgeSearch } from './search.js';

export const publicKnowledge: KnowledgeSearch = createKnowledgeSearch(async () => {
  const module = await import('./search-index.generated.json', { with: { type: 'json' } });
  return module.default as unknown;
});
