import { readdirSync, readFileSync } from 'node:fs';

/**
 * A stand-in for Anthropic's Messages API behind the gateway, for tests of the paid path. Each answer is a file of
 * ../fixtures/anthropic and says where it comes from: `recorded` is a real answer of the bench, without its ids,
 * keys and signatures; `documented` is written after Anthropic's page it names.
 */

export interface RecordedAnswer {
  source: 'recorded' | 'documented';
  from: string;
  status: number;
  headers: { 'content-type': string; [name: string]: string };
  body: string;
}

const DIR = new URL('../fixtures/anthropic/', import.meta.url);

export const answerNames = (): string[] =>
  readdirSync(DIR).map((file) => file.replace(/\.json$/, ''));

export const recorded = (name: string): RecordedAnswer =>
  JSON.parse(readFileSync(new URL(`${name}.json`, DIR), 'utf-8')) as RecordedAnswer;

/** How a stream ends: whole, with the connection lost after its first `parts` events, or with nothing more after them. */
export type AnswerEnd = { end: 'whole' } | { end: 'breaks' | 'hangs'; parts: number };

/** The answer `name`; a stream comes event by event. */
export function anthropicAnswer(name: string, how: AnswerEnd = { end: 'whole' }): Response {
  const { status, headers, body } = recorded(name);
  if (!headers['content-type'].includes('text/event-stream')) {
    return new Response(body, { status, headers });
  }
  const events = body.split(/(?<=\n\n)/).map((event) => new TextEncoder().encode(event));
  const sent = how.end === 'whole' ? events : events.slice(0, how.parts);
  let next = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const event = sent[next++];
      if (event) controller.enqueue(event);
      else if (how.end === 'whole') controller.close();
      else if (how.end === 'breaks') controller.error(new TypeError('terminated'));
      // A stream that hangs says nothing more until its reader gives up.
      else return new Promise<void>(() => undefined);
      return undefined;
    },
  });
  return new Response(stream, { status, headers });
}
