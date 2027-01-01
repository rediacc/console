/**
 * The settings of a maker's file without which many apps do not start beside a database: its kind, its port, the switch that
 * makes the tables, and the form of a connection that is one text. The words differ from app to app ("postgres", "pgsql"), so
 * the file is asked before a model is. Only a word of these lists comes out, never a text of the file.
 */
import type { Database } from './sample-file.js';

export interface StartSettings {
  kind?: { name: string; word: string };
  port?: { name: string };
  tables?: { name: string; word: string };
  /** The whole connection: what stands before `://`, and what follows the name of the database. */
  line?: { name: string; scheme: string; tail: string };
}

const WORDS: Record<Database, ReadonlySet<string>> = {
  postgresql: new Set(['postgres', 'postgresql', 'pgsql', 'pg', 'postgresdb']),
  mariadb_mysql: new Set(['mysql', 'mariadb', 'maria', 'mysqli', 'mysql2']),
  mongodb: new Set(['mongodb', 'mongo']),
};
const PORTS: Record<Database, string> = {
  postgresql: '5432',
  mariadb_mysql: '3306',
  mongodb: '27017',
};
const KIND = /(?:type|kind|engine|client|driver|vendor|adapter|connection|dialect)$|^db$/i;
const YES = new Set(['1', 'true', 'yes', 'on']);
const LINE = /^([a-z][a-z0-9+]{1,20}):\/\/[^?#]*(\?[\w=&.-]{1,100})?$/;

type Setting = [name: string, value: string];
/** The one that fits; two of them say nothing, since either can be the wrong one. */
const only = (settings: Setting[]): Setting | undefined =>
  settings.length === 1 ? settings[0] : undefined;

/** `line` is the name of the setting that holds the whole connection, where the app has one. */
export function startSettings(
  environment: Readonly<Record<string, string>>,
  database: Database,
  line?: string
): StartSettings {
  const all = Object.entries(environment).map(([name, value]): Setting => [name, value.trim()]);
  const word = (value: string) => value.toLowerCase();
  const kind = only(
    all.filter(([name, value]) => KIND.test(name) && WORDS[database].has(word(value)))
  );
  const port = only(
    all.filter(([name, value]) => /port$/i.test(name) && value === PORTS[database])
  );
  const tables = only(all.filter(([name, value]) => /migrat/i.test(name) && YES.has(word(value))));
  const whole = line === undefined ? null : LINE.exec(environment[line]?.trim() ?? '');
  return {
    ...(kind ? { kind: { name: kind[0], word: kind[1] } } : {}),
    ...(port ? { port: { name: port[0] } } : {}),
    ...(tables ? { tables: { name: tables[0], word: tables[1] } } : {}),
    ...(line && whole ? { line: { name: line, scheme: whole[1], tail: whole[2] ?? '' } } : {}),
  };
}

/** The names of these settings, which the app gets from us. */
export const startNames = (start: StartSettings): string[] =>
  Object.values(start).map(({ name }: { name: string }) => name);
