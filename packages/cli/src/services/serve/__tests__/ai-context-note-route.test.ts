/**
 * The context-note route's second net is the session's redactor over the request's newest config:
 * a value a sliced run's document gained since the request's first document is masked in the note's
 * prompt, as it is in a chat turn (ai-chat-tools.ts `chatRedactorOf`).
 */

import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { type PromptSecretNet, ProviderProfileError } from '../../ai/provider.js';
import { CONTEXT_NOTE_ROUTE, registerContextNoteRoute } from '../ai-context-note-route.js';
import type { ProfileRouteContext } from '../ai-profile-routes.js';
import type { SessionPrincipal } from '../sessions.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const PRINCIPAL = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
} as unknown as SessionPrincipal;

const LEARNED = 'learned-secret-value-9f3c2a71';

function slicedConfig(): { base: RdcConfig; recorder: SliceIntentRecorder } {
  const base = {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c2',
    version: 1,
    resources: { machines: {}, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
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
  } as unknown as RdcConfig;
  const recorder = new SliceIntentRecorder(
    base,
    { storeId: 'store-1', configId: base.id, teamId: null },
    1,
    {} as EffectivePolicy
  );
  return { base, recorder };
}

/** The net the route handed the model builder, for a request over `config`. */
async function netOf(config: RdcConfig): Promise<PromptSecretNet | undefined> {
  let net: PromptSecretNet | undefined;
  const ctx = {
    helpers: {
      authenticate: () => Promise.resolve(PRINCIPAL),
      requestScopedConfig: () => undefined,
    },
    sessionOf: () => Promise.resolve({ config, configSessionId: undefined }),
    profileSources: () => Promise.resolve({ team: config.ai }),
    rediaccOf: (_principal: SessionPrincipal, _id: string, secretNet: PromptSecretNet) => {
      net = secretNet;
      return {} as never;
    },
    modelOf: () => {
      throw new ProviderProfileError([{ path: 'model', message: 'stop here' }]);
    },
    refusal: () => new Response(null, { status: 500 }),
  } as unknown as ProfileRouteContext;
  const app = new Hono();
  registerContextNoteRoute(app, ctx);
  const response = await app.request(CONTEXT_NOTE_ROUTE.contextNote, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer t' },
    body: JSON.stringify({ conversationId: 'conv-1', runs: [], refusals: [] }),
  });
  expect(response.status).toBe(422);
  return net;
}

describe('POST /v1/ai/context-note second net', () => {
  it('masks a value the request document learned since its first document', async () => {
    const { base, recorder } = slicedConfig();
    await recorder.write(
      (doc) =>
        ({
          ...doc,
          resources: {
            ...doc.resources,
            repositories: {
              shop: {
                tags: {
                  latest: { secrets: { TOKEN: { value: LEARNED } } },
                },
              },
            },
          },
        }) as unknown as RdcConfig
    );
    const net = await netOf(base);
    const masked = net?.redactKnown(`token is ${LEARNED}`);
    expect(masked?.text).not.toContain(LEARNED);
  });
});
