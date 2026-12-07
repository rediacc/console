import { judgeReadOnly } from '../readonly.js';
import {
  awkHandler,
  copyHandler,
  curlHandler,
  cutHandler,
  ddHandler,
  decompressHandler,
  grepHandler,
  iconvHandler,
  joinPath,
  jqHandler,
  mapfileHandler,
  normalizePath,
  nullPairHandler,
  pasteHandler,
  READERS,
  readerHandler,
  sedHandler,
  teeHandler,
  tmuxHandler,
  vimHandler,
} from './readers.js';
import {
  analyzeScript,
  analyzeScriptWord,
  anyOf,
  childCtx,
  inner,
  isAssignmentText,
  type OptSpec,
  parseOptions,
  valueOf,
} from './redirects.js';
import {
  composeSub,
  crictlHandler,
  DEFAULT_CONTEXT,
  denoHandler,
  dockerHandler,
  evalHandler,
  INTERPRETER_FAMILY,
  interpreterFamily,
  interpreterHandler,
  journalctlHandler,
  k3sHandler,
  kubectlHandler,
  refuseStatus,
  renetHandler,
  SHELLS,
  shellHandler,
  sourceHandler,
  systemctlHandler,
} from './shells.js';
import {
  type Call,
  type Ctx,
  type Cwd,
  type DedicatedOptions,
  type DedicatedVerdict,
  Findings,
  MOUNT_PREFIX,
  type RW,
  Scope,
  type ShellClassification,
  textOf,
  UNKNOWN,
} from './state.js';
import { printfText, wordsOfString } from './words.js';

// Wrappers that run another command

interface WrapperSpec {
  spec: OptSpec;
  /** Flags that mean the wrapper runs nothing (`command -v`, `sudo -l`). */
  lookups?: readonly string[];
  /** Options whose value is a shell string (`su -c`, `flock -c`). */
  shellFlags?: readonly string[];
  /** Without a shell string the wrapper runs nothing the detector can see. */
  shellOnly?: boolean;
  /** Positional words between the options and the command (timeout's duration). */
  skip?: number;
  /** NAME=VALUE words before the command (sudo, env). */
  assignments?: boolean;
  /** Collect options across the whole line (su takes `-c` after the user). */
  permute?: boolean;
}

const WRAPPERS: Record<string, WrapperSpec> = {
  sudo: {
    spec: {
      short: 'CDghprRtTUu',
      long: [
        '--user',
        '--group',
        '--host',
        '--prompt',
        '--chdir',
        '--chroot',
        '--role',
        '--type',
        '--other-user',
      ],
    },
    lookups: ['-e', '--edit', '-l', '--list', '-v', '--validate', '-V', '--version', '-k', '-K'],
    assignments: true,
  },
  doas: { spec: { short: 'uC' } },
  command: { spec: {}, lookups: ['-v', '-V'] },
  builtin: { spec: {} },
  exec: { spec: { short: 'a' } },
  nice: { spec: { short: 'n', long: ['--adjustment'], numeric: true } },
  nohup: { spec: {} },
  setsid: { spec: {} },
  unbuffer: { spec: {} },
  catchsegv: { spec: {} },
  time: { spec: { short: 'fo', long: ['--format', '--output'] } },
  timeout: { spec: { short: 'sk', long: ['--signal', '--kill-after'] }, skip: 1 },
  stdbuf: { spec: { short: 'ioe', long: ['--input', '--output', '--error'] } },
  ionice: {
    spec: { short: 'cnpPu', long: ['--class', '--classdata', '--pid', '--pgid', '--uid'] },
  },
  taskset: { spec: {}, skip: 1 },
  chrt: { spec: {}, skip: 1 },
  chroot: { spec: { long: ['--userspec', '--groups'] }, skip: 1 },
  strace: { spec: { short: 'abeEIoOpPsSuUX' } },
  ltrace: { spec: { short: 'aeEflnopsSuwxX' } },
  flock: {
    spec: { short: 'wEc', long: ['--timeout', '--conflict-exit-code', '--command'] },
    shellFlags: ['-c', '--command'],
    skip: 1,
  },
  runuser: {
    spec: { short: 'ugGcsw', long: ['--user', '--group', '--command', '--shell'] },
    shellFlags: ['-c', '--command'],
  },
  su: {
    spec: {
      short: 'csgGw',
      long: ['--command', '--shell', '--group', '--supp-group', '--whitelist-environment'],
    },
    shellFlags: ['-c', '--command'],
    shellOnly: true,
    permute: true,
  },
  screen: {
    spec: { short: 'ScehptTX' },
    lookups: ['-X', '-r', '-R', '-x', '-ls', '-list', '-wipe', '-Q'],
  },
  'systemd-run': {
    spec: {
      short: 'pEuMH',
      long: [
        '--unit',
        '--property',
        '--setenv',
        '--uid',
        '--gid',
        '--working-directory',
        '--machine',
        '--host',
        '--description',
        '--slice',
        '--on-calendar',
        '--on-active',
      ],
    },
  },
  nsenter: { spec: { short: 'tSG', long: ['--target', '--setuid', '--setgid'] } },
  pkexec: { spec: { long: ['--user'] } },
  script: {
    spec: {
      short: 'cBEIOT',
      long: ['--command', '--log-io', '--log-in', '--log-out', '--log-timing'],
    },
    shellFlags: ['-c', '--command'],
    shellOnly: true,
    permute: true,
  },
};

function commandStart(args: RW[], from: number, w: WrapperSpec): number {
  let i = from + (w.skip ?? 0);
  if (textOf(args[i]) === '--') i++;
  while (w.assignments && isAssignmentText(args[i])) i++;
  return i;
}

function wrapperHandler(call: Call): void {
  const w = WRAPPERS[call.name];
  const parsed = parseOptions(call.args, w.spec, !w.permute);
  if (w.lookups && anyOf(parsed, w.lookups)) return;
  const shellFlag = w.shellFlags?.find((f) => parsed.values.has(f));
  if (shellFlag) {
    analyzeScriptWord(call, parsed.values.get(shellFlag));
    return;
  }
  if (w.shellOnly) return;
  inner(call, call.args.slice(commandStart(call.args, parsed.end, w)));
}

const ENV_VALUE_OPTIONS = new Set(['-u', '-C', '--unset', '--chdir']);
const MAX_ENV_STEPS = 256;

/** `env -S STRING`: the words that replace it and the index of the last word it used. */
function envSplit(
  args: RW[],
  i: number,
  t: string,
  ctx: Ctx
): { words: RW[] | null; last: number } | null {
  const m = /^(?:-S|--split-string=?)(.*)$/.exec(t);
  if (!m) return null;
  const src = m[1] === '' ? textOf(args[i + 1]) : m[1];
  return { words: src === null ? null : wordsOfString(src, ctx), last: m[1] === '' ? i + 1 : i };
}

/** An env option or a NAME=VALUE word, before the command. */
function isEnvPrefix(t: string | null): t is string {
  return t !== null && (t.startsWith('-') || /^[A-Za-z_]\w*=/.test(t));
}

/** One env prefix word: the words that follow it (rewritten for `-S`), or `null` when unreadable. */
function envStep(args: RW[], i: number, t: string, ctx: Ctx): { args: RW[]; i: number } | null {
  const split = t === '-' ? null : envSplit(args, i, t, ctx);
  if (!split) return { args, i: i + (ENV_VALUE_OPTIONS.has(t) ? 2 : 1) };
  return split.words ? { args: [...split.words, ...args.slice(split.last + 1)], i: 0 } : null;
}

/** env: options, NAME=VALUE words, `-S` split strings, then the command. */
function envHandler(call: Call): void {
  let state: { args: RW[]; i: number } | null = { args: call.args, i: 0 };
  // A `-S` string can expand to another `-S` forever (`x='-S $x'; env -S "$x"`), so the steps are bounded.
  for (
    let t = textOf(state.args[0]), steps = 0;
    isEnvPrefix(t);
    t = textOf(state.args[state.i]), steps++
  ) {
    state = steps < MAX_ENV_STEPS ? envStep(state.args, state.i, t, call.ctx) : null;
    if (!state) {
      call.findings.obscure('env -S string cannot be read');
      return;
    }
  }
  inner(call, state.args.slice(state.i));
}

function watchHandler(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'nq', long: ['--interval'] }, true);
  const rest = call.args.slice(parsed.end);
  if (anyOf(parsed, ['-x', '--exec'])) {
    inner(call, rest);
    return;
  }
  const texts = rest.map(textOf);
  if (texts.includes(null))
    call.findings.obscure('watch runs a command the normaliser cannot read');
  else analyzeScript(texts.join(' '), childCtx(call.ctx));
}

function busyboxHandler(call: Call): void {
  const first = textOf(call.args[0]);
  if (first === null || first.startsWith('-')) return;
  inner(call, call.args);
}

function xargsHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    {
      short: 'aEdILnPs',
      long: ['--arg-file', '--delimiter', '--max-args', '--max-procs', '--max-chars', '--replace'],
    },
    true
  );
  const replace = valueOf(parsed, ['-I', '--replace']);
  const rest = call.args
    .slice(parsed.end)
    .map((w) => (replace !== null && textOf(w)?.includes(replace) ? UNKNOWN : w));
  inner(call, rest, { ...call.flow, extraUnknown: replace === null });
}

function parallelHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const sep = texts.findIndex((t) => t === ':::' || t === '::::');
  const start = texts.findIndex((t) => t !== null && !t.startsWith('-'));
  if (start === -1) return;
  const cmd = call.args.slice(start, sep === -1 ? undefined : sep);
  const extra = sep === -1 ? [] : call.args.slice(sep + 1);
  inner(call, [...cmd, ...extra], { ...call.flow, extraUnknown: sep === -1 });
}

const FIND_EXEC = new Set(['-exec', '-execdir', '-ok', '-okdir']);

function findHandler(call: Call): void {
  const args = call.args;
  for (let i = 0; i < args.length; i++) {
    if (!FIND_EXEC.has(textOf(args[i]) ?? '')) continue;
    let end = i + 1;
    while (end < args.length && !/^[;+]$/.test(textOf(args[end]) ?? '')) end++;
    const words = args.slice(i + 1, end).map((w) => (textOf(w) === '{}' ? UNKNOWN : w));
    inner(call, words, { ...call.flow, extraUnknown: false });
    if (call.findings.refusal) return;
    i = end;
  }
}

// ---------------------------------------------------------------------------
// Builtins that change state

function aliasBuiltin(call: Call): void {
  for (const arg of call.args) {
    const t = textOf(arg);
    const eq = t?.indexOf('=') ?? -1;
    if (t !== null && eq > 0) call.ctx.scope.aliases.set(t.slice(0, eq), t.slice(eq + 1));
  }
}

function declareOne(vars: Map<string, string | null>, t: string, nameref: boolean): void {
  const eq = t.indexOf('=');
  const name = eq > 0 ? t.slice(0, eq) : t;
  const value = eq > 0 ? t.slice(eq + 1) : (vars.get(t) ?? null);
  vars.set(name, nameref && value !== null ? (vars.get(value) ?? null) : value);
}

function declareBuiltin(call: Call): void {
  const { vars } = call.ctx.scope;
  // `declare -n r=c` makes r another name for c.
  const nameref = call.args.some((a) => /^-[a-zA-Z]*n/.test(textOf(a) ?? ''));
  for (const arg of call.args) {
    const t = textOf(arg);
    if (t !== null && !t.startsWith('-')) declareOne(vars, t, nameref);
  }
}

/** `read a b c`: each name takes a field, the last one takes the rest of the line. */
function readField(fields: string[] | null, k: number, last: boolean): string | null {
  if (fields === null) return null;
  return last ? fields.slice(k).join(' ') : (fields[k] ?? '');
}

function readBuiltin(call: Call): void {
  const parsed = parseOptions(call.args, { short: 'adpntu' }, false);
  const names = parsed.operands.map(textOf).filter((n): n is string => n !== null);
  const text = call.stdin.kind === 'text' ? call.stdin.text : null;
  const fields = text === null ? null : (text.split('\n')[0] ?? '').trim().split(/\s+/);
  names.forEach((name, k) => {
    call.ctx.scope.vars.set(name, readField(fields, k, k === names.length - 1));
  });
}

function printfBuiltin(call: Call): void {
  if (textOf(call.args[0]) !== '-v') return;
  const name = textOf(call.args[1]);
  if (name === null) return;
  const texts = call.args.slice(2).map(textOf);
  call.ctx.scope.vars.set(name, texts.includes(null) ? null : printfText(texts as string[]));
}

function setBuiltin(call: Call): void {
  const dash = call.args.findIndex((a) => textOf(a) === '--');
  if (dash !== -1) call.ctx.scope.positional = call.args.slice(dash + 1).map(textOf);
}

function cwdForAbsolute(path: string): Cwd {
  const mount = MOUNT_PREFIX.exec(normalizePath(path));
  return mount ? { kind: 'repo', sub: mount[1] ?? '' } : { kind: 'abs', path: normalizePath(path) };
}

function cwdForRelative(cwd: Cwd, t: string): Cwd {
  if (cwd.kind === 'abs') return cwdForAbsolute(joinPath(cwd.path, t));
  if (cwd.kind === 'outside' || cwd.sub === null) return cwd;
  const sub = joinPath(cwd.sub, t);
  return sub === '..' || sub.startsWith('../') ? { kind: 'outside' } : { kind: 'repo', sub };
}

function nextCwd(cwd: Cwd, target: RW | undefined): Cwd {
  if (target === undefined) return { kind: 'outside' };
  if (target.unknown || target.text === '-') return { kind: 'repo', sub: null };
  if (target.tilde) return { kind: 'outside' };
  return target.text.startsWith('/')
    ? cwdForAbsolute(target.text)
    : cwdForRelative(cwd, target.text);
}

function cdBuiltin(call: Call): void {
  const { scope } = call.ctx;
  if (call.name === 'popd') {
    scope.cwd = { kind: 'repo', sub: null };
    return;
  }
  scope.cwd = nextCwd(
    scope.cwd,
    call.args.find((a) => a.unknown || !a.text.startsWith('-') || a.text === '-')
  );
}

// ---------------------------------------------------------------------------
// Dispatch

type Handler = (call: Call) => void;

const HANDLERS: Record<string, Handler> = {
  ...Object.fromEntries(Object.keys(READERS).map((n) => [n, readerHandler])),
  ...Object.fromEntries(Object.keys(WRAPPERS).map((n) => [n, wrapperHandler])),
  ...Object.fromEntries(SHELLS.map((n) => [n, shellHandler])),
  ...Object.fromEntries(
    ['gzip', 'gunzip', 'bzip2', 'bunzip2', 'xz', 'unxz', 'zstd', 'unzstd', 'lz4'].map((n) => [
      n,
      decompressHandler,
    ])
  ),
  ...Object.fromEntries(
    [
      'grep',
      'egrep',
      'fgrep',
      'rg',
      'ag',
      'ack',
      'zgrep',
      'zegrep',
      'zfgrep',
      'bzgrep',
      'xzgrep',
      'zstdgrep',
      'lzgrep',
    ].map((n) => [n, grepHandler])
  ),
  ...Object.fromEntries(['vim', 'vi', 'nvim', 'gvim', 'ex'].map((n) => [n, vimHandler])),
  ...Object.fromEntries(['jq', 'gojq', 'yq'].map((n) => [n, jqHandler])),
  ...Object.fromEntries(['mapfile', 'readarray'].map((n) => [n, mapfileHandler])),
  ...Object.fromEntries(['awk', 'gawk', 'mawk', 'nawk'].map((n) => [n, awkHandler])),
  ...Object.fromEntries(['docker', 'podman', 'nerdctl'].map((n) => [n, dockerHandler])),
  ...Object.fromEntries(
    ['docker-compose', 'podman-compose'].map((n) => [n, (c: Call) => composeSub(c, c.args)])
  ),
  ...Object.fromEntries(['kubectl', 'oc'].map((n) => [n, kubectlHandler])),
  ...Object.fromEntries(['busybox', 'toybox'].map((n) => [n, busyboxHandler])),
  dd: ddHandler,
  tee: teeHandler,
  paste: pasteHandler,
  diff: nullPairHandler,
  comm: nullPairHandler,
  iconv: iconvHandler,
  cut: cutHandler,
  cp: copyHandler,
  mv: copyHandler,
  ln: copyHandler,
  install: copyHandler,
  curl: curlHandler,
  tmux: tmuxHandler,
  sed: sedHandler,
  env: envHandler,
  watch: watchHandler,
  xargs: xargsHandler,
  parallel: parallelHandler,
  find: findHandler,
  eval: evalHandler,
  source: sourceHandler,
  '.': sourceHandler,
  deno: denoHandler,
  k3s: k3sHandler,
  crictl: crictlHandler,
  renet: renetHandler,
  journalctl: journalctlHandler,
  systemctl: systemctlHandler,
  lsblk: (call) => refuseStatus(call, 'block-devices'),
  df: (call) => refuseStatus(call, 'system'),
  free: (call) => refuseStatus(call, 'system'),
  alias: aliasBuiltin,
  export: declareBuiltin,
  declare: declareBuiltin,
  typeset: declareBuiltin,
  local: declareBuiltin,
  readonly: declareBuiltin,
  read: readBuiltin,
  printf: printfBuiltin,
  set: setBuiltin,
  cd: cdBuiltin,
  pushd: cdBuiltin,
  popd: cdBuiltin,
};

const INTERPRETER_NAMES = ['python', 'python2', 'python3', ...Object.keys(INTERPRETER_FAMILY)];

/** Every program name a globbed program word is matched against. */
export const KNOWN_PROGRAMS: readonly string[] = [
  ...Object.keys(HANDLERS),
  ...INTERPRETER_NAMES,
].sort((a, b) => a.localeCompare(b));

export function dispatch(call: Call): void {
  const handler = Object.hasOwn(HANDLERS, call.name) ? HANDLERS[call.name] : undefined;
  if (handler) handler(call);
  else if (interpreterFamily(call.name)) interpreterHandler(call);
}

// ---------------------------------------------------------------------------
// Public API

/**
 * Detects a command that wraps a read with a dedicated rdc command (R18, R19).
 * `refused` names the dedicated command; `opaque` means the normaliser could
 * not reduce the command, which the caller must treat as read-write.
 */
export function detectDedicated(command: string, options: DedicatedOptions = {}): DedicatedVerdict {
  const findings = new Findings();
  analyzeScript(command, {
    scope: new Scope(),
    findings,
    depth: 0,
    context: options.context ?? DEFAULT_CONTEXT,
    inSubstitution: false,
  });
  if (findings.refusal) return { kind: 'refused', ...findings.refusal };
  if (findings.opaque) return { kind: 'opaque', reason: findings.opaque };
  return { kind: 'clear' };
}

/**
 * The detector first, then the R17 allow-list: a wrapper is refused, an
 * opaque command is read-write, and everything else is judged read-only or
 * read-write by `judgeReadOnly`.
 */
export function classifyShellCommand(
  command: string,
  options: DedicatedOptions = {}
): ShellClassification {
  const verdict = detectDedicated(command, options);
  if (verdict.kind === 'refused') {
    return {
      class: 'refused',
      program: verdict.program,
      dedicated: verdict.dedicated,
      reason: verdict.reason,
    };
  }
  if (verdict.kind === 'opaque')
    return { class: 'read-write', reason: `cannot normalise: ${verdict.reason}` };
  const ro = judgeReadOnly(command);
  return ro.readOnly
    ? { class: 'read-only', programs: ro.programs }
    : { class: 'read-write', reason: ro.reason };
}
