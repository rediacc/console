/**
 * The repo licence payload schema and its parser (PLAN-free-tier-org-binding D1, box FB1).
 *
 * Version 2 is the licence every server signed before the free-tier organization binding. Version 3 adds the
 * organization claims: `orgId`, `basis` ('free' | 'free-eligible' | 'paid'), `everPaid`, and the optional
 * `transferFrom` (the organization a transfer came from, on the first blob after an owner-approved transfer). The
 * claims are additive: a v3 blob carries every v2 field, and a reader that knows only v2 (renet's Go decoder
 * included) ignores them. Unknown extra fields are accepted and kept, so a later additive field never breaks an older
 * parser. The parser checks shape only; the signature is the verifier's job.
 */
import { z } from 'zod';
import { ForensicsClaimSchema } from '../forensics/claim.js';
import type { RepoLicense } from './types.js';

export const REPO_LICENSE_BASES = ['free', 'free-eligible', 'paid'] as const;
export const RepoLicenseBasisSchema = z.enum(REPO_LICENSE_BASES);

const PLAN_CODES = ['FREE', 'COMMUNITY', 'PROFESSIONAL', 'BUSINESS', 'ENTERPRISE'] as const;
const STATUSES = ['ACTIVE', 'INACTIVE', 'EXPIRED', 'SUSPENDED', 'GRACE'] as const;

const v2Fields = {
  subscriptionId: z.string().min(1),
  machineId: z.string().min(1),
  /** Only the Free License without an account names the workstation; account licenses issued before still carry it. */
  clientMachineId: z.string().optional(),
  repositoryGuid: z.string().min(1),
  grandGuid: z.string().min(1),
  kind: z.enum(['grand', 'fork']),
  planCode: z.enum(PLAN_CODES),
  status: z.enum(STATUSES),
  maxRepositorySizeGb: z.number(),
  luksUuid: z.string().optional(),
  storageFingerprint: z.string().optional(),
  datastoreId: z.string().optional(),
  renewalUrl: z.string().optional(),
  issuedAt: z.string().min(1),
  refreshRecommendedAt: z.string().min(1),
  hardExpiresAt: z.string().min(1),
  sequence: z.number(),
  prevChainHash: z.string(),
  issuedByEmail: z.string().optional(),
  forensics: ForensicsClaimSchema.optional(),
};

/** A v2 payload. Organization claims, if a v2 blob carried any, pass through unread like any unknown field. */
export const RepoLicenseV2Schema = z.looseObject({ version: z.literal(2), ...v2Fields });

/** A v3 payload: every v2 field plus the organization claims of D1. */
export const RepoLicenseV3Schema = z.looseObject({
  version: z.literal(3),
  ...v2Fields,
  orgId: z.string().min(1),
  basis: RepoLicenseBasisSchema,
  everPaid: z.boolean(),
  transferFrom: z.string().min(1).optional(),
});

export const RepoLicensePayloadSchema = z.discriminatedUnion('version', [
  RepoLicenseV2Schema,
  RepoLicenseV3Schema,
]);

type ParsedRepoLicense = z.infer<typeof RepoLicensePayloadSchema>;

export type { ParsedRepoLicense };

/** Parse a decoded payload object; throws a ZodError naming the first bad field. */
export function parseRepoLicense(payload: unknown): ParsedRepoLicense & RepoLicense {
  return RepoLicensePayloadSchema.parse(payload) as ParsedRepoLicense & RepoLicense;
}

/** Parse a payload object, answering null instead of throwing. */
export function safeParseRepoLicense(payload: unknown): (ParsedRepoLicense & RepoLicense) | null {
  const result = RepoLicensePayloadSchema.safeParse(payload);
  return result.success ? (result.data as ParsedRepoLicense & RepoLicense) : null;
}

/** Decode the base64 payload of a signed licence and parse it; null when it is not base64 JSON of a v2 or v3 licence. */
export function decodeRepoLicensePayload(
  payload: string
): (ParsedRepoLicense & RepoLicense) | null {
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return safeParseRepoLicense(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
