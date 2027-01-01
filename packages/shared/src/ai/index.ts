/**
 * AI provider profiles: schema, presets, base URL guard and resolution. Pure and
 * runtime-free, so the account web, the CLI executor and the workers share it.
 */
export {
  type BaseUrlCheck,
  type BaseUrlRefusal,
  validateBaseUrl,
} from './base-url.js';
export {
  type AiCaller,
  AiCallerSchema,
  CALLER_NAME_MAX,
  CALLER_TEAMS_MAX,
  plainName,
} from './caller-facts.js';
export {
  CLAUDE_MODELS,
  DEFAULT_CLAUDE_MODEL,
  fallbackModels,
  type ModelEntry,
  type ModelListFailureReason,
  type ModelListResult,
  mergeModelLists,
} from './models.js';
export {
  buildProfile,
  getPreset,
  PRESETS,
  type Preset,
  type PresetBuild,
  type PresetInput,
  type PresetPlaceholder,
} from './presets.js';
export {
  type AiConfig,
  AiConfigSchema,
  AUTH_SCHEMES,
  type AuthScheme,
  type Capabilities,
  CapabilitiesSchema,
  EFFORT_LEVELS,
  type EffortLevel,
  PROFILE_FORMATS,
  type Profile,
  type ProfileCheck,
  type ProfileFormat,
  type ProfileIssue,
  ProfileSchema,
  validateProfile,
} from './profile.js';
export {
  asCreditRefusalCode,
  buildRediaccProfile,
  CREDIT_REFUSAL_MESSAGES,
  type CreditRefusalCode,
  isRediaccProfile,
  parseRediaccChoice,
  REDIACC_AI_BASE_URLS,
  REDIACC_AI_HOST,
  REDIACC_CHOICE_PREFIX,
  REDIACC_DEFAULT_MODELS,
  REDIACC_OFFERED_TIERS,
  REDIACC_TIERS,
  type RediaccTier,
  rediaccChoice,
} from './rediacc-tier.js';
export {
  type AiConfigs,
  type ProfileSource,
  type ResolvedProfile,
  type ResolveFailure,
  resolveProfile,
  type UsedProvider,
  usedProvider,
} from './resolve.js';
export * from './scripted/index.js';
