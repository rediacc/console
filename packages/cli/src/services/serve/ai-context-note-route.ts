/**
 * `POST /v1/ai/context-note` (agent/plans/PLAN-ai-context-feedback.md Design 3, 4): the account
 * worker forwards the caller's own run rows and the conversation's typed refusals, and the executor
 * drafts a note from that trace on the conversation's profile and model (services/ai/context-note.ts),
 * answering a note, nothing or a refusal. Only rows whose run id belongs to the conversation are
 * read, and the name check runs against the request's decrypted config and verified principal.
 * Registered with the per-profile routes, whose context it shares.
 */

import { type AiContextDraftRequest, aiContextDraftRequestSchema } from '@rediacc/shared';
import { resolveProfile } from '@rediacc/shared/ai';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { LanguageModel } from 'ai';
import type { Context, Hono } from 'hono';
import { draftContextNoteFor } from '../ai/context-note.js';
import { ProviderProfileError } from '../ai/provider.js';
import { BadAiRequest } from './ai-approval.js';
import { chatRedactorOf } from './ai-chat-tools.js';
import type { ProfileRouteContext } from './ai-profile-routes.js';
import { AI_PROFILE_UNRESOLVED } from './ai-route-types.js';
import type { SessionPrincipal } from './sessions.js';

/** The issue text of a malformed request whose validator named none. */
const UNNAMED_ISSUE = 'invalid';

export const CONTEXT_NOTE_ROUTE = { contextNote: PROXY_ROUTES.aiContextNote } as const;

/** The parsed body, or a BadAiRequest naming the first issue. */
async function bodyOf(c: Context): Promise<AiContextDraftRequest> {
  const parsed = aiContextDraftRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  throw new BadAiRequest(`Malformed AI request: ${where}${issue?.message ?? UNNAMED_ISSUE}`);
}

type Refused = { refusal: { error: string; code: string }; status: 404 | 422 };

/** The conversation's model: its profile, with the turn's model choice when the body names one. */
async function modelFor(
  ctx: ProfileRouteContext,
  principal: SessionPrincipal,
  session: { config: RdcConfig; configSessionId: string | undefined },
  body: AiContextDraftRequest
): Promise<{ model: LanguageModel } | Refused> {
  const sources = await ctx.profileSources(principal, session.config, session.configSessionId);
  const resolved = resolveProfile(sources, body.profile);
  if (!resolved.ok) {
    return { refusal: { error: resolved.message, code: AI_PROFILE_UNRESOLVED }, status: 404 };
  }
  const profile = body.model ? { ...resolved.profile, model: body.model } : resolved.profile;
  try {
    // The note's prompt carries conversation text: the second net masks the values of the request's
    // newest config, as a chat turn's redactor does (a slice's document may be newer than `session.config`).
    const net = chatRedactorOf(session.config, sources);
    return { model: ctx.modelOf(profile, ctx.rediaccOf(principal, body.conversationId, net)) };
  } catch (error) {
    if (!(error instanceof ProviderProfileError)) throw error;
    return { refusal: { error: error.message, code: AI_PROFILE_UNRESOLVED }, status: 422 };
  }
}

export function registerContextNoteRoute(app: Hono, ctx: ProfileRouteContext): void {
  app.post(CONTEXT_NOTE_ROUTE.contextNote, async (c) => {
    try {
      const principal = await ctx.helpers.authenticate(c.req.header('authorization'));
      const body = await bodyOf(c);
      const opened = await ctx.sessionOf(c, principal);
      const config = ctx.helpers.requestScopedConfig(opened.config) ?? opened.config;
      const session = { ...opened, config };
      const built = await modelFor(ctx, principal, session, body);
      if ('refusal' in built) return c.json(built.refusal, built.status);
      const answer = await draftContextNoteFor(
        body,
        { principal, config, model: built.model },
        c.req.raw.signal
      );
      return c.json(answer, 200, { 'Cache-Control': 'no-store' });
    } catch (error) {
      return ctx.refusal(c, error);
    }
  });
}
