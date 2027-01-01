/**
 * What the machine says of the containers of its apps and of the users of its hub, in `machine health`. None of it is an app that is
 * down, so it changes no verdict.
 */

import { t } from '../../i18n/index.js';
import { NOT_SAID } from '../../services/core/outside-names.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { omitKey } from '../../utils/omit-key.js';

/** The containers of one Docker. That of a user of the hub has no guid. */
export interface ContainersNote {
  guid?: string;
  app: string;
  /** Why nobody could look at them: the Docker is stopped, or does not answer. */
  silent?: string;
  text: string[];
}

type Found = { containersNotes?: ContainersNote[] };

const ofNotes = (containersNotes: ContainersNote[]): Found =>
  containersNotes.length > 0 ? { containersNotes } : {};

/** From the answer of the machine. An older renet has no such field, and an entry that is no object says nothing. */
export const containersNotesIn = (value: unknown): Found =>
  Array.isArray(value)
    ? ofNotes(
        value
          .filter((note) => typeof note === 'object' && note !== null)
          .map((note) => ({
            ...note,
            app: String(note.app),
            text: Array.isArray(note.text) ? note.text.map(String) : [],
          }))
      )
    : {};

/** For a connection with limits: that there is something about the apps that it covers, in no words of the machine, and no user of the hub. */
export const containersNotesWithinLimits = (
  notes: ContainersNote[] | undefined,
  isCovered: (guid: string) => boolean
): Found =>
  ofNotes(
    (notes ?? [])
      .filter(({ guid }) => guid !== undefined && isCovered(guid))
      .map(({ guid, app, silent }) => ({
        ...{ guid, app, text: [] },
        ...(silent && { silent: NOT_SAID }),
      }))
  );

type Namer = (guid: string) => string | undefined;

/**
 * With the name that this config has for an app, in the sentences and in the commands: the machine knows the name that somebody gave
 * at the last start, or none. A command has the id when the config has no name, since a name from elsewhere can be another app here.
 */
export function containersNotesNamed(
  notes: ContainersNote[] | undefined,
  inConfig: Namer,
  nameOf: Namer
): Found {
  const named = (note: ContainersNote): ContainersNote => {
    const { guid, app } = note;
    if (guid === undefined) return note;
    const name = inConfig(guid) ?? (app === guid ? nameOf(guid) : undefined) ?? app;
    const plain = app.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    const said = new RegExp(`(^|--repo |repo (?:up|down) )${plain}(?=[:, ]|$)`, 'g');
    const text = note.text.map((line) =>
      line.replace(said, (_, before: string) => before + (before ? (inConfig(guid) ?? guid) : name))
    );
    return { ...note, app: name, text };
  };
  return ofNotes((notes ?? []).map(named));
}

/**
 * The lines about them. Those of the machine name a restart, so an AI hears that a person has to read them, as does who gets no words
 * of the machine. The apps at which nobody could look get one line together: a stopped app is nothing that somebody has to see to.
 */
export function containersNotesLines(notes: ContainersNote[]): string[] {
  const silent = notes.filter((note) => note.silent);
  const together = silent.length > 1;
  const lines = notes.flatMap(({ app, silent: why, text }) => {
    const left = why && together ? text.filter((line) => !line.includes(why)) : text;
    if (!isAiAsking() && text.length > 0) return left;
    return why && together ? [] : [t('commands.machine.health.containersNote', { app })];
  });
  if (!together) return lines;
  const apps = silent.map(({ app }) => app).join(', ');
  return [...lines, t('commands.machine.health.containersSilent', { count: silent.length, apps })];
}

/** For a structured output. */
export const containersNotesFields = (notes: ContainersNote[]): object => ({
  containers: isAiAsking() ? notes.map((note) => omitKey(note, 'text')) : notes,
});
