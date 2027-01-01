/**
 * AI provider profile (D1 and D2 of PLAN-console-ai-providers).
 *
 * A profile tells the loop host how to talk to one model endpoint: the wire
 * format, the base URL, how the key is presented, the model name and what the
 * endpoint supports. Profiles live under `ai.providers` of the encrypted config
 * (org level in the shared config, team level in the team config).
 *
 * `key` may be absent only on a `byokOnly` profile, where a gateway holds the
 * provider key (Cloudflare AI Gateway BYOK) and the profile carries the gateway
 * token in `headers`. The schema checks shape; `validateProfile` adds the base
 * URL guard of base-url.ts, or for the on-prem `local` preset its local check.
 */
import { z } from 'zod';
import {
  type BaseUrlRefusal,
  LOCAL_PRESET_ID,
  type LocalEndpointPolicy,
  validateBaseUrl,
  validateLocalBaseUrl,
} from './base-url.js';

/** The highest per-turn output token cap a profile may name. */
export const MAX_OUTPUT_TOKENS_CEILING = 1_000_000;

export const PROFILE_FORMATS = ['anthropic-messages', 'openai-chat'] as const;
export type ProfileFormat = (typeof PROFILE_FORMATS)[number];

export const AUTH_SCHEMES = ['x-api-key', 'bearer'] as const;

/**
 * Effort levels a request may ask for: Anthropic's `output_config.effort` takes all five, an
 * OpenAI-compatible `reasoning_effort` the ones its model accepts. Which levels a model takes comes
 * from the provider's own model listing (models.ts), never from the level list itself.
 */
export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];
export type AuthScheme = (typeof AUTH_SCHEMES)[number];

export const CapabilitiesSchema = z.strictObject({
  tools: z.boolean(),
  streaming: z.boolean(),
  parallelToolCalls: z.boolean(),
  vision: z.boolean(),
});
type Capabilities = z.infer<typeof CapabilitiesSchema>;

export type { Capabilities };

export const ProfileSchema = z
  .strictObject({
    format: z.enum(PROFILE_FORMATS),
    baseURL: z.string().min(1),
    key: z.string().min(1).optional(),
    authScheme: z.enum(AUTH_SCHEMES),
    model: z.string().min(1),
    /** The model the Auto-mode judge runs on (D5 of PLAN-console-ai-assistant); `model` when absent. */
    judgeModel: z.string().min(1).optional(),
    /** The output token cap of one chat turn on this profile (D11); the loop's default when absent. */
    maxOutputTokens: z.number().int().min(1).max(MAX_OUTPUT_TOKENS_CEILING).optional(),
    /** The effort every chat on this profile asks for; the provider's own default when absent. */
    effort: z.enum(EFFORT_LEVELS).optional(),
    /** The context window of `model` in tokens, for a model whose listing does not report it; the loop budgets its history against it. */
    contextTokens: z.number().int().positive().optional(),
    headers: z.record(z.string().min(1), z.string()).optional(),
    capabilities: CapabilitiesSchema,
    preset: z.string().min(1).optional(),
    byokOnly: z.boolean().optional(),
  })
  .refine((profile) => profile.key !== undefined || profile.byokOnly === true, {
    path: ['key'],
    message: 'key may be absent only when byokOnly is true',
  });
type Profile = z.infer<typeof ProfileSchema>;

export type { Profile };

/** The `ai` leaf of the config: named profiles and the name used when none is chosen. */
export const AiConfigSchema = z.strictObject({
  providers: z.record(z.string().min(1), ProfileSchema),
  default: z.string().min(1).meta({ ref: 'aiProviders' }).optional(),
});
type AiConfig = z.infer<typeof AiConfigSchema>;

export type { AiConfig };

export interface ProfileIssue {
  /** Where the problem is, as a pointer path inside the profile (`/baseURL`). */
  path: string;
  message: string;
  /** Set for a base URL the guard refused. */
  refusal?: BaseUrlRefusal;
}

export type ProfileCheck = { ok: true; profile: Profile } | { ok: false; issues: ProfileIssue[] };

/** Where a profile is checked. */
export interface ProfileContext {
  /**
   * The executor's rules for a `local` profile (base-url.ts `validateLocalBaseUrl`). Absent, a local
   * profile's base URL is checked for shape alone, as the account form and profile resolution do;
   * the executor always passes its own, so a request never leaves on the shape check.
   */
  local?: LocalEndpointPolicy;
}

/** Shape check plus the base URL guard. Every problem is reported, not only the first. */
export function validateProfile(input: unknown, context: ProfileContext = {}): ProfileCheck {
  const parsed = ProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: `/${issue.path.join('/')}`,
        message: issue.message,
      })),
    };
  }
  const url =
    parsed.data.preset === LOCAL_PRESET_ID
      ? validateLocalBaseUrl(parsed.data.baseURL, context.local)
      : validateBaseUrl(parsed.data.baseURL);
  if (!url.ok) {
    return {
      ok: false,
      issues: [{ path: '/baseURL', message: url.message, refusal: url.reason }],
    };
  }
  return { ok: true, profile: parsed.data };
}
