/**
 * Advisory wire schemas (PLAN-ai-security-fixes-mobile Design F1-F6, AD5): the raw source record
 * every install fetches from OSV and CISA KEV, the curated advisory Rediacc publishes as a signed
 * feed, and the advisory preferences a user or org sets. Shared by the account server, the CLI and
 * the web. Every number here is an integer, so each record has one canonical form to sign
 * (incident/canonical.ts); a CVSS score travels as a decimal string.
 */
import { z } from 'zod';
import { lazySchema } from './lazy-schema.js';
import { componentIdSchema, probeSpecSchema } from './probe.js';

export const ADVISORY_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export type AdvisorySeverity = (typeof ADVISORY_SEVERITIES)[number];
export const advisorySeveritySchema = lazySchema(() => z.enum(ADVISORY_SEVERITIES));

/** Severity order for floors: a severity passes a floor when its rank is at or above it. */
export function severityRank(severity: AdvisorySeverity): number {
  return ADVISORY_SEVERITIES.indexOf(severity);
}

export const ADVISORY_SOURCES = ['osv', 'kev'] as const;
export type AdvisorySource = (typeof ADVISORY_SOURCES)[number];

const isoTimestamp = lazySchema(() => z.iso.datetime({ offset: true }));

/** An OSV, CVE or GHSA identifier (`CVE-2024-6387`, `GHSA-xxxx-xxxx-xxxx`, `DEBIAN-CVE-...`). */
export const vulnIdSchema = lazySchema(() => z.string().regex(/^[A-Za-z][A-Za-z0-9._:-]{2,127}$/));

const osvEventSchema = lazySchema(() =>
  z.union([
    z.strictObject({ introduced: z.string().min(1).max(128) }),
    z.strictObject({ fixed: z.string().min(1).max(128) }),
    z.strictObject({ last_affected: z.string().min(1).max(128) }),
    z.strictObject({ limit: z.string().min(1).max(128) }),
  ])
);

export const osvRangeSchema = lazySchema(() =>
  z.object({
    type: z.enum(['SEMVER', 'ECOSYSTEM', 'GIT']),
    events: z.array(osvEventSchema).min(1).max(64),
  })
);

export const osvAffectedSchema = lazySchema(() =>
  z.object({
    package: z.object({
      ecosystem: z.string().min(1).max(64),
      name: z.string().min(1).max(256),
    }),
    ranges: z.array(osvRangeSchema).max(32).optional(),
    versions: z.array(z.string().min(1).max(128)).max(512).optional(),
  })
);

/** One raw record from a source, as stored in `advisory_sources`. */
export const advisorySourceRecordSchema = lazySchema(() =>
  z.strictObject({
    source: z.enum(ADVISORY_SOURCES),
    sourceId: vulnIdSchema,
    aliases: z.array(vulnIdSchema).max(64),
    modified: isoTimestamp,
    summary: z.string().max(1024),
    /** The source's own severity when it states one; KEV records carry none. */
    severity: advisorySeveritySchema.nullable(),
    /** KEV `dateAdded` (YYYY-MM-DD); null for OSV records. */
    kevDateAdded: z.iso.date().nullable(),
    affected: z.array(osvAffectedSchema).max(128),
  })
);
type AdvisorySourceRecord = z.infer<typeof advisorySourceRecordSchema>;

export type { AdvisorySourceRecord };

/** A curated advisory id: `RDC-<year>-<4+ digits>`. */
export const advisoryIdSchema = lazySchema(() => z.string().regex(/^RDC-\d{4}-\d{4,}$/));

/** One affected package of a curated advisory: the component, its OSV package and the ranges. */
export const curatedAffectedSchema = lazySchema(() =>
  osvAffectedSchema.extend({
    component: componentIdSchema,
  })
);

/**
 * The curated advisory Rediacc publishes (Design F1): components, affected ranges, the probe spec,
 * the curated part of the fix prompt, severity, the KEV flag and the broadcast flag. `revision`
 * bumps on every publish; a conversation records the revision it started from.
 */
export const curatedAdvisorySchema = lazySchema(() =>
  z.strictObject({
    id: advisoryIdSchema,
    revision: z.number().int().min(1),
    title: z.string().min(1).max(200),
    summary: z.string().min(1).max(4000),
    severity: advisorySeveritySchema,
    /** CVSS base score as a decimal string (`"9.8"`), or null. */
    cvss: z
      .string()
      .regex(/^(?:10\.0|\d\.\d)$/)
      .nullable(),
    kev: z.boolean(),
    broadcast: z.boolean(),
    sourceIds: z.array(vulnIdSchema).min(1).max(32),
    components: z.array(componentIdSchema).min(1).max(16),
    affected: z.array(curatedAffectedSchema).min(1).max(64),
    probe: probeSpecSchema,
    /** The curated section joined onto FIX_PROMPT_BASE (Design F7). */
    fixPrompt: z.string().max(16000),
    publishedAt: isoTimestamp,
    withdrawnAt: isoTimestamp.nullable(),
  })
);
type CuratedAdvisory = z.infer<typeof curatedAdvisorySchema>;

export type { CuratedAdvisory };

export const ADVISORY_CHANNELS = ['inApp', 'email', 'browser'] as const;
export const ADVISORY_DIGESTS = ['off', 'daily', 'weekly'] as const;

const includeExclude = <T extends z.ZodType>(item: T) =>
  z.strictObject({
    include: z.array(item).max(256),
    exclude: z.array(item).max(256),
  });

/**
 * Advisory preferences (AD5), for a user or as the org default: a severity floor (default high),
 * exploited-only, component and repo filters, channels and the digest. A broadcast reaches owners
 * and admins whatever these say; only the org opt-out stops it.
 */
export const advisoryPreferencesSchema = lazySchema(() =>
  z.strictObject({
    severityFloor: advisorySeveritySchema,
    exploitedOnly: z.boolean(),
    components: includeExclude(componentIdSchema),
    repos: includeExclude(z.string().min(1).max(256)),
    channels: z.strictObject({ inApp: z.boolean(), email: z.boolean(), browser: z.boolean() }),
    digest: z.enum(ADVISORY_DIGESTS),
  })
);
type AdvisoryPreferences = z.infer<typeof advisoryPreferencesSchema>;

export type { AdvisoryPreferences };

export const DEFAULT_ADVISORY_PREFERENCES: AdvisoryPreferences = {
  severityFloor: 'high',
  exploitedOnly: false,
  components: { include: [], exclude: [] },
  repos: { include: [], exclude: [] },
  channels: { inApp: true, email: true, browser: false },
  digest: 'off',
};

/**
 * Whether an advisory passes a set of preferences by its own fields (severity, KEV, components).
 * Repo filters need the case's repos and are applied by the delivery code; broadcasts bypass this.
 */
export function advisoryPassesPreferences(
  advisory: Pick<CuratedAdvisory, 'severity' | 'kev' | 'components'>,
  prefs: AdvisoryPreferences
): boolean {
  if (severityRank(advisory.severity) < severityRank(prefs.severityFloor)) return false;
  if (prefs.exploitedOnly && !advisory.kev) return false;
  const { include, exclude } = prefs.components;
  if (advisory.components.every((c) => exclude.includes(c))) return false;
  if (include.length > 0 && !advisory.components.some((c) => include.includes(c))) return false;
  return true;
}
