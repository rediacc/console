/** The mark of an answer that stopped at its length limit, kept with the stored reply so a reopened chat shows it. */
import { CUT_OFF_TEXT } from '@rediacc/shared/ai/cut-off';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { expect, it } from 'vitest';
import { replyFold } from '../ai-chat-history.js';

function extrasOf(text: string, reason: string) {
  const fold = replyFold('conv-1');
  const events: AiEvent[] = [
    { type: 'text_delta', text },
    { type: 'finish', reason },
  ];
  for (const event of events) fold.take(event);
  return fold.extras();
}

it('keeps the mark of an answer cut off in the middle', () => {
  expect(extrasOf('First stop the repository, then', 'length')).toMatchObject({ cutShort: true });
});

it('control: a whole answer, and one that says itself that it was cut off, carry no mark', () => {
  expect(extrasOf('Done.', 'stop')).not.toHaveProperty('cutShort');
  expect(extrasOf(CUT_OFF_TEXT, 'length')).not.toHaveProperty('cutShort');
});
