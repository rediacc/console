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
