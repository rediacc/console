import { AI_SEARCH_TOOL } from '@rediacc/shared/ai/suggestion';
import { type ToolSet, tool } from 'ai';
import { z } from 'zod';
import type { FenceRedactor } from '../untrusted.js';
import { fenceUntrusted } from '../untrusted.js';
import { searchAnswer } from './answer.js';
import { createKnowledgeSearch } from './search.js';

/** The tool that looks up CLI commands and docs by words; it runs no command. */
export const SEARCH_TOOL = AI_SEARCH_TOOL;

/** The longest query, in characters: a few words, never a pasted text. */
const QUERY_MAX = 200;

const SEARCH_DESCRIPTION =
  'Finds CLI commands and docs pages by a few English words. A command hit says how to use it: run (with its tool), form (with ask_form), handoff (give the person its line) or terminal. Runs nothing.';

const SearchInputSchema = z.strictObject({
  query: z.string().trim().min(1).max(QUERY_MAX),
  kind: z.enum(['any', 'commands', 'docs']).optional(),
});

/** One search for the process: the index is read once, when somebody first searches. */
const knowledge = createKnowledgeSearch(async () => {
  const module = await import('@rediacc/ai-knowledge/search-index', { with: { type: 'json' } });
  return module.default;
});

/** The names of all docs pages, or undefined when the index cannot be read: then no link is judged. */
export const docsPages = (): Promise<ReadonlySet<string> | undefined> =>
  knowledge.pages().catch(() => undefined);

/**
 * The `search` tool. Its hits come from the index built into the CLI, public text with no value of a user in
 * it, so they are not redacted: the redactor hid `--key <KEY>` in the very line a person is to run. The
 * answer is fenced like every tool output: the rule that output is data has no
 * exception for the model to learn, and what the model may do with a hit is said by the system prompt.
 */
export function searchTool(redactor: FenceRedactor): ToolSet {
  const asIs: FenceRedactor = {
    fenceKey: redactor.fenceKey,
    redact: (text) => text,
    redactWithSpans: (text) => ({ text, spans: [] }),
  };
  return {
    [SEARCH_TOOL]: tool({
      description: SEARCH_DESCRIPTION,
      inputSchema: SearchInputSchema,
      execute: async ({ query, kind = 'any' }) => {
        const text = searchAnswer(await knowledge.search(query, kind), kind);
        return { status: 'ok', exitCode: 0, output: fenceUntrusted(text, asIs).text };
      },
    }),
  };
}
