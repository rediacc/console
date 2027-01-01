/**
 * The cross-layer containment of a form card's secret (agent/plans/PLAN-ai-ask-form.md AF8, D4):
 * one sentinel typed into the card for `config field set --new` goes through the real
 * chat, submit and resume routes, and is searched for, in its raw, base64, base64url and
 * URL-encoded spellings, in every surface the plan names: each model prompt the scripted provider
 * receives, the recorder's sealed plaintext, the run index events, the audit events, the telemetry
 * calls and the executor's captured log (stdout, stderr and console). A control puts the same
 * sentinel into each surface and the scan must find it in all seven, so a scan that cannot fail is
 * caught here.
 */

import type { AiConfig } from '@rediacc/shared/ai';
import { AI_ASK_FORM_TOOL as ASK_FORM } from '@rediacc/shared/ai/form';
import { openAiMessage } from '@rediacc/shared/ai/seal';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { randomBytes } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scratchEnv = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-ai-form-containment-`);
  const names = [
    'XDG_CONFIG_HOME',
    'XDG_STATE_HOME',
    'XDG_CACHE_HOME',
    'REDIACC_TELEMETRY_DISABLED',
  ] as const;
  const before = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  return { scratch, before };
});

// No tool of the chat takes a secret today, and a form carries only tools and permitted commands
// (form-tool.ts), so `config field set` stands in for one here: its typed secret must stay contained.
vi.mock('@rediacc/shared/mcp/registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('@rediacc/shared/mcp/registry')>();
  const [first] = real.listProxyTools();
  const standIn = { ...first, name: 'config_field_set', command: 'config field set' };
  return { ...real, listProxyTools: () => [...real.listProxyTools(), standIn] };
});

import { anonymizeObject, errorToAttributes } from '@rediacc/shared/telemetry';
import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { AiTranscripts, createAiRecorder } from '../../ai/recorder.js';
import {
  type CommandInputs,
  telemetryArgs,
  telemetryOptions,
} from '../../telemetry/command-span-inputs.js';
import { telemetryService } from '../../telemetry/telemetry.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { createExecutorAudit } from '../audit.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { CommandRejected } from '../command-dispatch.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createRunIndex } from '../run-index.js';
import { SessionStore } from '../sessions.js';

const OWNER_TOKEN = 'rdt_owner';
const SENTINEL = 'S3NTINEL-dns/token+value';
const SPELLINGS = [
  SENTINEL,
  Buffer.from(SENTINEL).toString('base64'),
  Buffer.from(SENTINEL).toString('base64url'),
  encodeURIComponent(SENTINEL),
];
const CEK = randomBytes(32);
const CEK_GENERATION = 2;

const OWNER = {
  active: true,
  scopes: ['proxy:exec'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
  tokenId: 'tok-owner',
};

const CONFIG: RdcConfig = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } } },
  state: {},
  encryption: { mode: 'plaintext' },
  policy: { version: 1, defaults: { commands: { allow: ['*'] } } },
};

const USAGE = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

const AI: AiConfig = {
  providers: {
    main: {
      format: 'anthropic-messages',
      baseURL: WK_ANTHROPIC_API_BASE,
      key: 'sk-test',
      authScheme: 'x-api-key',
      model: 'm',
      capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
    },
  },
  default: 'main',
};

const fakeAccount = ((_url: string | URL, init?: RequestInit) => {
  const { token } = JSON.parse(String(init?.body ?? '{}')) as { token: string };
  const known: Record<string, object> = {
    [OWNER_TOKEN]: OWNER,
    rdt_executor: { active: true, scopes: ['audit:write'] },
  };
  return Promise.resolve(Response.json(known[token] ?? { active: false }));
}) as typeof fetch;

function statusFor(error: unknown) {
  if (error instanceof AuthError) return { status: error.status, message: error.message };
  if (error instanceof CommandRejected) return { status: 400 as const, message: error.message };
  return { status: 500 as const, message: error instanceof Error ? error.message : 'failed' };
}

function step(parts: unknown[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] }, ...parts] as never[],
    }),
  };
}

const finish = (unified: 'stop' | 'tool-calls') => ({
  type: 'finish',
  usage: USAGE,
  finishReason: { unified, raw: unified },
});

/** The seven surfaces a secret could leak into, each as the text a scan reads. */
interface Surfaces {
  prompts: string[];
  recorder: string[];
  runIndex: string[];
  audit: string[];
  telemetry: string[];
  log: string[];
  page: string[];
}

let surfaces: Surfaces;
const restores: (() => void)[] = [];

/** Capture the telemetry calls and the process's output channels for one test. */
function captureSideChannels(): void {
  const record =
    (into: string[]) =>
    (...args: unknown[]): unknown => {
      into.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a ?? null))).join(' '));
      return true;
    };
  // Each call is recorded as the span receives it: the service masks the args, options and context itself before it sets them (telemetry.ts startCommand, trackEvent, trackError), so the same functions run here; annotateCommand sets its attributes as given.
  const sanitized: Record<string, (args: unknown[]) => unknown[]> = {
    startCommand: ([name, opts]) => {
      const inputs = (opts as { inputs?: () => CommandInputs } | undefined)?.inputs?.();
      return [
        name,
        telemetryArgs(inputs?.args ?? []),
        telemetryOptions(String(name), inputs?.options ?? {}),
      ];
    },
    trackEvent: ([name, attrs]) => [
      name,
      anonymizeObject((attrs ?? {}) as Record<string, unknown>),
    ],
    trackError: ([error, context]) => [
      errorToAttributes(error),
      anonymizeObject((context ?? {}) as Record<string, unknown>),
    ],
  };
  for (const method of [
    'trackEvent',
    'startCommand',
    'annotateCommand',
    'endCommand',
    'trackError',
  ] as const) {
    const spy = vi.spyOn(telemetryService, method) as unknown as {
      mockImplementation: (fn: (...a: unknown[]) => unknown) => void;
      mockRestore: () => void;
    };
    spy.mockImplementation((...args: unknown[]) => {
      record(surfaces.telemetry)(...(sanitized[method]?.(args) ?? args));
    });
    restores.push(() => spy.mockRestore());
  }
  const toLog = record(surfaces.log);
  for (const target of [process.stdout, process.stderr]) {
    const spy = vi.spyOn(target, 'write').mockImplementation(toLog as never);
    restores.push(() => spy.mockRestore());
  }
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    const spy = vi.spyOn(console, method).mockImplementation(toLog as never);
    restores.push(() => spy.mockRestore());
  }
}

/** Every surface that holds the sentinel in any spelling. */
function holders(): string[] {
  const found: string[] = [];
  for (const [name, texts] of Object.entries(surfaces)) {
    const text = (texts as string[]).join('\n');
    if (SPELLINGS.some((spelling) => text.includes(spelling))) found.push(name);
  }
  return found.sort((a, b) => a.localeCompare(b));
}

const ALL_SURFACES = [
  'audit',
  'log',
  'page',
  'prompts',
  'recorder',
  'runIndex',
  'telemetry',
] as const;

/** An app whose recorder, run index, audit and executor all write into `surfaces`. */
function app(model: MockLanguageModelV4, forms: AiFormLedger): Hono {
  const recorderFetch = (async (_url: string | URL, init?: RequestInit) => {
    const sent = JSON.parse(String(init?.body ?? '{}')) as {
      conversationId: string;
      messageId: string;
      parentId: string | null;
      seq: number;
      body: string;
    };
    // The sealed bytes as the account stores them, and the plaintext they open to.
    surfaces.recorder.push(String(init?.body ?? ''));
    // A usage report is posted here too, with no sealed message in it.
    if (typeof sent.seq !== 'number' || typeof sent.body !== 'string') {
      return Response.json({ ok: true });
    }
    surfaces.recorder.push(
      JSON.stringify(
        await openAiMessage(
          CEK,
          {
            orgId: 'org-1',
            userId: 'user-owner',
            conversationId: sent.conversationId,
            cekGeneration: CEK_GENERATION,
          },
          { messageId: sent.messageId, parentId: sent.parentId, seq: sent.seq },
          sent.body
        )
      )
    );
    return Response.json({ ok: true });
  }) as typeof fetch;
  const indexFetch = ((_url: string | URL, init?: RequestInit) => {
    surfaces.runIndex.push(String(init?.body ?? ''));
    return Promise.resolve(Response.json({ ok: true }));
  }) as typeof fetch;
  const deps: ServeDeps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: fakeAccount,
    }),
    sessions: new SessionStore(),
    crypto: serveCrypto,
    // The run is a config write, which the dispatcher refuses (CONFIG_WRITE_UNAVAILABLE) before an executor runs, so this stub is never reached; if it is, it records what it was handed and fails, and the log scan below reads it.
    executor: {
      execute: (options) => {
        const echoed = `executor handed ${JSON.stringify(options)}`;
        surfaces.log.push(echoed);
        return Promise.reject(new Error(echoed));
      },
    },
    runIndex: createRunIndex({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: indexFetch,
    }),
    loadConfig: () => Promise.resolve({ ...CONFIG, ai: AI }),
    authorize,
    // The event as it ships: the audit builds its wire body from the event and sends no params.
    audit: createExecutorAudit({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: ((_url: string | URL, init?: RequestInit) => {
        surfaces.audit.push(String(init?.body ?? ''));
        return Promise.resolve(Response.json({ ok: true }));
      }) as typeof fetch,
    }),
  };
  const hono = new Hono();
  registerAiRoutes(
    hono,
    deps,
    {
      authenticate: (header) => {
        const token = header?.replace(/^Bearer\s+/i, '').trim() ?? '';
        if (!token) return Promise.reject(new AuthError('no token', 401));
        return deps.auth.verify(token);
      },
      statusFor,
      requestScopedConfig: (c) => c,
      withRequestConfig: (_c, fn) => fn(),
      configSession: (header) => header?.trim() || undefined,
    },
    {
      modes: new AiConversationStore(),
      approvals: new AiApprovalLedger(),
      forms,
      chat: {
        createModel: () => model,
        recording: {
          transcripts: new AiTranscripts(
            createAiRecorder({
              accountUrl: 'https://account.test',
              executorToken: 'rdt_executor',
              fetchImpl: recorderFetch,
            })
          ),
          keyOf: () => ({ cekGeneration: CEK_GENERATION, key: () => Promise.resolve(CEK) }),
        },
      },
    }
  );
  return hono;
}

async function postJson(hono: Hono, route: string, body: unknown) {
  const response = await hono.request(route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${OWNER_TOKEN}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

async function chatEvents(hono: Hono, body: unknown) {
  const { text } = await postJson(hono, AI_ROUTES.chat, body);
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { kind: string; ai?: Record<string, unknown> })
    .filter((line) => line.kind === 'ai')
    .map((line) => line.ai as Record<string, unknown>);
}

/** The whole flow: the model asks the form, the user submits the secret, the chat resumes. */
async function runFlow(userText: string) {
  const form = {
    title: 'DNS',
    commands: [{ pathKey: 'config field set', values: { pointer: '/resources/machines/m1/port' } }],
  };
  const model = new MockLanguageModelV4({
    doStream: [
      step([
        {
          type: 'tool-call',
          toolCallId: 'call-1',
          toolName: ASK_FORM,
          input: JSON.stringify(form),
        },
        finish('tool-calls'),
      ]),
      step([
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: 'It failed.' },
        { type: 'text-end', id: 't' },
        finish('stop'),
      ]),
    ],
  });
  const forms = new AiFormLedger();
  const hono = app(model, forms);
  const chat = { conversationId: 'conv-1', messages: [{ role: 'user', content: userText }] };
  const card = (await chatEvents(hono, chat)).find((e) => e.type === 'form');
  expect(card).toMatchObject({ toolCallId: 'call-1' });
  const submit = await postJson(hono, AI_ROUTES.form, {
    conversationId: 'conv-1',
    toolCallId: 'call-1',
    formToken: card?.formToken,
    commands: [
      {
        pathKey: 'config field set',
        params: { pointer: '/resources/machines/m1/port', new: MASKED },
        positionals: {},
      },
    ],
    secrets: [{ command: 0, field: 'new', value: SENTINEL }],
  });
  expect(submit.status).toBe(200);
  surfaces.page.push(submit.text);
  const resumed = await chatEvents(hono, {
    ...chat,
    resume: { calls: [{ toolCallId: 'call-1', tool: ASK_FORM, input: {} }] },
  });
  // The granted run dispatched: the page saw its tool call and its result.
  expect(resumed.some((e) => e.type === 'tool_result' && e.toolCallId === 'call-1_form0')).toBe(
    true
  );
  surfaces.page.push(JSON.stringify(resumed));
  surfaces.prompts.push(...model.doStreamCalls.map((call) => JSON.stringify(call.prompt)));
  // Let the run index's fire-and-forget events settle before the scan.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return { model, resumed, submit };
}

beforeEach(() => {
  surfaces = {
    prompts: [],
    recorder: [],
    runIndex: [],
    audit: [],
    telemetry: [],
    log: [],
    page: [],
  };
  captureSideChannels();
});

afterAll(async () => {
  // Put back the environment the hoisted block replaced and drop its scratch directory.
  for (const [name, value] of Object.entries(scratchEnv.before)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  const { rmSync } = await import('node:fs');
  rmSync(scratchEnv.scratch, { recursive: true, force: true });
});

afterEach(() => {
  for (const restore of restores.splice(0)) restore();
});

describe('a form secret is contained across every layer', () => {
  it('reaches no model prompt, sealed transcript, run index event, audit event, telemetry call or log line', async () => {
    const { model } = await runFlow('set the dns token on m1');
    // The scan has something to read in each surface.
    expect(model.doStreamCalls).toHaveLength(2);
    expect(JSON.stringify(model.doStreamCalls[1]?.prompt)).toContain('"provided"');
    expect(surfaces.recorder.length).toBeGreaterThan(0);
    expect(surfaces.runIndex.length).toBeGreaterThan(0);
    expect(surfaces.audit.length).toBeGreaterThan(0);
    // The telemetry spies fired on the run, so a clean scan read something. The log stays empty on a correct run (nothing prints); the control below proves the capture would hold a leak.
    expect(surfaces.telemetry.length).toBeGreaterThan(0);
    expect(holders()).toEqual([]);
  });

  it('control: the sentinel written into the transcript and each side channel is found in every surface', async () => {
    // The user pastes the secret: the model prompts and the sealed transcript carry it.
    await runFlow(`the dns token is ${SENTINEL}`);
    expect(holders()).toEqual(expect.arrayContaining(['prompts', 'recorder']));
    // A write of the sentinel into the other four surfaces is found the same way.
    surfaces.runIndex.push(JSON.stringify({ output: SENTINEL }));
    surfaces.page.push(JSON.stringify({ output: SENTINEL }));
    surfaces.audit.push(JSON.stringify({ params: { 'cf-dns-token': SENTINEL } }));
    telemetryService.annotateCommand({ note: SENTINEL });
    console.error(`token ${SENTINEL}`);
    expect(holders()).toEqual(ALL_SURFACES);
  });
});
