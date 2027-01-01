/**
 * What an app that did not start says it lacks (PLAN-unknown-apps.md, Design 10). It is read from the app's own log, by
 * fixed forms and for every app alike. The log is a text of a stranger: only a kind of this list leaves it, with a port, a
 * folder or the name of a setting where it has one of our forms. An order that stands in a log changes nothing.
 */
import { holdsData, isSettingName, pathOf, portOf } from './sample-forms.js';

export type Lack =
  /** It does not know which database to use, and takes a file of its own or refuses. */
  | { kind: 'database_kind' }
  /** It has the kind, and not where the database is. */
  | { kind: 'database_place' }
  /** It wants the whole connection as one text. */
  | { kind: 'database_line'; name?: string }
  /** The database is there and has no tables of the app. */
  | { kind: 'tables' }
  | { kind: 'own_key'; name?: string }
  | { kind: 'public_address'; name?: string }
  | { kind: 'setting'; name: string }
  | { kind: 'folder'; path: string }
  | { kind: 'memory' }
  /** It wants something outside of the closed copy. No other setup helps against that. */
  | { kind: 'outside' };

export interface LogReading {
  /** Each lack once, in the order in which the log names it. */
  lacks: Lack[];
  /** The ports that the app says it listens on, whether or not it went on. */
  ports: string[];
}

const MAX_LINES = 2000;
const MAX_LINE = 600;

const LACKING =
  '(?:is |are |was )?(?:missing|required|undefined|empty|not set|not defined|not configured|must be set|must be provided)';
const DATABASE = '(?:database|db|postgres\\w*|mysql|mariadb|mongo\\w*|sql)';

/** The first form that fits a line is its lack, so the closer one stands before the wider one. */
const FORMS: readonly (readonly [RegExp, Lack['kind']])[] = [
  [/out of memory|OOMKilled|heap limit|cannot allocate memory/i, 'memory'],
  [
    /connection info string|connection string|datasource\.?url|(?:invalid|malformed) (?:database|db|connection) (?:url|uri)/i,
    'database_line',
  ],
  [
    /schema is not up to date|relation "[^"]*" does not exist|no such table|table .{1,80} doesn't exist|(?:pending|unapplied) migration|run (?:the )?(?:database )?migrations/i,
    'tables',
  ],
  [
    new RegExp(
      `(?:invalid|unknown|unsupported|no) ${DATABASE} (?:type|kind|driver|engine|dialect)|unable to open database file`,
      'i'
    ),
    'database_kind',
  ],
  [
    new RegExp(
      `${DATABASE}.{0,120}(?:connection refused|ECONNREFUSED|BAD_PORT|could not translate host|no such host|ENOTFOUND)|(?:connection refused|ECONNREFUSED).{0,120}(?::|port )(?:5432|3306|27017)\\b`,
      'i'
    ),
    'database_place',
  ],
  [
    /EHOSTUNREACH|ENETUNREACH|network is unreachable|temporary failure in name resolution|EAI_AGAIN|ENOTFOUND|no such host/i,
    'outside',
  ],
  [new RegExp(`(?:secret|encryption|app|signing)[ _.-]?key\\b.{0,60}?${LACKING}`, 'i'), 'own_key'],
  [
    new RegExp(
      `(?:public|base|site|external|app|root)[ _.-]?(?:url|address|domain|origin)\\b.{0,60}?${LACKING}`,
      'i'
    ),
    'public_address',
  ],
];

/** What a setting is for, by a name as most apps give it. */
const ROLES: readonly (readonly [RegExp, 'database_line' | 'own_key' | 'public_address'])[] = [
  [
    /(?:^|_)(?:DATABASE|DB|POSTGRES|POSTGRESQL|PG|MYSQL|MARIADB|MONGO|MONGODB)_(?:URL|URI|DSN)$/,
    'database_line',
  ],
  [/(?:^|_)(?:SECRET_KEY(?:_BASE)?|(?:APP|ENCRYPTION|SIGNING)_KEY|APP_SECRET)$/, 'own_key'],
  [
    /(?:^|_)(?:PUBLIC|BASE|SITE|EXTERNAL|APP|ROOT)_(?:URL|ADDRESS|DOMAIN|ORIGIN)$/,
    'public_address',
  ],
];

const FOLDER =
  /(?:permission denied|EACCES|read-only file system|EROFS).{0,120}?(\/[\w./-]+)|(\/[\w./-]+)['":\s]{1,4}.{0,30}?(?:permission denied|EACCES|read-only file system)/i;
const SETTING = new RegExp(
  `\\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\\b.{0,60}?${LACKING}|${LACKING}.{0,60}?\\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\\b`
);
const LISTENS =
  /\b(?:listening|listens|running|started|serving|available)\b.{0,60}?(?:https?:\/\/[\w.[\]*-]+:|(?:[\d.]+|\[::\]|\*|localhost):|:|\bport[ :=]+)(\d{2,5})\b/i;
/** The signs that colour a line. */
const COLOUR = new RegExp(`${String.fromCodePoint(27)}\\[[0-9;]*m`, 'g');

function lackOf(line: string): Lack | undefined {
  const folder = FOLDER.exec(line);
  const path = pathOf((folder?.[1] ?? folder?.[2] ?? '').replace(/[./]+$/, ''));
  if (path && holdsData(path)) return { kind: 'folder', path };
  const setting = SETTING.exec(line);
  const name = setting?.[1] ?? setting?.[2];
  const role = name && ROLES.find(([form]) => form.test(name))?.[1];
  if (role) return { kind: role, name };
  const kind = FORMS.find(([form]) => form.test(line))?.[1];
  if (kind) return { kind } as Lack;
  return name && isSettingName(name) ? { kind: 'setting', name } : undefined;
}

/**
 * Reads the last lines of the app's own log; the lines of its database and of the engine do not belong in it.
 *
 * @public BLOCKER: the trial of step UA9 of agent/plans/PLAN-unknown-apps.md calls it once the test copy of UA6 to UA8 is in; until then only its tests do.
 */
export function readLog(text: string): LogReading {
  const lacks = new Map<string, Lack>();
  const ports = new Set<string>();
  for (const whole of text.split('\n').slice(-MAX_LINES)) {
    const line = whole.slice(0, MAX_LINE).replace(COLOUR, '');
    const lack = lackOf(line);
    if (lack) lacks.set(JSON.stringify(lack), lacks.get(JSON.stringify(lack)) ?? lack);
    const port = portOf(LISTENS.exec(line)?.[1] ?? '');
    if (port) ports.add(port);
  }
  return { lacks: [...lacks.values()], ports: [...ports] };
}
