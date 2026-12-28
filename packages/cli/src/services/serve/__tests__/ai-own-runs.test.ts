/** The commands a person typed by hand, in a turn of an organization that keeps them from the assistant. */
import { expect, it } from 'vitest';
import { ChatRequestSchema } from '../ai-request-schemas.js';
import { answeredTurn } from '../ai-routes-turn.js';

const typed = [{ commandLine: 'rdc repo logs mail', ok: true, output: 'secret line' }];
const parsed = (more: object) =>
  ChatRequestSchema.parse({
    conversationId: 'c1',
    messages: [
      { role: 'user', content: 'first', userRuns: typed },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'and now?', userRuns: typed },
    ],
    ...more,
  });

/** The turn as the model's side of the executor gets it. */
function opened(more: object, attested: boolean): string {
  const host = {
    cards: { asked: () => undefined, confirmedSteps: () => [] },
    heard: { hear: () => undefined },
  } as unknown as Parameters<typeof answeredTurn>[0];
  const principal = { orgId: 'o1', userId: 'u1', attested } as Parameters<typeof answeredTurn>[1];
  const turn = answeredTurn(host, principal, parsed(more));
  if ('refusal' in turn) throw new Error(turn.refusal.error);
  return JSON.stringify(turn.body.messages);
}

it('takes them out of every message once the account says that the organization keeps them', () => {
  const kept = opened({ keepsOwnRuns: true }, true);
  expect(kept).not.toMatch(/userRuns|rdc repo logs|secret line/);
  expect(kept).toContain('and now?');
  // Said by anybody else it gives only less away, so it holds as well.
  expect(opened({ keepsOwnRuns: true }, false)).not.toContain('userRuns');
});

it('counts a word it cannot read as yes, and still answers the message', () => {
  for (const odd of ['yes', 1, null, {}]) {
    expect(opened({ keepsOwnRuns: odd }, true), String(odd)).not.toContain('userRuns');
  }
});

it('control: leaves them where nobody keeps them', () => {
  expect(opened({}, true)).toContain('secret line');
  expect(opened({ keepsOwnRuns: false }, true)).toContain('secret line');
});
