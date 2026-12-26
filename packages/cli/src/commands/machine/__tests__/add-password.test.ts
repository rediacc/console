/**
 * Where `machine add` takes a password from, and what it refuses before anything is done. The login
 * itself is replaced; it is tested against real servers in services/machine/__tests__.
 */
import { randomBytes } from 'node:crypto';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withExecutorPrincipal } from '../../../services/account/executor-principal.js';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../../services/core/request-context.js';
import type { AddWithPasswordDeps } from '../../../services/machine/add-with-password.js';
import { setOutputFormat } from '../../../utils/errors.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';

const h = vi.hoisted(() => ({
  flow: vi.fn(),
  plain: vi.fn(),
  askPassword: vi.fn(),
  askInPerson: vi.fn(),
  scan: vi.fn(),
  ssh: undefined as { privateKey: string; publicKey?: string } | undefined,
  machines: {} as Record<string, unknown>,
}));

vi.mock('../../../services/machine/add-with-password.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/machine/add-with-password.js')>()),
  addMachineWithPassword: h.flow,
}));
vi.mock('../../../services/machine/add-existing.js', () => ({ addExistingMachine: h.plain }));
vi.mock('../../../utils/prompt.js', () => ({
  askPassword: h.askPassword,
  askInPerson: h.askInPerson,
}));
vi.mock('../../../utils/host-keys.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/host-keys.js')>()),
  scanHostKeys: h.scan,
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getResourceState: () => Promise.resolve({ getSSH: () => h.ssh ?? null }),
    getCurrent: () => Promise.resolve({ resources: { machines: h.machines } }),
    getEffectiveConfigName: () => 'rediacc',
    addMachine: vi.fn(),
  },
}));

const { registerAdd } = await import('../add.js');

const PASSWORD = `pw-${randomBytes(9).toString('hex')}`;
const PROVED = { sealed: true, approved: true };
const PIN = `SHA256:${'A'.repeat(43)}`;
const WHERE = ['--ip', '203.0.113.10', '--user', 'root'] as const;
const ANSWER = {
  name: 'web1',
  ip: '203.0.113.10',
  user: 'root',
  keyInstalled: true,
  alreadyHadKey: false,
  hostKeyPinned: true,
  sudo: 'root',
  passwordLoginStillOn: true,
};

interface Run {
  stdout: string;
  stderr: string;
  code: number;
  add: Command;
}

/** Run in a request context, as an executor does; `served` false stands for a terminal. */
async function run(args: string[], request: Partial<CommandRequestContext> = {}): Promise<Run> {
  const context: CommandRequestContext = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    ...request,
  };
  const program = new Command().option('-o, --output <f>', 'format', 'json').exitOverride();
  const machine = program.command('machine');
  registerAdd(machine, program);
  const code = await runInRequestContext(context, async () => {
    setOutputFormat('json');
    await program.parseAsync(['machine', 'add', 'web1', ...WHERE, ...args], { from: 'user' });
    return 0;
  }).catch((error: { code?: number }) => Number(error.code ?? 1));
  return {
    stdout: context.stdout.join(''),
    stderr: context.stderr.join(''),
    code,
    add: machine.commands[0],
  };
}

/** Run as a terminal does: no request context, and `process.exit` ends the run. */
async function inTerminal(args: string[]): Promise<{ text: string; code: number | undefined }> {
  let text = '';
  const keep = (chunk: unknown) => {
    text += String(chunk);
    return true;
  };
  vi.spyOn(process.stderr, 'write').mockImplementation(keep);
  vi.spyOn(process.stdout, 'write').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
  vi.spyOn(console, 'log').mockImplementation(keep);
  let code: number | undefined;
  vi.spyOn(process, 'exit').mockImplementation((given) => {
    code ??= Number(given ?? 0);
    throw new Error('exit');
  });
  const program = new Command().option('-o, --output <f>', 'format', 'json').exitOverride();
  registerAdd(program.command('machine'), program);
  await program
    .parseAsync(['machine', 'add', 'web1', ...WHERE, ...args], { from: 'user' })
    .catch(() => undefined);
  return { text, code };
}

const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const setTty = (value: boolean) =>
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });

let given: string[];
beforeEach(() => {
  given = [];
  const pair = generateSSHKeyPair('me@laptop');
  h.ssh = { privateKey: pair.privateKey, publicKey: pair.publicKey };
  h.machines = {};
  h.flow.mockReset().mockImplementation(async (_input: unknown, deps: AddWithPasswordDeps) => {
    given.push(await deps.takePassword());
    return ANSWER;
  });
  h.plain.mockReset().mockResolvedValue({});
  h.askPassword.mockReset();
  h.askInPerson.mockReset();
  h.scan.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.ADD_TEST_PW;
  if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
  else delete (process.stdin as { isTTY?: boolean }).isTTY;
});

describe('without a password', () => {
  it('goes the way it always went', async () => {
    await run([]);
    expect(h.plain).toHaveBeenCalledTimes(1);
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('--host-key alone is refused, never ignored', async () => {
    const { code, stdout } = await run(['--host-key', PIN]);
    expect(code).toBe(2);
    expect(stdout).toContain('only together with a password');
    expect(h.plain).not.toHaveBeenCalled();
  });
});

describe('--password', () => {
  it('on a command line: refused while it is parsed, and never quoted', async () => {
    const { text, code } = await inTerminal(['--password', PASSWORD, '--host-key', PIN]);
    expect(code).toBe(2);
    expect(text).toContain('--password is not accepted on a command line');
    expect(text).not.toContain(PASSWORD);
    expect(h.flow).not.toHaveBeenCalled();
    expect(h.plain).not.toHaveBeenCalled();
  });

  it('from a request that was not sealed: refused, and never quoted', async () => {
    const { stdout, stderr, code } = await run(['--password', PASSWORD, '--host-key', PIN]);
    expect(code).toBe(2);
    expect(stdout + stderr).toContain('only from a sealed request');
    expect(stdout + stderr).not.toContain(PASSWORD);
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('from a sealed request nobody approved: refused, and never quoted', async () => {
    const { stdout, stderr, code } = await run(['--password', PASSWORD, '--host-key', PIN], {
      proof: { sealed: true, approved: false },
    });
    expect(code).toBe(2);
    expect(stdout + stderr).toContain('needs an approval');
    expect(stdout + stderr).not.toContain(PASSWORD);
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('from an approved request that was not sealed: refused', async () => {
    const { stdout, stderr } = await run(['--password', PASSWORD, '--host-key', PIN], {
      proof: { sealed: false, approved: true },
    });
    expect(stdout + stderr).toContain('only from a sealed request');
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('from a sealed request: handed over once, and the parsed command holds it no longer', async () => {
    const { stdout, stderr, code, add } = await run(['--password', PASSWORD, '--host-key', PIN], {
      proof: PROVED,
    });
    expect(code).toBe(0);
    expect(given).toEqual([PASSWORD]);
    expect(h.flow.mock.calls[0][0]).toEqual({
      name: 'web1',
      ip: '203.0.113.10',
      connectTo: '203.0.113.10',
      user: 'root',
      port: 22,
      hostKey: PIN,
    });
    expect(JSON.parse(stdout).data).toEqual(ANSWER);
    expect(add.opts().password).toBeUndefined();
    expect(stdout + stderr).not.toContain(PASSWORD);
  });

  it.each([
    ['no --host-key', []],
    ['a --host-key that is no fingerprint', ['--host-key', 'SHA256:short']],
  ])('from a sealed request with %s: refused', async (_name, args) => {
    const { code, stdout } = await run(['--password', PASSWORD, ...args], { proof: PROVED });
    expect(code).toBe(2);
    expect(stdout).toContain('--host-key');
    expect(h.flow).not.toHaveBeenCalled();
    expect(h.scan).not.toHaveBeenCalled();
  });
});

describe('the terminal options in a request', () => {
  it.each([[['--password-env', 'ADD_TEST_PW']], [['--ask-password']]])(
    '%j: an executor reads no variable of its own and asks nobody',
    async (args) => {
      process.env.ADD_TEST_PW = 'the executor’s own secret';
      const { code, stdout } = await run([...args, '--host-key', PIN], { proof: PROVED });
      expect(code).toBe(2);
      expect(stdout).toContain('only in your own terminal');
      expect(h.flow).not.toHaveBeenCalled();
    }
  );
});

describe('in a terminal', () => {
  it('--password-env reads the variable once and takes it out of the environment', async () => {
    process.env.ADD_TEST_PW = PASSWORD;
    await inTerminal(['--password-env', 'ADD_TEST_PW', '--host-key', PIN]);
    expect(given).toEqual([PASSWORD]);
    // A child process started from here on does not inherit it.
    expect(process.env).not.toHaveProperty('ADD_TEST_PW');
  });

  it('--password-env leaves the environment also when the key works and nobody asks for it', async () => {
    process.env.ADD_TEST_PW = PASSWORD;
    h.flow.mockResolvedValue({ ...ANSWER, keyInstalled: false, alreadyHadKey: true });
    await inTerminal(['--password-env', 'ADD_TEST_PW', '--host-key', PIN]);
    expect(h.flow).toHaveBeenCalledTimes(1);
    expect(process.env).not.toHaveProperty('ADD_TEST_PW');
  });

  it('--password-env with an empty variable is refused', async () => {
    const { text } = await inTerminal(['--password-env', 'ADD_TEST_PW', '--host-key', PIN]);
    expect(text).toContain('ADD_TEST_PW is not set or is empty');
    expect(given).toEqual([]);
  });

  it('--ask-password prompts; an empty answer is refused', async () => {
    h.askPassword.mockResolvedValueOnce(PASSWORD).mockResolvedValueOnce('');
    await inTerminal(['--ask-password', '--host-key', PIN]);
    expect(given).toEqual([PASSWORD]);
    const { text } = await inTerminal(['--ask-password', '--host-key', PIN]);
    expect(text).toContain('The password is empty');
  });

  it('shows the fingerprint without --host-key, and only a yes goes on', async () => {
    setTty(true);
    const { publicKey } = generateSSHKeyPair();
    h.scan.mockResolvedValue(`203.0.113.10 ${publicKey.split(' ').slice(0, 2).join(' ')}`);
    h.askInPerson.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    h.askPassword.mockResolvedValue(PASSWORD);
    const { text } = await inTerminal(['--ask-password']);
    expect(text).toContain('was not confirmed');
    expect(h.flow).not.toHaveBeenCalled();
    await inTerminal(['--ask-password']);
    const { hostKey } = h.flow.mock.calls[0][0] as { hostKey: string };
    expect(h.askInPerson.mock.calls[1][0]).toContain(hostKey);
  });

  it('without a terminal there is nobody to confirm: --host-key is needed', async () => {
    setTty(false);
    const { text } = await inTerminal(['--password-env', 'ADD_TEST_PW']);
    expect(text).toContain('needs --host-key');
    expect(h.scan).not.toHaveBeenCalled();
  });
});

describe('before the server hears anything', () => {
  const sealedAdd = () => run(['--password', PASSWORD, '--host-key', PIN], { proof: PROVED });

  it('a name that is taken is refused', async () => {
    h.machines = { web1: {} };
    expect((await sealedAdd()).stdout).toContain('already a machine');
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('the hosted executor refuses an address that is not public', async () => {
    const args = ['--password', PASSWORD, '--host-key', PIN, '--ip', '10.0.0.5'];
    const { stdout } = await withExecutorPrincipal({ tokenId: 't1' }, () =>
      run(args, { proof: PROVED })
    );
    expect(stdout).toContain('only at a public address');
    expect(h.flow).not.toHaveBeenCalled();
  });

  it('control: a daemon on a customer’s own server takes it', async () => {
    const args = ['--password', PASSWORD, '--host-key', PIN, '--ip', '10.0.0.5'];
    await withExecutorPrincipal({ tokenId: 't1', sealed: true }, () =>
      run(args, { proof: PROVED })
    );
    expect(h.flow.mock.calls[0][0]).toMatchObject({ connectTo: '10.0.0.5' });
  });

  it('a config without a key is refused, and the executor offers no key file of its own', async () => {
    h.ssh = undefined;
    expect((await sealedAdd()).stdout).toContain('no SSH key of its own');
    expect(h.flow).not.toHaveBeenCalled();
  });
});
