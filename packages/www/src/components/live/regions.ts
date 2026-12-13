/**
 * The sample regions of the site's invented fleet, and the move chats' machine pair. A sample chat, a run's
 * invented run data or a caption may hold `{source}`, `{target}` (machine ids, for commands) and `{sourceCity}`,
 * `{targetCity}` (city names, for prose); `fillRegions` resolves them for a pair.
 *
 * The server renders the fixed pair; the browser draws a pair after mount and on each new play of a move chat,
 * so the first render always matches the server's.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';

export interface Region {
  id: string;
  city: string;
}

/** The sample regions. */
export const REGIONS: readonly Region[] = [
  { id: 'fra-1', city: 'Frankfurt' },
  { id: 'par-1', city: 'Paris' },
  { id: 'ams-1', city: 'Amsterdam' },
  { id: 'hel-1', city: 'Helsinki' },
];

export interface RegionPair {
  source: Region;
  target: Region;
}

/** The pair the server renders: Frankfurt to Paris. */
export const FIXED_PAIR: RegionPair = {
  source: REGIONS[0] as Region,
  target: REGIONS[1] as Region,
};

/** Two distinct regions in random order. */
export function drawPair(random: () => number = Math.random): RegionPair {
  const a = Math.min(REGIONS.length - 1, Math.floor(random() * REGIONS.length));
  const step = Math.min(REGIONS.length - 2, Math.floor(random() * (REGIONS.length - 1)));
  const b = (a + 1 + step) % REGIONS.length;
  return { source: REGIONS[a] as Region, target: REGIONS[b] as Region };
}

/** Every ordered pair of distinct regions (for tests). */
export function allPairs(): RegionPair[] {
  return REGIONS.flatMap((source) =>
    REGIONS.filter((target) => target !== source).map((target) => ({ source, target }))
  );
}

/** A text with its region placeholders filled. */
export function fillRegions(text: string, pair: RegionPair): string {
  return text
    .replaceAll('{sourceCity}', pair.source.city)
    .replaceAll('{targetCity}', pair.target.city)
    .replaceAll('{source}', pair.source.id)
    .replaceAll('{target}', pair.target.id);
}

/** Whether a text holds a region placeholder. */
export function hasRegions(text: string): boolean {
  return /\{(source|target)(City)?\}/.test(text);
}

/** Any JSON value with its strings filled. */
function fillDeep<T>(value: T, pair: RegionPair): T {
  if (typeof value === 'string') return fillRegions(value, pair) as T;
  if (Array.isArray(value)) return value.map((v) => fillDeep(v, pair)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillDeep(v, pair)])) as T;
  }
  return value;
}

/**
 * A message with its placeholders filled. The text is filled step by step, so each step's `textChars` still
 * counts exactly the characters it wrote.
 */
export function fillMessage(body: AiMessageBody, pair: RegionPair): AiMessageBody {
  const filled = fillDeep(body, pair);
  if (!body.steps) return filled;
  let offset = 0;
  let text = '';
  const steps = body.steps.map((step, i) => {
    const chars = step.textChars ?? 0;
    const part = fillRegions(body.text.slice(offset, offset + chars), pair);
    offset += chars;
    text += part;
    const out = filled.steps?.[i] ?? step;
    return chars > 0 ? { ...out, textChars: part.length } : out;
  });
  text += fillRegions(body.text.slice(offset), pair);
  return { ...filled, text, steps };
}

/** A chat's messages filled for a pair. */
export function fillMessages(
  messages: readonly AiMessageBody[],
  pair: RegionPair
): AiMessageBody[] {
  return messages.map((m) => fillMessage(m, pair));
}

/** A run's events with the text values of their run data filled (the picture's machine labels). */
export function fillEvents(events: readonly WireEvent[], pair: RegionPair): WireEvent[] {
  return events.map((e) =>
    e.type === 'run_data' && typeof e.value === 'string'
      ? { ...e, value: fillRegions(e.value, pair) }
      : e
  );
}

/** A pair as placeholder values (a recent's title in the sidebar). */
export function pairValues(pair: RegionPair): Record<string, string> {
  return {
    source: pair.source.id,
    target: pair.target.id,
    sourceCity: pair.source.city,
    targetCity: pair.target.city,
  };
}
