import { readPaths, refuseRead } from './readers.js';
import {
  analyzeScript,
  anyOf,
  childCtx,
  inner,
  type OptSpec,
  parseOptions,
  valueOf,
} from './redirects.js';
import {
  type Call,
  Findings,
  MACHINE_STATUS,
  REPO_LOGS,
  type RW,
  rw,
  textOf,
  UNKNOWN,
} from './state.js';
// Shells, eval, interpreters

/** The directory a `/proc/self/cwd` or `/dev/fd` hop names when its capture is empty. */
export const CWD_DOT = '.';
export const ROOT_SLASH = '/';
/** What a refusal prints for a read whose path the normaliser could not name. */
export const PATH_PLACEHOLDER = '<path>';
/** The context a dedicated-command refusal names when the caller passes none. */
export const DEFAULT_CONTEXT = 'repo';

export const SHELLS = [
  'sh',
  'bash',
  'dash',
  'zsh',
  'ksh',
  'mksh',
  'ash',
  'hush',
  'posh',
  'yash',
  'rbash',
] as const;

function isShellOption(t: string | null): t is string {
  return t !== null && t !== '-' && t !== '--' && /^[-+]/.test(t);
}

/** `-o NAME`, `--rcfile FILE` and `--init-file FILE` take the next word. */
function shellOptionTakesValue(t: string): boolean {
  return t === '--rcfile' || t === '--init-file' || /^[-+]o$/.test(t);
}

/** Reads a shell's options; returns the index of its first operand and whether `-c` was given. */
function shellOptions(args: RW[]): { end: number; command: boolean } {
  let command = false;
  let i = 0;
  for (let t = textOf(args[0]); isShellOption(t); t = textOf(args[i])) {
    const takesValue = shellOptionTakesValue(t);
    if (!takesValue && !t.startsWith('--') && t.slice(1).includes('c')) command = true;
    i += takesValue ? 2 : 1;
  }
  if (textOf(args[i]) === '--' || textOf(args[i]) === '-') i++;
  return { end: i, command };
}

function scriptFromStdin(call: Call, what: string): void {
  const { stdin } = call;
  if (stdin.kind === 'none') return;
  if (stdin.kind === 'text' && stdin.text !== null) analyzeScript(stdin.text, childCtx(call.ctx));
  else
    call.findings.obscure(`${call.name} reads ${what} from input the normaliser cannot evaluate`);
}

/** `sh -c SCRIPT NAME ARGS...`: the script sees NAME as `$0` and ARGS as `$1`... */
function shellCommandString(call: Call, end: number): void {
  const text = textOf(call.args[end]);
  if (text === null) {
    call.findings.obscure(`${call.name} runs a script the normaliser cannot read`);
    return;
  }
  const ctx = childCtx(call.ctx);
  const [zero, ...rest] = call.args.slice(end + 1);
  if (zero !== undefined) ctx.scope.vars.set('0', textOf(zero));
  ctx.scope.positional = rest.map(textOf);
  analyzeScript(text, ctx);
}

export function shellHandler(call: Call): void {
  const { end, command } = shellOptions(call.args);
  if (command) {
    shellCommandString(call, end);
    return;
  }
  if (end < call.args.length) {
    call.findings.obscure(`${call.name} runs a script file the normaliser cannot see`);
    return;
  }
  scriptFromStdin(call, 'a script');
}

export function evalHandler(call: Call): void {
  const texts = call.args.map(textOf);
  if (texts.includes(null)) call.findings.obscure('eval runs text the normaliser cannot evaluate');
  // eval runs in the calling shell: its assignments stay visible.
  else
    analyzeScript(texts.join(' '), {
      ...call.ctx,
      depth: call.ctx.depth + 1,
      inSubstitution: false,
    });
}

export function sourceHandler(call: Call): void {
  call.findings.obscure(`${call.name} runs a script file the normaliser cannot see`);
}

interface InterpreterSpec {
  /** Options whose value is the script (`-c`, `-e`, `--eval`). */
  scriptFlags: readonly string[];
  /** Single-letter flags that may cluster before the script flag (`perl -lne`). */
  cluster?: string;
  /** Options that run a module or file, not a one-liner (`python -m`). */
  moduleFlags?: readonly string[];
  /** The script opens a named file. */
  opens: RegExp;
  /** The script prints the files named on its command line (`print <>`, ARGF, `-p`). */
  argv?: RegExp;
}

const INTERPRETERS: Record<string, InterpreterSpec> = {
  python: {
    scriptFlags: ['-c'],
    moduleFlags: ['-m'],
    opens: /\bopen\s*\(|\.read_(?:text|bytes)\s*\(|\blinecache\b|copyfileobj/,
    argv: /\bfileinput\b/,
  },
  perl: {
    scriptFlags: ['-e', '-E'],
    cluster: 'nplaswWtT0123456789',
    moduleFlags: ['-M', '-m'],
    opens: /\bopen\s*[(\s]|File::Slurp|\bread_file\b|\bslurp\b/,
    argv: /<\s*>|<<\s*>>|<ARGV>|\b(?:print|say)\b/,
  },
  ruby: {
    scriptFlags: ['-e'],
    cluster: 'nplasw',
    opens: /\b(?:File|IO)\.(?:read|readlines|open|foreach|binread|copy_stream)\b/,
    argv: /\bARGF\b|\$<|\b(?:print|puts)\b/,
  },
  node: {
    scriptFlags: ['-e', '--eval', '-p', '--print'],
    opens: /readFile(?:Sync)?\s*\(|createReadStream|readTextFile|Bun\.file\s*\(/,
  },
  php: {
    scriptFlags: ['-r'],
    opens:
      /\b(?:file_get_contents|readfile|fopen|file|fpassthru|highlight_file|show_source)\s*\(|SplFileObject/,
  },
  lua: { scriptFlags: ['-e'], opens: /\bio\.(?:open|lines|input)\b/ },
};

export const INTERPRETER_FAMILY: Record<string, string> = {
  perl: 'perl',
  ruby: 'ruby',
  node: 'node',
  nodejs: 'node',
  bun: 'node',
  php: 'php',
  lua: 'lua',
  luajit: 'lua',
};

/** Encoded or dynamic code: the normaliser cannot follow it. */
const INTERPRETER_OPAQUE =
  /b64decode|base64|fromhex|unhexlify|\bpack\s*\(|\beval\b|\bexec\s*\(|Buffer\.from|atob\s*\(|codecs\.decode|\\x[0-9a-fA-F]{2}|\bchr\s*\(|getattr|__import__|importlib/;
/** A process runner the literal scan could not see a command for. */
const INTERPRETER_RUNNER =
  /\bsystem\b|subprocess|popen|\bexec[lv]p?e?\s*\(|\bspawn|child_process|execSync|`|\bqx\b|shell_exec|passthru|proc_open|os\.execute/;
const ADJACENT_LITERALS = /(['"])([^'"\\]*)\1\s*[+.]?\s*(['"])([^'"\\]*)\3/;

/** Joins `'ca' + 't'`, `"ca" . "t"` and `'ca' 't'` into one literal. */
function mergeLiterals(script: string): string {
  let out = script;
  for (let rounds = 0; rounds < 64; rounds++) {
    const next = out.replace(
      ADJACENT_LITERALS,
      (_m, _q1: string, a: string, _q2: string, b: string) => `'${a}${b}'`
    );
    if (next === out) return out;
    out = next;
  }
  return out;
}

export function interpreterFamily(name: string): string | null {
  if (/^python[0-9.]*$/.test(name)) return 'python';
  return Object.hasOwn(INTERPRETER_FAMILY, name) ? INTERPRETER_FAMILY[name] : null;
}

interface InterpreterLine {
  script: RW | null;
  flags: Set<string>;
  operands: RW[];
  runsFile: boolean;
}

/** One clustered option word (`-lne`, `-0777pe`); returns the script when the cluster ends in a script flag. */
function interpreterCluster(
  t: string,
  spec: InterpreterSpec,
  flags: Set<string>
): { script?: string; wantsNext?: boolean } {
  for (let k = 1; k < t.length; k++) {
    const flag = `-${t[k]}`;
    if (spec.scriptFlags.includes(flag)) {
      const rest = t.slice(k + 1);
      return rest === '' ? { wantsNext: true } : { script: rest };
    }
    if (!spec.cluster?.includes(t[k])) return {};
    flags.add(t[k]);
  }
  return {};
}

function interpreterOption(
  t: string,
  spec: InterpreterSpec,
  line: InterpreterLine,
  next: () => RW
): boolean {
  const eq = t.indexOf('=');
  const name = eq === -1 ? t : t.slice(0, eq);
  if (spec.moduleFlags?.some((m) => t.startsWith(m))) {
    line.runsFile = true;
    return true;
  }
  if (spec.scriptFlags.includes(name)) {
    line.script = eq === -1 ? next() : rw(t.slice(eq + 1));
    return false;
  }
  if (t.startsWith('--')) return false;
  const c = interpreterCluster(t, spec, line.flags);
  if (c.script !== undefined) line.script = rw(c.script);
  else if (c.wantsNext) line.script = next();
  return false;
}

/** Reads the interpreter's options into `line`; the index after them, or -1 when it runs a module. */
function interpreterOptions(args: RW[], spec: InterpreterSpec, line: InterpreterLine): number {
  let i = 0;
  const next = (): RW => args[++i] ?? UNKNOWN;
  for (; i < args.length; i++) {
    const t = textOf(args[i]);
    if (t === null || t === '--' || t === '-' || !t.startsWith('-')) break;
    if (interpreterOption(t, spec, line, next)) return -1;
  }
  return textOf(args[i]) === '--' ? i + 1 : i;
}

function parseInterpreter(args: RW[], spec: InterpreterSpec): InterpreterLine {
  const line: InterpreterLine = { script: null, flags: new Set(), operands: [], runsFile: false };
  const end = interpreterOptions(args, spec, line);
  if (end === -1) return line;
  // `-` reads the script from stdin; the words after it are the script's arguments.
  const fromStdin = line.script === null && textOf(args[end]) === '-';
  const rest = args.slice(fromStdin ? end + 1 : end);
  if (line.script === null && rest.length > 0 && !fromStdin) line.runsFile = true;
  else line.operands = rest;
  return line;
}

const STRING_LITERAL = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;
const LIST_LITERAL = /\[\s*(?:(['"])[^'"]*\1\s*,\s*)+(['"])[^'"]*\2\s*\]/g;

function stringLiterals(script: string): string[] {
  return [...script.matchAll(STRING_LITERAL)].map((m) => m[1] ?? m[2] ?? '');
}

function pathLiterals(script: string): RW[] {
  return stringLiterals(script)
    .filter((s) => /^[^\s'"%{}<>|;&$*]+$/.test(s) && /[/.]/.test(s) && !s.startsWith('-'))
    .map((s) => rw(s));
}

/** Shell strings inside a script: literals with a space, and lists of literals joined. */
function shellLiterals(script: string): string[] {
  const lists = [...script.matchAll(LIST_LITERAL)].map((m) => stringLiterals(m[0]).join(' '));
  return [...stringLiterals(script).filter((s) => /\s/.test(s)), ...lists];
}

export function refuseShellString(call: Call, src: string): boolean {
  const probe = new Findings();
  analyzeScript(src, { ...childCtx(call.ctx), findings: probe });
  if (!probe.refusal) return false;
  call.findings.refuse(probe.refusal.program, probe.refusal.dedicated, call.ctx.depth);
  return true;
}

function interpreterReads(
  call: Call,
  spec: InterpreterSpec,
  line: InterpreterLine,
  script: string
): boolean {
  const printLoop = line.flags.has('p') || line.flags.has('n');
  const argvRead =
    line.operands.length > 0 &&
    (line.flags.has('p') ||
      ((printLoop || spec.argv !== undefined) && (spec.argv?.test(script) ?? false)));
  if (argvRead) return refuseRead(call, line.operands);
  if (!spec.opens.test(script)) return false;
  const literals = pathLiterals(script);
  const paths = [...line.operands, ...literals];
  return refuseRead(call, paths.length > 0 ? paths : readPaths(call, [UNKNOWN]));
}

/** The one-liner's text: `undefined` when there is none to judge, `null` when it cannot be read. */
function interpreterScript(call: Call, line: InterpreterLine): string | null | undefined {
  if (line.runsFile) return undefined;
  if (line.script !== null) return textOf(line.script);
  return call.stdin.kind === 'text' && call.stdin.text !== null ? call.stdin.text : undefined;
}

export function interpreterHandler(call: Call): void {
  const spec = INTERPRETERS[interpreterFamily(call.name) as string];
  const line = parseInterpreter(call.args, spec);
  const script = interpreterScript(call, line);
  if (script === undefined) return;
  if (script === null) {
    call.findings.obscure(`${call.name} runs a script the normaliser cannot read`);
    return;
  }
  if (interpreterReads(call, spec, line, script)) return;
  if (shellLiterals(mergeLiterals(script)).some((literal) => refuseShellString(call, literal)))
    return;
  if (INTERPRETER_OPAQUE.test(script) || INTERPRETER_RUNNER.test(script)) {
    call.findings.obscure(`${call.name} runs encoded, dynamic or external code`);
  }
}

export function denoHandler(call: Call): void {
  if (textOf(call.args[0]) !== 'eval') return;
  interpreterHandler({ ...call, name: 'node', args: [rw('-e'), ...call.args.slice(1)] });
}

// ---------------------------------------------------------------------------
// Containers, kubernetes, machine listings

interface LogsStyle {
  spec: OptSpec;
  /** The container comes from this option rather than the first positional. */
  containerFlag?: string;
}

const LOGS_STYLES: Record<'docker' | 'compose' | 'kubectl', LogsStyle> = {
  docker: { spec: { short: 'n', long: ['--tail', '--since', '--until'] } },
  compose: { spec: { short: 'n', long: ['--tail', '--since', '--until', '--index'] } },
  kubectl: {
    spec: {
      short: 'cnl',
      long: [
        '--container',
        '--namespace',
        '--tail',
        '--since',
        '--since-time',
        '--selector',
        '--limit-bytes',
      ],
    },
    containerFlag: '-c',
  },
};

function logsDedicated(args: RW[], style: LogsStyle): string {
  const parsed = parseOptions(args, style.spec, false);
  const container = style.containerFlag
    ? valueOf(parsed, [style.containerFlag, '--container'])
    : textOf(parsed.operands[0]);
  const lines = valueOf(parsed, style.containerFlag ? ['--tail'] : ['-n', '--tail']);
  let out = REPO_LOGS;
  if (container !== null) out += ` --container ${container}`;
  if (anyOf(parsed, ['-f', '--follow'])) out += ' --follow';
  if (lines !== null && /^\d+$/.test(lines)) out += ` --lines ${lines}`;
  if (anyOf(parsed, ['-t', '--timestamps'])) out += ' --timestamps';
  return out;
}

function refuseLogs(call: Call, args: RW[], style: LogsStyle): void {
  call.findings.refuse(call.name, logsDedicated(args, style), call.ctx.depth);
}

export function refuseStatus(call: Call, section: string): void {
  call.findings.refuse(call.name, `${MACHINE_STATUS} --${section}`, call.ctx.depth);
}

const DOCKER_GLOBAL: OptSpec = {
  short: 'Hcl',
  long: ['--host', '--context', '--log-level', '--config', '--tlscacert', '--tlscert', '--tlskey'],
};
const COMPOSE_GLOBAL: OptSpec = {
  short: 'fp',
  long: [
    '--file',
    '--project-name',
    '--project-directory',
    '--env-file',
    '--profile',
    '--ansi',
    '--progress',
    '--parallel',
  ],
};
const DOCKER_EXEC: OptSpec = {
  short: 'uwe',
  long: ['--user', '--workdir', '--env', '--env-file', '--detach-keys'],
};
const COMPOSE_EXEC: OptSpec = { short: 'uwe', long: ['--user', '--workdir', '--env', '--index'] };

/** `docker exec CONTAINER CMD...`: the inner command runs inside the container. */
function containerExec(call: Call, args: RW[], spec: OptSpec): void {
  const parsed = parseOptions(args, spec, true);
  inner(call, args.slice(parsed.end + 1), call.flow, childCtx(call.ctx, 'container'));
}

export function composeSub(call: Call, args: RW[]): void {
  const parsed = parseOptions(args, COMPOSE_GLOBAL, true);
  const sub = textOf(args[parsed.end]);
  const rest = args.slice(parsed.end + 1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.compose);
  else if (sub === 'ps') refuseStatus(call, 'containers');
  else if (sub === 'exec') containerExec(call, rest, COMPOSE_EXEC);
}

function dockerContainerSub(call: Call, args: RW[]): void {
  const sub = textOf(args[0]);
  const rest = args.slice(1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.docker);
  else if (sub === 'ls' || sub === 'list' || sub === 'ps') refuseStatus(call, 'containers');
  else if (sub === 'exec') containerExec(call, rest, DOCKER_EXEC);
}

export function dockerHandler(call: Call): void {
  const parsed = parseOptions(call.args, DOCKER_GLOBAL, true);
  const sub = textOf(call.args[parsed.end]);
  const rest = call.args.slice(parsed.end + 1);
  if (sub === 'logs') refuseLogs(call, rest, LOGS_STYLES.docker);
  else if (sub === 'ps' || sub === 'stats') refuseStatus(call, 'containers');
  else if (sub === 'container' || sub === 'service') dockerContainerSub(call, rest);
  else if (sub === 'compose') composeSub(call, rest);
  else if (sub === 'exec') containerExec(call, rest, DOCKER_EXEC);
}

const KUBECTL_GLOBAL: OptSpec = {
  short: 'ns',
  long: [
    '--namespace',
    '--context',
    '--kubeconfig',
    '--server',
    '--cluster',
    '--user',
    '--token',
    '--as',
  ],
};

export function kubectlHandler(call: Call): void {
  const parsed = parseOptions(call.args, KUBECTL_GLOBAL, true);
  const sub = textOf(call.args[parsed.end]);
  const rest = call.args.slice(parsed.end + 1);
  if (sub === 'logs') {
    refuseLogs(call, rest, LOGS_STYLES.kubectl);
    return;
  }
  if (sub !== 'exec') return;
  const dash = rest.findIndex((w) => textOf(w) === '--');
  if (dash !== -1) inner(call, rest.slice(dash + 1), call.flow, childCtx(call.ctx, 'container'));
}

export function k3sHandler(call: Call): void {
  const sub = textOf(call.args[0]);
  if (sub === 'kubectl' || sub === 'crictl') inner(call, call.args);
}

export function crictlHandler(call: Call): void {
  const parsed = parseOptions(call.args, {}, true);
  if (textOf(call.args[parsed.end]) === 'logs')
    refuseLogs(call, call.args.slice(parsed.end + 1), LOGS_STYLES.docker);
}

export function renetHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const sub = texts.find((t) => t !== null && !t.startsWith('-'));
  if (sub === 'list') {
    refuseStatus(call, 'repositories');
    return;
  }
  if (sub !== 'compose') return;
  const dash = texts.indexOf('--');
  if (dash !== -1) composeSub(call, call.args.slice(dash + 1));
}

const JOURNAL_CONTAINER = /^(?:CONTAINER_NAME|CONTAINER_ID|CONTAINER_ID_FULL|CONTAINER_TAG)=(.*)$/;

export function journalctlHandler(call: Call): void {
  const texts = call.args.map(textOf);
  const match = texts.map((t) => (t === null ? null : JOURNAL_CONTAINER.exec(t))).find((m) => m);
  if (!match) return;
  let dedicated = REPO_LOGS;
  if (match[0].startsWith('CONTAINER_NAME=')) dedicated += ` --container ${match[1]}`;
  if (texts.some((t) => t === '-f' || t === '--follow')) dedicated += ' --follow';
  call.findings.refuse(call.name, dedicated, call.ctx.depth);
}

export function systemctlHandler(call: Call): void {
  const parsed = parseOptions(
    call.args,
    { short: 'tpHMn', long: ['--type', '--property', '--host', '--machine', '--lines', '--state'] },
    false
  );
  const verb = textOf(parsed.operands[0]);
  if (verb === 'list-units' && parsed.operands.slice(1).some(namesJobUnits)) return;
  if (verb === 'list-units' || parsed.operands.length === 0) refuseStatus(call, 'services');
}

/**
 * A unit pattern naming renet's transient job units (`rediacc-job-<id>.service`, private/renet/pkg/jobs/jobs.go). They live under
 * /run/systemd/transient, and `machine status --services` reads only the installed rediacc-*.service files, so no dedicated read covers them.
 */
function namesJobUnits(operand: Call['args'][number]): boolean {
  const text = textOf(operand);
  return text?.startsWith('rediacc-job-') === true;
}

// ---------------------------------------------------------------------------
