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

import { type ProgramSpec } from './readonly-specs.js';
import { READ_ONLY_PROGRAMS } from './readonly-table.js';

export { READ_ONLY_PROGRAMS };

import { type ShellToken, tokenize, type WordToken } from './tokenize.js';

export type ReadOnlyVerdict =
  | { readOnly: true; programs: string[] }
  | { readOnly: false; reason: string };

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
export function argumentReason(program: string, spec: ProgramSpec, arg: WordToken): string | null {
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
