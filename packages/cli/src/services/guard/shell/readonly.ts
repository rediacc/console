/**
 * The fail-closed read-only allow-list for free-form shell commands
 * (PLAN-sma-guardrails GR14, ruling R17).
 *
 * A command is read-only only when it is one or more simple commands joined by
 * plain pipes, and every program and every flag in it is on the allow-list
 * below. Anything else is read-write: a redirect, a command separator, a
 * background operator, any substitution or expansion, an assignment, a comment
 * or here-document, an unknown program, an unknown or abbreviated flag, a path
 * instead of a bare program name, or input the tokenizer cannot read. Programs
 * that print the environment (env, printenv, jq's $ENV, ps's BSD `e`) stay off
 * the list, and so do recursive content readers (grep -r, diff -r), which walk
 * /proc from /. Any argument naming an `environ` file or a `proc` path segment
 * is read-write too. An option value that GNU tools read as an action is
 * pinned to its read-only spellings (grep -d recurse is grep -r). A glob is
 * accepted only without a slash, so it cannot reach into another directory,
 * and only when no word of its expansion can begin with `-`: its first
 * character is a literal other than `-`, or it starts with `./`. So a file
 * name in the working directory cannot become an option such as grep -r or
 * tree -o, and a brace word such as `-{x,r}` cannot split into fresh options,
 * whether it stands as a positional, an option's value or an attached value.
 *
 * Read-write is never a refusal here: R17 protects it (recovery point, then
 * run), and the caller decides what that means.
 */

import { type ShellToken, tokenize, type WordToken } from './tokenize.js';

export type ReadOnlyVerdict =
  | { readOnly: true; programs: string[] }
  | { readOnly: false; reason: string };

/** How one allow-listed program's arguments are checked. */
interface ProgramSpec {
  /** Boolean short options, e.g. `la` for `ls -la`. */
  short?: string;
  /** Short options that take a value, attached (`-n5`) or as the next word (`-n 5`). */
  shortValue?: string;
  /** Boolean long options, matched exactly (no GNU abbreviation is honoured). */
  long?: readonly string[];
  /** Long options that take a value, as `--opt=v` or `--opt v`. */
  longValue?: readonly string[];
  /** Long options whose value is optional and only accepted attached (`--color` or `--color=auto`). */
  longOptionalValue?: readonly string[];
  /** `-5` style numeric options (head, tail, grep context). */
  numeric?: boolean;
  /** At most this many positional arguments (a second one makes uniq and xxd write a file). */
  maxPositionals?: number;
  /** Every positional must pass this check. */
  positional?: (value: string) => boolean;
  /** Arguments are only printed, never interpreted as options (echo). */
  anyArgs?: boolean;
  /**
   * Option values restricted to exact read-only spellings, keyed by `-x` and `--long`.
   * Exact match on purpose: GNU argmatch honours abbreviations (`-d rec` is `-d recurse`).
   */
  values?: Readonly<Record<string, readonly string[]>>;
  /**
   * An unquoted glob may stand in for a positional argument. It still has to stay in the
   * working directory and must not be able to expand into an option (see argumentReason).
   */
  globSafe?: boolean;
  /** A program with its own argument grammar (find, ps); the other fields are then ignored. */
  custom?: (args: WordToken[]) => string | null;
}

const LS_SHORT = '1aAbBcCdfFgGhHiklLmnNopqQrRsStuUvxXZ';

const HASH_SUM: ProgramSpec = {
  short: 'bctwz',
  long: [
    '--binary',
    '--check',
    '--text',
    '--tag',
    '--quiet',
    '--status',
    '--strict',
    '--warn',
    '--zero',
  ],
  globSafe: true,
};

/** grep -d recurse is grep -r; -D only reads or skips devices. */
const GREP_ACTIONS = ['read', 'skip'] as const;

const GREP: ProgramSpec = {
  // -r and -R are absent: a recursive read from / walks /proc and prints every process's environ file.
  // -d/--directories and -D/--devices take an action, and only `read` and `skip` are read-only.
  values: {
    '-d': GREP_ACTIONS,
    '--directories': GREP_ACTIONS,
    '-D': GREP_ACTIONS,
    '--devices': GREP_ACTIONS,
  },
  short: 'EFGPiywxcLloqsbHhnTZzaIUvJ',
  shortValue: 'efmABCdD',
  numeric: true,
  long: [
    '--extended-regexp',
    '--fixed-strings',
    '--basic-regexp',
    '--perl-regexp',
    '--ignore-case',
    '--no-ignore-case',
    '--word-regexp',
    '--line-regexp',
    '--count',
    '--files-with-matches',
    '--files-without-match',
    '--only-matching',
    '--quiet',
    '--silent',
    '--no-messages',
    '--byte-offset',
    '--with-filename',
    '--no-filename',
    '--line-number',
    '--initial-tab',
    '--null',
    '--null-data',
    '--text',
    '--invert-match',
    '--binary',
  ],
  longValue: [
    '--regexp',
    '--file',
    '--max-count',
    '--after-context',
    '--before-context',
    '--context',
    '--include',
    '--exclude',
    '--exclude-dir',
    '--label',
    '--binary-files',
    '--devices',
    '--directories',
  ],
  longOptionalValue: ['--color', '--colour'],
  globSafe: true,
};

/** find primaries and options, with the number of arguments each takes. -delete, -exec*, -ok*, -fprint*, -fls are absent. */
const FIND_PRIMARIES: Record<string, number> = {
  '-name': 1,
  '-iname': 1,
  '-path': 1,
  '-ipath': 1,
  '-wholename': 1,
  '-iwholename': 1,
  '-lname': 1,
  '-ilname': 1,
  '-regex': 1,
  '-iregex': 1,
  '-regextype': 1,
  '-type': 1,
  '-xtype': 1,
  '-size': 1,
  '-mtime': 1,
  '-mmin': 1,
  '-atime': 1,
  '-amin': 1,
  '-ctime': 1,
  '-cmin': 1,
  '-newer': 1,
  '-anewer': 1,
  '-cnewer': 1,
  '-user': 1,
  '-group': 1,
  '-uid': 1,
  '-gid': 1,
  '-perm': 1,
  '-links': 1,
  '-inum': 1,
  '-samefile': 1,
  '-maxdepth': 1,
  '-mindepth': 1,
  '-printf': 1,
  '-readable': 0,
  '-writable': 0,
  '-executable': 0,
  '-empty': 0,
  '-print': 0,
  '-print0': 0,
  '-prune': 0,
  '-quit': 0,
  '-ls': 0,
  '-follow': 0,
  '-xdev': 0,
  '-mount': 0,
  '-depth': 0,
  '-daystart': 0,
  '-noleaf': 0,
  '-nouser': 0,
  '-nogroup': 0,
  '-true': 0,
  '-false': 0,
  '-not': 0,
  '-a': 0,
  '-and': 0,
  '-o': 0,
  '-or': 0,
  '-ignore_readdir_race': 0,
  '-noignore_readdir_race': 0,
};

function findArity(primary: string): number | undefined {
  if (Object.hasOwn(FIND_PRIMARIES, primary)) return FIND_PRIMARIES[primary];
  return /^-newer[aBcmt][aBcmt]$/.test(primary) ? 1 : undefined;
}

const FIND_OPERATORS = new Set(['(', ')', '!', ',']);
const FIND_LEADING = new Set(['-L', '-H', '-P']);

function judgeFind(args: WordToken[]): string | null {
  let i = 0;
  while (i < args.length && FIND_LEADING.has(args[i].value)) i++;
  for (; i < args.length; i++) {
    const step = judgeFindWord(args, i);
    if (typeof step === 'string') return step;
    i += step;
  }
  return null;
}

/** Checks one find word; returns the reason, or the number of following words it consumes. */
function judgeFindWord(args: WordToken[], i: number): string | number {
  const word = args[i];
  if (word.glob || word.brace) {
    return `find argument ${word.raw} is an unquoted glob that may expand into a primary`;
  }
  // A starting path, an operator, or a stray word find itself rejects.
  if (FIND_OPERATORS.has(word.value) || !word.value.startsWith('-')) return 0;
  const arity = findArity(word.value);
  if (arity === undefined) return `find primary ${word.value} is not on the read-only allow-list`;
  if (i + arity >= args.length) return `find primary ${word.value} is missing its argument`;
  return arity;
}

const PS_SYSV_SHORT = 'aAdefFHjlLMTwy';
const PS_SYSV_VALUE = 'pquUCgGto';
const PS_LONG = new Set(['--forest', '--no-headers', '--headers']);
const PS_LONG_VALUE = /^--(sort|pid|ppid|user|format|cols|columns|width)=/;
/** BSD letters without a dash; `e` (each process's environment) is absent. */
const PS_BSD = /^[auxwfjlrSch]+$/;

/** Checks one SysV option cluster; returns the reason, or the number of following words it consumes. */
function judgePsCluster(v: string): string | number {
  for (let k = 1; k < v.length; k++) {
    const c = v[k];
    if (PS_SYSV_VALUE.includes(c)) return k === v.length - 1 ? 1 : 0;
    if (!PS_SYSV_SHORT.includes(c)) return `ps option -${c} is not on the read-only allow-list`;
  }
  return 0;
}

function judgePsWord(v: string): string | number {
  if (v.startsWith('--')) {
    return PS_LONG.has(v) || PS_LONG_VALUE.test(v)
      ? 0
      : `ps option ${v} is not on the read-only allow-list`;
  }
  if (v.startsWith('-')) return judgePsCluster(v);
  return PS_BSD.test(v) || /^[0-9,]+$/.test(v)
    ? 0
    : `ps argument ${v} is not on the read-only allow-list`;
}

/** ps: SysV flags with a dash, BSD letters without one, process ids. */
function judgePs(args: WordToken[]): string | null {
  for (let i = 0; i < args.length; i++) {
    if (args[i].glob || args[i].brace) return `ps argument ${args[i].raw} is an unquoted glob`;
    const result = judgePsWord(args[i].value);
    if (typeof result === 'string') return result;
    i += result;
  }
  return null;
}

const noPositional: ProgramSpec = { maxPositionals: 0 };

/**
 * The allow-list. A program absent from this table is read-write. Kept out on
 * purpose: shells and interpreters, wrappers that run another command (xargs,
 * env, timeout, nice, nohup, watch, sudo, su, exec, eval, command), editors and
 * pagers, sed and awk (they write files and run commands), tee, cp, mv, jq ($ENV),
 * git (repository config can run commands), curl and wget, printenv and set.
 */
export const READ_ONLY_PROGRAMS: Readonly<Record<string, ProgramSpec>> = {
  ls: {
    short: LS_SHORT,
    shortValue: 'IwT',
    long: [
      '--all',
      '--almost-all',
      '--human-readable',
      '--si',
      '--directory',
      '--classify',
      '--inode',
      '--numeric-uid-gid',
      '--recursive',
      '--reverse',
      '--size',
      '--full-time',
      '--group-directories-first',
      '--dereference',
      '--no-group',
    ],
    longValue: [
      '--sort',
      '--time',
      '--time-style',
      '--format',
      '--ignore',
      '--hide',
      '--width',
      '--block-size',
      '--indicator-style',
      '--quoting-style',
    ],
    longOptionalValue: ['--color', '--colour'],
    globSafe: true,
  },
  cat: {
    short: 'AbeEnstTuv',
    long: [
      '--show-all',
      '--number',
      '--number-nonblank',
      '--squeeze-blank',
      '--show-ends',
      '--show-tabs',
      '--show-nonprinting',
    ],
    globSafe: true,
  },
  head: {
    short: 'qvz',
    shortValue: 'nc',
    numeric: true,
    long: ['--quiet', '--silent', '--verbose', '--zero-terminated'],
    longValue: ['--lines', '--bytes'],
    globSafe: true,
  },
  tail: {
    short: 'fFqvz',
    shortValue: 'ncs',
    numeric: true,
    long: ['--follow', '--retry', '--quiet', '--silent', '--verbose', '--zero-terminated'],
    longValue: ['--lines', '--bytes', '--sleep-interval', '--pid', '--max-unchanged-stats'],
    globSafe: true,
  },
  wc: {
    short: 'cmlLw',
    long: ['--bytes', '--chars', '--lines', '--words', '--max-line-length'],
    globSafe: true,
  },
  grep: GREP,
  egrep: GREP,
  fgrep: GREP,
  sort: {
    short: 'bdfgiMhnRrVsuzcC',
    shortValue: 'kt',
    long: [
      '--ignore-leading-blanks',
      '--dictionary-order',
      '--ignore-case',
      '--general-numeric-sort',
      '--ignore-nonprinting',
      '--month-sort',
      '--human-numeric-sort',
      '--numeric-sort',
      '--random-sort',
      '--reverse',
      '--version-sort',
      '--stable',
      '--unique',
      '--zero-terminated',
      '--check',
    ],
    longValue: ['--key', '--field-separator'],
  },
  uniq: {
    short: 'cdDiuz',
    shortValue: 'fsw',
    long: ['--count', '--repeated', '--ignore-case', '--unique', '--zero-terminated'],
    longValue: ['--skip-fields', '--skip-chars', '--check-chars'],
    maxPositionals: 1,
  },
  cut: {
    short: 'nsz',
    shortValue: 'bcdf',
    long: ['--complement', '--only-delimited', '--zero-terminated'],
    longValue: ['--bytes', '--characters', '--delimiter', '--fields', '--output-delimiter'],
    globSafe: true,
  },
  tr: {
    short: 'cdsCt',
    long: ['--complement', '--delete', '--squeeze-repeats', '--truncate-set1'],
    maxPositionals: 2,
  },
  stat: {
    short: 'LftL',
    shortValue: 'c',
    long: ['--dereference', '--file-system', '--terse'],
    longValue: ['--format', '--printf'],
    globSafe: true,
  },
  file: {
    short: 'bhiLzkNsp0',
    long: [
      '--brief',
      '--mime',
      '--mime-type',
      '--mime-encoding',
      '--dereference',
      '--no-dereference',
      '--uncompress',
      '--keep-going',
      '--special-files',
    ],
    globSafe: true,
  },
  du: {
    short: 'abchHklLmsSx0',
    shortValue: 'dBt',
    long: [
      '--all',
      '--apparent-size',
      '--total',
      '--human-readable',
      '--si',
      '--summarize',
      '--one-file-system',
      '--dereference',
      '--separate-dirs',
      '--count-links',
    ],
    longValue: ['--max-depth', '--block-size', '--threshold', '--exclude'],
    globSafe: true,
  },
  df: {
    short: 'ahHiklPTx',
    shortValue: 'tB',
    long: [
      '--all',
      '--human-readable',
      '--si',
      '--inodes',
      '--local',
      '--portability',
      '--print-type',
      '--total',
    ],
    longValue: ['--type', '--exclude-type', '--block-size', '--output'],
    globSafe: true,
  },
  free: {
    short: 'bkmghltwv',
    shortValue: 'sc',
    long: [
      '--bytes',
      '--kilo',
      '--mega',
      '--giga',
      '--human',
      '--si',
      '--lohi',
      '--total',
      '--wide',
    ],
    maxPositionals: 0,
  },
  pwd: { short: 'LP', maxPositionals: 0 },
  whoami: noPositional,
  id: {
    short: 'gGnruzZ',
    long: ['--group', '--groups', '--name', '--real', '--user', '--zero'],
    maxPositionals: 1,
  },
  groups: { maxPositionals: 1 },
  uname: {
    short: 'asnrvmpio',
    long: [
      '--all',
      '--kernel-name',
      '--nodename',
      '--kernel-release',
      '--kernel-version',
      '--machine',
      '--processor',
      '--hardware-platform',
      '--operating-system',
    ],
    maxPositionals: 0,
  },
  uptime: { short: 'ps', long: ['--pretty', '--since'], maxPositionals: 0 },
  nproc: { long: ['--all'], longValue: ['--ignore'], maxPositionals: 0 },
  hostname: {
    short: 'AdfiIsy',
    long: [
      '--all-fqdns',
      '--domain',
      '--fqdn',
      '--long',
      '--ip-address',
      '--all-ip-addresses',
      '--short',
    ],
    maxPositionals: 0,
  },
  date: {
    short: 'uR',
    shortValue: 'd',
    long: ['--utc', '--universal', '--rfc-email'],
    longValue: ['--date'],
    longOptionalValue: ['--iso-8601', '--rfc-3339'],
    // A positional that is not a +FORMAT sets the clock.
    positional: (v) => v.startsWith('+'),
    maxPositionals: 1,
  },
  echo: { anyArgs: true, globSafe: true },
  printf: { anyArgs: true, globSafe: true },
  true: { anyArgs: true },
  false: { anyArgs: true },
  sleep: { maxPositionals: 1, positional: (v) => /^[0-9.]+[smhd]?$/.test(v) },
  which: { short: 'a', globSafe: true },
  basename: {
    short: 'az',
    shortValue: 's',
    long: ['--multiple', '--zero'],
    longValue: ['--suffix'],
  },
  dirname: { short: 'z', long: ['--zero'] },
  realpath: {
    short: 'esqmLPz',
    long: [
      '--canonicalize-existing',
      '--canonicalize-missing',
      '--logical',
      '--physical',
      '--quiet',
      '--strip',
      '--no-symlinks',
      '--zero',
    ],
    longValue: ['--relative-to', '--relative-base'],
    globSafe: true,
  },
  readlink: {
    short: 'efmnqsvz',
    long: [
      '--canonicalize',
      '--canonicalize-existing',
      '--canonicalize-missing',
      '--no-newline',
      '--quiet',
      '--silent',
      '--verbose',
      '--zero',
    ],
    globSafe: true,
  },
  md5sum: HASH_SUM,
  sha1sum: HASH_SUM,
  sha256sum: HASH_SUM,
  sha512sum: HASH_SUM,
  tac: {
    short: 'br',
    shortValue: 's',
    long: ['--before', '--regex'],
    longValue: ['--separator'],
    globSafe: true,
  },
  nl: { short: 'p', shortValue: 'bdfhilnsvw', globSafe: true },
  rev: { globSafe: true },
  od: { short: 'bcdfilosxv', shortValue: 'AjNtwS', globSafe: true },
  // A second positional makes xxd write that file; -r turns a dump back into bytes.
  xxd: { short: 'bCeEiupsdh', shortValue: 'cglos', maxPositionals: 1 },
  hexdump: { short: 'bcCdovx', shortValue: 'nse', globSafe: true },
  strings: { short: 'afw', shortValue: 'ntse', numeric: true, globSafe: true },
  column: { short: 'tnexJ', shortValue: 'sclNOoR', globSafe: true },
  diff: {
    // -r is absent for the same reason as grep's: a recursive diff prints the files it walks.
    short: 'qsbBwiuyNaTtpdE',
    shortValue: 'UCWxX',
    numeric: true,
    long: [
      '--brief',
      '--report-identical-files',
      '--unified',
      '--new-file',
      '--text',
      '--ignore-case',
      '--ignore-all-space',
      '--ignore-space-change',
      '--ignore-blank-lines',
      '--side-by-side',
      '--minimal',
    ],
    longValue: ['--exclude', '--label', '--width'],
    longOptionalValue: ['--color', '--unified', '--context'],
    maxPositionals: 2,
  },
  cmp: { short: 'bls', shortValue: 'in', maxPositionals: 2 },
  comm: {
    short: '123z',
    long: ['--check-order', '--nocheck-order', '--total', '--zero-terminated'],
    longValue: ['--output-delimiter'],
    maxPositionals: 2,
  },
  paste: { short: 'sz', shortValue: 'd', globSafe: true },
  fold: { short: 'bs', shortValue: 'w', globSafe: true },
  expand: { short: 'i', shortValue: 't', globSafe: true },
  fmt: { short: 'cstu', shortValue: 'wpg', globSafe: true },
  zcat: { short: 'fqv', globSafe: true },
  // tree -o writes the listing to a file; -R with -H writes HTML files.
  tree: {
    short: 'adflfxpugshDFiACnQNrtvU',
    shortValue: 'LPIT',
    long: ['--noreport', '--dirsfirst', '--du', '--prune'],
    globSafe: true,
  },
  // dmesg -c and -C clear the ring buffer, -n and -D change console logging.
  dmesg: {
    short: 'TtxkuHLPrw',
    shortValue: 'lf',
    long: [
      '--ctime',
      '--decode',
      '--kernel',
      '--userspace',
      '--notime',
      '--raw',
      '--human',
      '--nopager',
      '--follow',
    ],
    longValue: ['--level', '--facility', '--since', '--until', '--time-format'],
    maxPositionals: 0,
  },
  // journalctl's --vacuum-*, --rotate, --flush, --sync and --setup-keys change the journal.
  journalctl: {
    short: 'abefkqrxmN',
    shortValue: 'unpotDIM',
    long: [
      '--no-pager',
      '--boot',
      '--dmesg',
      '--follow',
      '--reverse',
      '--catalog',
      '--merge',
      '--quiet',
      '--no-hostname',
      '--utc',
      '--list-boots',
      '--disk-usage',
      '--all',
      '--pager-end',
      '--no-tail',
      '--full',
    ],
    longValue: [
      '--unit',
      '--user-unit',
      '--lines',
      '--priority',
      '--output',
      '--since',
      '--until',
      '--grep',
      '--identifier',
      '--directory',
      '--boot',
      '--cursor',
      '--after-cursor',
      '--facility',
    ],
    maxPositionals: 0,
  },
  // ss -K kills the sockets it lists, so K is absent.
  ss: { short: 'hHnraloempisZzNbE46wuxtSd0', maxPositionals: 0 },
  netstat: { short: 'tulpanriseWcgM46x', maxPositionals: 0 },
  getent: { shortValue: 's', long: ['--no-idn'], maxPositionals: 3 },
  who: { short: 'abdHlmpqrstTu', maxPositionals: 0 },
  w: { short: 'hfiosu', maxPositionals: 1 },
  last: { short: 'adFiwx', shortValue: 'nst', numeric: true, maxPositionals: 2 },
  lsblk: { short: 'abdDfJlmnpsStz', shortValue: 'oe', maxPositionals: 1 },
  // mount with an argument mounts; without one it lists.
  mount: { short: 'l', shortValue: 't', maxPositionals: 0 },
  findmnt: { short: 'aDfkKlmnrsuJ', shortValue: 'tOoNS', maxPositionals: 1 },
  find: { custom: judgeFind },
  ps: { custom: judgePs },
};

const ENVIRON_FILE = /environ/i;
const PROC_SEGMENT = /(^|\/)proc(\/|$)/i;

type Judged = { program: string } | { reason: string };

/** The command name must be a bare, literal, allow-listed program. */
function judgeHead(head: WordToken): { spec: ProgramSpec; program: string } | { reason: string } {
  if (head.assignment) return { reason: `variable assignment ${head.raw}` };

  if (head.glob || head.brace || head.tilde)
    return { reason: `program name ${head.raw} is subject to expansion` };
  const program = head.value;
  if (program.includes('/'))
    return { reason: `program ${program} is named by path, not by its bare name` };
  if (!Object.hasOwn(READ_ONLY_PROGRAMS, program)) {
    return { reason: `program ${program} is not on the read-only allow-list` };
  }
  return { spec: READ_ONLY_PROGRAMS[program], program };
}

/** Checks that apply to every argument whatever the grammar: environment files and globs. */
function judgeArgumentWords(program: string, spec: ProgramSpec, args: WordToken[]): string | null {
  for (const arg of args) {
    const reason = argumentReason(program, spec, arg);
    if (reason) return reason;
  }
  return null;
}

/**
 * Runs on every argument word before the option grammar, so an option's value slot
 * (`-e WORD`, `-eWORD`, `--regexp=WORD`, pinned or not) gets the same expansion check
 * as a positional: a glob or brace word may expand into several words, and every word
 * after the first is parsed afresh.
 */
function argumentReason(program: string, spec: ProgramSpec, arg: WordToken): string | null {
  if (ENVIRON_FILE.test(arg.value)) return `argument ${arg.raw} names an environment file`;
  if (PROC_SEGMENT.test(arg.value)) return `argument ${arg.raw} reads under /proc`;
  if (!arg.glob && !arg.brace) return null;
  if (!spec.globSafe) {
    return `argument ${arg.raw} is an unquoted glob, and ${program} has options a glob could expand into`;
  }
  return globReason(program, arg);
}

/** A glob or brace word for a globSafe program: it must stay in the working directory and form no option. */
function globReason(program: string, arg: WordToken): string | null {
  // A leading `./` pins the expansion to the working directory and keeps it from starting with `-`.
  const rest = arg.value.startsWith('./') ? arg.value.slice(2) : arg.value;
  if (rest.includes('/')) return `glob ${arg.raw} reaches into another directory`;
  // echo prints its arguments whatever they are; every other program parses a leading `-` as an option.
  if (rest !== arg.value || program === 'echo') return null;
  if (arg.value.startsWith('-')) {
    // Every word `-{x,r}` or `-*` expands to starts with `-`, and only the first can be consumed as a value.
    return `glob ${arg.raw} starts with -, so each word it expands to is an option`;
  }
  if (OPTION_FORMING_START.has(arg.value[0])) {
    return `glob ${arg.raw} may expand into an option (a file name starting with -); spell it ./${arg.raw}`;
  }
  return null;
}

/** A word starting with one of these may expand to a name starting with `-`. */
const OPTION_FORMING_START = new Set(['*', '?', '[', '{']);

/** Walks a GNU-style argument list against a spec. */
class OptionWalker {
  private positionals = 0;
  private phase: 'options' | 'operands' = 'options';
  private i = 0;

  constructor(
    private readonly program: string,
    private readonly spec: ProgramSpec,
    private readonly args: readonly string[]
  ) {}

  run(): string | null {
    for (; this.i < this.args.length; this.i++) {
      const reason = this.word(this.args[this.i]);
      if (reason) return reason;
    }
    return null;
  }

  private word(v: string): string | null {
    if (v === '--' && this.phase === 'options') {
      this.phase = 'operands';
      return null;
    }
    if (this.phase === 'operands' || v === '-' || !v.startsWith('-')) return this.positional(v);
    if (v.startsWith('--')) return this.long(v);
    if (this.spec.numeric && /^-[0-9]+$/.test(v)) return null;
    return this.shortCluster(v);
  }

  private positional(v: string): string | null {
    const { spec, program } = this;
    if (spec.positional && !spec.positional(v))
      return `${program} positional ${v} is not read-only`;
    this.positionals++;
    if (spec.maxPositionals !== undefined && this.positionals > spec.maxPositionals) {
      return `${program} takes at most ${spec.maxPositionals} read-only positional argument(s)`;
    }
    return null;
  }

  /** Consumes the next word as an option's value. */
  private takeValue(name: string): string | null {
    this.i++;
    if (this.i >= this.args.length) return `${this.program} option ${name} is missing its value`;
    return this.checkValue(name, this.args[this.i]);
  }

  /** An option whose spec pins its values accepts only those exact spellings. */
  private checkValue(name: string, value: string): string | null {
    const allowed = this.spec.values?.[name];
    if (!allowed || allowed.includes(value)) return null;
    return `${this.program} option ${name} value ${value} is not read-only (allowed: ${allowed.join(', ')})`;
  }

  /** Long options match exactly; a GNU abbreviation such as `--out` for `--output` is never honoured. */
  private long(v: string): string | null {
    const eq = v.indexOf('=');
    const name = eq === -1 ? v : v.slice(0, eq);
    const { spec } = this;
    if (eq === -1 && spec.long?.includes(name)) return null;
    if (spec.longOptionalValue?.includes(name)) return null;
    if (spec.longValue?.includes(name)) {
      return eq === -1 ? this.takeValue(name) : this.checkValue(name, v.slice(eq + 1));
    }
    return `${this.program} option ${name} is not on the read-only allow-list`;
  }

  private shortCluster(v: string): string | null {
    for (let k = 1; k < v.length; k++) {
      const c = v[k];
      if (this.spec.shortValue?.includes(c)) {
        return k === v.length - 1
          ? this.takeValue(`-${c}`)
          : this.checkValue(`-${c}`, v.slice(k + 1));
      }
      if (!this.spec.short?.includes(c))
        return `${this.program} option -${c} is not on the read-only allow-list`;
    }
    return null;
  }
}

/** Checks one simple command's words against its program's spec. */
function judgeSimpleCommand(words: WordToken[]): Judged {
  const [head, ...args] = words;
  const judgedHead = judgeHead(head);
  if ('reason' in judgedHead) return judgedHead;
  const { spec, program } = judgedHead;
  const reason = judgeArgumentWords(program, spec, args) ?? judgeGrammar(program, spec, args);
  return reason ? { reason } : { program };
}

function judgeGrammar(program: string, spec: ProgramSpec, args: WordToken[]): string | null {
  if (spec.custom) return spec.custom(args);
  if (spec.anyArgs) {
    return program === 'printf' && args[0]?.value === '-v' ? 'printf -v assigns a variable' : null;
  }
  return new OptionWalker(
    program,
    spec,
    args.map((a) => a.value)
  ).run();
}

/** Splits the token stream into pipeline stages; any token other than a word or a plain pipe is read-write. */
function pipelineStages(tokens: ShellToken[]): WordToken[][] | { reason: string } {
  const stages: WordToken[][] = [[]];
  for (const token of tokens) {
    const reason = tokenReason(token);
    if (reason) return { reason };
    if (token.kind === 'word') stages[stages.length - 1].push(token);
    else stages.push([]);
  }
  return stages;
}

function tokenReason(token: ShellToken): string | null {
  switch (token.kind) {
    case 'redirect':
      return `redirect ${token.raw}`;
    case 'comment':
      return 'comment';
    case 'heredoc':
      return 'here-document';
    case 'operator':
      if (token.op === '|') return null;
      return token.op === 'newline'
        ? 'command separator (newline)'
        : `control operator ${token.op}`;
    case 'word':
      return token.substitutions.length > 0
        ? `${token.substitutions[0].kind} expansion in ${token.raw}`
        : null;
  }
}

/** Judges whether a shell command is read-only under R17; anything uncertain is read-write. */
export function judgeReadOnly(command: string): ReadOnlyVerdict {
  const lexed = tokenize(command);
  if (!lexed.ok) return { readOnly: false, reason: `unreadable shell input: ${lexed.error}` };
  const stages = pipelineStages(lexed.tokens);
  if ('reason' in stages) return { readOnly: false, reason: stages.reason };
  if (stages.some((s) => s.length === 0)) {
    return {
      readOnly: false,
      reason: stages.length === 1 ? 'empty command' : 'empty pipeline stage',
    };
  }
  const programs: string[] = [];
  for (const words of stages) {
    const result = judgeSimpleCommand(words);
    if ('reason' in result) return { readOnly: false, reason: result.reason };
    programs.push(result.program);
  }
  return { readOnly: true, programs };
}
