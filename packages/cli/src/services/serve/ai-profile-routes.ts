/**
 * The executor's per-profile AI routes: the ones that resolve one provider profile from the
 * session's configs and ask its provider a single question, outside any chat turn.
 *
 * `POST /v1/ai/transcribe?profile=<name>` takes one recording the account relays unread (AI10, D12)
 * and answers `{ text }` from the resolved profile's OpenAI-compatible transcription endpoint. An
 * Anthropic Messages or Rediacc tier profile has none and is refused with
 * `AI_TRANSCRIBE_UNSUPPORTED`; the audio is held only for the one provider call.
 *
 * `POST /v1/ai/test` runs the tool-calling smoke of the resolved profile (D12) and answers its
 * verdict as JSON; nothing is stored.
 *
 * `POST /v1/ai/models` asks the resolved profile's provider for its model list
 * (services/ai/models.ts) with the key the profile holds, and answers it as JSON; the settings page
 * offers the ids in its model field, so the key stays here.
 *
 * Registered by ai-routes.ts, which lends its admission, session and model helpers.
 */
import {
  type AiConfigs,
  type ModelListResult,
  type Profile,
  type ResolvedProfile,
  resolveProfile,
} from '@rediacc/shared/ai';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { LanguageModel } from 'ai';
import type { Context, Hono } from 'hono';
import type { z } from 'zod';
import { listProviderModels } from '../ai/models.js';
import {
  type PromptSecretNet,
  type ProviderModelOptions,
  ProviderProfileError,
} from '../ai/provider.js';
import { runSmoke } from '../ai/smoke.js';
import { withoutProfileSecrets } from '../ai/url-secrets.js';
import { refusedSmoke } from './ai-chat-tools.js';
import { CONTEXT_NOTE_ROUTE, registerContextNoteRoute } from './ai-context-note-route.js';
import { createSessionRedactor } from './ai-redactor.js';
import type { TestRequestSchema } from './ai-request-schemas.js';
import { AI_PROFILE_UNRESOLVED, type AiRouteDeps } from './ai-route-types.js';
import { readRecording, transcription } from './ai-transcribe-route.js';
import type { JobRouteHelpers } from './job-routes.js';
import type { SessionPrincipal } from './sessions.js';

/** A listing with the profile's own model and effort named, so a chat finds its effort levels in it. */
function namedListing(listed: ModelListResult, profile: Profile): ModelListResult {
  if (!listed.ok) return listed;
  return {
    ...listed,
    profileModel: profile.model,
    ...(profile.effort ? { profileEffort: profile.effort } : {}),
  };
}

/** Route paths of the per-profile routes; ai-routes.ts spreads them into `AI_ROUTES`. */
export const AI_PROFILE_ROUTES = {
  test: PROXY_ROUTES.aiTest,
  transcribe: '/v1/ai/transcribe',
  models: '/v1/ai/models',
  ...CONTEXT_NOTE_ROUTE,
} as const;

/** The body of a test or models request. */
type TestRequest = z.infer<typeof TestRequestSchema>;

/** The session a request opened: its config and the config session it names. */
interface OpenedSession {
  config: RdcConfig;
  configSessionId: string | undefined;
}

/** What ai-routes.ts lends these routes. */
export interface ProfileRouteContext {
  helpers: JobRouteHelpers;
  ai: AiRouteDeps;
  /** Authenticate, parse a `{ profile? }` body, and open the request's session. */
  admit: (
    c: Context
  ) => Promise<OpenedSession & { principal: SessionPrincipal; body: TestRequest }>;
  /** The request's session, once the principal owns it. */
  sessionOf: (c: Context, principal: SessionPrincipal) => Promise<OpenedSession>;
  profileSources: (
    principal: SessionPrincipal,
    config: RdcConfig,
    configSessionId: string | undefined
  ) => Promise<AiConfigs>;
  modelOf: (profile: Profile, options: ProviderModelOptions) => LanguageModel;
  rediaccOf: (
    principal: SessionPrincipal,
    conversationId: string,
    secretNet: PromptSecretNet
  ) => ProviderModelOptions;
  refusal: (c: Context, error: unknown) => Response;
}

/** What went wrong in a way nobody foresaw: its own words could carry an address or a part of a key, so they stay here. */
const LISTED_NOTHING: ModelListResult = {
  ok: false,
  reason: 'provider-error',
  message: 'The provider listed no models.',
};

/**
 * A JSON answer whose head leaves at once and whose body follows when `work` is done. The sealed requests of a page leave
 * one after the other, each once the head of the one before is back: a question sent while the models are listed waited
 * for the provider's list, 1.7 s on bench (2026-12-28).
 */
function laterJson<T>(work: Promise<T>, failed: T): Response {
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const answer = await work.catch(() => failed);
      controller.enqueue(new TextEncoder().encode(JSON.stringify(answer)));
      controller.close();
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/** The verdict of the test, without the key that some providers quote when they refuse it. */
async function smokeOf(model: LanguageModel, profile: Profile, abortSignal: AbortSignal) {
  const result = await runSmoke(model, { abortSignal });
  return result.ok
    ? result
    : { ...result, message: withoutProfileSecrets(result.message, profile) };
}

export function registerProfileRoutes(app: Hono, ctx: ProfileRouteContext): void {
  const { helpers, ai, refusal } = ctx;

  /** The profile a request names, resolved from the session's configs. */
  async function resolved(
    principal: SessionPrincipal,
    session: OpenedSession,
    name: string | undefined
  ): Promise<ResolvedProfile> {
    const sources = await ctx.profileSources(principal, session.config, session.configSessionId);
    return resolveProfile(sources, name);
  }

  registerContextNoteRoute(app, ctx);

  const unresolved = (c: Context, message: string) =>
    c.json({ error: message, code: AI_PROFILE_UNRESOLVED }, 404);

  app.post(AI_PROFILE_ROUTES.transcribe, async (c) => {
    try {
      const principal = await helpers.authenticate(c.req.header('authorization'));
      const recording = await readRecording(c);
      if ('refusal' in recording) return c.json(recording.refusal, recording.status);
      const session = await ctx.sessionOf(c, principal);
      const profile = await resolved(principal, session, recording.profile);
      if (!profile.ok) return unresolved(c, profile.message);
      const answer = await transcription(
        profile.profile,
        recording,
        c.req.raw.signal,
        ai.chat?.transcribeFetch
      );
      return c.json(answer.body, answer.status, { 'Cache-Control': 'no-store' });
    } catch (error) {
      return refusal(c, error);
    }
  });

  app.post(AI_PROFILE_ROUTES.test, async (c) => {
    try {
      const { principal, body, ...session } = await ctx.admit(c);
      const profile = await resolved(principal, session, body.profile);
      if (!profile.ok) return unresolved(c, profile.message);
      try {
        const net = createSessionRedactor({ config: session.config });
        const model = ctx.modelOf(profile.profile, ctx.rediaccOf(principal, 'smoke-test', net));
        return c.json(await smokeOf(model, profile.profile, c.req.raw.signal));
      } catch (error) {
        if (!(error instanceof ProviderProfileError)) throw error;
        return c.json(refusedSmoke(error));
      }
    } catch (error) {
      return refusal(c, error);
    }
  });

  app.post(AI_PROFILE_ROUTES.models, async (c) => {
    try {
      const { principal, body, ...session } = await ctx.admit(c);
      const profile = await resolved(principal, session, body.profile);
      if (!profile.ok) return unresolved(c, profile.message);
      const listing = listProviderModels(profile.profile, {
        abortSignal: c.req.raw.signal,
        ...(ai.chat?.modelsFetch ? { fetch: ai.chat.modelsFetch } : {}),
      }).then((listed) => namedListing(listed, profile.profile));
      return laterJson<ModelListResult>(listing, LISTED_NOTHING);
    } catch (error) {
      return refusal(c, error);
    }
  });
}
