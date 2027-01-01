import { jsonSchema, tool } from 'ai';
import { buildRediaccProfile } from '../../../../../packages/shared/src/ai/index.js';

/** The customer's side of the paid path: one chat turn on Premium, as the executor runs it. */

/** What this file uses of the CLI (packages/cli/src/services/ai/usage.ts `AiUsageReport`), which the types of a Worker cannot check: it is written for Node. */
interface UsageReport {
  conversationId: string;
  profile: string;
  provider: string;
  format: string;
  calls: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    outcome: 'ok' | 'error';
  }[];
}
interface TurnEvent {
  type: string;
  text: string;
  message: string;
  code?: string;
}
interface Cli {
  runAiTurn(input: Record<string, unknown>): Promise<void>;
  createProviderModel(profile: unknown, options: Record<string, unknown>): unknown;
  createRedactor(): unknown;
  turnUsage(
    name: string,
    profile: unknown,
    conversationId: string
  ): { take: (call: never) => void; report: () => UsageReport | undefined };
}
const CLI = new URL('../../../../../packages/cli/src/services/', import.meta.url);
const part = (path: string): Promise<Cli> => import(new URL(path, CLI).href) as Promise<Cli>;
const { runAiTurn } = await part('ai/loop.js');
const { createProviderModel } = await part('ai/provider.js');
const { turnUsage } = await part('ai/usage.js');
const { createRedactor } = await part('redact/redactor.js');

export interface Turn {
  text: string;
  /** What the chat shows when the turn failed. */
  errors: { message: string; code?: string }[];
  /** The report the executor posts for the usage page. */
  report: UsageReport | undefined;
}

const TOOLS = {
  list_machines: tool({
    description: 'Lists the machines.',
    inputSchema: jsonSchema({ type: 'object', properties: { status: { type: 'string' } } }),
    execute: () => Promise.resolve({ status: 'ok', exitCode: 0, output: 'prod-1' }),
  }),
};

export async function runTurn(
  egress: (request: Request) => Promise<Response>,
  ids: { userId: string; conversationId: string },
  abortSignal?: AbortSignal
): Promise<Turn> {
  const profile = buildRediaccProfile('premium');
  const model = createProviderModel(profile, {
    rediacc: ids,
    secretNet: createRedactor(),
    fetch: async (input: string | URL, init?: RequestInit) => {
      const response = await egress(new Request(String(input), init));
      if (!abortSignal || !response.body) return response;
      // A real fetch ends the body with its signal.
      const body = response.body.pipeThrough(new TransformStream(), { signal: abortSignal });
      return new Response(body, response);
    },
  });
  const usage = turnUsage('rediacc:premium', profile, ids.conversationId);
  const turn: Turn = { text: '', errors: [], report: undefined };
  await runAiTurn({
    model,
    tools: TOOLS,
    messages: [{ role: 'user', content: 'Which machines are online?' }],
    emit: (event: TurnEvent) => {
      if (event.type === 'text_delta') turn.text += event.text;
      if (event.type === 'error') turn.errors.push({ message: event.message, code: event.code });
    },
    issueApproval: () => 'token',
    onModelCall: usage.take,
    ...(abortSignal ? { abortSignal } : {}),
  });
  turn.report = usage.report();
  return turn;
}
