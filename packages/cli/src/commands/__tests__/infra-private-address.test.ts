/**
 * `machine infra set --private-address`: the config has the address, and a push asks the machine about it before it changes anything there. What
 * the machine answers is the answer of `renet proxy configure --check`.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InfraConfig } from '../../types/index.js';

const KNOWS_NOT = 97;

const m = vi.hoisted(() => ({
  infra: {} as Record<string, unknown>,
  /** What happened, in order: the look at the machine, the upload of certificates, the job, a change of the config. */
  did: [] as string[],
  asked: [] as { command: string; stdin?: string }[],
  access: [] as string[],
  answer: { code: 0, stdout: '{}', stderr: '' } as {
    code: number;
    stdout: string;
    stderr: string;
  },
  payloads: [] as string[],
  job: {} as object,
  /** What a person answers; undefined when nobody is at a terminal. */
  person: undefined as boolean | undefined,
  says: { info: [] as string[], warn: [] as string[], success: [] as string[] },
  errors: [] as Error[],
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () =>
      Promise.resolve({
        ssh: { privateKeyPath: '/k' },
        sshPrivateKey: 'key',
        certEmail: 'owner@example.com',
        machines: { m1: { ip: '192.0.2.7', user: 'root', infra: m.infra } },
      }),
    getLocalMachine: () => Promise.resolve({ ip: '192.0.2.7', user: 'root', infra: m.infra }),
    applyDefaults: () => Promise.resolve({}),
    setMachineInfra: (_name: string, infra: Record<string, unknown>) => {
      m.did.push('config');
      m.infra = { ...m.infra, ...infra };
      return Promise.resolve();
    },
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (text: string) => m.says.info.push(text),
    warn: (text: string) => m.says.warn.push(text),
    success: (text: string) => m.says.success.push(text),
    fail: vi.fn(),
  },
}));
vi.mock('../../services/account/cert-cache.js', () => ({
  uploadCertCacheViaConnection: () => {
    m.did.push('certificates');
    return Promise.resolve(false);
  },
}));
vi.mock('../../services/renet/renet-execution.js', () => ({
  readSSHKey: () => Promise.resolve('key'),
  acquireRemoteRenet: (access: string) => {
    m.access.push(access);
    return Promise.resolve({ remotePath: "/opt/my renet/o'brien/renet", uploaded: false });
  },
}));
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () =>
      Promise.resolve({
        release: () => undefined,
        sftp: {
          execStreaming: (
            command: string,
            io: { stdin?: string; onStdout?: (d: Buffer) => void; onStderr?: (d: Buffer) => void }
          ) => {
            if (!command.includes('proxy configure --check')) return Promise.resolve(0);
            m.did.push('asked');
            m.asked.push({ command, stdin: io.stdin });
            io.onStdout?.(Buffer.from(m.answer.stdout));
            io.onStderr?.(Buffer.from(m.answer.stderr));
            return Promise.resolve(m.answer.code);
          },
        },
      }),
  },
}));
vi.mock('../../utils/prompt.js', async (actual) => {
  const real = await actual<typeof import('../../utils/prompt.js')>();
  return {
    ...real,
    askConfirm: (question: string) => {
      if (m.person === undefined) return real.askConfirm(question);
      m.did.push(
        `question after ${m.says.warn.filter((text) => !text.startsWith('Skipping DNS')).join(' ')}`
      );
      return Promise.resolve(m.person);
    },
  };
});
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  handleError: (error: Error) => m.errors.push(error),
}));

import { pushInfraConfig } from '../../services/provision/infra-provision.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { registerInfraCommands } from '../machine/infra.js';
import { installJobDeps } from './job-deps.js';

const NOT_IN_FORCE =
  'The config keeps the private address 10.8.0.1. It counts on m1 only after a push that succeeds.';
const PUBLIC: InfraConfig = { publicIPv4: '203.0.113.7', baseDomain: 'apps.example.com' };

let restore: () => void;
beforeEach(() => {
  m.infra = { ...PUBLIC };
  for (const list of [m.did, m.asked, m.access, m.payloads, m.errors]) list.length = 0;
  for (const list of Object.values(m.says)) list.length = 0;
  m.answer = { code: 0, stdout: '{}', stderr: '' };
  m.person = undefined;
  delete process.env.REDIACC_YES;
  m.job = { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' };
  restore = installJobDeps((options) => {
    m.did.push('job');
    m.payloads.push(options.commandKind?.payload ?? '');
    return Promise.resolve(m.job as never);
  });
});
afterEach(() => {
  restore();
  delete process.env.REDIACC_YES;
});

async function rdc(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerInfraCommands(program.command('machine'), program);
  await program.parseAsync(['machine', 'infra', ...args], { from: 'user' });
}

const set = (...args: string[]) => rdc('set', 'm1', ...args);
const push = () => rdc('push', 'm1');
const answers = (answer: object) => {
  m.answer.stdout = `${JSON.stringify(answer)}\n`;
};

describe('machine infra set --private-address', () => {
  it('puts the address into the config, asks no machine, and names the push', async () => {
    await set('--private-address', ' 10.8.0.1 ');
    expect(m.errors).toEqual([]);
    expect(m.infra).toEqual({ ...PUBLIC, privateAddress: '10.8.0.1' });
    expect(m.did).toEqual(['config']);
    expect(m.says.info).toEqual(['The change counts on m1 after: rdc machine infra push m1']);
  });

  it.each(['none', ' None'])(
    'takes it away with %j and leaves the public address',
    async (none) => {
      m.infra.privateAddress = '10.8.0.1';
      await set('--private-address', none);
      expect(m.errors).toEqual([]);
      expect(m.infra).toEqual({ ...PUBLIC, privateAddress: undefined });
    }
  );

  it('keeps nothing in the config that is no address', async () => {
    await set('--private-address', 'vpn.example.com');
    expect(m.errors[0]?.message).toContain('Must be a valid IP address');
    expect(m.did).toEqual([]);
  });

  it('control: another option touches no private address and says nothing of a push', async () => {
    m.infra.privateAddress = '10.8.0.1';
    await set('--base-domain', 'other.example.com');
    expect(m.infra.privateAddress).toBe('10.8.0.1');
    expect(m.says.info).toEqual([]);
  });
});

describe('machine infra push with a private address', () => {
  beforeEach(() => {
    m.infra.privateAddress = '10.8.0.1';
  });

  it('asks the renet that the push runs, before anything is written there, and hands the address on', async () => {
    await push();
    expect(m.errors).toEqual([]);
    expect(m.did).toEqual(['asked', 'certificates', 'job']);
    expect(m.access).toEqual(['provision']);
    expect(JSON.parse(m.payloads[0])).toMatchObject({
      private_address: '10.8.0.1',
      public_ipv4: '203.0.113.7',
    });
    const [{ command, stdin }] = m.asked;
    expect(command).toContain('renet-knows:private-entry-1');
    expect(command).toContain(`'/opt/my renet/o'\\''brien/renet' proxy configure --check`);
    expect(JSON.parse(stdin ?? '')).toMatchObject({
      private_address: '10.8.0.1',
      public_ipv4: '203.0.113.7',
    });
  });

  it('says what the address means on the machine now', async () => {
    const says = ['This machine does not have the private address 10.8.0.1 now.', 'And one more.'];
    answers({ says });
    await push();
    expect(m.says.warn).toEqual(expect.arrayContaining(says));
    expect(m.did).toContain('job');
  });

  it('refuses for a renet that does not know the word, with the way to update it', async () => {
    m.answer = { code: KNOWS_NOT, stdout: '', stderr: '' };
    await push();
    expect(m.errors[0]).toBeInstanceOf(CliExitError);
    expect(m.errors[0].message).toContain('rdc machine setup m1');
    expect(m.did).toEqual(['asked']);
    expect(m.infra.privateAddress).toBe('10.8.0.1');
    expect(m.says.warn).toEqual([NOT_IN_FORCE]);
  });

  it('passes a refusal on in the words of the machine, and the config has none again', async () => {
    const refused =
      '10.8.0.1 is the public address of this machine, so it cannot be the private one';
    answers({ refused });
    await push();
    expect(m.errors.map((e) => e.message)).toEqual([refused]);
    expect(m.did).toEqual(['asked', 'config']);
    expect(m.infra).toEqual({ ...PUBLIC, privateAddress: undefined });
    expect(m.says.warn).toEqual([
      'm1 did not take the private address 10.8.0.1, so the config names none for it.',
    ]);
  });

  it('puts the address that the machine has back into the config after a refusal', async () => {
    m.infra.privateAddress = '8.8.4.4';
    answers({ refused: 'refused', private_address_now: '10.8.0.1' });
    await push();
    expect(m.infra.privateAddress).toBe('10.8.0.1');
    expect(m.says.warn).toEqual([
      'm1 did not take the private address 8.8.4.4 and keeps 10.8.0.1, so that one is in the config again.',
    ]);
  });

  it('leaves the config alone when the machine refuses the address that it has', async () => {
    answers({ refused: 'refused', private_address_now: '10.8.0.1' });
    await push();
    expect(m.did).toEqual(['asked']);
    expect(m.errors).toHaveLength(1);
  });

  it('pushes nothing when the machine gives no answer, and keeps the config', async () => {
    m.answer = { code: 1, stdout: '', stderr: 'no such thing' };
    await push();
    expect(m.errors[0].message).toContain('no such thing');
    expect(m.did).toEqual(['asked']);
    expect(m.infra.privateAddress).toBe('10.8.0.1');
    expect(m.says.warn).toEqual([NOT_IN_FORCE]);
  });

  it.each([
    ['a new one is said not to count yet', undefined, [NOT_IN_FORCE]],
    ['of the one that the machine has nothing is said', '10.8.0.1', []],
  ])('keeps the address when the push fails for another reason: %s', async (_what, now, says) => {
    m.job = { success: false, exitCode: 1, durationMs: 1, state: 'failed', error: 'no Docker' };
    answers({ private_address_now: now });
    await push();
    expect(m.errors[0].message).toContain('no Docker');
    expect(m.infra.privateAddress).toBe('10.8.0.1');
    expect(m.did).not.toContain('config');
    expect(m.says.warn.filter((text) => text.includes('config keeps'))).toEqual(says);
  });
});

describe('machine infra push without a private address', () => {
  const apps = '2 apps of this machine have private addresses.';
  const GOES =
    'This config names no private address for m1, and the push takes 10.8.0.1 away from it. To keep it, run first: rdc machine infra set m1 --private-address 10.8.0.1';
  const goes = () => answers({ says: [apps], private_address_now: '10.8.0.1' });

  it('says what goes and asks a person before the push, when apps are private there', async () => {
    goes();
    m.person = true;
    await push();
    expect(m.did).toEqual(['asked', `question after ${GOES} ${apps}`, 'certificates', 'job']);
    expect(JSON.parse(m.payloads[0])).not.toHaveProperty('private_address');
  });

  it('pushes nothing after a no, and claims no push', async () => {
    goes();
    m.person = false;
    await push();
    expect(m.did).not.toContain('job');
    expect(m.did).not.toContain('certificates');
    expect(m.says.success).toEqual([]);
    expect(m.says.info).toEqual(['Nothing was pushed. m1 keeps its private address.']);
  });

  it('ends without a terminal, and goes on there with --yes', async () => {
    goes();
    await push();
    expect(m.errors).toHaveLength(1);
    expect(m.did).toEqual(['asked']);
    process.env.REDIACC_YES = '1';
    m.errors.length = 0;
    await push();
    expect(m.errors).toEqual([]);
    expect(m.did).toContain('job');
  });

  it('asks as well when the address on the machine cannot be read, and an app can be private', async () => {
    answers({ says: [apps] });
    m.person = false;
    await push();
    expect(m.did).not.toContain('job');
    expect(m.says.warn).toContain(apps);
  });

  it('leaves the push out of a setup, whatever --yes says', async () => {
    goes();
    process.env.REDIACC_YES = '1';
    await expect(pushInfraConfig('m1', { onRefusal: 'warn' })).rejects.toThrow(
      'm1 keeps its private address, so its infra settings were not pushed.'
    );
    expect(m.did).toEqual(['asked']);
  });

  it('asks nothing when no app is private, and names the address that goes', async () => {
    answers({ private_address_now: '10.8.0.1' });
    await push();
    expect(m.errors).toEqual([]);
    expect(m.says.warn).toContain(GOES);
    expect(m.did).toContain('job');
  });

  it.each([
    ['no answer', 1, ''],
    ['an answer that is none', 0, 'x'],
  ])(
    'pushes nothing when a renet that knows private addresses gives %s',
    async (_what, code, stdout) => {
      m.answer = { code, stdout, stderr: '' };
      await push();
      expect(m.errors[0].message).toContain('nothing was pushed');
      expect(m.did).toEqual(['asked']);
      expect(m.says.warn).toEqual([]);
    }
  );

  it.each([
    ['does not know private addresses', { code: KNOWS_NOT, stdout: '', stderr: '' }],
    ['has none', { code: 0, stdout: '{}', stderr: '' }],
  ])('control: goes on without a word for a machine that %s', async (_what, answer) => {
    m.answer = answer;
    await push();
    expect(m.errors).toEqual([]);
    expect(m.says.warn.filter((text) => text.includes('private'))).toEqual([]);
    expect(m.did).toContain('job');
  });
});
