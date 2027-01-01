/**
 * The usage of the calls a chat makes beside its answer: the Auto-mode judge, the feedback classifier and the
 * drafts. The loop tells the calls it streams (loop.ts `onModelCall`); these are asked whole, each by a function
 * of its own, so they are told here, where the model they run on is built. Without it an org was charged for calls
 * its AI usage page did not show (bench, 2026-12-24).
 */

import type { Profile } from '@rediacc/shared/ai';
import { type LanguageModel, wrapLanguageModel } from 'ai';
import { type AiModelCall, turnUsage } from '../ai/usage.js';
import type { AiChatRecording } from './ai-route-types.js';
import type { SessionPrincipal } from './sessions.js';

/** Who a chat's helper calls are counted for, and the conversation they belong to. */
export interface HelperCaller {
  principal: SessionPrincipal;
  conversationId: string;
}

/** `model` with each whole answer it gives reported as one call; a streamed answer is the loop's to tell. */
export function tellingHelperCalls(
  model: LanguageModel,
  profile: Profile,
  profileName: string,
  { principal, conversationId }: HelperCaller,
  transcripts: AiChatRecording['transcripts']
): LanguageModel {
  if (typeof model === 'string') return model;
  const tell = (call: Omit<AiModelCall, 'model'>): void => {
    const usage = turnUsage(profileName, profile, conversationId);
    usage.take({ model: profile.model, ...call });
    transcripts.usage(principal, usage.report());
  };
  return wrapLanguageModel({
    model,
    middleware: {
      wrapGenerate: async ({ doGenerate }) => {
        const started = Date.now();
        const latencyMs = () => Math.max(0, Date.now() - started);
        try {
          const result = await doGenerate();
          const { inputTokens, outputTokens } = result.usage;
          tell({
            inputTokens: inputTokens.total ?? 0,
            outputTokens: outputTokens.total ?? 0,
            ...(inputTokens.cacheRead === undefined ? {} : { cachedTokens: inputTokens.cacheRead }),
            ...(inputTokens.cacheWrite === undefined
              ? {}
              : { cacheWriteTokens: inputTokens.cacheWrite }),
            latencyMs: latencyMs(),
            outcome: 'ok',
          });
          return result;
        } catch (error) {
          tell({ inputTokens: 0, outputTokens: 0, latencyMs: latencyMs(), outcome: 'error' });
          throw error;
        }
      },
    },
  });
}
