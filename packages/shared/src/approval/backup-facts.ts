/**
 * What a delete of hosted backups would remove, as the account server knows it (PLAN-own-storage-cleanup Design 8).
 *
 * The step of such a request (backup-delete.ts) holds ids. The server adds these facts from its own database when the
 * request is raised, the approve page draws them, and before the receipt is spent the server reads them again and
 * compares ({@link backupFactsChange}). Nothing in them comes from the caller.
 *
 * The names of apps and machines are encrypted in the customer's config, so the server knows an app by its id alone, and
 * a machine by its id and the name a customer typed in the portal. The page looks the names up in an unlocked config. A fact that
 * the server does not have is null, and the page says so.
 */
import { z } from 'zod';
import { RETENTION_KNOBS } from './backup-delete.js';

const knob = z.number().nullable();
const RetentionFactSchema = z.object(
  Object.fromEntries(RETENTION_KNOBS.map((name) => [name, knob])) as Record<
    (typeof RETENTION_KNOBS)[number],
    typeof knob
  >
);
type BackupRetentionFact = z.infer<typeof RetentionFactSchema>;

const SnapshotsFactSchema = z.object({
  count: z.number(),
  oldest: z.string().nullable(),
  newest: z.string().nullable(),
});

export const BackupDeleteFactsSchema = z.object({
  /** The app whose backups the request is about; null where it is about a whole storage. */
  app: z.string().nullable(),
  machines: z.array(z.object({ id: z.string(), label: z.string().nullable() })),
  /** What is stored now: of the app, or of the whole storage. */
  snapshots: SnapshotsFactSchema,
  /** The bytes these take in the store; for one snapshot the size of the disk in it. */
  bytes: z.number().nullable(),
  stores: z.array(
    z.object({
      id: z.string(),
      /** True for the storage at Rediacc, false for a store of the customer, null when the server does not know. */
      hosted: z.boolean().nullable(),
      bucket: z.string().nullable(),
    })
  ),
  /** Every app with backups in the storage, or in the clean-up; empty where the request is about one app. */
  apps: z.array(z.string()),
  /** Other apps, mostly forks, whose backups are stored under this app and go with them. */
  sharing: z.array(z.string()),
  /** Early backups of this app that are stored under another app, and go too. */
  elsewhere: z.array(SnapshotsFactSchema.extend({ app: z.string() })),
  /** When it takes effect. `waitDays` says that `at` is counted from the request, so `at` moves with the clock. */
  effect: z.object({
    now: z.boolean(),
    at: z.string().nullable(),
    waitDays: z.number().nullable(),
  }),
  /** The mark of a deleted app: how many snapshots stay after it, and for how many days. */
  mark: z.object({ keepLast: z.number(), days: z.number() }).nullable(),
  retention: z
    .object({ before: RetentionFactSchema.nullable(), after: RetentionFactSchema.nullable() })
    .nullable(),
  window: z.object({ before: z.number(), after: z.number() }).nullable(),
  cleanup: z.object({ chunks: z.number(), objects: z.number(), more: z.boolean() }).nullable(),
});
type BackupDeleteFacts = z.infer<typeof BackupDeleteFactsSchema>;

/** What of an approved delete is different now. */
export type BackupFactsChange = 'app' | 'store' | 'date' | 'value';

/**
 * What makes the approved facts and the current ones two different deletes, or null. More or fewer snapshots of the same
 * apps are the same delete, and so is one that reaches fewer apps or stores. An app or a store that was not shown is
 * another one, and so is another date or value. Where the time is counted from the request, the days are compared.
 */
export function backupFactsChange(
  approved: BackupDeleteFacts,
  current: BackupDeleteFacts
): BackupFactsChange | null {
  const adds = (before: string[], after: string[]) => after.some((id) => !before.includes(id));
  const under = (facts: BackupDeleteFacts) => facts.elsewhere.map(({ app }) => app);
  const place = (facts: BackupDeleteFacts) =>
    facts.stores.map(({ id, hosted, bucket }) => JSON.stringify([id, hosted, bucket]));
  if (
    approved.app !== current.app ||
    adds(approved.apps, current.apps) ||
    adds(approved.sharing, current.sharing) ||
    adds(under(approved), under(current))
  ) {
    return 'app';
  }
  if (adds(place(approved), place(current))) return 'store';
  const time = ({ effect }: BackupDeleteFacts) =>
    JSON.stringify([effect.now, effect.waitDays, effect.waitDays === null ? effect.at : null]);
  if (time(approved) !== time(current)) return 'date';
  const values = ({ mark, retention, window, cleanup, bytes, snapshots }: BackupDeleteFacts) => {
    const knobs = (fact: BackupRetentionFact | null | undefined) =>
      fact ? RETENTION_KNOBS.map((name) => fact[name]) : null;
    return JSON.stringify([
      mark && [mark.keepLast, mark.days],
      retention && [knobs(retention.before), knobs(retention.after)],
      window && [window.before, window.after],
      // A clean-up is one closed list, so its counts are part of it.
      cleanup && [cleanup.chunks, cleanup.objects, cleanup.more, bytes, snapshots.count],
    ]);
  };
  return values(approved) === values(current) ? null : 'value';
}

export type { BackupDeleteFacts, BackupRetentionFact };
