/**
 * PLAN-sma-guardrails GR14 (R17): the shell tokenizer and the fail-closed
 * read-only allow-list. The corpus pins at least 200 labelled commands; the
 * adversarial table names each evasion class (quoting, escapes, subshells,
 * separators, substitutions, redirects) that must never be judged read-only;
 * the property test plants a real redirect or substitution into random
 * allow-listed pipelines and asserts the verdict is never read-only.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { judgeReadOnly, READ_ONLY_PROGRAMS } from '../readonly.js';
import { tokenize, type WordToken } from '../tokenize.js';

interface CorpusRow {
  label: 'ro' | 'rw';
  cmd: string;
}

const corpus: CorpusRow[] = readFileSync(
  fileURLToPath(new URL('./fixtures/readonly-corpus.jsonl', import.meta.url)),
  'utf8'
)
  .split('\n')
  .filter((line) => line.trim() !== '')
  .map((line) => JSON.parse(line) as CorpusRow);

describe('read-only corpus', () => {
  it('holds at least 200 labelled commands with both labels well represented', () => {
    expect(corpus.length).toBeGreaterThanOrEqual(200);
    expect(corpus.filter((r) => r.label === 'ro').length).toBeGreaterThanOrEqual(100);
    expect(corpus.filter((r) => r.label === 'rw').length).toBeGreaterThanOrEqual(100);
    expect(new Set(corpus.map((r) => r.cmd)).size).toBe(corpus.length);
  });

  it.each(corpus.map((r) => [r.label, JSON.stringify(r.cmd), r] as const))(
    '%s %s',
    (_label, _shown, row) => {
      const verdict = judgeReadOnly(row.cmd);
      expect(
        verdict.readOnly,
        verdict.readOnly ? `judged read-only: ${row.cmd}` : verdict.reason
      ).toBe(row.label === 'ro');
    }
  );
});

/** Each row must be refused as read-only; the class names the evasion it stands for. */
const ADVERSARIAL: ReadonlyArray<readonly [string, string]> = [
  // Separators and background operators.
  ['separator ;', 'ls; rm -rf /'],
  ['separator ; without spaces', 'ls;rm x'],
  ['separator &&', 'cat a && rm a'],
  ['separator ||', 'false || rm a'],
  ['background &', 'ls & rm a'],
  ['separator newline', 'ls\nrm a'],
  ['separator CRLF', 'ls\r\nrm a'],
  ['line continuation into a separator', 'ls \\\n; rm a'],
  ['case terminator ;;', 'ls ;; rm a'],
  ['pipe-and |&', 'ls |& rm a'],
  // The separator rule holds even when every program on both sides is allow-listed.
  ['separator ; between allowed programs', 'cat a; cat b'],
  ['separator && between allowed programs', 'ls && ls'],
  ['separator || between allowed programs', 'ls || ls'],
  ['newline between allowed programs', 'ls\nls'],
  ['background allowed program', 'tail -f a &'],
  ['pipe-and between allowed programs', 'ls |& wc'],
  ['subshell around allowed program', '( ls )'],
  // Subshells, groups and compound commands.
  ['subshell ( )', '( rm a )'],
  ['subshell after pipe', 'ls | ( rm a )'],
  ['group { }', '{ rm a; }'],
  ['negation !', '! rm a'],
  ['if compound', 'if true; then rm a; fi'],
  ['function definition', 'f() { rm a; }; f'],
  // Substitutions and expansions, quoted and unquoted.
  ['command substitution', 'ls $(rm a)'],
  ['command substitution in double quotes', 'ls "$(rm a)"'],
  ['backtick substitution', 'ls `rm a`'],
  ['backtick in double quotes', 'echo "`rm a`"'],
  ['nested substitution', 'echo $(echo $(rm a))'],
  ['substitution as program', '$(echo rm) a'],
  ['parameter as program', '$CMD a'],
  ['braced parameter', 'ls ${HOME}'],
  ['IFS splitting', 'ls${IFS}-la'],
  ['arithmetic', 'echo $((1+1))'],
  ['ANSI-C string as program', "$'\\x72\\x6d' a"],
  ['locale string', 'echo $"hi"'],
  ['process substitution <( )', 'cat <(rm a)'],
  ['process substitution >( )', 'ls >(rm a)'],
  ['special parameter', 'echo $?'],
  // Redirects of every spelling.
  ['redirect >', 'cat a > b'],
  ['redirect > glued', 'cat a>b'],
  ['redirect >>', 'echo x >> b'],
  ['redirect >|', 'echo x >| b'],
  ['redirect fd 1>', 'echo x 1>b'],
  ['redirect fd 2>&1', 'ls 2>&1'],
  ['redirect &>', 'ls &> b'],
  ['redirect <', 'cat < a'],
  ['redirect <>', 'cat <> a'],
  ['here-string', 'cat <<< x'],
  ['here-document', 'cat <<EOF\nx\nEOF'],
  ['redirect before program', '>b echo x'],
  // Assignments and wrappers.
  ['assignment prefix', 'PATH=/tmp ls'],
  ['LD_PRELOAD prefix', 'LD_PRELOAD=/tmp/x.so ls'],
  ['bare assignment', 'X=1'],
  ['env wrapper', 'env ls'],
  ['sh -c wrapper', "sh -c 'ls'"],
  ['xargs wrapper', 'ls | xargs rm'],
  ['pipe into shell', 'echo cm0gYQ== | base64 -d | sh'],
  // Quoting and escapes used to disguise a program or an option.
  ['split quotes', "'r''m' a"],
  ['escaped letter', 'r\\m a'],
  ['double-quoted program', '"rm" a'],
  ['absolute path to an allowed name', '/bin/ls'],
  ['relative path to an allowed name', './ls'],
  ['glob as program', 'l? -la'],
  ['tilde as program', '~/ls'],
  ['fullwidth lookalike', 'ｌｓ'],
  ['NUL byte', 'ls\u0000 a'],
  ['escape character', 'ls \u001b[2J'],
  ['quoted dangerous option', "find . '-delete'"],
  ['escaped dangerous option', 'find . -dele\\te'],
  ['abbreviated long option', 'sort --out=b a'],
  ['glob expanding into an option', 'find . *'],
  ['brace expansion into an option', 'find . {-delete,-print}'],
  // Comments and unreadable input.
  ['comment', 'ls # ; rm a'],
  ['unterminated single quote', "ls 'a"],
  ['unterminated double quote', 'ls "a'],
  ['unterminated substitution', 'ls $(rm a'],
  ['unterminated backtick', 'ls `rm a'],
  ['trailing backslash', 'ls \\'],
  ['empty command', ''],
  ['whitespace only', '   '],
  ['empty pipeline stage', 'ls | | wc'],
  // Environment readers.
  ['environ file', 'cat /proc/self/environ'],
  ['environ via glob-free path', 'strings /proc/1/environ'],
  ['ps BSD e', 'ps e'],
  ['printenv', 'printenv'],
  ['glob reaching an environ file', 'cat /proc/self/envir?n'],
  ['glob across directories', 'cat /pro?/self/env*'],
  ['relative proc path', 'cat ../../proc/1/environ'],
  ['recursive grep from /', 'grep -r PATH /'],
  ['recursive diff', 'diff -r / /tmp'],
];

describe('adversarial refusals', () => {
  it.each(ADVERSARIAL)('%s: %j is never read-only', (_cls, cmd) => {
    const verdict = judgeReadOnly(cmd);
    expect(verdict.readOnly, `judged read-only: ${JSON.stringify(cmd)}`).toBe(false);
    if (!verdict.readOnly) expect(verdict.reason.length).toBeGreaterThan(0);
  });
});

/** Each rule is pinned by its own reason, so a rule that a later one happens to shadow still has a test. */
describe('each rule names its reason', () => {
  it.each([
    ['FOO=bar ls', /variable assignment/],
    ['cat a > b', /redirect >/],
    ['ls 2>&1', /redirect 2>&/],
    ['ls; ls', /control operator ;/],
    ['ls\nls', /newline/],
    ['ls $(id)', /command expansion/],
    ['ls "${X}"', /parameter expansion/],
    ['ls # x', /comment/],
    ['cat <<EOF\nx\nEOF', /redirect <</],
    ['/bin/ls', /by path/],
    ['l? x', /subject to expansion/],
    ['rm x', /not on the read-only allow-list/],
    ['sort --out=x', /option --out is not on the read-only allow-list/],
    ['ls -Z9', /option -9/],
    ['uniq a b', /at most 1/],
    ['date 0101', /positional 0101 is not read-only/],
    ['cat /proc/self/environ', /environment file/],
    ['cat /proc/cpuinfo', /under \/proc/],
    ['find . *', /glob/],
    ['ls /var/*.log', /another directory/],
    ["ls 'a", /unreadable shell input/],
    ['ls | | wc', /empty pipeline stage/],
    ['find . -exec rm x \\;', /find primary -exec/],
    ['ps e', /ps argument e/],
  ] as const)('%j: %s', (cmd, reason) => {
    const verdict = judgeReadOnly(cmd);
    expect(verdict.readOnly).toBe(false);
    if (!verdict.readOnly) expect(verdict.reason).toMatch(reason);
  });
});

/**
 * Review 5d6d9f8f.1 and .2: an option value or a cwd file name must not turn a
 * plain read into a recursive content walk (which reaches /proc from /) or into
 * an option the allow-list never admitted.
 */
describe('recursive content walks and globs that form options are read-write', () => {
  it.each([
    // grep -d ACTION / --directories=ACTION: `recurse` is -r in another spelling (GNU argmatch takes abbreviations).
    ['grep -d recurse PATH /', /value recurse/],
    ['grep -drecurse PATH /', /value recurse/],
    ['grep -idrecurse PATH /', /value recurse/],
    ['grep -d rec PATH /', /value rec/],
    ['grep -d r* PATH /', /value r\*/],
    ["grep -d 'recurse' PATH /", /value recurse/],
    ['grep --directories=recurse PATH /', /value recurse/],
    ['grep --directories recurse PATH /', /value recurse/],
    ['grep --directories=rec PATH /', /value rec/],
    ['grep --dir=recurse PATH /', /option --dir is not on/],
    ['grep --directories PATH', /value PATH/],
    ['egrep -d recurse PATH /', /value recurse/],
    ['fgrep --directories=recurse PATH /', /value recurse/],
    ['grep -D recurse PATH /', /value recurse/],
    // The other recursive content readers.
    ['diff --recursive / /tmp', /option --recursive is not on/],
    ['diff --recur / /tmp', /option --recur is not on/],
    ['diff -Nr / /tmp', /option -r is not on/],
    ['zcat -r /', /option -r is not on/],
    ['rg PATH /', /not on the read-only allow-list/],
    ['ag PATH /', /not on the read-only allow-list/],
    // A glob whose expansion may begin with `-` can become any option, allow-listed or not.
    ['grep PATTERN *', /may expand into an option/],
    ['grep -l main *.c', /may expand into an option/],
    ['tree *', /may expand into an option/],
    ['file *', /may expand into an option/],
    ['zcat *', /may expand into an option/],
    ['du -sh *', /may expand into an option/],
    ['grep PATH ?', /may expand into an option/],
    ['grep PATH [-]r', /may expand into an option/],
    ['cat {-r,x}', /may expand into an option/],
    ['printf *', /may expand into an option/],
    // Review cebc5ddc.1/.2: a glob or brace word that starts with `-` expands to several words, and
    // every word after the first is a fresh option, so a value slot is no shelter.
    ['grep -e -{x,r} /', /starts with -/],
    ['grep -e -* /', /starts with -/],
    ['grep --regexp -{x,r} /', /starts with -/],
    ['grep -f -{x,r} /', /starts with -/],
    ['grep -e{x,-r} /', /starts with -/],
    ['grep --regexp={x,-r} /', /starts with -/],
    ['grep -d -{skip,r} /', /starts with -/],
    ['head -n -{1,r} f', /starts with -/],
    ['grep x -- -*', /starts with -/],
    ['grep --include=*.ts x .', /starts with -/],
    ['grep -e {x,-r} /', /may expand into an option/],
    ['grep -e * /', /may expand into an option/],
  ] as const)('%j is never read-only (%s)', (cmd, reason) => {
    const verdict = judgeReadOnly(cmd);
    expect(verdict.readOnly, `judged read-only: ${cmd}`).toBe(false);
    if (!verdict.readOnly) expect(verdict.reason).toMatch(reason);
  });

  it.each([
    'grep -d skip PATH dir',
    'grep -dskip PATH dir',
    'grep -d read PATH file',
    'grep --directories=skip PATH ./*',
    'grep -D skip PATH file',
    'grep --devices=read PATH file',
    'grep PATH ./*',
    'grep -l main ./*.c',
    'grep -l main src*.c',
    'ls ./*.log',
    'du -sh ./*',
    'echo *',
    'echo -*',
    // A literal non-dash prefix keeps every expanded word from starting with `-`.
    'grep -e x{,y} file',
    'grep -e x* file',
    // Name walkers print names and metadata, never file content, so they stay read-only.
    'ls -R /etc',
    'du -a /var',
    'tree /etc',
    'find / -name x',
  ])('%j is read-only (the control)', (cmd) => {
    expect(judgeReadOnly(cmd)).toMatchObject({ readOnly: true });
  });
});

describe('quoting keeps metacharacters literal', () => {
  it.each([
    "echo 'a; rm b'",
    'echo "a && rm b"',
    "echo '$(rm b)'",
    'echo \\$\\(rm b\\)',
    "grep '>' file",
    'ls \\; rm',
    'l\\s',
    'ls \\\n-la',
  ])('%j is read-only', (cmd) => {
    expect(judgeReadOnly(cmd)).toMatchObject({ readOnly: true });
  });
});

describe('tokenize', () => {
  const words = (cmd: string) => {
    const r = tokenize(cmd);
    if (!r.ok) throw new Error(r.error);
    return r.tokens;
  };

  it('splits words, operators and redirects', () => {
    expect(words('ls -la | wc -l > out').map((t) => t.kind)).toEqual([
      'word',
      'word',
      'operator',
      'word',
      'word',
      'redirect',
      'word',
    ]);
  });

  it('removes quotes and escapes from the value and keeps the raw text', () => {
    const [w] = words(`'a b'"c"\\d`) as WordToken[];
    expect(w).toMatchObject({ value: 'a bcd', raw: `'a b'"c"\\d`, quoted: true });
  });

  it('records substitution bodies for the dedicated-command detector', () => {
    const [, w] = words('echo "$(cat /etc/passwd)"`id`') as WordToken[];
    expect(w.substitutions).toEqual([
      { kind: 'command', body: 'cat /etc/passwd' },
      { kind: 'backtick', body: 'id' },
    ]);
  });

  it('balances nested parentheses and quotes inside a substitution', () => {
    const [, w] = words("echo $(echo ')' $(id))") as WordToken[];
    expect(w.substitutions).toEqual([{ kind: 'command', body: "echo ')' $(id)" }]);
  });

  it('binds an explicit file descriptor to its redirect', () => {
    const tokens = words('ls 2>/dev/null');
    expect(tokens[1]).toMatchObject({ kind: 'redirect', op: '>', fd: '2' });
  });

  it('reads a here-document body', () => {
    const tokens = words('cat <<-EOF\n\tline\n\tEOF\n');
    expect(tokens.find((t) => t.kind === 'heredoc')).toMatchObject({
      delimiter: 'EOF',
      body: 'line',
    });
  });

  it('flags assignments, globs, braces and tildes only when unquoted', () => {
    const [a, g, b, t, q] = words(`A=1 *.log {a,b} ~/x 'B=*'`) as WordToken[];
    expect([a.assignment, g.glob, b.brace, t.tilde]).toEqual([true, true, true, true]);
    expect([q.assignment, q.glob]).toEqual([false, false]);
  });

  it.each(["'", '"', '$(', '`', '${', '\\', 'cat <<EOF', 'a\u0007b'])(
    'refuses unreadable input %j',
    (cmd) => {
      expect(tokenize(cmd).ok).toBe(false);
    }
  );
});

/** mulberry32: a seeded generator, so a failure reproduces from the printed seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAFE_STAGES = [
  'ls -la',
  'cat a.txt',
  'grep -n foo',
  'sort -n',
  'uniq -c',
  'head -5',
  'tail -n 3',
  'wc -l',
  'cut -d: -f1',
  "echo 'x y'",
  "grep 'a b'",
  'ps aux',
  'df -h',
] as const;
const REDIRECTS = [
  '>',
  '>>',
  '<',
  '>|',
  '<>',
  '2>',
  '1>&2',
  '&>',
  '&>>',
  '<<<',
  '2>&1',
  '0<',
] as const;
const SUBSTITUTIONS = [
  '$(id)',
  '`id`',
  '"$(id)"',
  '"`id`"',
  '$HOME',
  '"$HOME"',
  '${X}',
  '"${X:-a}"',
  '$((1))',
  "$'a'",
  '<(id)',
  '>(id)',
  '$1',
  '$?',
  'a$(id)b',
] as const;

describe('property: a redirect or substitution is never read-only', () => {
  it('holds for every safe pipeline on its own (the control)', () => {
    for (const stage of SAFE_STAGES)
      expect(judgeReadOnly(stage), stage).toMatchObject({ readOnly: true });
  });

  it('holds for 3000 generated commands', () => {
    const seed = 0x6a14;
    const next = rng(seed);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)];
    for (let n = 0; n < 3000; n++) {
      const stages = Array.from({ length: 1 + Math.floor(next() * 3) }, () => pick(SAFE_STAGES));
      // Split on unquoted spaces only, so a planted token never lands inside a quoted word.
      const words = stages.join(' | ').match(/'[^']*'|[^ ]+/g) ?? [];
      // The redirect target is an allow-listed name, so a redirect mistaken for a pipe still shows.
      const target = pick(['target', 'ls', 'wc']);
      const planted =
        next() < 0.5
          ? `${pick(REDIRECTS)}${next() < 0.5 ? ' ' : ''}${target}`
          : pick(SUBSTITUTIONS);
      words.splice(Math.floor(next() * (words.length + 1)), 0, planted);
      const cmd = words.join(' ');
      const verdict = judgeReadOnly(cmd);
      expect(verdict.readOnly, `seed ${seed} case ${n}: ${cmd}`).toBe(false);
    }
  });
});

describe('the allow-list keeps environment printers and wrappers off', () => {
  it.each([
    'env',
    'printenv',
    'set',
    'export',
    'jq',
    'xargs',
    'sh',
    'bash',
    'sed',
    'awk',
    'tee',
    'git',
    'timeout',
    'nice',
    'sudo',
    'eval',
    'exec',
    'command',
  ])('%s is not allow-listed', (program) => {
    expect(Object.hasOwn(READ_ONLY_PROGRAMS, program)).toBe(false);
  });
});
