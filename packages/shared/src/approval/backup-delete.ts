/**
 * Deletes of hosted backups by hand as approval steps (PLAN-own-storage-cleanup Design 8).
 *
 * Each request that removes backups, or shortens how long they are kept, is a step path of its own. The path stands for the
 * route and its method, and the slots for every field of the request, the subscription included, so a receipt admits this
 * one request and no other. All slots travel readable: the approve page draws them, and none is a secret.
 *
 * The account server builds the step from the request it received and hands it out with its refusal. Whoever asked raises an
 * action request with that step, a person approves it with the passkey, and the same request goes out again with the receipt
 * in `X-Console-Receipt`. No contract command carries one of these names, so neither an agent's grant nor the tap of a
 * command ever yields a receipt for one.
 */
import {
  type DigestStep,
  hashedStepDigest,
  PLAIN_VALUE_KEY,
  type SlotReadable,
} from '../advisory/step-digest.js';

/** The refusal of such a request without a receipt; its details carry the `step` to raise and its `stepDigest`. */
export const BACKUP_DELETE_APPROVAL_REQUIRED = 'BACKUP_DELETE_APPROVAL_REQUIRED';

/** The refusal of a receipt that does not admit the request it came with; its details carry the `reason`. */
export const BACKUP_DELETE_APPROVAL_REFUSED = 'BACKUP_DELETE_APPROVAL_REFUSED';

export const RETENTION_KNOBS = [
  'keepLast',
  'keepHourly',
  'keepDaily',
  'keepWeekly',
  'keepMonthly',
  'keepYearly',
  'keepWithinSeconds',
] as const;

const BACKUP_DELETE_SLOTS = {
  'account backup snapshot delete': ['subscription', 'lineage', 'snapshot'],
  'account backup purge': ['subscription', 'lineage'],
  'account backup orphan': ['subscription', 'lineage', 'keptUntil'],
  'account backup retention set': ['subscription', 'lineage', 'stream', ...RETENTION_KNOBS],
  'account backup retention clear': ['subscription', 'lineage', 'stream'],
  'account backup window shorten': ['subscription', 'days'],
  /** Ending the hosted storage: everything in it goes on `deleteOn`, a day in UTC. */
  'account storage end': ['organization', 'subscription', 'deleteOn'],
  'account backup store open': ['subscription', 'store', 'plan', 'listSha256', 'minutes'],
} as const satisfies Record<string, readonly string[]>;

export type BackupDeletePath = keyof typeof BACKUP_DELETE_SLOTS;

/** Every slot of one request; a field the request leaves out is null, and the step says "none" for it. */
export type BackupDeleteSlots<P extends BackupDeletePath> = Record<
  (typeof BACKUP_DELETE_SLOTS)[P][number],
  string | number | null
>;

export function isBackupDeletePath(pathKey: string): pathKey is BackupDeletePath {
  return Object.hasOwn(BACKUP_DELETE_SLOTS, pathKey);
}

export function backupDeleteSlotReadable(pathKey: BackupDeletePath): SlotReadable {
  const slots: readonly string[] = BACKUP_DELETE_SLOTS[pathKey];
  return (where, key) => where === 'params' && slots.includes(key);
}

/** The wire step of one request and its digest. No value is hashed, so the key it names is no config's. */
export async function backupDeleteStep<P extends BackupDeletePath>(
  pathKey: P,
  slots: BackupDeleteSlots<P>
): Promise<{ step: DigestStep; stepDigest: string }> {
  const names: readonly (keyof BackupDeleteSlots<P>)[] = BACKUP_DELETE_SLOTS[pathKey];
  const step: DigestStep = {
    pathKey,
    params: Object.fromEntries(
      names.map((name) => [name, { [PLAIN_VALUE_KEY]: String(slots[name] ?? 'none') }])
    ),
    positionals: {},
    keyRef: { configId: 'account-backups', configKeyVersion: 0 },
  };
  return { step, stepDigest: await hashedStepDigest(step) };
}
