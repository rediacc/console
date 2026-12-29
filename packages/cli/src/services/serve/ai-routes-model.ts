/**
 * The model side of the AI routes: which model a request's profile resolves to, the ids a Rediacc tier
 * call is billed under, and the Auto-mode judge, all built over the route deps' `chat` seams.
 */

import { type AiConfigs, type Profile, resolveProfile } from '@rediacc/shared/ai';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import type { LanguageModel } from 'ai';
import { type JudgeInput, type JudgeVerdict, judgeModelOf, runJudge } from '../ai/judge.js';
import {
  createProviderModel,
  type LocalEndpoint,
  NO_LOCAL_ENDPOINT,
  type PromptSecretNet,
  type ProviderModelOptions,
  ProviderProfileError,
} from '../ai/provider.js';
import type { BuiltModel } from './ai-chat-tools.js';
import { type HelperCaller, tellingHelperCalls } from './ai-helper-usage.js';
import { AI_PROFILE_UNRESOLVED, type AiRouteDeps } from './ai-route-types.js';
import type { SessionPrincipal } from './sessions.js';

/** The options of a request's model, with who its helper calls are counted for (ai-helper-usage.ts). */
type RoutedModelOptions = ProviderModelOptions & { caller?: HelperCaller };

/**
 * The profile with the model chosen for a turn, for this turn only; the judge stays on the profile's own. The effort of the
 * profile was set for that one too, and another model may not take it.
 */
function withModel(own: Profile, modelId: string | undefined): Profile {
  if (!modelId) return own;
  const kept = modelId === own.model ? own : omitKey(own, 'effort');
  return { ...kept, model: modelId, judgeModel: judgeModelOf(own) };
}

/** `local` is the executor's rules for an on-prem `local` profile (provider.ts `localEndpointPolicyOf`). */
export function modelBuildersOf(ai: AiRouteDeps, local: LocalEndpoint = NO_LOCAL_ENDPOINT) {
  /**
   * The options a request's model is built with: the ids a Rediacc tier call is billed under (the
   * authenticated person and a conversation; the smoke route names the fixed `smoke-test`), the
   * session redactor the second net masks every outgoing prompt with (provider.ts), and a daemon's
   * local endpoint rules (a container's are the default the provider applies when none is named).
   */
  const rediaccOf = (
    principal: SessionPrincipal,
    conversationId: string,
    secretNet: PromptSecretNet
  ): RoutedModelOptions => ({
    caller: { principal, conversationId },
    rediacc: { userId: principal.userId, conversationId },
    secretNet,
    ...(local.placement === 'daemon' ? { local } : {}),
  });

  /** The name each built profile resolved under, for the usage reports of the calls made on it. */
  const names = new WeakMap<Profile, string>();

  const modelOf = (
    profile: Profile,
    { caller, ...options }: RoutedModelOptions,
    name = names.get(profile) ?? 'default'
  ): LanguageModel => {
    const model = (ai.chat?.createModel ?? createProviderModel)(profile, options);
    const transcripts = ai.chat?.recording?.transcripts;
    return caller && transcripts
      ? tellingHelperCalls(model, profile, name, caller, transcripts)
      : model;
  };

  /** The Auto-mode judge: the seam when given, else the profile's judge model. */
  const judgeOf = (profile: Profile, options: RoutedModelOptions) => (input: JudgeInput) => {
    if (ai.chat?.judge) return ai.chat.judge(profile, input);
    // The same builder as the chat's, so a Rediacc tier judge is billed to the caller's ids too.
    try {
      return runJudge(profile, input, {
        model: modelOf({ ...profile, model: judgeModelOf(profile) }, options, names.get(profile)),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return Promise.resolve<JudgeVerdict>({
        verdict: 'block',
        reason: `The judge could not be asked: ${detail}`.slice(0, 2000),
      });
    }
  };

  /** The model of the profile a request resolves to, or the refusal that answers it. */
  function buildModel(
    sources: AiConfigs,
    name: string | undefined,
    options: RoutedModelOptions,
    modelId?: string
  ): BuiltModel | { refusal: { error: string; code: string }; status: 404 | 422 } {
    const resolved = resolveProfile(sources, name);
    if (!resolved.ok) {
      return { status: 404, refusal: { error: resolved.message, code: AI_PROFILE_UNRESOLVED } };
    }
    const profile = withModel(resolved.profile, modelId);
    names.set(profile, resolved.name);
    try {
      return { model: modelOf(profile, options), profile, name: resolved.name };
    } catch (error) {
      if (!(error instanceof ProviderProfileError)) throw error;
      return { status: 422, refusal: { error: error.message, code: AI_PROFILE_UNRESOLVED } };
    }
  }

  return { rediaccOf, modelOf, judgeOf, buildModel };
}
