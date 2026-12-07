import {
  analyzeScript,
  analyzeScriptWord,
  anyOf,
  childCtx,
  type OptSpec,
  type Parsed,
  parseOptions,
  valueOf,
} from './redirects.js';
import {
  CWD_DOT,
  PATH_PLACEHOLDER,
  ROOT_SLASH,
  refuseShellString,
  refuseStatus,
} from './shells.js';
import {
  basename,
  type Call,
  CONTAINER_LOG,
  MOUNT_PREFIX,
  PSEUDO_PREFIX,
  REPO_CAT,
  REPO_LOGS,
  type RW,
  rw,
  Scope,
  STDOUT_FILES,
  textOf,
  UNKNOWN,
} from './state.js';

// Refusals

type PathClass =
  | { kind: 'repo'; rel: string | null }
  | { kind: 'logs' }
  | { kind: 'outside' }
  | null;

/** POSIX path normalisation without touching the file system; a relative result may start with `..`. */
export function normalizePath(path: string): string {
  const absolute = path.startsWith('/');
  const out: string[] = [];
  const parts = path.split('/').filter((part) => part !== '' && part !== '.');
  for (const part of parts) {
    const pops = part === '..' && out.length > 0 && out[out.length - 1] !== '..';
    if (pops) out.pop();
    else if (part !== '..' || !absolute) out.push(part);
  }
  return (absolute ? '/' : '') + out.join('/');
}

export function joinPath(dir: string, rel: string): string {
  return normalizePath(dir === '' ? rel : `${dir}/${rel}`);
}

function classifyRelative(path: string, scope: Scope): PathClass {
  const { cwd } = scope;
  if (cwd.kind === 'outside') return { kind: 'outside' };
  if (cwd.kind === 'abs') return classifyAbsolute(joinPath(cwd.path, path), scope, 0);
  if (cwd.sub === null) return { kind: 'repo', rel: null };
  const rel = joinPath(cwd.sub, path);
  if (rel === '..' || rel.startsWith('../')) return { kind: 'outside' };
  return { kind: 'repo', rel: rel === '' ? '.' : rel };
}

const PROC_CWD = /^\/proc\/(?:self|thread-self|\d+)\/cwd(?:\/(.*))?$/;
const PROC_ROOT = /^\/proc\/(?:self|thread-self|\d+)\/root(\/.*)?$/;
const FD_PATH = /^\/(?:dev\/fd|proc\/(?:self|thread-self|\d+)\/fd)\/(\d+)$/;

/** /proc views of the working directory and root, and descriptors opened with `exec N<file`. */
function classifyProc(t: string, scope: Scope, hops: number): PathClass | undefined {
  const cwd = PROC_CWD.exec(t);
  if (cwd) return classifyRelative(cwd[1] ?? CWD_DOT, scope);
  const root = PROC_ROOT.exec(t);
  if (root) return classifyAbsolute(root[1] ?? ROOT_SLASH, scope, hops + 1);
  const fd = FD_PATH.exec(t);
  const opened = fd ? scope.fds.get(fd[1]) : undefined;
  return opened ? classifyPathAt(opened, scope, hops + 1) : undefined;
}

function classifyAbsolute(path: string, scope: Scope, hops: number): PathClass {
  const t = normalizePath(path);
  if (CONTAINER_LOG.test(t)) return { kind: 'logs' };
  const viaProc = classifyProc(t, scope, hops);
  if (viaProc !== undefined) return viaProc;
  if (PSEUDO_PREFIX.test(t)) return { kind: 'outside' };
  const mount = MOUNT_PREFIX.exec(t);
  if (mount) return mount[1] ? { kind: 'repo', rel: mount[1] } : { kind: 'outside' };
  return { kind: 'outside' };
}

function expandTilde(t: string, scope: Scope): string | null {
  const home = scope.vars.get('HOME');
  if (home === undefined || home === null || !/^~(?:\/|$)/.test(t)) return null;
  return home + t.slice(1);
}

function classifyPathAt(path: RW, scope: Scope, hops: number): PathClass {
  if (path.unknown || hops > 8) return { kind: 'repo', rel: null };
  const t = path.text;
  if (t === '-' || t === '') return null;
  const alias = scope.pathAliases.get(normalizePath(t));
  if (alias) return classifyPathAt(alias, scope, hops + 1);
  if (path.tilde) {
    const home = expandTilde(t, scope);
    return home === null ? { kind: 'outside' } : classifyPathAt(rw(home), scope, hops + 1);
  }
  if (CONTAINER_LOG.test(t)) return { kind: 'logs' };
  return t.startsWith('/') ? classifyAbsolute(t, scope, hops) : classifyRelative(t, scope);
}

function classifyPath(path: RW, scope: Scope): PathClass {
  return classifyPathAt(path, scope, 0);
}

/** Refuses a read of the first path inside the repository; returns true when it refused. */
export function refuseRead(call: Call, paths: RW[], suffix = ''): boolean {
  if (call.ctx.context === 'container') return false;
  const all = call.flow.extraUnknown ? [...paths, UNKNOWN] : paths;
  for (const path of all) {
    const cls = classifyPath(path, call.ctx.scope);
    if (cls?.kind === 'logs') {
      call.findings.refuse(call.name, REPO_LOGS, call.ctx.depth);
      return true;
    }
    if (cls?.kind === 'repo') {
      call.findings.refuse(
        call.name,
        `${REPO_CAT} --remote-file ${cls.rel ?? PATH_PLACEHOLDER}${suffix}`,
        call.ctx.depth
      );
      return true;
    }
  }
  return false;
}

const STDIN_FILES = new Set(['-', '/dev/stdin', '/dev/fd/0', '/proc/self/fd/0']);

/** The files a reader reads: its operands (`-` and /dev/stdin meaning its stdin), or its stdin file. */
export function readPaths(call: Call, operands: RW[]): RW[] {
  const stdinFile = call.stdin.kind === 'file' ? [call.stdin.path] : [];
  if (operands.length === 0) return stdinFile;
  return operands.flatMap((o) => (STDIN_FILES.has(textOf(o) ?? '') ? stdinFile : [o]));
}

// ---------------------------------------------------------------------------
// File readers

export const READERS: Record<string, OptSpec> = {
  cat: {},
  tac: { short: 's', long: ['--separator'] },
  nl: { short: 'bdfhilnsvw' },
  head: { short: 'nc', long: ['--lines', '--bytes'], numeric: true },
  tail: { short: 'ncs', long: ['--lines', '--bytes', '--pid', '--sleep-interval'], numeric: true },
  less: { short: 'bhjkoOpPtTxyz' },
  more: { short: 'n' },
  most: {},
  pg: {},
  bat: {
    short: 'lHrmp',
    long: ['--language', '--line-range', '--highlight-line', '--style', '--theme'],
  },
  batcat: {
    short: 'lHrmp',
    long: ['--language', '--line-range', '--highlight-line', '--style', '--theme'],
  },
  view: {},
  strings: { short: 'ntse', numeric: true },
  xxd: { short: 'cglos' },
  od: { short: 'AjNtwS' },
  hexdump: { short: 'nsef' },
  hd: { short: 'nsef' },
  base64: { short: 'w', long: ['--wrap'] },
  base32: { short: 'w', long: ['--wrap'] },
  zcat: {},
  zless: {},
  zmore: {},
  bzcat: {},
  xzcat: {},
  lzcat: {},
  zstdcat: {},
  expand: { short: 't', long: ['--tabs'] },
  unexpand: { short: 't', long: ['--tabs'] },
  fold: { short: 'w', long: ['--width'] },
  pr: { short: 'hwlNoW', long: ['--header', '--width', '--length'] },
};

function lineCountSuffix(name: string, parsed: Parsed): string {
  if (name !== 'head' && name !== 'tail') return '';
  const n = valueOf(parsed, ['-n', '--lines', '#']);
  return n !== null && /^\d+$/.test(n) ? ` --${name} ${n}` : '';
}

export function readerHandler(call: Call): void {
  const parsed = parseOptions(call.args, READERS[call.name], false);
  refuseRead(call, readPaths(call, parsed.operands), lineCountSuffix(call.name, parsed));
}

export function decompressHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'S', long: ['--suffix'] }, false);
  const toStdout = anyOf(parsed, ['-c', '--stdout', '--to-stdout']);
  const decompress =
    /^(?:gun|bun|un)/.test(call.name) || anyOf(parsed, ['-d', '--decompress', '--uncompress']);
  if (toStdout && decompress) refuseRead(call, readPaths(call, parsed.operands));
}

export function ddHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const of = texts.find((t) => t?.startsWith('of='));
  if (of && !STDOUT_FILES.has(of.slice(3))) return;
  const input = texts.find((t) => t?.startsWith('if='));
  refuseRead(call, input ? [rw(input.slice(3))] : readPaths(call, []));
}

export function teeHandler(call: Call): void {
  if (call.stdin.kind === 'file') refuseRead(call, [call.stdin.path]);
}

export function pasteHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'd', long: ['--delimiters'] }, false);
  if (parsed.operands.length <= 1) refuseRead(call, readPaths(call, parsed.operands));
}

/** diff and comm against /dev/null print the other file whole. */
export function nullPairHandler(call: Call): void {
  const spec: OptSpec =
    call.name === 'diff'
      ? { short: 'UCWxXIF', long: ['--label', '--width'] }
      : { long: ['--output-delimiter'] };
  const parsed = parseOptions(call.args, spec, false);
  const ops = parsed.operands;
  if (ops.length !== 2) return;
  const nullAt = ops.findIndex((o) => textOf(o) === '/dev/null');
  if (nullAt !== -1) refuseRead(call, [ops[1 - nullAt]]);
}

/** Records `dest` (and `dest/<name>` for a directory) as an alias of a repository file. */
function aliasCopies(call: Call, sources: RW[], dest: string): void {
  for (const src of sources) {
    if (classifyPath(src, call.ctx.scope)?.kind !== 'repo') continue;
    const base = normalizePath(dest);
    call.ctx.scope.pathAliases.set(base, src);
    const name = textOf(src);
    if (name !== null)
      call.ctx.scope.pathAliases.set(normalizePath(`${base}/${basename(name)}`), src);
  }
}

/** cp to stdout reads; cp, mv, ln and install elsewhere make a path that still names the file. */
export function copyHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'tSmogC', long: ['--target-directory', '--suffix', '--mode', '--owner', '--group'] },
    false
  );
  const ops = parsed.operands;
  const target = valueOf(parsed, ['-t', '--target-directory']);
  const dest = target ?? textOf(ops[ops.length - 1]);
  const sources = target === null ? ops.slice(0, -1) : ops;
  if (dest === null || sources.length === 0) return;
  if (call.name === 'cp' && STDOUT_FILES.has(dest)) refuseRead(call, sources);
  else aliasCopies(call, sources, dest);
}

export function iconvHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'fto', long: ['--from-code', '--to-code', '--output'] },
    false
  );
  if (!anyOf(parsed, ['-o', '--output'])) refuseRead(call, readPaths(call, parsed.operands));
}

/** vim -R is a viewer; with a command (-c, +cmd) it is an editor run. */
export function vimHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'cSuiTtqwWs', long: ['--cmd'] }, false);
  const scripted =
    anyOf(parsed, ['-c', '--cmd', '-S', '-s']) ||
    parsed.operands.some((o) => textOf(o)?.startsWith('+'));
  if (anyOf(parsed, ['-R']) && !scripted) refuseRead(call, readPaths(call, parsed.operands));
}

/** `cut -c1-` and `cut -f1-` print every line whole. */
export function cutHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    {
      short: 'bcfd',
      long: ['--bytes', '--characters', '--fields', '--delimiter', '--output-delimiter'],
    },
    false
  );
  const list = valueOf(parsed, ['-c', '-b', '-f', '--bytes', '--characters', '--fields']);
  if (list !== null && /^1?-$/.test(list) && !anyOf(parsed, ['--complement']))
    refuseRead(call, readPaths(call, parsed.operands));
}

const JQ_TWO_VALUES = new Set(['--arg', '--argjson', '--slurpfile', '--rawfile']);
const JQ_ONE_VALUE = new Set(['-L', '--indent']);

/** How many following words a jq option consumes; -1 for `-f`, whose filter comes from a file. */
function jqArity(t: string | null): number {
  if (t === null) return 0;
  if (t === '-f' || t === '--from-file') return -1;
  if (JQ_TWO_VALUES.has(t)) return 2;
  return JQ_ONE_VALUE.has(t) ? 1 : 0;
}

function jqOperands(args: RW[]): RW[] | null {
  const operands: RW[] = [];
  for (let i = 0; i < args.length; i++) {
    const t = textOf(args[i]);
    const arity = jqArity(t);
    if (arity === -1) return null;
    if (arity > 0) i += arity;
    else if (t === null || !t.startsWith('-')) operands.push(args[i]);
  }
  return operands;
}

/** `jq . file` prints the file whole. */
export function jqHandler(call: Call): void {
  const operands = jqOperands(call.args);
  if (!operands) return;
  if (call.name === 'yq' && /^(?:e|eval)$/.test(textOf(operands[0]) ?? '')) operands.shift();
  if (textOf(operands[0])?.trim() === '.') refuseRead(call, readPaths(call, operands.slice(1)));
}

const DOCKER_SOCKET = /docker[^/]*\.sock$/;
const API_LOGS = /\/containers\/([^/?]+)\/logs\b/;
const API_LIST = /\/containers\/json\b/;

function curlSocket(texts: (string | null)[]): string | null {
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (t === '--unix-socket') return texts[i + 1] ?? null;
    if (t?.startsWith('--unix-socket=')) return t.slice('--unix-socket='.length);
  }
  return null;
}

/** curl file:// reads a file; curl on a docker socket calls the logs or list API. */
export function curlHandler(call: Call): void {
  const texts = call.args.map(textOf);
  for (const t of texts) {
    if (t?.startsWith('file://') && refuseRead(call, [rw(t.slice('file://'.length))])) return;
  }
  const socket = curlSocket(texts);
  if (socket === null || !DOCKER_SOCKET.test(socket)) return;
  const logs = texts.map((t) => (t === null ? null : API_LOGS.exec(t))).find((m) => m);
  if (logs) call.findings.refuse(call.name, `${REPO_LOGS} --container ${logs[1]}`, call.ctx.depth);
  else if (texts.some((t) => t !== null && API_LIST.test(t))) refuseStatus(call, 'containers');
}

const TMUX_RUNS = new Set([
  'new',
  'new-session',
  'new-window',
  'neww',
  'split-window',
  'splitw',
  'respawn-pane',
  'respawnp',
  'respawn-window',
  'respawnw',
  'run-shell',
  'run',
]);

/** tmux runs its last words as a shell command in a new session, window or pane. */
export function tmuxHandler(call: Call): void {
  const global = parseOptions(call.args, { short: 'LSfc' }, true);
  const shell = global.values.get('-c');
  if (shell) {
    analyzeScriptWord(call, shell);
    return;
  }
  const sub = textOf(call.args[global.end]);
  if (sub === null || !TMUX_RUNS.has(sub)) return;
  const rest = call.args.slice(global.end + 1);
  const parsed = parseOptions(rest, { short: 'sntcxyFeEltpT' }, true);
  const words = rest.slice(parsed.end).map(textOf);
  if (words.length === 0) return;
  if (words.includes(null)) call.findings.obscure('tmux runs a command the normaliser cannot read');
  else analyzeScript(words.join(' '), childCtx(call.ctx));
}

export function mapfileHandler(call: Call): void {
  if (call.stdin.kind === 'file') refuseRead(call, [call.stdin.path]);
}

const SED_PRINT_ONLY = /^\s*(?:(?:\d+|\$)(?:\s*,\s*(?:\d+|\$))?)?\s*p\s*;?\s*$/;

export function sedHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'efl', long: ['--expression', '--file', '--line-length'] },
    false
  );
  if (anyOf(parsed, ['-i', '--in-place', '-f', '--file'])) return;
  const quiet = anyOf(parsed, ['-n', '--quiet', '--silent']);
  const fromE = valueOf(parsed, ['-e', '--expression']);
  const script = fromE ?? textOf(parsed.operands[0]);
  const files = fromE === null ? parsed.operands.slice(1) : parsed.operands;
  if (script === null) return;
  const printsAll = SED_PRINT_ONLY.test(script) || (!quiet && script.trim() === '');
  if (printsAll) refuseRead(call, readPaths(call, files));
}

const AWK_PRINT_ALL = new Set(['1', '{print}', '{print;}', '{print$0}', '{print$0;}']);
const AWK_GETLINE = /getline\b[^"]*<\s*"([^"]+)"/;
const AWK_SYSTEM = /system\s*\(\s*"([^"]+)"\s*\)/g;

export function awkHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'Fvf', long: ['--field-separator', '--assign', '--file'] },
    false
  );
  if (anyOf(parsed, ['-f', '--file'])) return;
  const script = textOf(parsed.operands[0]);
  if (script === null) return;
  const norm = script.replace(/\s+/g, '');
  const files = parsed.operands.slice(1);
  if (AWK_PRINT_ALL.has(norm) || /^NR(?:<=?|>=?)\d+$/.test(norm)) {
    if (refuseRead(call, readPaths(call, files))) return;
  }
  const getline = AWK_GETLINE.exec(script);
  if (getline && refuseRead(call, [rw(getline[1])])) return;
  for (const m of script.matchAll(AWK_SYSTEM)) refuseShellString(call, m[1]);
}

const GREP_MATCH_ALL = new Set(['', '^', '$', '.', '.*', '^.*', '.*$', '^.*$']);
const GREP_SPEC: OptSpec = {
  short: 'efmABCdDgtTM',
  long: [
    '--regexp',
    '--file',
    '--max-count',
    '--after-context',
    '--before-context',
    '--context',
    '--include',
    '--exclude',
    '--exclude-dir',
    '--glob',
    '--type',
  ],
  numeric: true,
};

export function grepHandler(call: Call): void {
  const parsed = parseOptions(call.args, GREP_SPEC, false);
  if (
    anyOf(parsed, [
      '-v',
      '--invert-match',
      '-c',
      '--count',
      '-l',
      '-L',
      '-q',
      '--quiet',
      '-f',
      '--file',
    ])
  )
    return;
  const fromE = valueOf(parsed, ['-e', '--regexp']);
  const pattern = fromE ?? textOf(parsed.operands[0]);
  const files = fromE === null ? parsed.operands.slice(1) : parsed.operands;
  if (pattern !== null && GREP_MATCH_ALL.has(pattern)) refuseRead(call, readPaths(call, files));
}

// ---------------------------------------------------------------------------
