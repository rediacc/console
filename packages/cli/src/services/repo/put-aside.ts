/**
 * Copies of a repository that a transfer put aside, and transfers a machine refuses.
 *
 * A push, a pull or a move replaces the copy at its destination only when renet can prove that it is an older state of
 * what is sent. Without a proof renet keeps the copy beside the repositories and says so. A copy that was used there is
 * never replaced: the transfer is refused, and the machine notes it. Both stay until a person decides, so everything
 * here only reports. No repository listing has these copies, which is why whatever destroys a datastore asks for them.
 */

import type { SentCopy } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { t } from '../../i18n/index.js';
import { formatBytes } from '../../utils/format.js';
import { utcTime } from '../../utils/utc-time.js';

/** What one copy is: the room it takes and its last write. */
interface CopyState {
  allocated: number;
  written: string;
}

/** A copy that was put aside. `name` is the repository's GUID. */
export interface AsideCopy extends CopyState {
  name: string;
  /** The mount of the datastore it lies in. */
  datastore?: string;
  at?: string;
  /** The machine that sent what replaced it; none when a person put it aside. */
  from?: string;
}

/** A repository whose transfers to this machine are refused at the moment. */
interface RefusedTransfer {
  name: string;
  since: string;
  last: string;
  /** `used`: its copy here was used. `slot`: nobody can tell, and one copy is aside already. */
  why: string;
  from?: string;
  /** The mount of the datastore its copy lies in. */
  datastore?: string;
}

/** The `transfers` section of renet's listing, and the answer of `repository_put_aside_list`. */
export interface TransferState {
  put_aside: AsideCopy[];
  push_refused: RefusedTransfer[];
  /** Whole copies that a push has sent and could not put in place. In the listing alone. */
  sent_whole?: SentCopy[];
  /** Why they could not be listed. */
  error?: string;
}

/** `putAside` of a push, pull or migrate result: the copy that went aside, and what is in its place now. */
interface PutAside extends AsideCopy {
  datastore: string;
  why: string;
  now: CopyState;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCopyState = (value: unknown): value is CopyState =>
  isRecord(value) && typeof value.allocated === 'number' && typeof value.written === 'string';

/** Reads what renet said. An answer without both lists is an error: it must never read as "nothing is aside". */
export function readTransferState(answer: unknown): TransferState {
  const said = isRecord(answer) ? answer : {};
  const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
  const state = {
    put_aside: list<AsideCopy>(said.put_aside),
    push_refused: list<RefusedTransfer>(said.push_refused),
    ...(Array.isArray(said.sent_whole) && { sent_whole: said.sent_whole as SentCopy[] }),
  };
  if (typeof said.error === 'string' && said.error !== '') return { ...state, error: said.error };
  const complete = Array.isArray(said.put_aside) && Array.isArray(said.push_refused);
  return complete ? state : { ...state, error: t('services.putAside.badAnswer') };
}

/** What a person runs on the machine itself, since only a person decides about a copy. */
export const putAsideCommand = (args: string): string => `sudo renet repository put-aside ${args}`;

/** `41.0 GB, last written 2026-12-24T22:10:00Z` */
export function describeCopy({ allocated, written }: CopyState): string {
  return t('services.putAside.copy', { size: formatBytes(allocated), written: utcTime(written) });
}

const WHY_KEY: ReadonlyMap<string, string> = new Map([
  ['no-record', 'services.putAside.why.noRecord'],
  ['other-sender', 'services.putAside.why.otherSender'],
  ['other-image', 'services.putAside.why.otherImage'],
]);
/** For a reason that only a later renet knows. */
const WHY_UNKNOWN = 'services.putAside.why.unknown';

/** What to tell a person about the copy a transfer put aside on `machine`, from the `putAside` of its result. */
export function putAsideSentence(repo: string, machine: string, raw: unknown): string {
  const known =
    isCopyState(raw) &&
    isRecord(raw) &&
    isCopyState(raw.now) &&
    typeof raw.name === 'string' &&
    typeof raw.datastore === 'string';
  if (!known) {
    const command = putAsideCommand('--list');
    return t('services.putAside.saidWithoutDetails', { repo, machine, command });
  }
  const { name, datastore, why, now, ...copy } = raw as unknown as PutAside;
  return t('services.putAside.said', {
    repo,
    machine,
    command: putAsideCommand(`--restore --name ${name} --datastore ${datastore}`),
    why: t(WHY_KEY.get(why) ?? WHY_UNKNOWN),
    copy: describeCopy(copy),
    now: describeCopy(now),
  });
}
