/** The failure hint, driven through the real entry point (tsx) with stdout and stderr read separately. */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCli } from '../../cli.js';
import { feedbackHint, shouldHint, withFeedbackOption } from '../../services/feedback/hint.js';
import { uninstallStderrTap } from '../../services/feedback/ring.js';

const HINT = 'Unexpected? rdc feedback report --last';
const cliRoot = path.resolve(import.meta.dirname, '..', '..', '..');
let home: string;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'feedback-hint-'));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

function restoreEnv(key: string, saved: string | undefined): void {
  if (saved === undefined) Reflect.deleteProperty(process.env, key);
  else process.env[key] = saved;
}

const LIMIT_MS = 60_000;

/** What /proc says about a file, or why it says nothing. */
function seen(read: () => string): string {
  try {
    return read().trim();
  } catch (error) {
    return (error as NodeJS.ErrnoException).code ?? 'unreadable';
  }
}

/** Every process below `pid` with its state, where it waits in the kernel and what it has open. */
function whatRuns(pid: number, depth = 0): string[] {
  const at = `/proc/${pid}`;
  const text = (name: string) => seen(() => readFileSync(`${at}/${name}`, 'utf8'));
  const open = seen(() =>
    readdirSync(`${at}/fd`)
      .map((fd) => `${fd}=${seen(() => readlinkSync(`${at}/fd/${fd}`))}`)
      .join(' ')
  );
  const line =
    `${'  '.repeat(depth)}${pid} ${text('cmdline').replaceAll('\0', ' ').slice(0, 160)} | ` +
    `${/^State:.*$/m.exec(text('status'))?.[0]} | waits in ${text('wchan')} | open: ${open}`;
  const children = text(`task/${pid}/children`).split(' ').map(Number).filter(Boolean);
  return [line, ...children.flatMap((child) => whatRuns(child, depth + 1))];
}

/** Run rdc and answer its output. One that never ends fails here and says what it was doing: a run hung once, idle. */
function run(args: string[], env: Record<string, string> = {}) {
  const base: Record<string, string | undefined> = { ...process.env };
  delete base.REDIACC_FEEDBACK_HINT;
  const child = spawn('npx', ['tsx', 'src/index.ts', ...args], {
    cwd: cliRoot,
    // A group of its own, so that the limit ends the whole tree.
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...base,
      XDG_STATE_HOME: path.join(home, 'state'),
      XDG_CONFIG_HOME: path.join(home, 'config'),
      ...env,
    } as NodeJS.ProcessEnv,
  });
  child.stdin.end();
  const out = { stdout: '', stderr: '' };
  child.stdout.on('data', (chunk) => (out.stdout += chunk));
  child.stderr.on('data', (chunk) => (out.stderr += chunk));
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const limit = setTimeout(() => {
      const state = child.pid === undefined ? [] : whatRuns(child.pid);
      reject(
        new Error(
          [`rdc ${args.join(' ')} did not end in ${LIMIT_MS / 1000} s`, ...state, out.stderr].join(
            '\n'
          )
        )
      );
      if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
    }, LIMIT_MS);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(limit);
      resolve({ code, ...out });
    });
  });
}

describe('failure hint through the real entry point', { timeout: 3 * LIMIT_MS }, () => {
  it('text mode: hint on stderr after the error, nothing on stdout', async () => {
    const r = await run(['repo', 'status', 'nosuch', '-o', 'table']);
    expect(r.code).toBe(5);
    expect(r.stdout).not.toContain('feedback');
    expect(r.stderr.trimEnd().endsWith(HINT)).toBe(true);
    expect(r.stderr.indexOf('Error:')).toBeLessThan(r.stderr.indexOf(HINT));
  });

  it('JSON mode: next option in errors[0], stdout is one document, stderr has no hint', async () => {
    const r = await run(['repo', 'status', 'nosuch', '-o', 'json']);
    const doc = JSON.parse(r.stdout);
    const runs = doc.errors[0].next.options.map((o: { run: string }) => o.run);
    expect(runs).toContain('rdc feedback report --last');
    expect(r.stderr).not.toContain(HINT);
  });

  it('REDIACC_FEEDBACK_HINT=0 removes both (control for the two tests above)', async () => {
    const text = await run(['repo', 'status', 'nosuch', '-o', 'table'], {
      REDIACC_FEEDBACK_HINT: '0',
    });
    expect(text.stderr).not.toContain('feedback report');
    const json = await run(['repo', 'status', 'nosuch', '-o', 'json'], {
      REDIACC_FEEDBACK_HINT: '0',
    });
    expect(JSON.parse(json.stdout).errors[0].next).toBeUndefined();
  });

  it('a usage error prints no hint', async () => {
    const r = await run(['repo', 'status', 'nosuch', '--output', 'bogus']);
    expect(r.code).toBe(2);
    expect(r.stderr).not.toContain('feedback report');
  });

  it('a failing `rdc feedback` prints no hint', async () => {
    const r = await run(['feedback', 'nosuchverb', '-o', 'table']);
    expect(r.code).not.toBe(0);
    expect(r.stderr).not.toContain(HINT);
  });
});

describe('hint policy', () => {
  it('applies to a failing command and keeps an existing next option', () => {
    const ctx = { argv: ['repo', 'up', 'x'], exitCode: 1 };
    expect(feedbackHint(ctx)).toBe(HINT);
    const next = withFeedbackOption(
      { summary: 'Do X', options: [{ description: 'x', run: 'rdc x' }] },
      ctx
    );
    expect(next?.summary).toBe('Do X');
    expect(next?.options?.map((o) => o.run)).toEqual(['rdc x', 'rdc feedback report --last']);
  });

  it('is silent for success, usage errors, feedback and when disabled', () => {
    expect(shouldHint({ argv: ['repo', 'up'], exitCode: 0 })).toBe(false);
    expect(shouldHint({ argv: ['repo', 'up'], exitCode: 2 })).toBe(false);
    expect(shouldHint({ argv: ['--config', 'a', 'feedback', 'report'], exitCode: 1 })).toBe(false);
    const saved = process.env.REDIACC_FEEDBACK_HINT;
    process.env.REDIACC_FEEDBACK_HINT = '0';
    try {
      expect(shouldHint({ argv: ['repo', 'up'], exitCode: 1 })).toBe(false);
      expect(withFeedbackOption(undefined, { argv: ['repo'], exitCode: 1 })).toBeUndefined();
    } finally {
      restoreEnv('REDIACC_FEEDBACK_HINT', saved);
    }
  });
});

describe('setExitCode path', () => {
  afterEach(() => {
    uninstallStderrTap();
    process.exitCode = undefined;
  });

  /** Run `rdc <command> [-o json]` through createCli with process.exitCode set by the command; return what stderr got. */
  async function stderrOf(command: string, extra: string[] = []): Promise<string> {
    const writes: string[] = [];
    const orig = process.stderr.write;
    process.stderr.write = ((c: unknown) => {
      writes.push(String(c));
      return true;
    }) as typeof process.stderr.write;
    const savedArgv = process.argv;
    const savedState = process.env.XDG_STATE_HOME;
    process.env.XDG_STATE_HOME = path.join(home, 'state');
    try {
      const program = createCli();
      program.command('boom').action(() => {
        process.exitCode = 3;
      });
      program.command('fine').action(() => {});
      process.argv = ['node', 'rdc', command, ...extra];
      await program.parseAsync(process.argv);
      return writes.join('');
    } finally {
      process.stderr.write = orig;
      process.argv = savedArgv;
      restoreEnv('XDG_STATE_HOME', savedState);
    }
  }

  it('prints the hint on stderr when a command fails through process.exitCode, and not on success', async () => {
    expect(await stderrOf('fine', ['-o', 'table'])).not.toContain(HINT);
    expect(await stderrOf('boom', ['-o', 'table'])).toContain(HINT);
  });

  it('prints no hint on stderr in JSON mode, where the envelope carries it', async () => {
    expect(await stderrOf('boom', ['-o', 'json'])).not.toContain(HINT);
  });
});
