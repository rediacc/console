/**
 * The executor's AI context note (CN2 of agent/plans/PLAN-ai-context-feedback.md): the fixed prompt
 * held byte for byte, the trace built from the conversation's own run rows and typed refusals only,
 * the config name set and the Design 4 refusals, and the `/v1/ai/context-note` route. The CN10
 * executor control plants a note naming a fixture config's machine and shows the name check is
 * what refuses it.
 */

import type { AiContextRunRow } from '@rediacc/shared';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-context-note-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { AI_ROUTES, registerAiRoutes } from '../../serve/ai-routes.js';
import { AuthError } from '../../serve/auth.js';
import type { ServeDeps } from '../../serve/deps.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import {
  buildContextTrace,
  CONTEXT_NOTE_PROMPT,
  type ContextNoteDeps,
  contextNoteNames,
  contextNoteRefusal,
  draftContextNote,
  namesAny,
  parseContextNoteReply,
} from '../context-note.js';

const PRINCIPAL: SessionPrincipal = {
  orgId: 'org-7f3a',
  teamId: null,
  teamSlug: 'blue-team',
  userId: 'user-91c2',
  userEmail: 'ops@example.com',
  orgRole: 'owner',
};

/** The fixture config: a machine named `atlas`, a repo family `shop`, a datastore `fastpool`. */
function fixtureConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cc',
    version: 1,
    credentials: { ssh: { privateKey: 'PRIVATE-KEY-MATERIAL' } },
    resources: {
      machines: { atlas: { ip: '10.1.1.1', user: 'deployer', port: 22 } },
      datastores: { fastpool: { backend: { kind: 'local', machine: 'atlas', path: '/srv/pool' } } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'atlas' },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
        },
      },
    },
    encryption: { mode: 'plaintext' },
  };
}

const CONTRACT = new Set(['repo up', 'repo create', 'machine status']);

function deps(over: Partial<ContextNoteDeps> = {}): ContextNoteDeps {
  return {
    errorCodes: [
      { code: 'INVALID_ARGUMENT', origin: 'user' },
      { code: 'REPO_NOT_FOUND', origin: 'user' },
      { code: 'INTERNAL_ERROR', origin: 'rediacc' },
    ],
    hasCommand: (pathKey) => CONTRACT.has(pathKey),
    runScope: 'conv-1:',
    names: contextNoteNames(fixtureConfig(), PRINCIPAL),
    ask: vi.fn(async () => reply(NOTE)),
    ...over,
  };
}

const NOTE = {
  category: 'commands',
  suggestion: 'The repo up description does not say the repository must be created first.',
  cites: ['repo up', 'repo create'],
};

function reply(note: { category: string; suggestion: string; cites: string[] }, nothing = false) {
  return JSON.stringify({ nothing, ...note });
}

const RUN: AiContextRunRow = {
  runId: 'conv-1:call-1',
  pathKey: 'repo up',
  state: 'failed',
  exitCode: 1,
  errorCode: 'REPO_NOT_FOUND',
};

describe('CONTEXT_NOTE_PROMPT', () => {
  it('is held byte for byte (golden)', () => {
    expect(CONTEXT_NOTE_PROMPT).toBe(
      [
        'Review how an AI assistant session in the Rediacc console started.',
        'The input is JSON: the commands the session ran (contract path, whether the contract has it, state, exit code, error code and the origin of the code) and the calls refused before they ran (refusal code and the path asked for). It holds no command output and no user content.',
        'Decide whether something general slowed the session down at the start: a missing or unclear doc, a command name or description that misled, an incomplete tool description, or an error that did not say what to do next.',
        "The note is about Rediacc's docs, commands, tools and errors, never about the user's setup. Never name a machine, repository, datastore, team, organization, person, email address, IP address, hostname or path, not even one the input shows.",
        'Answer with JSON only, exactly {"nothing":false,"category":"docs"|"commands"|"tools"|"errors"|"other","suggestion":"<one paragraph of at most 500 characters>","cites":["<a command path such as repo up, or a docs slug such as guides/backups>"]}, with at most 8 cites, and nothing else.',
        'When nothing general slowed the session, answer exactly {"nothing":true,"category":"other","suggestion":"","cites":[]}.',
      ].join('\n')
    );
  });
});

describe('buildContextTrace', () => {
  it('reads the conversation rows once each with the origin, and drops other conversations', () => {
    const trace = buildContextTrace(
      {
        runs: [
          RUN,
          RUN,
          { runId: 'conv-2:call-9', pathKey: 'machine status', state: 'succeeded', exitCode: 0 },
        ],
        refusals: [{ code: 'COMMAND_REJECTED', pathKey: 'repo start' }],
      },
      deps()
    );
    expect(trace).toEqual({
      runs: [
        {
          pathKey: 'repo up',
          known: true,
          state: 'failed',
          exitCode: 1,
          errorCode: 'REPO_NOT_FOUND',
          origin: 'user',
        },
      ],
      refusals: [{ code: 'COMMAND_REJECTED', pathKey: 'repo start', known: false }],
    });
  });

  it('keeps no path, code or state that is not shaped like the contract', () => {
    const trace = buildContextTrace(
      {
        runs: [
          {
            runId: 'conv-1:call-2',
            pathKey: 'repo up /srv/atlas',
            state: 'Failed: atlas',
            errorCode: 'atlas down',
          },
        ],
        refusals: [{ code: 'POLICY_DENIED', pathKey: 'ssh root@10.1.1.1' }],
      },
      deps()
    );
    expect(trace).toEqual({
      runs: [{ known: false, state: 'unknown' }],
      refusals: [{ code: 'POLICY_DENIED', known: false }],
    });
  });
});

describe('contextNoteNames', () => {
  it('holds the config resource names, addresses, users, secrets and the principal', () => {
    const names = contextNoteNames(fixtureConfig(), PRINCIPAL);
    for (const name of [
      'atlas',
      '10.1.1.1',
      'deployer',
      'fastpool',
      '/srv/pool',
      'shop',
      'shop:latest',
      'PRIVATE-KEY-MATERIAL',
      'org-7f3a',
      'user-91c2',
      'ops@example.com',
      'blue-team',
    ]) {
      expect(names, name).toContain(name);
    }
    expect(names).not.toContain('local');
  });

  it('keeps a machine really named local, while the local backend kind stays a word', () => {
    const config = fixtureConfig();
    config.resources = {
      ...config.resources,
      machines: { local: { ip: '10.2.2.2', user: 'deployer', port: 22 } },
    };
    const names = contextNoteNames(config, PRINCIPAL);
    expect(names).toContain('local');
    expect(contextNoteNames(fixtureConfig(), PRINCIPAL)).not.toContain('local');
  });

  it('matches long names as substrings and short ones as whole tokens, ignoring case', () => {
    expect(namesAny('The ATLAS machine was slow', ['atlas'])).toBe(true);
    expect(namesAny('atlases are maps', ['atlas'])).toBe(true);
    expect(namesAny('run it on m1 first', ['m1'])).toBe(true);
    expect(namesAny('the xm1 flag', ['m1'])).toBe(false);
  });
});

describe('contextNoteRefusal (Design 4)', () => {
  const d = deps();
  const note = parseContextNoteReply(reply(NOTE));

  it('passes a general note', () => {
    expect(note).toBeDefined();
    expect(note && contextNoteRefusal(note, d)).toBeUndefined();
  });

  it('refuses text the scrubber would change', () => {
    const scrubbed = parseContextNoteReply(
      reply({ ...NOTE, suggestion: 'The docs at https://docs.example.io are unclear.' })
    );
    expect(scrubbed && contextNoteRefusal(scrubbed, d)).toMatch(/scrubber/);
  });

  it('refuses an unknown cited command path, and admits a docs slug', () => {
    const unknown = parseContextNoteReply(reply({ ...NOTE, cites: ['repo start'] }));
    expect(unknown && contextNoteRefusal(unknown, d)).toMatch(/contract/);
    const slug = parseContextNoteReply(reply({ ...NOTE, cites: ['guides/getting-started'] }));
    expect(slug && contextNoteRefusal(slug, d)).toBeUndefined();
  });
});

describe('draftContextNote', () => {
  it('answers nothing for an empty trace and calls no model', async () => {
    const ask = vi.fn(async () => reply(NOTE));
    const answer = await draftContextNote(
      { runs: [{ ...RUN, runId: 'other:call-1' }], refusals: [] },
      deps({ ask })
    );
    expect(answer.outcome).toBe('nothing');
    expect(ask).not.toHaveBeenCalled();
  });

  it('answers nothing for a reply that does not parse, or has nothing to say', async () => {
    for (const text of ['not json', '{"nothing":false}', reply(NOTE, true), `${reply(NOTE)} x`]) {
      const answer = await draftContextNote(
        { runs: [RUN], refusals: [] },
        deps({ ask: async () => text })
      );
      expect(answer.outcome, text).toBe('nothing');
    }
  });

  it('answers nothing when the model cannot be asked', async () => {
    const answer = await draftContextNote(
      { runs: [RUN], refusals: [] },
      deps({ ask: () => Promise.reject(new Error('provider down')) })
    );
    expect(answer.outcome).toBe('nothing');
  });

  it('refuses a draft citing a command path the contract does not have', async () => {
    const answer = await draftContextNote(
      { runs: [RUN], refusals: [] },
      deps({ ask: async () => reply({ ...NOTE, cites: ['repo launch'] }) })
    );
    expect(answer).toEqual({
      outcome: 'refused',
      reason: 'The draft cites a command path the contract does not have.',
    });
  });

  it('sends the trace, never content, and answers the note', async () => {
    const ask = vi.fn(async () => reply(NOTE));
    const answer = await draftContextNote({ runs: [RUN], refusals: [] }, deps({ ask }));
    expect(answer).toEqual({ outcome: 'note', note: NOTE });
    expect(ask).toHaveBeenCalledWith({
      runs: [
        {
          pathKey: 'repo up',
          known: true,
          state: 'failed',
          exitCode: 1,
          errorCode: 'REPO_NOT_FOUND',
          origin: 'user',
        },
      ],
      refusals: [],
    });
  });

  describe('CN10 control: a planted note naming the fixture config machine', () => {
    const planted = reply({
      ...NOTE,
      suggestion: 'Starting a repository on Atlas needed three tries before repo up worked.',
    });

    it('is refused by the executor name check', async () => {
      const answer = await draftContextNote(
        { runs: [RUN], refusals: [] },
        deps({ ask: async () => planted })
      );
      expect(answer).toEqual({
        outcome: 'refused',
        reason: 'The draft names something the executor holds for this config or principal.',
      });
      // The reason never repeats the name it caught.
      expect(JSON.stringify(answer).toLowerCase()).not.toContain('atlas');
    });

    it('passes as a note with the name check disabled, so the check is what refuses it', async () => {
      const answer = await draftContextNote(
        { runs: [RUN], refusals: [] },
        deps({ ask: async () => planted, names: [] })
      );
      expect(answer.outcome).toBe('note');
    });
  });
});

describe('POST /v1/ai/context-note', () => {
  function app(model: MockLanguageModelV4): Hono {
    const config: RdcConfig = {
      ...fixtureConfig(),
      ai: {
        default: 'main',
        providers: {
          main: {
            format: 'anthropic-messages',
            baseURL: WK_ANTHROPIC_API_BASE,
            key: 'sk-test',
            authScheme: 'x-api-key',
            model: 'claude-main',
            capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: false },
          },
        },
      },
    } as RdcConfig;
    const deps = {
      loadConfig: () => Promise.resolve(config),
      sessions: { sessionForExec: () => undefined },
    } as unknown as ServeDeps;
    const hono = new Hono();
    registerAiRoutes(
      hono,
      deps,
      {
        authenticate: (header) =>
          header === 'Bearer rdt_owner'
            ? Promise.resolve(PRINCIPAL)
            : Promise.reject(new AuthError('no token', 401)),
        statusFor: (error) => ({
          status: error instanceof AuthError ? error.status : 500,
          message: error instanceof Error ? error.message : 'failed',
        }),
        requestScopedConfig: (c) => c,
        withRequestConfig: (_c, fn) => fn(),
        configSession: () => undefined,
      } as Parameters<typeof registerAiRoutes>[2],
      {
        modes: {
          set: () => undefined,
          get: () => 'ask',
          allow: () => ({ id: 'a', pathKey: '', repos: '*', createdAt: '' }),
          allows: () => false,
          restoreAllowances: () => undefined,
          revoke: () => false,
          recordApproved: () => undefined,
          approvals: () => ({ approved: [], allowances: [] }),
        },
        approvals: {
          submit: () => Promise.resolve({ ok: true }),
          issue: () => 'tok',
          takeGrant: () => false,
          revokeGrant: () => undefined,
        },
        chat: { createModel: () => model },
      }
    );
    return hono;
  }

  function modelAnswering(text: string) {
    return new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: 'text', text }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 5, text: 5, reasoning: undefined },
        },
        warnings: [],
      }),
    });
  }

  async function post(hono: Hono, body: unknown, token = 'rdt_owner') {
    const response = await hono.request(AI_ROUTES.contextNote, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  const request = { conversationId: 'conv-1', runs: [RUN], refusals: [] };

  it('drafts a note on the conversation profile under the fixed prompt', async () => {
    const model = modelAnswering(reply(NOTE));
    const answer = await post(app(model), request);
    expect(answer).toEqual({ status: 200, body: { outcome: 'note', note: NOTE } });
    const call = model.doGenerateCalls[0];
    expect(call?.prompt[0]).toEqual({ role: 'system', content: CONTEXT_NOTE_PROMPT });
    expect(JSON.stringify(call?.prompt)).not.toContain('conv-1:call-1');
  });

  it('refuses a draft naming the fixture machine through the route', async () => {
    const model = modelAnswering(reply({ ...NOTE, suggestion: 'atlas was slow to answer.' }));
    const answer = await post(app(model), request);
    expect(answer.body.outcome).toBe('refused');
  });

  it('refuses a malformed body and a caller without a token', async () => {
    const model = modelAnswering(reply(NOTE));
    const malformed = await post(app(model), { ...request, messages: [] });
    expect(malformed.status).toBe(400);
    expect((await post(app(model), request, 'nope')).status).toBe(401);
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});
