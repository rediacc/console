/**
 * `repository_own_port`: a port of an app gets its own number on the machine, which it did not get when it started. The machine
 * leaves a wish, and its route server acts on it some seconds later. The generated contract has the params of the function; the
 * answer and the refusals are written by hand. The machine gives a code and facts; the sentences are written here.
 */

import { t } from '../../i18n/index.js';
import { utcTime } from '../../utils/utc-time.js';
import { coverage } from '../core/outside-names.js';
import { areNamesHidden } from '../core/request-context.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { ExecuteResult } from '../executor/types.js';
import { objectsIn } from './deleted-week.js';

export type Protocol = 'tcp' | 'udp';

/** The app that has a number, or had it. */
interface Holder {
  guid?: string | null;
  name?: string | null;
  /** When the deleted one goes for good; not there while its days are not counted yet. */
  until?: string;
}

export interface OwnPortAnswer {
  port: number;
  protocol: Protocol;
  service: string;
  /** Where the app is served until then. */
  before: number;
  hadBy: Holder | null;
}

export interface OwnPortRefusal {
  code: string;
  message: string;
  hadBy?: Holder | null;
  wanted?: { port: number; protocol: Protocol }[];
}

export type OwnPortOutcome =
  | { is: 'given'; answer: OwnPortAnswer }
  | { is: 'refused'; refusal: OwnPortRefusal }
  /** The engine of the machine is older than this function. Nothing has changed. */
  | { is: 'unknown there' }
  | { is: 'failed'; result: ExecuteResult };

export interface PortWish {
  repository: string;
  machine: string;
  datastore?: string;
  port: number;
  protocol: Protocol;
  debug?: boolean;
}

const isPort = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 65_535;

/** The other app has its name only for a connection that covers it: one that is on the machine and not in the config is covered by none. */
function heard<T extends { hadBy?: Holder | null }>(said: T): T {
  if (!said.hadBy || !areNamesHidden() || coverage()(said.hadBy.guid ?? '')) return said;
  return { ...said, hadBy: { ...said.hadBy, name: null } };
}

/** Ask the machine. `takeReserved`: a person has said that the number of a deleted app may go. */
export async function askForOwnPort(wish: PortWish, takeReserved = false): Promise<OwnPortOutcome> {
  const { repository, machine, datastore, port, protocol, debug } = wish;
  const result = await getExecutor().execute({
    functionName: 'repository_own_port',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    params: { repository, port, protocol, ...(takeReserved && { take_reserved: true }) },
    captureOutput: true,
    // The answer decides whether a person is asked, so `--background` leaves it attached.
    probe: true,
    debug,
  });
  const said = [result.stderr, result.stdout, result.error];
  if (result.success) {
    const answer = objectsIn(result.stdout).find(
      (o) => o.port === port && o.protocol === protocol && isPort(o.before)
    );
    return answer
      ? { is: 'given', answer: heard(answer as unknown as OwnPortAnswer) }
      : { is: 'failed', result };
  }
  if (said.some((text) => text?.includes('unknown function: repository_own_port'))) {
    return { is: 'unknown there' };
  }
  const refusal = said
    .flatMap(objectsIn)
    .find((o) => typeof o.code === 'string' && typeof o.message === 'string');
  return refusal
    ? { is: 'refused', refusal: heard(refusal as unknown as OwnPortRefusal) }
    : { is: 'failed', result };
}

/** The name of the other app, or its GUID, or words for neither. */
export const holderName = (hadBy: Holder | null | undefined): string =>
  hadBy?.name ?? hadBy?.guid ?? t('commands.repo.ownPort.noName');

export const holderEnd = (hadBy: Holder | null | undefined): string =>
  hadBy?.until === undefined ? t('commands.repo.ownPort.noEnd') : utcTime(hadBy.until);

interface About extends Record<string, string | number> {
  name: string;
  machine: string;
  port: number;
  other: string;
  until: string;
  wanted: string;
}

const SENTENCES: Readonly<Record<string, (about: About) => string>> = {
  in_use: (about) => t('commands.repo.ownPort.refusal.inUse', about),
  reserved: (about) => t('commands.repo.ownPort.refusal.reserved', about),
  no_entry_point: (about) => t('commands.repo.ownPort.refusal.noEntryPoint', about),
  not_wanted: (about) =>
    about.wanted === ''
      ? t('commands.repo.ownPort.refusal.wantsNone', about)
      : t('commands.repo.ownPort.refusal.notWanted', about),
  already_own: (about) => t('commands.repo.ownPort.refusal.alreadyOwn', about),
  is_a_fork: (about) => t('commands.repo.ownPort.refusal.isAFork', about),
  not_found: (about) => t('commands.repo.ownPort.refusal.notFound', about),
  router_silent: (about) => t('commands.repo.ownPort.refusal.routerSilent', about),
};

/** The sentence for a refusal, or undefined for a code of a later engine. */
export function ownPortSentence(refusal: OwnPortRefusal, wish: PortWish): string | undefined {
  if (!Object.hasOwn(SENTENCES, refusal.code)) return undefined;
  return SENTENCES[refusal.code]({
    name: wish.repository,
    machine: wish.machine,
    port: wish.port,
    other: holderName(refusal.hadBy),
    until: holderEnd(refusal.hadBy),
    wanted: (refusal.wanted ?? []).map((one) => `${one.port}/${one.protocol}`).join(', '),
  });
}
