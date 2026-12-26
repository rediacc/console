/**
 * The sample chat a solution page's hero plays (the solution page template, SolutionTemplate.astro), resolved on
 * the server from src/data/sample-chats/solutions/. Kept apart from player-chats.ts so tests and config checks can
 * import it without the shared UI package.
 */
import type { SampleChat } from '../../data/sample-chats';

/** A solution page's chat file: a full chat, or a ref to a chat of the parent folder with the page's own intent. */
type SolutionFile =
  SampleChat | { slug: string; ref: string; intent: NonNullable<SampleChat['intent']> };

// Validated by src/data/sample-chats/solutions/__tests__ (the shapes and every command), so not parsed again here. A sector page's chat (/<lang>/industries/<slug>) lives in sectors/, one file per sector, and a persona page's own chat (one not told by a solution page, config/persona-pages.ts) in personas/; both take the same two shapes and pass the same tests, and no slug is in two folders.
const SOLUTION_FILES = {
  ...import.meta.glob<SolutionFile>('../../data/sample-chats/solutions/*.json', {
    eager: true,
    import: 'default',
  }),
  ...import.meta.glob<SolutionFile>('../../data/sample-chats/sectors/*.json', {
    eager: true,
    import: 'default',
  }),
  ...import.meta.glob<SolutionFile>('../../data/sample-chats/personas/*.json', {
    eager: true,
    import: 'default',
  }),
};

/**
 * The sample chat a solution, sector or persona page's hero plays
 * (src/data/sample-chats/{solutions,sectors,personas}/<slug>.json):
 * the file's own chat, or the chat it refers to carrying the page's intent. Undefined when the page has no chat.
 */
export function solutionSampleChat(
  slug: string,
  shared: readonly SampleChat[]
): SampleChat | undefined {
  const key = Object.keys(SOLUTION_FILES).find((path) => path.endsWith(`/${slug}.json`));
  const file = key ? SOLUTION_FILES[key] : undefined;
  if (!file) return undefined;
  if (!('ref' in file)) return file;
  const chat = shared.find((c) => c.id === file.ref);
  if (!chat) throw new Error(`No sample chat ${file.ref} for the solution ${slug}`);
  return { ...chat, intent: file.intent };
}

/**
 * The chat told with another reader's worry (a persona page, config/persona-pages.ts): the worry replaced, the
 * alternates dropped so a manual replay never shows the solution's own worry; the result stays the chat's.
 */
export function withWorry(chat: SampleChat, worry: string): SampleChat {
  if (!chat.intent) return chat;
  const { alternates: droppedAlternates, ...intent } = chat.intent;
  return { ...chat, intent: { ...intent, worry } };
}
