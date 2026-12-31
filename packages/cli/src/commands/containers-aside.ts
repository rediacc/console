/**
 * Containers of an app that are in none of its compose files: those that a start has put aside with their files, and those that a clean-up
 * leaves. A person gets the lines that the machine has for them. For an AI, and for a connection with limits, they are made here from the fields.
 */

import { formatSizeBytes } from '@rediacc/shared/renet-contract';
import { type HealthFinding, withFix } from '@rediacc/shared/services/machine/findings';
import { t } from '../i18n/index.js';
import { andForPerson, isAiAsking } from '../utils/ai-asking.js';
import { utcTime } from '../utils/utc-time.js';

interface Container {
  name: string;
  bytes: number;
}

/** `as` is the name that it has now, and `at` is when it was put aside. */
interface AsideContainer extends Container {
  as: string;
  at: string;
}

/** The containers of one app, as `machine health` has them. */
export interface AppContainersAside {
  guid: string;
  app: string;
  bytes: number;
  containers: AsideContainer[];
}

type Fields = Partial<Record<string, unknown>>;

const listIn = (value: unknown): Fields[] =>
  Array.isArray(value)
    ? value.filter((one): one is Fields => typeof one === 'object' && one !== null)
    : [];

const numberIn = (value: unknown): number => (typeof value === 'number' ? value : 0);

const asideIn = (value: unknown): AsideContainer[] =>
  listIn(value).map(({ name, as, at, bytes }) => ({
    name: String(name),
    as: String(as ?? name),
    at: String(at ?? '-'),
    bytes: numberIn(bytes),
  }));

/** What the machine says of all of them: the apps, and a line for each with what a person can do. */
export interface ContainersAside {
  apps: AppContainersAside[];
  text: string[];
}

/** From the answer of the machine. */
export function containersAsideIn(
  value: unknown,
  text: unknown
): { containersAside?: ContainersAside } {
  const apps = listIn(value).map(({ guid, app, bytes, containers }) => ({
    guid: String(guid),
    app: String(app ?? guid),
    bytes: numberIn(bytes),
    containers: asideIn(containers),
  }));
  return apps.length > 0
    ? { containersAside: { apps, text: Array.isArray(text) ? text.map(String) : [] } }
    : {};
}

/** Each with its size and the day since which it lies aside, and no more words: the sentences are in the catalog. */
const asideNames = (containers: readonly AsideContainer[]): string =>
  containers
    .map(({ as, at, bytes }) =>
      t('commands.containersAside.item', {
        name: as,
        size: formatSizeBytes(bytes),
        day: utcTime(at).slice(0, 10),
      })
    )
    .join(', ');

/** A line for each app, whatever the verdict is. What deletes one is for a person. */
export const containersAsideLines = ({ apps, text }: ContainersAside): string[] =>
  text.length > 0 && !isAiAsking()
    ? text
    : apps.map(({ app, bytes, containers }) =>
        andForPerson(
          t('commands.containersAside.ofApp', {
            ...{ app, count: containers.length, size: formatSizeBytes(bytes) },
            names: asideNames(containers),
          }),
          t('commands.containersAside.ofAppNext')
        )
      );

/** For a structured output. The lines of the machine name a delete, so an AI gets the apps alone. */
export const containersAsideFields = ({ apps, text }: ContainersAside): object => ({
  containers_aside: apps,
  ...(text.length > 0 && !isAiAsking() && { containers_aside_text: text }),
});

/** For a connection with limits: the apps that it covers, in no words of the machine. */
export function containersAsideWithinLimits(
  aside: ContainersAside | undefined,
  isCovered: (guid: string) => boolean
): { containersAside?: ContainersAside } {
  const apps = aside?.apps.filter(({ guid }) => isCovered(guid)) ?? [];
  return apps.length > 0 ? { containersAside: { apps, text: [] } } : {};
}

/** From so many on, or from this part of the disk of the app on, they are a warning. */
const MANY = 10;
const PART_OF_DISK = 10;
/** An app without an image has a folder there, whose size says nothing. No image of a disk is as small as this. */
const NO_IMAGE_BELOW = 16 * 1024 ** 2;
/** So many are named in a warning, and the others are counted. */
const NAMED = 5;

const isMuch = ({ containers, bytes }: AppContainersAside, disk: number | undefined): boolean =>
  containers.length >= MANY ||
  (disk !== undefined && disk >= NO_IMAGE_BELOW && bytes * PART_OF_DISK >= disk);

function warningText({ app, bytes, containers }: AppContainersAside): string {
  const names = containers.slice(0, NAMED).map(({ as }) => as);
  const others = containers.length - names.length;
  const said = t('commands.containersAside.many', {
    ...{ app, count: containers.length, size: formatSizeBytes(bytes) },
    names: names.join(', '),
  });
  const more = others > 0 ? ` ${t('commands.containersAside.manyOthers', { count: others })}` : '';
  return andForPerson(`${said}${more}`, t('commands.containersAside.ofAppNext'));
}

/** A warning for each app with many of them, or with much of its disk in them. `diskOf`: the size of the disk, when the machine says it. */
export const asideFindings = (
  apps: readonly AppContainersAside[],
  diskOf: (guid: string) => number | undefined
): HealthFinding[] =>
  apps
    .filter((one) => isMuch(one, diskOf(one.guid)))
    .map((one) =>
      withFix({
        code: 'repo.containers.aside',
        severity: 'warning',
        subject: one.app,
        detail: warningText(one),
        target: { repository: one.guid },
      })
    );

/** What the start after a cold backup has put aside, or undefined when that is nothing. */
export function asideByBackupLine(value: unknown, app: string): string | undefined {
  const containers = asideIn(value);
  if (containers.length === 0) return undefined;
  return t('commands.containersAside.byBackup', { app, names: asideNames(containers) });
}

/** What a clean-up has left, or undefined when that is nothing. The same container can be in more than one of the lists. */
export function containersKeptLine(...lists: unknown[]): string | undefined {
  const sizes = new Map(
    lists.flatMap(listIn).map(({ name, bytes }) => [String(name), numberIn(bytes)])
  );
  if (sizes.size === 0) return undefined;
  const names = [...sizes].map(([name, bytes]) => `${name} (${formatSizeBytes(bytes)})`);
  return t('commands.containersAside.kept', { count: names.length, names: names.join(', ') });
}
