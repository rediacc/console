/**
 * The building blocks of a blueprint. Each function turns one block of a manifest into a piece of a compose file; `rediaccfile.ts` holds the functions of the one Rediaccfile.
 *
 * Every program runs on the host network of its own repository with an address of its own. A program reaches another one by its name, so no block maps a port; the labels of a public web page and of an extra port ask renet for a route.
 */

import type { BlockOf, Blueprint, BlueprintBlock } from '@rediacc/shared/blueprint';
import {
  BlueprintComposeError,
  type BlueprintValues,
  literal,
  passwordVariable,
} from './values.js';

/** Marks a program that renet holds back in a copy, whatever its name is. */
export const PARK_LABEL = 'rediacc.park';

/** The fields of a compose service that a block may set. */
export interface ComposeService {
  image?: string;
  entrypoint?: string[];
  command?: string[];
  user?: string;
  environment?: Record<string, string>;
  volumes?: string[];
  tmpfs?: string[];
  depends_on?: Record<string, { condition: 'service_healthy' | 'service_started' }>;
  profiles?: string[];
  restart?: 'unless-stopped' | 'no';
  stop_grace_period?: string;
  labels?: Record<string, string>;
  healthcheck?: {
    test: string[];
    interval: string;
    timeout: string;
    retries: number;
    start_period: string;
  };
}

/** A kept folder: `data/<folder>` in the repository, `in` the container of `service`. */
export interface KeptFolder {
  folder: string;
  in: string;
  service: string;
  owner?: string;
}

export interface Fragment {
  services?: Record<string, ComposeService>;
  folders?: KeptFolder[];
  /** Names of the variables with passwords the machine makes. */
  passwords?: string[];
}

export interface BlockContext {
  values: BlueprintValues;
  /** Programs that report their health; others are waited for only until they run. */
  healthy: ReadonlySet<string>;
}

type Program = BlockOf<'web' | 'process' | 'timer'>;

/** The profile that keeps a program out of the normal start. */
const STEPS_PROFILE = 'steps';

const password = (id: string): string => `\${${passwordVariable(id)}}`;

export const keptVolume = (folder: string, target: string): string => `./data/${folder}:${target}`;

/** Enough for a cache of names or a lock file; a program that needs more has something to keep. */
const SCRATCH_SIZE = '16m';
const inMemory = (folder: string): string => `${folder}:size=${SCRATCH_SIZE}`;

const joined = <T>(base: readonly T[] | undefined, own: readonly T[] | undefined): T[] => [
  ...new Set([...(base ?? []), ...(own ?? [])]),
];

/** A program with what it takes over from the one it follows. */
export function wholeProgram(blueprint: Blueprint, program: Program): Program {
  const followed = 'sameAs' in program ? program.sameAs : undefined;
  if (!followed) return program;
  const base = blueprint.blocks.find(
    (block): block is BlockOf<'web' | 'process'> =>
      (block.use === 'web' || block.use === 'process') && block.id === followed
  );
  if (!base) throw new BlueprintComposeError(`The program "${followed}" does not exist.`);
  return {
    ...program,
    image: program.image ?? base.image,
    after: program.after ?? base.after,
    user: program.user ?? base.user,
    kept: joined(base.kept, program.kept),
    files: joined(base.files, program.files),
    scratch: joined(base.scratch, program.scratch),
    env: { ...base.env, ...program.env },
  } as Program;
}

function settings(program: Program, values: BlueprintValues): Record<string, string> {
  const entries = Object.entries(program.env ?? {}).map(
    ([name, text]) => [name, values.setting(name, text)] as const
  );
  return Object.fromEntries(
    entries.filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

/** Fields with something in them; an empty list or map stays out of the compose text. */
function filled(service: ComposeService): ComposeService {
  return Object.fromEntries(
    Object.entries(service).filter(
      ([, value]) =>
        value !== undefined && (typeof value !== 'object' || Object.keys(value).length > 0)
    )
  );
}

/** What web pages, processes and timers have in common. */
function programFragment(program: Program, ctx: BlockContext, extra: ComposeService): Fragment {
  const waits = (program.after ?? []).map(
    (id) =>
      [
        id,
        { condition: ctx.healthy.has(id) ? 'service_healthy' : 'service_started' } as const,
      ] as const
  );
  const command = program.command && ctx.values.words(program.id, program.command).map(literal);
  const kept = program.kept ?? [];
  return {
    services: {
      [program.id]: filled({
        image: program.image,
        command,
        user: program.user,
        environment: settings(program, ctx.values),
        volumes: [
          ...kept.map((folder) => keptVolume(folder.folder, folder.in)),
          ...(program.files ?? []).map((file) => `./files/${file.file}:${file.in}:ro`),
        ],
        tmpfs: (program.scratch ?? []).map(inMemory),
        depends_on: Object.fromEntries(waits),
        restart: 'unless-stopped',
        ...extra,
      }),
    },
  };
}

const ownFolders = (program: Program): KeptFolder[] =>
  (program.kept ?? []).map(({ folder, in: target, owner }) => ({
    folder,
    in: target,
    service: program.id,
    ...(owner ? { owner } : {}),
  }));

/** Block 1: a program with a web page. The label gives it an address of its own. */
export function webBlock(block: BlockOf<'web'>, ctx: BlockContext): Fragment {
  const labels = block.public ? { 'rediacc.service_port': String(block.port) } : undefined;
  return { ...programFragment(block, ctx, { labels }), folders: ownFolders(block) };
}

/** Block 2: one more port. A port without `public` needs nothing: the other programs reach it as it is. */
export function extraPortBlock(block: BlockOf<'extra_port'>): Fragment {
  if (!block.public) return {};
  const labels = { [`rediacc.${block.protocol}_ports`]: String(block.port) };
  return { services: { [block.program]: { labels } } };
}

function healthcheck(test: string[], withinSeconds: number): ComposeService['healthcheck'] {
  return {
    test,
    interval: '10s',
    timeout: '5s',
    retries: 3,
    start_period: `${withinSeconds}s`,
  };
}

/** A database or a cache: it keeps `data/<id>` and gets a minute to write everything down when it stops. */
function storeFragment(id: string, target: string, service: ComposeService): Fragment {
  return {
    services: {
      [id]: {
        ...service,
        volumes: [keptVolume(id, target)],
        restart: 'unless-stopped',
        stop_grace_period: '1m',
      },
    },
    folders: [{ folder: id, in: target, service: id }],
  };
}

/**
 * Every program listens on 0.0.0.0 and not on `::`. The machine leads a listen on 0.0.0.0 to the address of the app itself; one on `::` takes the port for the whole machine, so a second app or a test copy with the same port does not start. An image that listens on `::` by default is told so in its block here, or in its package.
 */
const EVERY_IPV4 = '0.0.0.0';

/** Block 3. From version 18 on, the image keeps its data one folder higher. */
export function postgresqlBlock(block: BlockOf<'postgresql'>): Fragment {
  const version = Number(/:(\d+)[^/]*@/.exec(block.image)?.[1]);
  const target = version >= 18 ? '/var/lib/postgresql' : '/var/lib/postgresql/data';
  return storeFragment(block.id, target, {
    image: block.image,
    command: ['-c', `listen_addresses=${EVERY_IPV4}`],
    tmpfs: [inMemory('/var/run/postgresql')],
    environment: {
      POSTGRES_DB: block.database,
      POSTGRES_USER: block.user,
      POSTGRES_PASSWORD: password(block.password),
    },
    healthcheck: healthcheck(
      ['CMD', 'pg_isready', '-h', '127.0.0.1', '-U', block.user, '-d', block.database],
      120
    ),
  });
}

/** Block 4. */
export function mariadbBlock(block: BlockOf<'mariadb'>): Fragment {
  return storeFragment(block.id, '/var/lib/mysql', {
    image: block.image,
    command: [`--bind-address=${EVERY_IPV4}`],
    tmpfs: [inMemory('/run/mysqld')],
    environment: {
      MARIADB_DATABASE: block.database,
      MARIADB_USER: block.user,
      MARIADB_PASSWORD: password(block.password),
      MARIADB_ROOT_PASSWORD: password(block.rootPassword),
    },
    healthcheck: healthcheck(['CMD', 'healthcheck.sh', '--connect', '--innodb_initialized'], 120),
  });
}

/** Redis reads its password from the standard input, so no list of processes holds it. */
const REDIS_START = `exec docker-entrypoint.sh redis-server - <<EOF
bind ${EVERY_IPV4}
appendonly yes
requirepass $REDISCLI_AUTH
EOF
`;

/** Block 5. The script calls the start script of the image with `redis-server`, since the image gives up root only for that one. */
export function redisBlock(block: BlockOf<'redis'>): Fragment {
  return storeFragment(block.id, '/data', {
    image: block.image,
    entrypoint: ['sh', '-c', literal(REDIS_START)],
    environment: { REDISCLI_AUTH: password(block.password) },
    healthcheck: healthcheck(['CMD-SHELL', 'redis-cli ping | grep -q PONG'], 60),
  });
}

/** Block 6: a program without a public web page, or a tool that only steps run. */
export function processBlock(
  block: BlockOf<'process'>,
  whole: Program,
  ctx: BlockContext
): Fragment {
  const idle: ComposeService = block.onlyForSteps
    ? { profiles: [STEPS_PROFILE], restart: 'no' }
    : {};
  return { ...programFragment(whole, ctx, idle), folders: ownFolders(block) };
}

/** `$0` is the pause in seconds and `$@` the command, so nothing of the command is read as a script. */
const TIMER_SCRIPT =
  'trap "exit 0" TERM; while :; do sleep "$0" & wait $!; "$@" || echo "The command of the timer failed." >&2; done';

/** Block 7: a command that runs again and again, in a container of its own. */
export function timerBlock(block: BlockOf<'timer'>, whole: Program, ctx: BlockContext): Fragment {
  const words = ctx.values.words(block.id, block.command).map(literal);
  const timer: ComposeService = {
    entrypoint: ['sh', '-c', literal(TIMER_SCRIPT)],
    command: [String(block.everyMinutes * 60), ...words],
    // A copy does not run it: it could send mail or change something outside.
    labels: { [PARK_LABEL]: 'scheduler' },
  };
  return { ...programFragment(whole, ctx, timer), folders: ownFolders(block) };
}

/** Block 8: passwords the machine makes at the first start. The compose text holds only the names of their variables. */
export function passwordsBlock(block: BlockOf<'passwords'>): Fragment {
  return { passwords: block.ids.map(passwordVariable) };
}

const WEB_PROBES = {
  curl: ['curl', '-fsS', '-o', '/dev/null'],
  wget: ['wget', '-q', '-O', '/dev/null'],
};

const DEFAULT_PROBE: keyof typeof WEB_PROBES = 'curl';

/** Block 9: the health check with its time limit. */
export function healthBlock(block: BlockOf<'health'>, ctx: BlockContext): Fragment {
  const test = block.command
    ? ctx.values.words(block.program, block.command).map(literal)
    : [...WEB_PROBES[block.with ?? DEFAULT_PROBE], `http://127.0.0.1:${block.port}${block.path}`];
  return {
    services: {
      [block.program]: { healthcheck: healthcheck(['CMD', ...test], block.withinSeconds) },
    },
  };
}

/** The piece of one block. Block 10, the Rediaccfile, belongs to every app and stands in no manifest. */
export function blockFragment(
  blueprint: Blueprint,
  block: BlueprintBlock,
  ctx: BlockContext
): Fragment {
  switch (block.use) {
    case 'web':
      return webBlock(block, ctx);
    case 'extra_port':
      return extraPortBlock(block);
    case 'postgresql':
      return postgresqlBlock(block);
    case 'mariadb':
      return mariadbBlock(block);
    case 'redis':
      return redisBlock(block);
    case 'process':
      return processBlock(block, wholeProgram(blueprint, block), ctx);
    case 'timer':
      return timerBlock(block, wholeProgram(blueprint, block), ctx);
    case 'passwords':
      return passwordsBlock(block);
    case 'health':
      return healthBlock(block, ctx);
  }
}
