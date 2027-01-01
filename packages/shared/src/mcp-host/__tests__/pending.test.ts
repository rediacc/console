/**
 * A change that waits for a person (PLAN-machine-access-approvals MA9, R4 and R12): the executor's
 * `PENDING_APPROVAL` answer, with the link and the code, reaches the client as it was written. The
 * client, its elicitation form and its `confirm` argument never settle one; only the owner's passkey
 * does.
 */
import { isInputRequiredResult } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import { type CallDeps, type CallInput, callToolStep, type GrantCaller } from '../call.js';
import { createConfirmation } from '../confirm.js';
import type { McpCallAnswer, McpCallForward } from '../executor.js';
import { MemoryRateLimiter } from '../rate.js';
import { activeGrant } from './helpers/grant.js';

const TOOL = 'repo_delete';
const ARGS = { repo: 'shop', machine: 'm1' };
const REQUEST_ID = '5b0c1c5e-7a70-4a53-9a3c-0a6b7c1d2e3f';
const PENDING = {
  code: 'PENDING_APPROVAL',
  message: 'The person has to approve this first. Nothing has run.',
  next: { url: `https://account.test/account/approve/${REQUEST_ID}` },
  matchCode: 'K7Q2MX',
  expiresAt: '2026-12-24T10:10:00.000Z',
};
const ASKS: CallInput = { elicitation: true };
const CANNOT_ASK: CallInput = { elicitation: false };

function setup(structuredContent: Record<string, unknown>) {
  const forwards: McpCallForward[] = [];
  const answer: McpCallAnswer = {
    ok: true,
    answer: {
      result: {
        content: [{ type: 'text', text: String(structuredContent.message) }],
        structuredContent,
        isError: true,
      },
    },
  };
  const deps: CallDeps = {
    executor: {
      call: (_routing, forward) => {
        forwards.push(forward);
        return Promise.resolve(answer);
      },
    },
    reauthUrl: () => 'https://account.test/reauth',
    connectionsUrl: 'https://account.test/connections',
    rate: new MemoryRateLimiter(() => 10_000_000),
    confirm: createConfirmation({ key: 'worker-secret', now: () => 10_000_000 }),
  };
  const caller: GrantCaller = {
    grant: activeGrant('eu_grant_pending', { userId: 'user-a' }),
    secret: 's',
  };
  return {
    forwards,
    call: (input: CallInput, args = {}) =>
      callToolStep(deps, caller, TOOL, { ...ARGS, ...args }, input),
  };
}

/** The text of a plain result; a question to the client fails the test. */
function textOf(result: Awaited<ReturnType<typeof callToolStep>>): string {
  if (isInputRequiredResult(result)) throw new Error('the client was asked');
  return (result.content ?? []).map((part) => (part.type === 'text' ? part.text : '')).join('\n');
}

describe('a change that waits for approval', () => {
  it.each([
    ['a client that can be asked', ASKS],
    ['a client that cannot be asked', CANNOT_ASK],
  ])(
    'answers %s as the executor wrote it, with the code and where the user approves',
    async (_name, input) => {
      const { call, forwards } = setup(PENDING);
      const result = await call(input);
      expect(textOf(result)).toBe(PENDING.message);
      expect(result).toMatchObject({ isError: true, structuredContent: PENDING });
      expect(forwards).toHaveLength(1);
    }
  );

  it('stays pending when the client confirms by itself', async () => {
    const { call } = setup(PENDING);
    const result = await call(CANNOT_ASK, { confirm: 'shop' });
    expect(result).toMatchObject({ structuredContent: PENDING });
    expect(result.structuredContent).not.toHaveProperty('confirmArgument');
  });
});

describe('a command the standing allowance does not cover', () => {
  const PARKED = {
    code: 'NEEDS_CONFIRMATION',
    message: 'The approval this work runs under covers read commands, so nothing ran.',
    decisionCode: 'ALLOWANCE_CLASS',
  };

  it.each([
    ['a client that can be asked', ASKS],
    ['a client that cannot be asked', CANNOT_ASK],
  ])('is no question to %s: a yes there would meet the same refusal', async (_name, input) => {
    const result = await setup(PARKED).call(input);
    expect(textOf(result)).toBe(PARKED.message);
    expect(result).toMatchObject({ isError: true, structuredContent: PARKED });
    expect(result.structuredContent).not.toHaveProperty('confirmArgument');
  });
});
