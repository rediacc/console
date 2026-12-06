/**
 * POSIX shell lexer for the shell guard (PLAN-sma-guardrails GR14, R17).
 *
 * It splits one command string the way `/bin/sh -c` would see it into words,
 * control operators, redirects, comments and here-documents, and records every
 * expansion it meets (parameter, command, arithmetic, process substitution,
 * ANSI-C strings) instead of performing it. The lexer is fail-closed: input it
 * cannot read with certainty (an unterminated quote or substitution, a trailing
 * backslash, a control character) is an error, never a best guess, so a caller
 * judging safety treats it as read-write.
 *
 * The read-only judgment lives in readonly.ts; the dedicated-command detector
 * (GR15) reuses the substitution bodies recorded here to look inside them.
 */

export type ControlOperator =
  | '|'
  | '|&'
  | '||'
  | '&'
  | '&&'
  | ';'
  | ';;'
  | ';&'
  | ';;&'
  | '('
  | ')'
  | 'newline';

export type RedirectOperator =
  | '<'
  | '>'
  | '>>'
  | '>|'
  | '<>'
  | '<<'
  | '<<-'
  | '<<<'
  | '<&'
  | '>&'
  | '&>'
  | '&>>';

export type SubstitutionKind =
  | 'parameter'
  | 'command'
  | 'backtick'
  | 'arithmetic'
  | 'process'
  | 'ansi-c'
  | 'locale';

export interface Substitution {
  kind: SubstitutionKind;
  /** The source between the delimiters, e.g. `rm x` for `$(rm x)`. */
  body: string;
}

export interface WordToken {
  kind: 'word';
  /** The word after quote removal, with expansions left as their source text. */
  value: string;
  /** The word exactly as written. */
  raw: string;
  start: number;
  /** True when any part of the word was quoted or backslash-escaped. */
  quoted: boolean;
  /** Every expansion the shell would perform on this word. */
  substitutions: Substitution[];
  /** An unquoted `*`, `?` or `[`: pathname expansion may replace the word. */
  glob: boolean;
  /** An unquoted `{` or `}` inside a longer word: bash brace expansion may split it. */
  brace: boolean;
  /** An unquoted leading `~`: tilde expansion. */
  tilde: boolean;
  /** An unquoted `NAME=` prefix: a variable assignment when it precedes the command name. */
  assignment: boolean;
}

export interface OperatorToken {
  kind: 'operator';
  op: ControlOperator;
  raw: string;
  start: number;
}

export interface RedirectToken {
  kind: 'redirect';
  op: RedirectOperator;
  /** The explicit file descriptor (`2` in `2>`), when one was written. */
  fd?: string;
  raw: string;
  start: number;
}

export interface CommentToken {
  kind: 'comment';
  text: string;
  start: number;
}

export interface HeredocToken {
  kind: 'heredoc';
  delimiter: string;
  body: string;
  start: number;
}

export type ShellToken = WordToken | OperatorToken | RedirectToken | CommentToken | HeredocToken;

export type TokenizeResult =
  | { ok: true; tokens: ShellToken[] }
  | { ok: false; error: string; at: number };

class LexError extends Error {
  constructor(
    message: string,
    readonly at: number
  ) {
    super(message);
  }
}

const NAME_START = /[A-Za-z_]/;
const NAME_CHAR = /[A-Za-z0-9_]/;
const SPECIAL_PARAM = /[@*#?\-$!0-9]/;
const META = new Set([' ', '\t', '\n', '|', '&', ';', '<', '>', '(', ')']);
const GLOB_CHARS = new Set(['*', '?', '[']);
const BRACE_CHARS = new Set(['{', '}']);
/** Longest first, so `>>` wins over `>`. */
const REDIRECTS = [
  '&>>',
  '<<<',
  '<<-',
  '&>',
  '>>',
  '>|',
  '<>',
  '<<',
  '<&',
  '>&',
  '<',
  '>',
] as const satisfies readonly RedirectOperator[];
const CONTROLS = [
  ';;&',
  '||',
  '|&',
  '&&',
  ';;',
  ';&',
  '|',
  '&',
  ';',
  '(',
  ')',
] as const satisfies readonly ControlOperator[];
/** Inside double quotes a backslash escapes only these. */
const DQ_ESCAPABLE = new Set(['$', '`', '"', '\\']);
/** Inside backticks a backslash escapes only these. */
const BT_ESCAPABLE = new Set(['`', '\\', '$']);

/** Any C0 control character other than tab and newline, DEL, or NUL: never guessed at. */
function firstForbiddenControl(src: string): number {
  for (let i = 0; i < src.length; i++) {
    const code = src.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f) return i;
  }
  return -1;
}

/** The character after `$` starts a parameter name, a positional or a special parameter. */
function isParameterStart(ch: string | undefined): boolean {
  return ch !== undefined && (NAME_START.test(ch) || SPECIAL_PARAM.test(ch));
}

/** Tracks whether a word starts with an unquoted `NAME=`. */
class AssignmentTracker {
  private state: 'name' | 'yes' | 'no' = 'name';
  private length = 0;

  /** A quoted, escaped or expanded part ends the name. */
  breakName(): void {
    if (this.state === 'name') this.state = 'no';
  }

  plain(ch: string): void {
    if (this.state !== 'name') return;
    if (ch === '=') {
      this.state = this.length > 0 ? 'yes' : 'no';
      return;
    }
    const pattern = this.length === 0 ? NAME_START : NAME_CHAR;
    if (pattern.test(ch)) this.length++;
    else this.state = 'no';
  }

  get isAssignment(): boolean {
    return this.state === 'yes';
  }
}

interface WordState {
  value: string;
  quoted: boolean;
  glob: boolean;
  brace: boolean;
  substitutions: Substitution[];
  assignment: AssignmentTracker;
}

interface PendingHeredoc {
  delimiter: string;
  stripTabs: boolean;
  start: number;
}

class Lexer {
  private pos = 0;
  private readonly tokens: ShellToken[] = [];
  private readonly pendingHeredocs: PendingHeredoc[] = [];

  constructor(private readonly src: string) {}

  run(): ShellToken[] {
    const bad = firstForbiddenControl(this.src);
    if (bad !== -1) {
      const hex = this.src.charCodeAt(bad).toString(16).padStart(4, '0');
      throw new LexError(`control character U+${hex}`, bad);
    }
    while (this.pos < this.src.length) this.step();
    const open = this.pendingHeredocs[0];
    if (open)
      throw new LexError(`here-document delimited by ${open.delimiter} has no body`, open.start);
    return this.tokens;
  }

  private at(offset = 0): string | undefined {
    return this.src[this.pos + offset];
  }

  private step(): void {
    const ch = this.at();
    if (ch === ' ' || ch === '\t') {
      this.pos++;
    } else if (this.src.startsWith('\\\n', this.pos)) {
      this.pos += 2;
    } else if (ch === '\n') {
      this.tokens.push({ kind: 'operator', op: 'newline', raw: '\n', start: this.pos });
      this.pos++;
      this.readHeredocBodies();
    } else if (ch === '#') {
      this.readComment();
    } else if (!this.tryOperator()) {
      this.readWord();
    }
  }

  private readComment(): void {
    const start = this.pos;
    const end = this.src.indexOf('\n', start);
    const stop = end === -1 ? this.src.length : end;
    this.tokens.push({ kind: 'comment', text: this.src.slice(start + 1, stop), start });
    this.pos = stop;
  }

  private isProcessSubstitution(): boolean {
    return this.src.startsWith('<(', this.pos) || this.src.startsWith('>(', this.pos);
  }

  private tryOperator(): RedirectToken | OperatorToken | null {
    // Process substitution belongs to a word, not to a redirect.
    if (this.isProcessSubstitution()) return null;
    const start = this.pos;
    const redirect = REDIRECTS.find((op) => this.src.startsWith(op, this.pos));
    if (redirect) {
      this.pos += redirect.length;
      const token: RedirectToken = { kind: 'redirect', op: redirect, raw: redirect, start };
      this.tokens.push(token);
      if (redirect === '<<' || redirect === '<<-') this.queueHeredoc(redirect === '<<-', start);
      return token;
    }
    const control = CONTROLS.find((op) => this.src.startsWith(op, this.pos));
    if (!control) return null;
    this.pos += control.length;
    const token: OperatorToken = { kind: 'operator', op: control, raw: control, start };
    this.tokens.push(token);
    return token;
  }

  /** After `<<`, the next word is the delimiter; its body is read at the next newline. */
  private queueHeredoc(stripTabs: boolean, start: number): void {
    while (this.at() === ' ' || this.at() === '\t') this.pos++;
    const ch = this.at();
    if (ch === undefined || META.has(ch))
      throw new LexError('here-document without a delimiter', start);
    const word = this.readWord();
    this.pendingHeredocs.push({ delimiter: word.value, stripTabs, start });
  }

  private readHeredocBodies(): void {
    for (let doc = this.pendingHeredocs.shift(); doc; doc = this.pendingHeredocs.shift()) {
      const lines: string[] = [];
      let closed = false;
      while (!closed && this.pos < this.src.length) {
        const line = this.nextLine(doc.stripTabs);
        if (line === doc.delimiter) closed = true;
        else lines.push(line);
      }
      if (!closed)
        throw new LexError(`here-document delimited by ${doc.delimiter} is not closed`, doc.start);
      this.tokens.push({
        kind: 'heredoc',
        delimiter: doc.delimiter,
        body: lines.join('\n'),
        start: doc.start,
      });
    }
  }

  private nextLine(stripTabs: boolean): string {
    const end = this.src.indexOf('\n', this.pos);
    const stop = end === -1 ? this.src.length : end;
    const line = this.src.slice(this.pos, stop);
    this.pos = end === -1 ? this.src.length : end + 1;
    return stripTabs ? line.replace(/^\t+/, '') : line;
  }

  private readWord(): WordToken {
    const start = this.pos;
    const state: WordState = {
      value: '',
      quoted: false,
      glob: false,
      brace: false,
      substitutions: [],
      assignment: new AssignmentTracker(),
    };
    const tilde = this.at() === '~';
    while (this.pos < this.src.length && this.readWordPart(state)) {
      // each part advances the cursor
    }
    const raw = this.src.slice(start, this.pos);
    const fdWord = this.bindFileDescriptor(raw, start);
    if (fdWord) return fdWord;
    const word: WordToken = {
      kind: 'word',
      value: state.value,
      raw,
      start,
      quoted: state.quoted,
      substitutions: state.substitutions,
      glob: state.glob,
      // A lone `{` or `}` is a reserved word, not a brace expansion.
      brace: state.brace && raw !== '{' && raw !== '}',
      tilde,
      assignment: state.assignment.isAssignment,
    };
    this.tokens.push(word);
    return word;
  }

  /** Reads one part of a word; returns false at the end of the word. */
  private readWordPart(state: WordState): boolean {
    const ch = this.at() as string;
    if (this.isProcessSubstitution()) {
      this.readProcessSubstitution(state);
      return true;
    }
    if (META.has(ch)) return false;
    if (ch === '\\' || ch === "'" || ch === '"') {
      this.readQuotedPart(state, ch);
      return true;
    }
    if (ch === '$' || ch === '`') {
      this.readExpansionPart(state, ch);
      return true;
    }
    state.assignment.plain(ch);
    if (GLOB_CHARS.has(ch)) state.glob = true;
    if (BRACE_CHARS.has(ch)) state.brace = true;
    state.value += ch;
    this.pos++;
    return true;
  }

  private readProcessSubstitution(state: WordState): void {
    state.assignment.breakName();
    const open = this.pos;
    this.pos += 2;
    state.substitutions.push({ kind: 'process', body: this.readBalanced(')', open) });
    state.value += this.src.slice(open, this.pos);
  }

  private readQuotedPart(state: WordState, ch: string): void {
    if (ch === '\\') {
      const next = this.at(1);
      if (next === undefined) throw new LexError('trailing backslash', this.pos);
      this.pos += 2;
      // A backslash-newline is a line continuation, removed before parsing.
      if (next === '\n') return;
      state.value += next;
    } else if (ch === "'") {
      const close = this.src.indexOf("'", this.pos + 1);
      if (close === -1) throw new LexError('unterminated single quote', this.pos);
      state.value += this.src.slice(this.pos + 1, close);
      this.pos = close + 1;
    } else {
      state.value += this.readDoubleQuoted(state.substitutions);
    }
    state.assignment.breakName();
    state.quoted = true;
  }

  private readExpansionPart(state: WordState, ch: string): void {
    state.assignment.breakName();
    const open = this.pos;
    if (ch === '`') {
      state.substitutions.push({ kind: 'backtick', body: this.readBacktick() });
    } else if (this.at(1) === "'") {
      this.pos += 2;
      state.substitutions.push({ kind: 'ansi-c', body: this.readAnsiC(open) });
      state.quoted = true;
    } else if (this.at(1) === '"') {
      this.pos++;
      const inner = this.readDoubleQuoted(state.substitutions);
      state.substitutions.push({ kind: 'locale', body: inner });
      state.quoted = true;
    } else {
      state.value += this.readDollar(state.substitutions);
      return;
    }
    state.value += this.src.slice(open, this.pos);
  }

  /** An all-digit unquoted word directly followed by `<` or `>` is a file descriptor. */
  private bindFileDescriptor(raw: string, start: number): WordToken | null {
    if (!/^[0-9]+$/.test(raw)) return null;
    const ch = this.at();
    if ((ch !== '<' && ch !== '>') || this.isProcessSubstitution()) return null;
    const redirect = this.tryOperator();
    if (redirect?.kind !== 'redirect') return null;
    redirect.fd = raw;
    redirect.start = start;
    redirect.raw = raw + redirect.raw;
    return {
      kind: 'word',
      value: raw,
      raw,
      start,
      quoted: false,
      substitutions: [],
      glob: false,
      brace: false,
      tilde: false,
      assignment: false,
    };
  }

  /** Reads `"..."` starting at the opening quote; records `$` and backtick expansions. */
  private readDoubleQuoted(substitutions: Substitution[]): string {
    const open = this.pos;
    this.pos++;
    let out = '';
    while (this.pos < this.src.length) {
      const ch = this.at() as string;
      if (ch === '"') {
        this.pos++;
        return out;
      }
      out += this.readDoubleQuotedChar(ch, substitutions);
    }
    throw new LexError('unterminated double quote', open);
  }

  private readDoubleQuotedChar(ch: string, substitutions: Substitution[]): string {
    if (ch === '\\') {
      const next = this.at(1);
      if (next === undefined) throw new LexError('unterminated double quote', this.pos);
      if (next === '\n') {
        this.pos += 2;
        return '';
      }
      if (DQ_ESCAPABLE.has(next)) {
        this.pos += 2;
        return next;
      }
    }

    if (ch === '$') return this.readDollar(substitutions);
    if (ch === '`') {
      const start = this.pos;
      substitutions.push({ kind: 'backtick', body: this.readBacktick() });
      return this.src.slice(start, this.pos);
    }
    this.pos++;
    return ch;
  }

  /** Reads one `$` expansion at the cursor and returns its source text. */
  private readDollar(substitutions: Substitution[]): string {
    const open = this.pos;
    const next = this.at(1);
    if (this.src.startsWith('$((', open)) {
      substitutions.push({ kind: 'arithmetic', body: this.readArithmetic(open) });
    } else if (next === '(' || next === '{') {
      this.pos += 2;
      const kind = next === '(' ? 'command' : 'parameter';
      substitutions.push({ kind, body: this.readBalanced(next === '(' ? ')' : '}', open) });
    } else if (isParameterStart(next)) {
      this.pos++;
      substitutions.push({ kind: 'parameter', body: this.readParameterName() });
    } else {
      // A `$` followed by nothing expandable is a literal dollar sign.
      this.pos++;
      return '$';
    }
    return this.src.slice(open, this.pos);
  }

  /** Reads `$((...))` starting at the dollar sign; returns the expression. */
  private readArithmetic(open: number): string {
    this.pos += 3;
    const body = this.readBalanced(')', open);
    // readBalanced consumed the first `)`; arithmetic closes with `))`.
    if (this.at() !== ')') throw new LexError('unterminated arithmetic expansion', open);
    this.pos++;
    return body;
  }

  private readParameterName(): string {
    const first = this.at() as string;
    this.pos++;
    if (!NAME_START.test(first)) return first;
    let name = first;
    while (this.pos < this.src.length && NAME_CHAR.test(this.at() as string)) {
      name += this.at();
      this.pos++;
    }
    return name;
  }

  /**
   * Reads up to the matching close delimiter, honouring nested pairs, quotes and
   * escapes. The cursor starts just after the opening delimiter and ends just
   * after the close; the body between them is returned.
   */
  private readBalanced(close: ')' | '}', open: number): string {
    const openCh = close === ')' ? '(' : '{';
    const bodyStart = this.pos;
    let depth = 1;
    while (this.pos < this.src.length) {
      if (this.skipQuotedSpan(open)) continue;
      const ch = this.at();
      depth += Number(ch === openCh) - Number(ch === close);
      this.pos++;
      if (depth === 0) return this.src.slice(bodyStart, this.pos - 1);
    }
    const what = close === ')' ? 'unterminated substitution' : 'unterminated parameter expansion';
    throw new LexError(what, open);
  }

  /** Skips an escape, a quoted string or a backtick span at the cursor; returns true when it did. */
  private skipQuotedSpan(open: number): boolean {
    const ch = this.at();
    if (ch === '\\') {
      this.pos += 2;
      return true;
    }
    if (ch === "'") {
      const end = this.src.indexOf("'", this.pos + 1);
      if (end === -1) throw new LexError('unterminated substitution', open);
      this.pos = end + 1;
      return true;
    }
    if (ch === '"') {
      this.readDoubleQuoted([]);
      return true;
    }
    if (ch === '`') {
      this.readBacktick();
      return true;
    }
    return false;
  }

  /** Reads a backtick substitution starting at the opening backtick; returns its unescaped body. */
  private readBacktick(): string {
    const open = this.pos;
    this.pos++;
    let body = '';
    while (this.pos < this.src.length && this.at() !== '`') {
      const ch = this.at() as string;
      const next = this.at(1);
      if (ch === '\\' && next !== undefined) {
        body += BT_ESCAPABLE.has(next) ? next : ch + next;
        this.pos += 2;
      } else {
        body += ch;
        this.pos++;
      }
    }
    if (this.at() !== '`') throw new LexError('unterminated backtick substitution', open);
    this.pos++;
    return body;
  }

  /** Reads a `$'...'` body; the cursor starts after the opening quote. */
  private readAnsiC(open: number): string {
    const bodyStart = this.pos;
    while (this.pos < this.src.length && this.at() !== "'") {
      this.pos += this.at() === '\\' ? 2 : 1;
    }
    if (this.at() !== "'") throw new LexError('unterminated ANSI-C string', open);
    this.pos++;
    return this.src.slice(bodyStart, this.pos - 1);
  }
}

/** Splits a shell command into tokens, or reports why it cannot be read with certainty. */
export function tokenize(command: string): TokenizeResult {
  try {
    return { ok: true, tokens: new Lexer(command).run() };
  } catch (err) {
    if (err instanceof LexError) return { ok: false, error: err.message, at: err.at };
    throw err;
  }
}
