/**
 * From the facts about an app outside the list to a setup that the composer takes (PLAN-unknown-apps.md, R3): code writes it,
 * with the blocks of the ready-made packages, so an unknown app gets no field that those could not have.
 */
import { type AppSetup, type AppSetupSource, appSetupSchema } from '@rediacc/shared/blueprint';
import type { SettingFor, Setup } from './corrections.js';
import type { Database, SampleAnswers } from './sample-file.js';

/** MongoDB has no block; the page before the install names it as missing. */
type OwnDatabase = Exclude<Database, 'mongodb'>;

export interface ImagesFor {
  /** The image of the app, with its digest. */
  app: string;
  /** Our own image for each database, with its digest. */
  databases: Readonly<Record<OwnDatabase, string>>;
}

const WORDS: Record<OwnDatabase, { kind: string; port: string }> = {
  postgresql: { kind: 'postgres', port: '5432' },
  mariadb_mysql: { kind: 'mysql', port: '3306' },
};
const isOwn = (database: Database | undefined): database is OwnDatabase =>
  database !== undefined && database !== 'mongodb';

/** The fields that have a value. */
const filled = <T extends string>(all: Partial<Record<T, string | undefined>>) =>
  Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined)) as Partial<
    Record<T, string>
  >;

/** The names of the settings: those of the four parts of the connection, or of the one that holds it whole. */
function namesOf({ names = {}, start = {} }: SampleAnswers): Setup['names'] {
  const { kind, port, tables, line } = start;
  const connection = line
    ? { db_line: line.name, public_address: names.public_address }
    : { ...names };
  return filled<SettingFor>({
    ...connection,
    db_kind: kind?.name,
    db_port: port?.name,
    make_tables: tables?.name,
  });
}

/** The first setup: what the maker's file says, and what is known without it. */
export function firstSetup(
  answers: SampleAnswers,
  known: { port: number; memoryGb: number }
): Setup {
  const { database = [], data, ports, start = {}, secretNames } = answers;
  const port = ports.find((one) => one.endsWith('/tcp'));
  const [kind] = database;
  return {
    port: port ? Number.parseInt(port, 10) : known.port,
    folders: data,
    memoryGb: known.memoryGb,
    ...(kind && kind !== 'none' ? { database: kind } : {}),
    names: namesOf(answers),
    words: filled({
      kind: start.kind?.word,
      tables: start.tables?.word,
      scheme: start.line?.scheme,
      tail: start.line?.tail,
    }),
    secretNames,
  };
}

/** What a switch reads as on, where the log of the app names no word of its own. */
const SWITCHED_ON = 'true';

/** The value of each setting, with a mark where the machine puts a password or the address in. */
function valuesFor({ words = {} }: Setup, database: OwnDatabase | undefined) {
  const base = {
    own_key: '{{password:app_key}}',
    public_address: '{{address:url}}',
    make_tables: words.tables ?? SWITCHED_ON,
  };
  if (!database) return base;
  const { kind, port } = WORDS[database];
  return {
    ...base,
    db_host: 'db',
    db_user: 'app',
    db_password: '{{password:db}}',
    db_name: 'app',
    db_port: port,
    db_kind: words.kind ?? kind,
    db_line: `${words.scheme ?? kind}://app:{{password:db}}@db/app${words.tail ?? ''}`,
  };
}

function settingsOf(setup: Setup, database: OwnDatabase | undefined): Record<string, string> {
  const values: Record<string, string> = valuesFor(setup, database);
  const named = Object.entries(setup.names).flatMap(([what, name]) =>
    values[what] === undefined ? [] : [[name, values[what]]]
  );
  const env: Record<string, string> = Object.fromEntries(named);
  const more = (setup.secretNames ?? []).filter((name) => !Object.hasOwn(env, name));
  return {
    ...env,
    ...Object.fromEntries(more.map((name, at) => [name, `{{password:secret_${at + 1}}}`])),
  };
}

type Block = AppSetupSource['blocks'][number];

function databaseBlock(kind: OwnDatabase, images: ImagesFor): Block {
  const base = {
    id: 'db',
    image: images.databases[kind],
    database: 'app',
    user: 'app',
    password: 'db',
  };
  return kind === 'postgresql'
    ? { use: 'postgresql', ...base }
    : { use: 'mariadb', ...base, rootPassword: 'db_root' };
}

const passwordsIn = (env: Record<string, string>): string[] =>
  Object.values(env).flatMap((value) =>
    [...value.matchAll(/\{\{password:([a-z0-9_]+)\}\}/g)].map(([, id]) => id)
  );

/**
 * The setup for the composer. Undefined when a fact has no form that a block takes: then nothing is started.
 *
 * @public BLOCKER: the trial of step UA9 of agent/plans/PLAN-unknown-apps.md calls it once the test copy of UA6 to UA8 is in; until then only its tests do.
 */
export function madeSetup(setup: Setup, images: ImagesFor): AppSetup | undefined {
  if (setup.database === 'mongodb') return undefined;
  const database = isOwn(setup.database) ? setup.database : undefined;
  const env = settingsOf(setup, database);
  const kept = setup.folders.map((path, at) => ({
    folder: `data${at + 1}`,
    in: path,
    ...(setup.owner ? { owner: setup.owner } : {}),
  }));
  const passwords = new Set(passwordsIn(env));
  if (database) passwords.add('db');
  if (database === 'mariadb_mysql') passwords.add('db_root');
  const source: AppSetupSource = {
    asks: [],
    blocks: [
      ...(database ? [databaseBlock(database, images)] : []),
      {
        use: 'web',
        id: 'app',
        image: images.app,
        port: setup.port,
        public: true,
        env,
        ...(database ? { after: ['db'] } : {}),
        ...(kept.length > 0 ? { kept } : {}),
      },
      ...(passwords.size > 0 ? [{ use: 'passwords' as const, ids: [...passwords] }] : []),
    ],
    firstAdmin: { how: 'no_admin' },
  };
  const read = appSetupSchema.safeParse(source);
  return read.success ? read.data : undefined;
}
