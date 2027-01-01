/**
 * The words of a user message that may name a target. The page sends the person's text and then one JSON
 * line of data (web chat/conversation-content.ts): the resources attached to the message, and the address
 * of the page the chat was opened on. An attached resource was put there for the message and names a
 * target. The address of a page that was only open does not (operator ruling of 2026-12-23): "Delete it."
 * on such a page asks which one.
 */

const DATA_KEYS: ReadonlySet<string> = new Set(['page', 'context', 'contexts', 'ruleId', 'facts']);

type Data = { contexts?: unknown };

/** The page's data line, or undefined for any other text, a person's own JSON included. */
function dataOf(line: string): Data | undefined {
  if (!line.startsWith('{')) return undefined;
  try {
    const value = JSON.parse(line) as Record<string, unknown>;
    const keys = Object.keys(value);
    return keys.length > 0 && keys.every((key) => DATA_KEYS.has(key)) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The names an attached resource carries, never the page it came from. */
function namesOf(attached: unknown): string[] {
  const { ref } = (attached ?? {}) as { ref?: unknown };
  if (typeof ref !== 'object' || ref === null) return [];
  return Object.values(ref).filter((name): name is string => typeof name === 'string');
}

/** What the person typed, without the page's line of data. */
export function typedOf(message: string): string {
  const at = message.lastIndexOf('\n');
  return dataOf(message.slice(at + 1)) ? message.slice(0, Math.max(at, 0)) : message;
}

export function wordsOf(message: string): string {
  const at = message.lastIndexOf('\n');
  const data = dataOf(message.slice(at + 1));
  if (!data) return message;
  const attached = Array.isArray(data.contexts) ? data.contexts : [];
  return [message.slice(0, Math.max(at, 0)), ...attached.flatMap(namesOf)].join('\n');
}
