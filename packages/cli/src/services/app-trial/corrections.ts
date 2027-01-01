/**
 * The next setup of an app that did not start (PLAN-unknown-apps.md, Design 10). Code alone changes a setup, and only by what
 * the app itself says it lacks. Where the name of a setting is missing, one closed question is asked for it. Nothing here
 * opens anything or gives the app a right.
 */
import type { Lack, LogReading } from './findings.js';
import type { Database, NameOf } from './sample-file.js';

/** What a setting of the app is for. The app gets the value from us, under the name that it reads. */
export type SettingFor = NameOf | 'db_kind' | 'db_port' | 'db_line' | 'own_key' | 'make_tables';

export interface Setup {
  /** The port of its web page. */
  port: number;
  /** The folders that are kept. */
  folders: readonly string[];
  /** The user who gets the kept folders, `1000:1000`. */
  owner?: string;
  memoryGb: number;
  database?: Database;
  names: Readonly<Partial<Record<SettingFor, string>>>;
  /** The words of the maker's file for the values of those names; ours stand in where it has none. */
  words?: { kind?: string; tables?: string; scheme?: string; tail?: string };
  /** Settings that hold a password or a key of the app; each gets one that is made on the machine. */
  secretNames?: readonly string[];
}

/** What is known of the image, beside its setup. */
export interface ImageFacts {
  /** The user that the image runs as, in numbers; undefined for root. */
  user?: string;
}

export interface Correction {
  setup: Setup;
  /** Settings whose names are still to be found, each with a question of its own. */
  ask: SettingFor[];
  /** Settings that the app wants and that are none of ours to fill; the person decides about them. */
  open: string[];
}

const MAX_STARTS = 3;
const MEMORY_STEPS = [1, 2, 4, 8] as const;

const nameFor = (setup: Setup, what: SettingFor, name: string | undefined): Setup =>
  name && !setup.names[what] ? { ...setup, names: { ...setup.names, [what]: name } } : setup;

/** The settings that end a lack. A lack that stays with all of them in place has another cause. */
function settingsFor(lack: Lack): readonly SettingFor[] {
  switch (lack.kind) {
    case 'database_kind':
      return ['db_kind'];
    case 'database_place':
      return ['db_host', 'db_port'];
    case 'database_line':
      return ['db_line'];
    case 'tables':
      return ['make_tables'];
    case 'own_key':
      return ['own_key'];
    case 'public_address':
      return ['public_address'];
    default:
      return [];
  }
}

function withFolder(setup: Setup, path: string, { user }: ImageFacts): Setup {
  const isKept = setup.folders.some((kept) => `${path}/`.startsWith(`${kept}/`));
  return {
    ...setup,
    folders: isKept ? setup.folders : [...setup.folders, path],
    ...(user ? { owner: user } : {}),
  };
}

/** The next larger memory; the same setup when it has had its one step. */
function withMemory(setup: Setup, first: Setup): Setup {
  const more = MEMORY_STEPS.find((gb) => gb > first.memoryGb);
  return more ? { ...setup, memoryGb: more } : setup;
}

const numberOf = (port: string): number => Number.parseInt(port, 10);

/** The port that the log names, when it names one and not ours. */
function withPort(setup: Setup, ports: readonly string[]): Setup {
  const tcp = ports.filter((port) => port.endsWith('/tcp')).map(numberOf);
  const [only] = tcp;
  return tcp.length === 1 && only !== undefined ? { ...setup, port: only } : setup;
}

/** The setup with what one lack changes by itself, without a question. */
function changedBy(lack: Lack, setup: Setup, first: Setup, facts: ImageFacts): Setup {
  if (lack.kind === 'folder') return withFolder(setup, lack.path, facts);
  if (lack.kind === 'memory') return withMemory(setup, first);
  const [what] = settingsFor(lack);
  return what && 'name' in lack ? nameFor(setup, what, lack.name) : setup;
}

/** An app without a database is not given one here: that is another app than the one the person saw. */
const canHelp = (lack: Lack, { database }: Setup): boolean =>
  database !== undefined || !settingsFor(lack).some((what) => what.startsWith('db_'));

/**
 * What the last start teaches. `tried` holds every setup that was started, the first one first.
 *
 * @public BLOCKER: the trial of step UA9 of agent/plans/PLAN-unknown-apps.md calls it once the test copy of UA6 to UA8 is in; until then only its tests do.
 */
export function correct(
  tried: readonly [Setup, ...Setup[]],
  { lacks, ports }: LogReading,
  facts: ImageFacts = {}
): Correction {
  const last = tried.at(-1) ?? tried[0];
  const helped = lacks.filter((lack) => canHelp(lack, last));
  const setup = helped.reduce(
    (before, lack) => changedBy(lack, before, tried[0], facts),
    withPort(last, ports)
  );
  const ask = helped.flatMap(settingsFor).filter((what) => !setup.names[what]);
  const open = lacks.flatMap((lack) => (lack.kind === 'setting' ? [lack.name] : []));
  return { setup, ask: [...new Set(ask)], open };
}

/** The same setup, whatever the order in which its folders and settings were found. */
const markOf = ({ port, folders, owner, memoryGb, database, names, words }: Setup): string =>
  JSON.stringify([
    port,
    [...folders].sort((one, other) => one.localeCompare(other, 'en')),
    owner,
    memoryGb,
    database,
    words,
    Object.entries(names).sort(([one], [other]) => one.localeCompare(other, 'en')),
  ]);

/**
 * Whether a setup may be started: three starts at most, and none of them twice.
 *
 * @public BLOCKER: the trial of step UA9 of agent/plans/PLAN-unknown-apps.md calls it once the test copy of UA6 to UA8 is in; until then only its tests do.
 */
export function mayStart(tried: readonly Setup[], next: Setup): boolean {
  const mark = markOf(next);
  return tried.length < MAX_STARTS && tried.every((setup) => markOf(setup) !== mark);
}

/**
 * Whether the port of the setup is one on which the app was seen to listen. A page is opened on no other port: a guess can
 * lead to nothing, or to a page of the app that is not meant for people.
 *
 * @public BLOCKER: the trial of step UA9 of agent/plans/PLAN-unknown-apps.md calls it once the test copy of UA6 to UA8 is in; until then only its tests do.
 */
export const isPortSeen = ({ port }: Setup, seen: readonly string[]): boolean =>
  seen.includes(`${port}/tcp`);
