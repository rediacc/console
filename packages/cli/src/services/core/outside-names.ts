/**
 * What a connection with limits does not hear: the names of the machines and the apps that lie outside of them.
 *
 * A command reads the whole config, so a sentence, a way on or a field of an answer can name any of it. No command has to think of
 * that. Every value goes through here on its way into a text of rdc (i18n/config.ts), and every answer on its way out (output.ts and
 * errors.ts). What a machine or a program writes goes the same way at its one exit, the lines on stderr and the live events
 * (command-dispatch.ts). An id of an app stays: it tells nobody what the app is.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { repoHomeOf } from '@rediacc/shared/config-slices';
import { matchesGlob } from '@rediacc/shared/policy';
import { storedGrandTag } from '../config/grand-tag.js';
import {
  areNamesHidden,
  type CommandRequestContext,
  currentRequestContext,
  type RequestConfigScope,
  requestLimits,
} from './request-context.js';

const MACHINE = 'another machine';
const APP = 'another app';
/** In the place of a command that names one of them. */
const PERSON = 'a person who sees the whole config';

type Resources = NonNullable<RequestConfigScope['config']['resources']>;
type Archived = NonNullable<Resources['deletedRepositories']>[number];
type Limits = NonNullable<ReturnType<typeof requestLimits>>;

interface Outside {
  machines: ReadonlySet<string>;
  /** Each as it can be called. */
  apps: ReadonlySet<string>;
  /** What may be said: the machines and the apps inside. */
  inside: readonly string[];
}

const covers = (patterns: readonly string[], name: string): boolean =>
  patterns.some((pattern) => matchesGlob(pattern, name));

/** An app of the config: what it is called, its machine and its id. */
interface App {
  /** With its tag, and without it when it is the original of its family. */
  names: readonly string[];
  home: string | undefined;
  id: string;
}

/** The bare name of a family means its original, whatever tag that has. */
const namesOf = (family: string, tag: string, original: string | undefined): string[] =>
  tag === original ? [family, `${family}:${tag}`] : [`${family}:${tag}`];

/** The tag of the original of an archived app: as its family says, or its own when the family is gone and it is a fork of none. */
const originalOf = ({ tag, grandGuid, repositoryGuid }: Archived, family: string | undefined) =>
  family ?? (grandGuid === undefined || grandGuid === repositoryGuid ? tag : undefined);

/** Every app of the config, live or archived. */
function* appsWithHome(): Generator<App> {
  const { resources, state } = currentRequestContext()?.config?.config ?? {};
  const originals = new Map<string, string>();
  for (const [name, family] of Object.entries(resources?.repositories ?? {})) {
    const original = storedGrandTag(name, family);
    originals.set(name, original);
    const home = repoHomeOf(family.placement, state);
    for (const [tag, { repositoryGuid: id }] of Object.entries(family.tags)) {
      yield { names: namesOf(name, tag, original), home, id };
    }
  }
  for (const one of resources?.deletedRepositories ?? []) {
    const original = originalOf(one, originals.get(one.name));
    const home = one.asideOn ?? repoHomeOf(one.placement, state);
    yield { names: namesOf(one.name, one.tag, original), home, id: one.repositoryGuid };
  }
}

/** An app is covered when its name is, and the machine where it lives. */
const isCovered = ({ machines, repos }: Limits, { names, home }: App): boolean =>
  (!repos || names.some((one) => covers(repos, one))) &&
  (!machines || (home !== undefined && covers(machines, home)));

/**
 * Whether an app with this id is covered, for what a machine says of its apps. One that the config does not have is not: nobody can
 * say whose it is. Without limits every one is.
 */
export function coverage(): (id: string) => boolean {
  const ids = view()?.ids;
  return ids ? (id) => ids.has(id.toLowerCase()) : () => true;
}

/** Whether this is the name of an app that is covered, or of a family with such an app. Without limits every name is. */
export function isNameCovered(name: string): boolean {
  const limits = requestLimits();
  if (!limits) return true;
  return [...appsWithHome()].some(
    (app) =>
      app.names.some((one) => one === name || one.startsWith(`${name}:`)) && isCovered(limits, app)
  );
}

function outsideOf(limits: Limits): Outside {
  const { machines } = limits;
  const all = [...appsWithHome()];
  const inside = all.filter((app) => isCovered(limits, app));
  const names = new Set(inside.flatMap((app) => app.names));
  const homes = new Set(inside.map(({ home }) => home));
  const known = [
    ...Object.keys(currentRequestContext()?.config?.config.resources?.machines ?? {}),
    ...all.flatMap(({ home }) => home ?? []),
  ];
  // With a limit on apps alone, a machine is inside when one of them is on it.
  const sees = (machine: string) => (machines ? covers(machines, machine) : homes.has(machine));
  return {
    inside: [...names, ...known.filter(sees)],
    machines: new Set(known.filter((machine) => !sees(machine))),
    // A name that one of its own apps has too is no secret.
    apps: new Set(all.flatMap((app) => app.names).filter((name) => !names.has(name))),
  };
}

/** What a request with limits may hear, by one state of the config. */
interface View {
  config: RdcConfig | undefined;
  outside: Outside;
  /** The ids of the apps that are covered. */
  ids: ReadonlySet<string>;
  line: (text: string) => string;
}
const views = new WeakMap<CommandRequestContext, View>();

/** Made once for a request, and again when a write has replaced its config: a program can write many thousand lines. */
function view(): View | undefined {
  const context = currentRequestContext();
  if (!context?.limits) return undefined;
  const { limits } = context;
  const config = context.config?.config;
  const known = views.get(context);
  if (known && known.config === config) return known;
  const covered = [...appsWithHome()].filter((app) => isCovered(limits, app));
  const all = outsideOf(limits);
  const made: View = {
    ...{ config, outside: all, line: lineFilter(all) },
    ids: new Set(covered.map(({ id }) => id.toLowerCase())),
  };
  views.set(context, made);
  return made;
}

/** What lies outside for this request. Undefined without limits. */
const outside = (): Outside | undefined => view()?.outside;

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

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Finds each of the names where no letter and no digit touches it. The longest one wins. */
function anyOf(names: Iterable<string>): RegExp | undefined {
  const each = [...names].sort((a, b) => b.length - a.length);
  if (each.length === 0) return undefined;
  const words = each.map((name) => name.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![a-z0-9])(?:${words.join('|')})(?![a-z0-9])`, 'gi');
}

/**
 * What takes the names out of a text that is no sentence of rdc: a line of the machine or of a program. A path, a host or a label can
 * have a name as a part, so the whole word goes.
 */
function lineFilter(all: Outside): (text: string) => string {
  const may = anyOf(all.inside);
  const [apps, machines] = [anyOf(all.apps), anyOf(all.machines)];
  const has = (word: string, names: RegExp | undefined) =>
    names !== undefined && word.search(names) >= 0;
  const standsFor = (word: string): string => {
    const rest = may ? word.replaceAll(may, ' ') : word;
    if (has(rest, apps)) return APP;
    return has(rest, machines) ? MACHINE : word;
  };
  return (text) => text.replaceAll(/[\w.:-]+/g, (word) => (ID.test(word) ? word : standsFor(word)));
}

/** In the place of a reason: a text of the machine about why can have a path or another app in it. */
export const NOT_SAID = 'the reason is not given to this connection';

/** A reason in the words of the machine. It can name any app there, also one that nothing else in the answer names. */
export const reasonWithinLimits = (reason: string): string =>
  areNamesHidden() ? NOT_SAID : reason;

/** A text that no sentence of rdc is, on its way out. */
export function lineWithinLimits(text: string): string {
  return view()?.line(text) ?? text;
}

/** Fields of a live event with a word of the protocol in them. */
const EVENT_WORDS = new Set(['type', 'level', 'name', 'ts', 'place', 'job_id', 'state']);

/** A live event on its way out. What a program writes for the call that asked for it (`output`) is the answer, and stays. */
export function eventWithinLimits<T extends { type: string }>(event: T): T {
  const filter = event.type === 'output' ? undefined : view()?.line;
  if (!filter) return event;
  const inside = (value: unknown): unknown => {
    if (typeof value === 'string') return filter(value);
    if (Array.isArray(value)) return value.map(inside);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, one]) => [key, EVENT_WORDS.has(key) ? one : inside(one)])
    );
  };
  return inside(event) as T;
}

/** Fields that hold the name of an app. A container or a service can have the same name, and stays. */
const APP_FIELDS = new Set(['repository', 'app', 'repo', 'other', 'owner', 'holder', 'parent']);
/** Fields that hold a machine. A move can name one that the config does not have any more. */
const MACHINE_FIELDS = new Set(['machine', 'movedTo', 'home', 'there', 'asideOn']);
/** Fields with sentences. */
const TEXT_FIELDS = new Set([
  'message',
  'details',
  'warnings',
  'error',
  'summary',
  'description',
  'guidance',
]);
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
  const all = outside();
  if (!limits || !all) return answer;
  return walk(answer, { key: '', list: '' }, all, limits) as T;
}
