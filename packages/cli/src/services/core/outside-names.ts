/**
 * What a connection with limits does not hear: the names of the machines and the apps that lie outside of them.
 *
 * A command reads the whole config, so a sentence, a way on or a field of an answer can name any of it. No command has to think of
 * that. Every value goes through here on its way into a text of rdc (i18n/config.ts), and every answer on its way out (output.ts and
 * errors.ts). An id of an app stays: it tells nobody what the app is.
 */

import { matchesGlob } from '@rediacc/shared/policy';
import { currentRequestContext, requestLimits } from './request-context.js';

const MACHINE = 'another machine';
const APP = 'another app';
/** In the place of a command that names one of them. */
const PERSON = 'a person who sees the whole config';

type Limits = NonNullable<ReturnType<typeof requestLimits>>;

interface Outside {
  machines: ReadonlySet<string>;
  /** Each with the tag `latest` and without it. */
  apps: ReadonlySet<string>;
}

const covers = (patterns: readonly string[], name: string): boolean =>
  patterns.some((pattern) => matchesGlob(pattern, name));

const spellings = (name: string): string[] => {
  const short = name.replace(/:latest$/, '');
  return short.includes(':') ? [short] : [short, `${short}:latest`];
};

/** Every app of the config, live or archived, with its machine. */
function* appsWithHome(): Generator<[string, string | undefined]> {
  const { resources, state } = currentRequestContext()?.config?.config ?? {};
  const homeOf = (place: { machine: string } | { datastore: string } | undefined) => {
    if (!place) return undefined;
    return 'machine' in place ? place.machine : state?.datastores?.[place.datastore]?.attachedTo;
  };
  for (const [family, { tags, placement }] of Object.entries(resources?.repositories ?? {})) {
    for (const tag of Object.keys(tags)) yield [`${family}:${tag}`, homeOf(placement)];
  }
  for (const one of resources?.deletedRepositories ?? []) {
    yield [`${one.name}:${one.tag ?? 'latest'}`, one.asideOn ?? homeOf(one.placement)];
  }
}

function outsideOf({ machines, repos }: Limits): Outside {
  const all = [...appsWithHome()];
  const isCovered = ([name, home]: [string, string | undefined]) =>
    (!repos || spellings(name).some((one) => covers(repos, one))) &&
    (!machines || (home !== undefined && covers(machines, home)));
  const inside = all.filter(isCovered);
  const names = new Set(inside.flatMap(([name]) => spellings(name)));
  const homes = new Set(inside.map(([, home]) => home));
  const known = [
    ...Object.keys(currentRequestContext()?.config?.config.resources?.machines ?? {}),
    ...all.flatMap(([, home]) => home ?? []),
  ];
  // With a limit on apps alone, a machine is inside when one of them is on it.
  const sees = (machine: string) => (machines ? covers(machines, machine) : homes.has(machine));
  return {
    machines: new Set(known.filter((machine) => !sees(machine))),
    // A name that one of its own apps has too is no secret.
    apps: new Set(all.flatMap(([name]) => spellings(name)).filter((name) => !names.has(name))),
  };
}

/** What lies outside for this request, by the config as it is now. Undefined without limits. */
function outside(): Outside | undefined {
  const limits = requestLimits();
  return limits && outsideOf(limits);
}

/** The words that stand for one name, or for `app@machine`. Undefined when it may be said. */
function standIn(word: string, { machines, apps }: Outside): string | undefined {
  if (machines.has(word)) return MACHINE;
  if (apps.has(word)) return APP;
  const [app, machine, more] = word.split('@');
  if (machine === undefined || more !== undefined) return undefined;
  if (apps.has(app)) return APP;
  return machines.has(machine) ? `${app}@(${MACHINE})` : undefined;
}

const isCommand = (text: string): boolean => text.startsWith('rdc ');
const namesOutside = (command: string, all: Outside): boolean =>
  command.split(/[\s'"=]+/).some((word) => standIn(word, all) !== undefined);

/** A name alone, a list of names, a command, or a sentence that has names in quotation marks. */
function sayWith(text: string, all: Outside): string {
  if (isCommand(text)) return namesOutside(text, all) ? PERSON : text;
  const whole = /\s/.test(text) ? undefined : standIn(text, all);
  if (whole !== undefined) return whole;
  const separator = /^[^\s,;]+([,;] [^\s,;]+)+$/.test(text) ? /([,;] )/ : undefined;
  if (separator) {
    return text
      .split(separator)
      .map((one) => standIn(one, all) ?? one)
      .join('');
  }
  return (
    text
      .replaceAll(/"([^"\s]+)"/g, (quoted, name: string) => {
        const said = standIn(name, all);
        return said === undefined ? quoted : `"${said}"`;
      })
      .replaceAll(/[^\s"'(),;]+@[^\s"'(),;]+/g, (word) => standIn(word, all) ?? word)
      // A machine writes its own sentences without the quotation marks. The name of an app can be any word, so that one stays there.
      .replaceAll(/\w[\w-]*(?:\.[\w-]+)*/g, (word) => (all.machines.has(word) ? MACHINE : word))
  );
}

/** A value on its way into a text of rdc. */
export function sayable(value: string): string {
  const all = outside();
  return all ? sayWith(value, all) : value;
}

/** Fields that hold the name of an app. A container or a service can have the same name, and stays. */
const APP_FIELDS = new Set(['repository', 'app', 'repo', 'other', 'owner', 'holder', 'parent']);
/** Fields that hold a machine. A move can name one that the config does not have any more. */
const MACHINE_FIELDS = new Set(['machine', 'movedTo', 'home', 'there', 'asideOn']);
/** Fields with sentences. */
const TEXT_FIELDS = new Set(['message', 'details', 'warnings', 'error', 'summary', 'description']);
/** Lists whose entries are apps, each with a `name`. */
const APP_LISTS = new Set(['family', 'forksElsewhere', 'deleted']);

interface Place {
  key: string;
  list: string;
}

function leaf(value: string, { key, list }: Place, all: Outside, limits: Limits): string {
  if (MACHINE_FIELDS.has(key) && limits.machines && !covers(limits.machines, value)) return MACHINE;
  if (all.machines.has(value)) return MACHINE;
  if (APP_FIELDS.has(key) || (key === 'name' && APP_LISTS.has(list))) {
    return standIn(value, all) ?? value;
  }
  return TEXT_FIELDS.has(key) || isCommand(value) ? sayWith(value, all) : value;
}

/** A way on whose command names something outside is none for this connection. */
const isWayOn = (one: unknown, all: Outside): boolean => {
  const run = (one as { run?: unknown } | null)?.run;
  return typeof run !== 'string' || !namesOutside(run, all);
};

function walk(value: unknown, place: Place, all: Outside, limits: Limits): unknown {
  if (typeof value === 'string') return leaf(value, place, all, limits);
  if (Array.isArray(value)) {
    const kept = place.key === 'options' ? value.filter((one) => isWayOn(one, all)) : value;
    return kept.map((one) => walk(one, { key: place.key, list: place.key }, all, limits));
  }
  if (value === null || typeof value !== 'object') return value;
  // A date and the like writes itself.
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [
      key,
      walk(one, { key, list: place.list }, all, limits),
    ])
  );
}

/** An answer on its way out. */
export function answerWithinLimits<T>(answer: T): T {
  const limits = requestLimits();
  if (!limits) return answer;
  return walk(answer, { key: '', list: '' }, outsideOf(limits), limits) as T;
}
