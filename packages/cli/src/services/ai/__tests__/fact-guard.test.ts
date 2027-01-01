/**
 * The unverified-facts guard (fact-guard.ts) on its own and through runAiTurn with a scripted
 * provider: a reply that invents repository facts with no command behind them ends with the
 * "not verified by a command" card; one that calls the tool first, a conversation that already
 * holds a result, and a conversational reply stay silent.
 */

import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { jsonSchema, simulateReadableStream, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { statesResourceFacts, UNVERIFIED_CARD_ID, unverifiedReply } from '../fact-guard.js';
import { runAiTurn } from '../loop.js';

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const NAMES = ['hostinger', 'mail', 'gitlab'] as const;
const INVENTED = 'You have 17 repositories on hostinger: mail, gitlab and nextcloud are running.';

function step(chunks: unknown[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] }, ...chunks] as never[],
    }),
  };
}

function textStep(text: string) {
  return step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);
}

function callStep() {
  return step([
    {
      type: 'tool-call',
      toolCallId: 'c1',
      toolName: 'repo_list',
      input: '{"machine":"hostinger"}',
    },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);
}

const repoList = tool({
  description: 'List repositories',
  inputSchema: jsonSchema<Record<string, unknown>>({ type: 'object' }),
  execute: () => Promise.resolve({ status: 'ok', exitCode: 0, output: '17 rows', rows: 17 }),
});

async function turn(doStream: ReturnType<typeof step>[], priorEvidence = false) {
  const events: AiEvent[] = [];
  await runAiTurn({
    model: new MockLanguageModelV4({ doStream }),
    tools: { repo_list: repoList },
    messages: [{ role: 'user', content: 'how many repos do I have?' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'token',
    factGuard: { priorEvidence, names: NAMES },
  });
  return events;
}

const guardCards = (events: AiEvent[]) =>
  events.filter((e) => e.type === 'present' && e.toolCallId === UNVERIFIED_CARD_ID);

describe('statesResourceFacts', () => {
  it('reads a resource count and a configured name beside a status as facts', () => {
    expect(statesResourceFacts('There are 17 repositories.', [])).toBe(true);
    expect(statesResourceFacts('43 running containers in mail', [])).toBe(true);
    expect(statesResourceFacts('mail is running on hostinger', NAMES)).toBe(true);
  });

  it('leaves conversational answers alone', () => {
    expect(statesResourceFacts('A fork shares its parent data through a reflink.', NAMES)).toBe(
      false
    );
    expect(statesResourceFacts('To see them, run rdc repo list.', NAMES)).toBe(false);
    // A configured name with no status word, and a status word with no configured name.
    expect(statesResourceFacts('Ask me about mail.', NAMES)).toBe(false);
    expect(statesResourceFacts('A stopped repository keeps its data.', NAMES)).toBe(false);
    // A short name is not looked for: too many ordinary words match it.
    expect(statesResourceFacts('it is up', ['it'])).toBe(false);
  });
});

describe('unverifiedReply', () => {
  it('fires only with no tool call this turn and no earlier result', () => {
    const base = { text: INVENTED, names: NAMES };
    expect(unverifiedReply({ ...base, calledTool: false, priorEvidence: false })).toBe(true);
    expect(unverifiedReply({ ...base, calledTool: true, priorEvidence: false })).toBe(false);
    expect(unverifiedReply({ ...base, calledTool: false, priorEvidence: true })).toBe(false);
  });
});

describe('runAiTurn with the guard', () => {
  it('ends a reply that invents repository facts with no tool call with the warning card', async () => {
    const events = await turn([textStep(INVENTED)]);
    const cards = guardCards(events);
    expect(cards).toHaveLength(1);
    // The card comes before the finish, so the page reads it as part of the reply.
    const types = events.map((e) => e.type);
    expect(types.indexOf('present')).toBeLessThan(types.indexOf('finish'));
  });

  it('control: the same reply after a tool call is silent', async () => {
    const events = await turn([callStep(), textStep(INVENTED)]);
    expect(events.some((e) => e.type === 'tool_call')).toBe(true);
    expect(guardCards(events)).toHaveLength(0);
  });

  it('control: the same reply in a conversation that already holds a result is silent', async () => {
    expect(guardCards(await turn([textStep(INVENTED)], true))).toHaveLength(0);
  });

  it('control: a conversational reply with no tool call is silent', async () => {
    const events = await turn([
      textStep('A repository is an isolated deployment with its own Docker daemon.'),
    ]);
    expect(guardCards(events)).toHaveLength(0);
  });
});
