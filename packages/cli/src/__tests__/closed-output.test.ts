/**
 * What rdc does when the reader of its output goes away, with real processes and real pipes of a shell. Every run has its
 * own limit, after which its whole process group is ended, so a fault shows as a red test and never as a process that
 * goes on computing. A run also ends by itself when the test process is gone, since nobody is left then to end it.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TicketStore } from '../services/jobs/ticket-store.js';
import { nearestNodeModules } from './node-bin.js';

const PROGRAM = path.resolve(import.meta.dirname, 'fixtures', 'closed-output-program.ts');
const TSX = path.join(nearestNodeModules('tsx'), 'dist', 'loader.mjs');
const LIMIT_MS = 90_000;
const TEST_MS = 120_000;

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000007e3',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: { m1: { ip: '192.0.2.10', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111', credential: 'set' },
        },
      },
    },
  },
  state: { repos: { shop: { latest: { networkId: 2816 } } } },
  encryption: { mode: 'plaintext' },
};

let home: string;
let done: string;
let status: string;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'rdc-closed-output-'));
  done = path.join(home, 'done');
  status = path.join(home, 'status');
  mkdirSync(path.join(home, 'config', 'rediacc'), { recursive: true });
  writeFileSync(path.join(home, 'config', 'rediacc', 'rediacc.json'), JSON.stringify(CONFIG));
});

afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

function env(): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined || name.startsWith('REDIACC_') || name === 'RDC_DEV') continue;
    kept[name] = value;
  }
  return {
    ...kept,
    XDG_CONFIG_HOME: path.join(home, 'config'),
    XDG_STATE_HOME: path.join(home, 'state'),
    XDG_CACHE_HOME: path.join(home, 'cache'),
    REDIACC_TELEMETRY_DISABLED: '1',
    CLOSED_OUTPUT_DONE: done,
    RDC: `"${process.execPath}" --import "file://${TSX}" "${PROGRAM}"`,
  };
}

interface Run {
  /** The exit code of the shell line, or `limit` when it did not end in time. */
  code: number | 'limit' | null;
  stdout: string;
  stderr: string;
}

/** Ends the process group of a line once `owner` is gone. It holds no stream of the line, and goes with it. */
const guard = (owner: number) =>
  `(while kill -0 ${owner}; do sleep 1; done; kill -KILL 0) </dev/null >/dev/null 2>&1 & guard=$!; trap 'kill "$guard"' EXIT`;

/** Run a line of bash with `pipefail`; `$RDC` stands for rdc. `typed` is typed into its terminal once `when` exists. */
function bash(
  line: string,
  typed?: { when: string; text: string },
  owner = process.pid
): Promise<Run> {
  const script = `${guard(owner)}; set -o pipefail; rdc() { eval "$RDC" '"$@"'; }; ${line}`;
  const [command, args] = typed
    ? ['script', ['-qefc', `bash -c '${script.replaceAll("'", `'\\''`)}'`, '/dev/null']]
    : ['bash', ['-c', script]];
  return new Promise((resolve, reject) => {
    const child = spawn(command, args as string[], { env: env(), detached: true });
    let stdout = '';
    let stderr = '';
    let limited = false;
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const watch = setInterval(() => {
      if (!typed || !existsSync(typed.when)) return;
      clearInterval(watch);
      child.stdin.write(typed.text);
    }, 50);
    const limit = setTimeout(() => {
      limited = true;
      if (child.pid) process.kill(-child.pid, 'SIGKILL');
    }, LIMIT_MS);
    child.on('error', reject);
    child.on('close', (code) => {
      clearInterval(watch);
      clearTimeout(limit);
      resolve({ code: limited ? 'limit' : code, stdout, stderr });
    });
  });
}

const UNREAD = 'The output is not read any more.';
const incomplete = (stream: string) =>
  `The output on ${stream} is incomplete, since it could not be written (ENOSPC`;
const times = (text: string, part: string) => text.split(part).length - 1;
const INITIALIZE = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '0' },
  },
});

const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').trim() : undefined);
const record = () => read(path.join(home, 'state', 'rediacc', 'feedback', 'recent.jsonl')) ?? '';

// BLOCKER: process groups of bash, which a Windows runner does not have.
describe.skipIf(process.platform !== 'linux')('a run whose test process is gone', () => {
  it.each([
    ['a pipe', false],
    ['a terminal', true],
  ])(
    'ends with every process of its line, in %s',
    async (_name, inTerminal) => {
      const started = path.join(home, 'started');
      const owner = spawn('sh', ['-c', `while [ ! -e "${started}" ]; do sleep 0.1; done`]);
      const line = `rdc repo logs shop --follow | while read -r _; do touch "${started}"; done`;
      const never = { when: path.join(home, 'never'), text: '' };
      const run = await bash(line, inTerminal ? never : undefined, owner.pid);
      // The streams close only when the last process that holds them has ended.
      expect(existsSync(started)).toBe(true);
      expect(run.code).not.toBe('limit');
      expect(run.code).not.toBe(0);
    },
    TEST_MS
  );
});

// BLOCKER: bash pipelines, `script` and XDG directories, none of which a Windows runner has.
describe.skipIf(process.platform !== 'linux')('a reader that goes away', () => {
  it.each([
    ['a list', 'repo list'],
    ['a follower', 'repo logs shop --follow'],
  ])(
    '%s ends at once, as a success, and leaves no trace of a fault',
    async (_name, command) => {
      const run = await bash(`rdc ${command} | head -1`);
      expect(run).toEqual({ code: 0, stdout: 'line 0\n', stderr: '' });
      expect(record()).not.toContain('UNCAUGHT_EXCEPTION');
    },
    TEST_MS
  );

  it(
    'the real `config audit tail` ends when its reader has gone',
    async () => {
      const log = path.join(home, 'config', 'rediacc', 'audit.log.jsonl');
      writeFileSync(log, '{"ts":"2026-01-01T00:00:00Z","actor":{"kind":"human"}}\n');
      const run = await bash(
        `(while [ ! -e "$CLOSED_OUTPUT_DONE" ]; do echo '{}' >> "${log}"; sleep 0.3; done) & rdc config audit tail | head -1; code=$?; touch "$CLOSED_OUTPUT_DONE"; exit $code`
      );
      expect(run.code).toBe(0);
      expect(run.stdout.split('\n')).toHaveLength(2);
    },
    TEST_MS
  );

  it(
    'a command that changes something runs to its end and keeps its own exit code',
    async () => {
      const run = await bash('rdc machine setup m1 2>&1 | head -1');
      expect(run).toMatchObject({ code: 7, stdout: 'line 0\n' });
      expect(read(done)).toBe('changed');
      expect(record()).not.toContain('UNCAUGHT_EXCEPTION');
    },
    TEST_MS
  );

  it.each([
    ['', 1],
    ['--quiet ', 0],
  ])(
    'a command that goes on unread %ssays so %i time(s) where it is still read',
    async (flag, said) => {
      const run = await bash(`rdc ${flag}machine setup m1 | head -1`);
      expect(run).toMatchObject({ code: 7, stdout: 'line 0\n' });
      expect(times(run.stderr, UNREAD)).toBe(said);
      expect(run.stderr).toContain('note 19');
      expect(read(done)).toBe('changed');
    },
    TEST_MS
  );

  it(
    'work that had to be finished and failed is no success, though nobody reads the answer',
    async () => {
      const run = await bash('rdc backup status -m m1 | head -1');
      expect(run.code).not.toBe(0);
      expect(run.code).not.toBe('limit');
      expect(run.stderr).toContain('the step has failed');
      expect(read(done)).toBe('finished');
    },
    TEST_MS
  );

  it(
    'a command that could bear the failure of such work ends all the same, with its code',
    async () => {
      const run = await bash('rdc config list | head -1');
      expect(run.code).toBe(14);
      expect(times(run.stderr, 'the step has failed')).toBe(1);
      expect(read(done)).toBe('finished');
    },
    TEST_MS
  );

  it.each([
    ['says its failure once and ends with its code', 'machine infra push m1', 14, 1, 'finished'],
    ['says it once in JSON', 'machine infra push m1 --output json', 14, 1, 'finished'],
    ['says it once in a table', 'machine infra push m1 --output table', 14, 1, 'finished'],
    ['goes on when it copes with it', 'machine infra set m1', 0, 0, 'went on'],
  ])(
    'a changing command whose work fails unread %s',
    async (_name, command, code, said, work) => {
      const run = await bash(`rdc ${command} | head -1`);
      expect(run).toMatchObject({ code, stdout: 'line 0\n' });
      expect(times(run.stderr, 'the step has failed')).toBe(said);
      expect(times(run.stderr, UNREAD)).toBe(1);
      expect(read(done)).toBe(work);
    },
    TEST_MS
  );

  it(
    'a failure the work around it coped with is none',
    async () => {
      const run = await bash('rdc config current | head -1');
      expect(run).toEqual({ code: 0, stdout: 'line 0\n', stderr: '' });
      expect(read(done)).toBe('coped');
    },
    TEST_MS
  );

  it(
    'an MCP server says nothing about it',
    async () => {
      const run = await bash(`{ echo '${INITIALIZE}'; sleep 5; } | rdc mcp serve | true`);
      expect(run.code).toBe(0);
      expect(run.stderr).not.toContain(UNREAD);
    },
    TEST_MS
  );

  it(
    'a child process that prints as it works is not ended half way',
    async () => {
      const run = await bash('rdc machine repair m1 | head -1');
      expect(run).toMatchObject({ code: 0, stdout: 'step 1\n' });
      expect(read(done)).toBe('changed');
    },
    TEST_MS
  );

  it.each([
    ['a step it must not leave half done', 'repo status shop'],
    ['its work on the config', 'repo health shop'],
    ['its work with the sign-in token', 'machine health m1'],
    ['the ticket of its job', 'repo diff shop'],
  ])(
    'a reading command finishes %s, then ends',
    async (_name, command) => {
      const run = await bash(`rdc ${command} | head -1`);
      expect(run.code).toBe(0);
      expect(read(done)).toBe('finished');
      const tickets = new TicketStore('rediacc', path.join(home, 'config', 'rediacc'));
      expect(tickets.tickets()).toHaveLength(command.startsWith('repo diff') ? 1 : 0);
      expect(tickets.pending()).toEqual([]);
    },
    TEST_MS
  );

  it(
    'a closed stderr alone takes nothing from the answer',
    async () => {
      const run = await bash('{ rdc machine list 2>&1 >&3 | head -1 >/dev/null; } 3>&1');
      expect(run).toEqual({ code: 0, stdout: 'the whole answer\n', stderr: '' });
    },
    TEST_MS
  );

  it.each([
    ['went before the question', 'true'],
    ['went while it waited', 'head -c 1 >/dev/null'],
  ])(
    'a question whose reader %s is refused, whatever is typed',
    async (_name, reader) => {
      const gone = path.join(home, 'gone');
      await bash(
        `{ rdc config delete x; echo $? > "${status}"; } | { ${reader}; touch "${gone}"; }`,
        { when: gone, text: 'y\r' }
      );
      expect(read(done)).toBeUndefined();
      expect(read(status)).toMatch(/^[1-9]/);
    },
    TEST_MS
  );

  it.each([
    ['shown on stderr', 'config recover', '| true', 'y'],
    ['shown on stdout', 'config clear', '2> >(true)', 'true'],
  ])(
    'a question %s is not refused when only the other stream has lost its reader',
    async (_name, command, gone, answer) => {
      await bash(`{ rdc ${command}; echo $? > "${status}"; } ${gone}`, {
        when: `${done}.asked`,
        text: 'y\r',
      });
      expect(read(done)).toBe(answer);
      expect(read(status)).toBe('0');
    },
    TEST_MS
  );

  it.each([
    ['shown on stderr', 'config recover', '2> >(true)'],
    ['shown on stdout', 'config clear', '| true'],
  ])(
    'a question %s is refused when that stream has lost its reader',
    async (_name, command, gone) => {
      await bash(`{ rdc ${command}; echo $? > "${status}"; } ${gone}`, {
        when: `${done}.asked`,
        text: 'y\r',
      });
      expect(read(done)).toBeUndefined();
      expect(read(status)).toMatch(/^[1-9]/);
    },
    TEST_MS
  );

  it(
    'the same question with a reader takes the yes',
    async () => {
      const seen = path.join(home, 'seen');
      await bash(
        `{ rdc config delete x; echo $? > "${status}"; } | { head -c 1 >/dev/null; touch "${seen}"; cat >/dev/null; }`,
        { when: seen, text: 'y\r' }
      );
      expect(read(done)).toBe('deleted');
      expect(read(status)).toBe('0');
    },
    TEST_MS
  );
});

// BLOCKER: /dev/full, a device whose every write fails as on a full disk, exists on Linux only.
describe.skipIf(process.platform !== 'linux')('output on a full disk', () => {
  it(
    'does not cut a command that changes something, and is said once',
    async () => {
      const run = await bash('rdc machine setup m1 >/dev/full');
      expect(run.code).toBe(7);
      expect(read(done)).toBe('changed');
      expect(times(run.stderr, incomplete('stdout'))).toBe(1);
      expect(run.stderr).toContain('note 19');
      expect(record()).not.toContain('UNCAUGHT_EXCEPTION');
    },
    TEST_MS
  );

  it.each([
    ['ends by itself', 'machine repair m1', 'changed'],
    ['ends with exit(0)', 'machine remove m1', 'deleted'],
  ])(
    'makes the exit code of a changing command that %s an error',
    async (_name, command, work) => {
      const run = await bash(`rdc ${command} >/dev/full`);
      expect(run.code).toBe(1);
      expect(read(done)).toBe(work);
      expect(times(run.stderr, incomplete('stdout'))).toBe(1);
    },
    TEST_MS
  );

  it(
    'under both streams still cuts nothing',
    async () => {
      const run = await bash('rdc machine setup m1 >/dev/full 2>&1');
      expect(run).toEqual({ code: 7, stdout: '', stderr: '' });
      expect(read(done)).toBe('changed');
    },
    TEST_MS
  );

  it.each([
    ['table', 1],
    ['json', 0],
  ])(
    'under stderr is said on a %s stdout %i time(s)',
    async (format, said) => {
      const run = await bash(`rdc -o ${format} machine setup m1 2>/dev/full`);
      expect(run.code).toBe(7);
      expect(run.stdout).toContain('line 19');
      expect(times(run.stdout, incomplete('stderr'))).toBe(said);
      expect(read(done)).toBe('changed');
    },
    TEST_MS
  );

  it.each([
    ['at once', 'repo list', undefined],
    ['after the step it must not leave half done', 'repo status shop', 'finished'],
    ['after such a step that is its last', 'machine status m1', 'finished'],
  ])(
    'ends a reading command %s, as an error',
    async (_name, command, work) => {
      const run = await bash(`rdc ${command} >/dev/full`);
      expect(run.code).toBe(1);
      expect(run.stderr).toContain('ENOSPC');
      expect(read(done)).toBe(work);
    },
    TEST_MS
  );
});

describe.skipIf(process.platform !== 'linux')('an error nothing catches', () => {
  it(
    'ends the process once, though the report fails, never ends and is followed by more errors',
    async () => {
      const run = await bash('rdc config init x');
      expect(run.code).toBe(1);
      expect(times(run.stderr, 'nothing catches this')).toBe(1);
      expect(read(done)).toBe('reported');
      expect(record().match(/UNCAUGHT_EXCEPTION/g)).toHaveLength(1);
    },
    TEST_MS
  );

  it(
    'in a promise is reported once, and a report that fails does not end the command',
    async () => {
      const run = await bash('rdc config set machine m1');
      expect(run).toMatchObject({ code: 0, stdout: 'still here\n' });
      expect(read(done)).toBe('reported');
    },
    TEST_MS
  );
});
