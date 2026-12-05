import { getPlanFeatures } from "../subscription/constants.js";
import type { FeatureFlags } from "../subscription/types.js";

/** Social sign-in providers (D5). Issuer rules (D7) are added by the OIDC boxes. */
export const IDENTITY_PROVIDERS = [
  "google",
  "github",
  "microsoft",
  "gitlab",
] as const;
export type IdentityProvider = (typeof IDENTITY_PROVIDERS)[number];

/** The plan flags that gate identity features. The values live in PLAN_FEATURES. */
export const IDENTITY_FEATURE_KEYS = [
  "socialSignIn",
  "orgSso",
  "verifiedDomains",
  "jitProvisioning",
  "ssoEnforcement",
  "scim",
  "groupMapping",
] as const satisfies readonly (keyof FeatureFlags)[];
export type IdentityFeatureKey = (typeof IDENTITY_FEATURE_KEYS)[number];
export type IdentityFeatures = Record<IdentityFeatureKey, boolean>;

/** JIT adds at most this many members while an org is trialing (D5). */
export const JIT_TRIAL_MEMBER_CAP = 5;

/** Identity flags for a plan code; an unknown code gets COMMUNITY's. */
export function identityFeaturesFor(planCode: string): IdentityFeatures {
  const flags = getPlanFeatures(planCode);
  const out = {} as IdentityFeatures;
  for (const key of IDENTITY_FEATURE_KEYS) out[key] = flags[key];
  return out;
}

/**
 * The configured identity features the target plan lacks, in the order given.
 * The plan-change caller refuses the change while the result is non-empty.
 */
export function identityFeaturesLostOnChange(
  targetPlanCode: string,
  configured: readonly IdentityFeatureKey[],
): IdentityFeatureKey[] {
  const target = identityFeaturesFor(targetPlanCode);
  return configured.filter((key) => !target[key]);
}
