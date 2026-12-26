/** `machine add` without a password: which address the host keys are read from, per executor. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type ExecutorPrincipal, withExecutorPrincipal } from '../../account/executor-principal.js';
import { createOutputState, runInRequestContext } from '../../core/request-context.js';

const h = vi.hoisted(() => ({ scan: vi.fn(), lookup: vi.fn(), add: vi.fn(), update: vi.fn() }));
vi.mock('../../../utils/host-keys.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/host-keys.js')>()),
  scanHostKeys: h.scan,
}));
vi.mock('node:dns/promises', () => ({ lookup: h.lookup }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { addMachine: h.add, updateMachine: h.update },
}));

const { addExistingMachine } = await import('../add-existing.js');

const HOSTED: ExecutorPrincipal = { tokenId: 't1' };
const DAEMON: ExecutorPrincipal = { tokenId: 't1', sealed: true };

async function served(principal: ExecutorPrincipal, ip: string, port?: number): Promise<string> {
  const stderr: string[] = [];
  const context = { output: createOutputState(), stdout: [], stderr };
  await withExecutorPrincipal(principal, () =>
    runInRequestContext(context, () => addExistingMachine('web1', { ip, user: 'root', port }))
  );
  return stderr.join('');
}

beforeEach(() => {
  h.scan.mockReset().mockImplementation((ip: string) => Promise.resolve(`${ip} ssh-ed25519 AAAA`));
  h.lookup.mockReset();
  h.add.mockReset().mockResolvedValue(undefined);
  h.update.mockReset().mockResolvedValue(undefined);
});

describe('on the hosted executor', () => {
  it.each([
    ['10.0.0.5', undefined],
    ['8.8.8.8', 25],
  ])('%s port %s: the machine is added, and nothing connects to it', async (ip, port) => {
    const said = await served(HOSTED, ip, port);
    expect(h.add).toHaveBeenCalledTimes(1);
    expect(h.scan).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(said).toContain('were not read');
  });

  it('a name: the scan goes to the checked address, and the lines name the machine', async () => {
    h.lookup.mockResolvedValue([{ address: '8.8.8.8' }]);
    await served(HOSTED, 'server.example');
    expect(h.scan).toHaveBeenCalledWith('8.8.8.8', 22);
    expect(h.update).toHaveBeenCalledWith('web1', {
      knownHosts: 'server.example ssh-ed25519 AAAA',
    });
  });
});

describe('control: elsewhere nothing changes', () => {
  it('a daemon reads a private address', async () => {
    await served(DAEMON, '10.0.0.5');
    expect(h.scan).toHaveBeenCalledWith('10.0.0.5', 22);
    expect(h.update).toHaveBeenCalledWith('web1', { knownHosts: '10.0.0.5 ssh-ed25519 AAAA' });
  });

  it('a terminal reads a private address', async () => {
    await addExistingMachine('web1', { ip: '10.0.0.5', user: 'root' });
    expect(h.scan).toHaveBeenCalledWith('10.0.0.5', 22);
  });
});
