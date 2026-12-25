/** `machine fingerprint`: its answer, and whom and which addresses it refuses. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ExecutorPrincipal,
  withExecutorPrincipal,
} from '../../../services/account/executor-principal.js';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../../services/core/request-context.js';
import { setOutputFormat } from '../../../utils/errors.js';
import { fingerprint, HostKeyScanError } from '../../../utils/host-keys.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';

const h = vi.hoisted(() => ({ scan: vi.fn(), lookup: vi.fn() }));
vi.mock('../../../utils/host-keys.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/host-keys.js')>()),
  scanHostKeys: h.scan,
}));
vi.mock('node:dns/promises', () => ({ lookup: h.lookup }));

const { registerFingerprint } = await import('../fingerprint.js');

const HOSTED: ExecutorPrincipal = { tokenId: 't1' };
const DAEMON: ExecutorPrincipal = { tokenId: 't1', sealed: true, unlistedIsOwn: true };
const [type, blob] = generateSSHKeyPair().publicKey.split(' ');

async function run(
  args: string[],
  principal: ExecutorPrincipal | undefined = HOSTED,
  request: Partial<CommandRequestContext> = {}
) {
  const context: CommandRequestContext = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    ...request,
  };
  const parse = () =>
    runInRequestContext(context, async () => {
      setOutputFormat('json');
      const program = new Command().option('-o, --output <f>', 'format', 'json').exitOverride();
      registerFingerprint(program.command('machine'), program);
      await program.parseAsync(['machine', 'fingerprint', ...args], { from: 'user' });
    });
  await (principal ? withExecutorPrincipal(principal, parse) : parse()).catch(() => undefined);
  return JSON.parse(context.stdout.join(''));
}

beforeEach(() => {
  h.scan.mockReset().mockResolvedValue(`x ${type} ${blob}`);
  h.lookup.mockReset();
});

describe('machine fingerprint', () => {
  it('answers with the address, the port and every key', async () => {
    const { data } = await run(['--ip', '8.8.8.8', '--port', '2222']);
    expect(data).toEqual({
      ip: '8.8.8.8',
      port: 2222,
      keys: [{ type, fingerprint: fingerprint(blob) }],
    });
  });

  it('a server that does not answer is a NETWORK_ERROR', async () => {
    h.scan.mockRejectedValue(new HostKeyScanError('8.8.8.8', 22, 'timeout', 'nothing'));
    const { errors } = await run(['--ip', '8.8.8.8']);
    expect(errors[0]).toMatchObject({ code: 'NETWORK_ERROR', retryable: true });
  });

  it.each(['0', '65536', '22x', ''])('port %j is refused', async (port) => {
    const { errors } = await run(['--ip', '8.8.8.8', '--port', port]);
    expect(errors[0].code).toBe('VALIDATION_ERROR');
    expect(h.scan).not.toHaveBeenCalled();
  });

  it('a request that comes from an AI is refused', async () => {
    const { errors } = await run(['--ip', '8.8.8.8'], HOSTED, { agent: true });
    expect(errors[0].message).toContain('an AI cannot run this command');
    expect(h.scan).not.toHaveBeenCalled();
  });
});

describe('on the hosted executor', () => {
  it.each([
    '10.0.0.5',
    '172.16.3.4',
    '192.168.1.1',
    '127.0.0.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '[::1]',
    'fe80::1',
    'fd00::1',
    '::ffff:10.0.0.5',
  ])('%s is refused', async (ip) => {
    const { errors } = await run(['--ip', ip]);
    expect(errors[0].message).toContain('only from public addresses');
    expect(h.scan).not.toHaveBeenCalled();
  });

  it('port 25 is refused', async () => {
    const { errors } = await run(['--ip', '8.8.8.8', '--port', '25']);
    expect(errors[0].message).toContain('not on port 25');
  });

  it('a name with one address that is not public is refused', async () => {
    h.lookup.mockResolvedValue([{ address: '8.8.8.8' }, { address: '10.0.0.5' }]);
    const { errors } = await run(['--ip', 'server.example']);
    expect(errors[0].message).toContain('only from public addresses');
    expect(h.scan).not.toHaveBeenCalled();
  });

  it('a name that does not resolve is refused', async () => {
    h.lookup.mockRejectedValue(new Error('ENOTFOUND'));
    const { errors } = await run(['--ip', 'server.example']);
    expect(errors[0].message).toContain('only from public addresses');
  });

  it('a public name: the connection goes to the address that was checked', async () => {
    h.lookup.mockResolvedValue([{ address: '8.8.8.8' }]);
    const { data } = await run(['--ip', 'server.example']);
    expect(h.scan).toHaveBeenCalledWith('8.8.8.8', 22);
    expect(data.ip).toBe('server.example');
  });
});

describe('control: a daemon on a customer’s own server may read its own network', () => {
  it.each([
    ['that names its caller', DAEMON],
    ['that names none', undefined],
  ])('%s', async (_name, principal) => {
    const context = principal ? run(['--ip', '10.0.0.5'], principal) : runUnnamed();
    expect((await context).data.ip).toBe('10.0.0.5');
    expect(h.scan).toHaveBeenCalledWith('10.0.0.5', 22);
  });

  async function runUnnamed() {
    const context: CommandRequestContext = { output: createOutputState(), stdout: [], stderr: [] };
    await runInRequestContext(context, async () => {
      setOutputFormat('json');
      const program = new Command().option('-o, --output <f>', 'format', 'json').exitOverride();
      registerFingerprint(program.command('machine'), program);
      await program.parseAsync(['machine', 'fingerprint', '--ip', '10.0.0.5'], { from: 'user' });
    });
    return JSON.parse(context.stdout.join(''));
  }
});
