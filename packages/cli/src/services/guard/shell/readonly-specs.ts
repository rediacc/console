import { type WordToken } from './tokenize.js';

/** How one allow-listed program's arguments are checked. */
export interface ProgramSpec {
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

export const LS_SHORT = '1aAbBcCdfFgGhHiklLmnNopqQrRsStuUvxXZ';

export const HASH_SUM: ProgramSpec = {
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

export const GREP: ProgramSpec = {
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

export function judgeFind(args: WordToken[]): string | null {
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
export function judgePs(args: WordToken[]): string | null {
  for (let i = 0; i < args.length; i++) {
    if (args[i].glob || args[i].brace) return `ps argument ${args[i].raw} is an unquoted glob`;
    const result = judgePsWord(args[i].value);
    if (typeof result === 'string') return result;
    i += result;
  }
  return null;
}

export const noPositional: ProgramSpec = { maxPositionals: 0 };
