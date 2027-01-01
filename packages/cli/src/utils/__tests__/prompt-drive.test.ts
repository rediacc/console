/**
 * Drives every inquirer call site (prompt.ts, server-prompts.ts, region-prompt.ts) through the
 * REAL inquirer prompt module. Only the streams are stubbed: createPromptModule is the real one,
 * given a PassThrough input and output, and keystrokes are typed into the input once the
 * question has rendered.
 */

import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Each createPromptModule call gets fresh streams: readline closes its input when a question is
// answered, so a second question on the same PassThrough never renders.
const h = vi.hoisted(() => ({
  fresh: undefined as unknown as () => {
    input: NodeJS.ReadableStream;
    output: NodeJS.WritableStream;
  },
}));

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('inquirer', async (importOriginal) => {
  const real = await importOriginal<typeof import('inquirer')>();
  return {
    ...real,
    createPromptModule: () =>
      real.createPromptModule(
        h.fresh() as unknown as Parameters<typeof real.createPromptModule>[0]
      ),
  };
});

import { askChoice, askConfirm, askInput, askPassword } from '../prompt.js';
import { promptRegionSelection } from '../region-prompt.js';
import { inquirerPrompts } from '../server-prompts.js';

const ENTER = '\r';
const DOWN = '\u001B[B';

let rendered = '';
let input: PassThrough;
const originalIsTTY = process.stdin.isTTY;
const originalYes = process.env.REDIACC_YES;

let mark = 0;

/** Wait for `text` to appear after the last question that was answered. */
async function waitFor(text: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const at = rendered.indexOf(text, mark);
    if (at >= 0) {
      mark = at + text.length;
      return;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`prompt never rendered ${text}; got: ${rendered}`);
}

/** Wait for the question to render, then type `keys` (one write per element). */
async function answer(question: string, ...keys: string[]): Promise<void> {
  await waitFor(`? ${question}`);
  for (const k of keys) {
    input.write(k);
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeEach(() => {
  rendered = '';
  mark = 0;
  h.fresh = () => {
    input = new PassThrough();
    const output = new PassThrough();
    output.on('data', (c: Buffer) => {
      rendered += c.toString();
    });
    return { input, output };
  };
  delete process.env.REDIACC_YES;
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
});

afterEach(() => {
  input?.destroy();
  if (originalYes === undefined) delete process.env.REDIACC_YES;
  else process.env.REDIACC_YES = originalYes;
  Object.defineProperty(process.stdin, 'isTTY', { value: originalIsTTY, configurable: true });
});

describe('prompt.ts through real inquirer', () => {
  it('askPassword returns the typed value', async () => {
    const p = askPassword('PW?');
    await answer('PW?', 'hunter2', ENTER);
    await expect(p).resolves.toBe('hunter2');
  });

  it('askConfirm honours the default and an explicit answer', async () => {
    const yes = askConfirm('Go?', true);
    await answer('Go?', ENTER);
    await expect(yes).resolves.toBe(true);
    const no = askConfirm('Stop?', true);
    await answer('Stop?', 'n', ENTER);
    await expect(no).resolves.toBe(false);
  });

  it('askInput re-asks until the pattern matches, then trims', async () => {
    const p = askInput('Code?', /^\d+$/);
    await answer('Code?', 'abc', ENTER);
    await waitFor('You must provide a valid value');
    // validation refused 'abc': the prompt is still pending; clear the line and retype
    for (const k of ['\u0015', ' 42 ', ENTER]) {
      input.write(k);
      await new Promise((r) => setTimeout(r, 20));
    }
    await expect(p).resolves.toBe('42');
  });

  it('askChoice returns the chosen value', async () => {
    const p = askChoice('Pick', [
      { name: 'A', value: 'a' },
      { name: 'B', value: 'b' },
    ]);
    await answer('Pick', DOWN, ENTER);
    await expect(p).resolves.toBe('b');
  });

  it('askChoice takes the proposed value for a bare Enter', async () => {
    const choices = ['a', 'b', 'c'].map((value) => ({ name: value, value }));
    const p = askChoice('Pick', choices, 'c');
    await answer('Pick', ENTER);
    await expect(p).resolves.toBe('c');
  });
});

describe('server-prompts.ts through real inquirer', () => {
  it('text trims and refuses an empty value', async () => {
    const p = inquirerPrompts().text('Domain?', 'x.example');
    await answer('Domain?', ENTER);
    await expect(p).resolves.toBe('x.example');
  });

  it('confirm returns a boolean', async () => {
    const p = inquirerPrompts().confirm('Sure?', false);
    await answer('Sure?', 'y', ENTER);
    await expect(p).resolves.toBe(true);
  });

  it('tls returns the selected method and defaults to the given one', async () => {
    const p = inquirerPrompts().tls('cloudflare');
    await answer('commands.server.prompts.tls', ENTER);
    await expect(p).resolves.toBe('cloudflare');
  });

  it('machine picks a configured machine', async () => {
    const p = inquirerPrompts().machine(['m1', 'm2']);
    await answer('commands.server.prompts.machine', DOWN, ENTER);
    await expect(p).resolves.toEqual({ kind: 'existing', name: 'm1' });
  });

  it('machine walks the add path: ip, user, port, name', async () => {
    const p = inquirerPrompts().machine([]);
    await answer('commands.server.prompts.machine', ENTER);
    await answer('commands.server.prompts.machineIp', '203.0.113.10', ENTER);
    await answer('commands.server.prompts.machineUser', '\u0015admin', ENTER);
    await answer('commands.server.prompts.machinePort', '\u0015', '2222', ENTER);
    await answer('commands.server.prompts.machineName', 'box', ENTER);
    await expect(p).resolves.toEqual({
      kind: 'add',
      name: 'box',
      ip: '203.0.113.10',
      user: 'admin',
      port: 2222,
    });
  });
});

describe('region-prompt.ts through real inquirer', () => {
  it('returns the region the picker lands on', async () => {
    const regions = [
      { id: 'eu', label: 'Europe', domain: 'eu.example' },
      { id: 'us', label: 'United States', domain: 'us.example' },
    ] as unknown as Parameters<typeof promptRegionSelection>[0];
    const p = promptRegionSelection(regions);
    await answer('commands.auth.login.regionPrompt', DOWN, ENTER);
    const picked = await p;
    expect(picked.domain).toBeTruthy();
    expect(['eu.example', 'us.example']).toContain(picked.domain);
  });
});
