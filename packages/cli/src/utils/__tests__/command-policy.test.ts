/**
 * The CLI's decision step (command-policy.ts): a local run judged by `decide` through `enforce`,
 * with the local principal, the local-file policy (D24), the ancestry-verified env opt-ins and the
 * `--confirm-grand` retry. Driven here through `enforceResolvedTarget`, which shares every step
 * with the root hook (`enforceRootCommand`, command-policy-root.test.ts) but the target reading.
 */

import { CLI_CONTRACT, getCommand } from '@rediacc/shared/cli-contract';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  config: undefined as unknown,
  fileExists: true,
  adapter: null as null | {
    policyContext: () => Promise<unknown>;
    cachedPolicyContext?: () => Promise<unknown>;
  },
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: vi.fn(),
    getCurrentName: vi.fn(() => 'rediacc'),
    // The ops-VM test reads machines and datastores from the current config.
    getCurrent: vi.fn(() => Promise.resolve(state.config ?? null)),
    // A remote config's principal and policy come from its adapter's session (D2).
    getActiveRemoteAdapter: vi.fn(() => Promise.resolve(state.adapter)),
  },
}));

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    exists: vi.fn(() => Promise.resolve(state.fileExists)),
    load: vi.fn(() => Promise.resolve(state.config ?? {})),
  },
}));

vi.mock('../agent-guard.js', () => ({
  isAgentEnvironment: vi.fn(),
}));

vi.mock('../process-ancestry.js', () => ({
  isOverrideLegitimate: vi.fn(() => true),
  overrideOrigin: vi.fn(() => 'agent'),
  OVERRIDE_VAR_CLUSTER: 'REDIACC_ALLOW_CLUSTER_OPS',
  OVERRIDE_VAR_GRAND: 'REDIACC_ALLOW_GRAND_REPO',
}));

vi.mock('../../services/core/audit-log.js', () => ({
  auditLog: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) => {
    if (params) return `${key}:${JSON.stringify(params)}`;
    return key;
  },
}));

import { RemoteUnreachableError } from '../../adapters/remote-config-errors.js';
import {
  ServerE2eKeyUnavailableError,
  ServerInfoStatusError,
} from '../../services/account/account-client.js';
import { configService } from '../../services/config/config-resources.js';
import { ConfigServerError } from '../../services/config/config-server-client.js';
import { RemoteTokenRefreshError } from '../../services/config/device-token-refresh.js';
import { auditLog } from '../../services/core/audit-log.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../services/core/request-context.js';
import type { RepositoryConfig } from '../../types/index.js';
import { isAgentEnvironment } from '../agent-guard.js';
import { CliExitError } from '../cli-exit-error.js';
import {
  ACTION_RESOLVED_TARGETS,
  CMD,
  COMMAND_POLICIES,
  enforceResolvedTarget,
  enforceRootCommand,
  setConfirmGrand,
  validateRemotePath,
} from '../command-policy.js';
import {
  LOCAL_VM_COMMANDS,
  SESSION_OPTIONAL_COMMANDS,
  SESSION_RECOVERY_COMMANDS,
  WORKSTATION_ONLY_COMMANDS,
} from '../command-policy-session.js';
import { isOverrideLegitimate, overrideOrigin } from '../process-ancestry.js';

const mockIsAgent = vi.mocked(isAgentEnvironment);
const mockGetRepo = vi.mocked(configService.getRepository);
const mockIsOverrideLegitimate = vi.mocked(isOverrideLegitimate);
const mockOverrideOrigin = vi.mocked(overrideOrigin);
const mockAuditLog = vi.mocked(auditLog);

const GRAND: RepositoryConfig = { repositoryGuid: 'abc-123' };
const FORK: RepositoryConfig = {
  repositoryGuid: 'def-456',
  grandGuid: 'abc-123',
  parentGuid: 'abc-123',
};

/** term connect: grand-guarded, not destructive, so an opt-in alone clears it. */
const connect = (ref: string) => enforceResolvedTarget(CMD.TERM_CONNECT, { ref });
/** backup restore: grand-guarded and destructive, so an agent is asked to confirm. */
const restore = (ref: string) => enforceResolvedTarget(CMD.BACKUP_RESTORE, { ref });

/** The decision code a refusal carries first in its details. */
async function refusalCode(run: Promise<void>): Promise<unknown> {
  const error = await run.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(CliExitError);
  return (error as CliExitError).details?.[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  state.config = undefined;
  state.fileExists = true;
  state.adapter = null;
  mockIsOverrideLegitimate.mockReturnValue(true);
  mockOverrideOrigin.mockReturnValue('agent');
  setConfirmGrand(undefined);
  delete process.env.REDIACC_ALLOW_GRAND_REPO;
  delete process.env.REDIACC_ALLOW_CLUSTER_OPS;
});

afterEach(() => {
  setConfirmGrand(undefined);
  delete process.env.REDIACC_ALLOW_GRAND_REPO;
  delete process.env.REDIACC_ALLOW_CLUSTER_OPS;
});

describe('a human', () => {
  beforeEach(() => mockIsAgent.mockReturnValue(false));

  it('with no policy is allowed without resolving the target (an owner may run anything)', async () => {
    await expect(connect('mail')).resolves.toBeUndefined();
    expect(mockGetRepo).not.toHaveBeenCalled();
  });

  it('with no config file yet is judged with no policy', async () => {
    state.fileExists = false;
    await expect(connect('mail')).resolves.toBeUndefined();
  });

  it('is refused by a local-file policy that denies the command (D19, D24)', async () => {
    state.config = {
      policy: { version: 1, defaults: { commands: { allow: ['*'], deny: ['term connect'] } } },
    };
    mockGetRepo.mockResolvedValue(FORK);
    const error = await connect('mail').catch((e: unknown) => e);
    expect((error as CliExitError).details?.[0]).toBe('POLICY_DENIED');
    expect((error as Error).message).toContain('errors.agent.policyDenied');
  });

  it('is refused a fork on a machine that a local-file policy does not allow', async () => {
    const defaults = { commands: { allow: ['*'] }, machines: ['m1'] };
    state.config = { policy: { version: 1, defaults } };
    mockGetRepo.mockResolvedValue({ ...GRAND, placement: { machine: 'm1' } });
    const run = (...argv: string[]) => {
      const fork = new Command('fork').argument('<ref>').option('--tag <t>').option('--to <m>');
      fork.parse(['mail', '--tag', 't', ...argv], { from: 'user' });
      return enforceRootCommand('repo fork', getCommand('repo fork'), fork);
    };
    expect(await refusalCode(run('--to', 'm2'))).toBe('POLICY_DENIED');
    await expect(run('--to', 'm1')).resolves.toBeUndefined();
    await expect(run()).resolves.toBeUndefined();
  });

  it('is refused a grand by a local-file policy that leaves allowGrandRepos unset', async () => {
    state.config = { policy: { version: 1, defaults: { commands: { allow: ['*'] } } } };
    mockGetRepo.mockResolvedValue(GRAND);
    expect(await refusalCode(connect('mail'))).toBe('GRAND_REPO_DENIED');
  });

  it('control: a local-file policy that allows grand repos lets the human through, no opt-in asked', async () => {
    state.config = {
      policy: { version: 1, defaults: { commands: { allow: ['*'] }, allowGrandRepos: true } },
    };
    mockGetRepo.mockResolvedValue(GRAND);
    await expect(restore('mail')).resolves.toBeUndefined();
  });

  it('refuses a local-file policy whose deny rule names no live command', async () => {
    state.config = {
      policy: { version: 1, defaults: { commands: { allow: ['*'], deny: ['repo vanished'] } } },
    };
    await expect(connect('mail')).rejects.toThrow('repo vanished');
  });
});

describe('a remote config, judged as the session names its member (D2)', () => {
  const REMOTE = { remote: { storeId: 's', configId: 'c' } };
  /** An org with no policy document: the missing-policy default decides by role. */
  const NO_ORG_POLICY = { locked: [], ignoredLocked: [] };

  /** A fresh adapter whose session answers `principal` and `policy` (one per test: the session is memoized per adapter). */
  function session(principal: { orgRole: string; userEmail: string }, policy: unknown) {
    const policyContext = vi.fn(() => Promise.resolve({ principal, policy }));
    state.adapter = { policyContext };
    return policyContext;
  }

  beforeEach(() => {
    state.config = REMOTE;
    mockGetRepo.mockResolvedValue(FORK);
  });

  it('refuses a human member what the missing-policy default withholds from members', async () => {
    mockIsAgent.mockReturnValue(false);
    session({ orgRole: 'member', userEmail: 'm@example.com' }, NO_ORG_POLICY);
    expect(await refusalCode(connect('mail:t'))).toBe('POLICY_DENIED');
  });

  it('control: the same command from an owner session is allowed', async () => {
    mockIsAgent.mockReturnValue(false);
    session({ orgRole: 'owner', userEmail: 'o@example.com' }, NO_ORG_POLICY);
    await expect(connect('mail:t')).resolves.toBeUndefined();
  });

  it('refuses an agent acting for a member, even with a grand-repo opt-in', async () => {
    mockIsAgent.mockReturnValue(true);
    process.env.REDIACC_ALLOW_GRAND_REPO = '*';
    session({ orgRole: 'member', userEmail: 'm@example.com' }, NO_ORG_POLICY);
    expect(await refusalCode(connect('mail:t'))).toBe('POLICY_DENIED');
  });

  it("reads the policy's user tier by the session's email", async () => {
    mockIsAgent.mockReturnValue(false);
    const policy = {
      org: {
        version: 1,
        defaults: { commands: { allow: ['*'] } },
        users: { 'm@example.com': { commands: { allow: ['*'], deny: ['term connect'] } } },
      },
      locked: [],
      ignoredLocked: [],
    };
    session({ orgRole: 'member', userEmail: 'm@example.com' }, policy);
    expect(await refusalCode(connect('mail:t'))).toBe('POLICY_DENIED');
    session({ orgRole: 'member', userEmail: 'other@example.com' }, policy);
    await expect(connect('mail:t')).resolves.toBeUndefined();
  });

  it('opens the session once per adapter for a command judged twice', async () => {
    mockIsAgent.mockReturnValue(false);
    const asked = session({ orgRole: 'owner', userEmail: 'o@example.com' }, NO_ORG_POLICY);
    await connect('mail:t');
    await connect('mail:t');
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('refuses the run when the session cannot be opened (fail closed)', async () => {
    mockIsAgent.mockReturnValue(false);
    state.adapter = { policyContext: () => Promise.reject(new Error('server unreachable')) };
    await expect(connect('mail:t')).rejects.toThrow('server unreachable');
  });

  const REFUSED_WITHOUT_SESSION = [
    'config set',
    'config access add',
    'config delete',
    'config import-machine',
    'vault restore',
    'vault disable',
    'plan retire',
  ] as const;

  it.each(REFUSED_WITHOUT_SESSION)(
    "refuses a member's %s when the session cannot be opened",
    async (commandPath) => {
      mockIsAgent.mockReturnValue(false);
      state.adapter = { policyContext: () => Promise.reject(new Error('server unreachable')) };
      await expect(
        enforceRootCommand(commandPath, undefined, { opts: () => ({}) } as unknown as Command)
      ).rejects.toThrow('server unreachable');
    }
  );

  it('names only live contract commands in the refusal cases', () => {
    const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
    for (const path of REFUSED_WITHOUT_SESSION) expect(live).toContain(path);
  });

  /** `vault disable --local` as Commander parses it from the contract's own option flags. */
  function disableLocal(): Command {
    const entry = getCommand('vault disable');
    const command = new Command('disable').exitOverride();
    for (const option of entry?.options ?? []) command.option(option.flags);
    return command.parse(['--local'], { from: 'user' });
  }

  it('reads the --local form through the option the contract names', () => {
    expect(disableLocal().opts()).toEqual({ local: true });
  });

  const SESSION_NOT_ANSWERED: readonly [string, Error][] = [
    [
      'an unreachable server',
      new RemoteUnreachableError('https://acct.example', new TypeError('fetch failed')),
    ],
    [
      'a 5xx',
      new RemoteUnreachableError('https://acct.example', new ConfigServerError('bad gateway', 502)),
    ],
    ['a token that will not renew', new Error('token expired')],
    [
      'a server-info 500 (not a closed path)',
      new ServerE2eKeyUnavailableError('https://old.example', 'unreachable', {
        cause: new ServerInfoStatusError(500),
      }),
    ],
    [
      'a server-info that advertises no key',
      new ServerE2eKeyUnavailableError('https://old.example', 'no-key'),
    ],
    ['a renewal refused for another reason', new RemoteTokenRefreshError('token_expired', 'x')],
  ];

  it.each(SESSION_NOT_ANSWERED)(
    "refuses a member's vault disable --local on %s",
    async (_label, failure) => {
      mockIsAgent.mockReturnValue(false);
      state.adapter = { policyContext: () => Promise.reject(failure) };
      await expect(enforceRootCommand('vault disable', undefined, disableLocal())).rejects.toBe(
        failure
      );
    }
  );

  const SERVER_PATH_CLOSED: readonly [string, Error][] = [
    ['the store holds no such config (404)', new ConfigServerError('not found', 404)],
    ['the server refuses this account (403)', new ConfigServerError('forbidden', 403)],
    ...[401, 403, 404].map((status): [string, Error] => [
      `the stored host's server-info answers ${status}`,
      new ServerE2eKeyUnavailableError('https://old.example', 'unreachable', {
        cause: new ServerInfoStatusError(status),
      }),
    ]),
    ...['not_store_member', 'store_mismatch'].map((code): [string, Error] => [
      `the renewal is refused with ${code}`,
      new RemoteTokenRefreshError(code, 'refused'),
    ]),
  ];

  it.each(SERVER_PATH_CLOSED)(
    'leaves vault disable --local unjudged when %s',
    async (_label, failure) => {
      mockIsAgent.mockReturnValue(false);
      state.adapter = { policyContext: () => Promise.reject(failure) };
      await expect(
        enforceRootCommand('vault disable', undefined, disableLocal())
      ).resolves.toBeUndefined();
    }
  );

  it.each([...SESSION_RECOVERY_COMMANDS])(
    'control: leaves the recovery command %s unjudged when the session cannot be opened',
    async (commandPath) => {
      mockIsAgent.mockReturnValue(true);
      state.adapter = { policyContext: () => Promise.reject(new Error('token expired')) };
      await expect(
        enforceRootCommand(commandPath, undefined, {} as Command)
      ).resolves.toBeUndefined();
    }
  );

  it.each([...WORKSTATION_ONLY_COMMANDS])(
    'never opens the remote session for the workstation-only command %s',
    async (commandPath) => {
      mockIsAgent.mockReturnValue(false);
      const policyContext = vi.fn(() => Promise.reject(new Error('device login tied elsewhere')));
      state.adapter = { policyContext };
      await expect(
        enforceRootCommand(commandPath, undefined, { opts: () => ({}) } as unknown as Command)
      ).resolves.toBeUndefined();
      expect(policyContext).not.toHaveBeenCalled();
    }
  );

  // vm:check A2.3 (2026-11-27): `ops status` and `config current` on a remote config whose login was tied to another address died with the renewal refusal before their actions ran.
  it.each(['ops status', 'ops check', 'config current', 'version'])(
    'runs the read-only local verb %s on a remote config whose token cannot be renewed',
    async (commandPath) => {
      mockIsAgent.mockReturnValue(false);
      state.config = { remote: { storeId: 's', configId: 'c', apiUrl: 'https://acct.example' } };
      const refusal = new RemoteTokenRefreshError('login_ip_mismatch', 'tied to another address');
      const policyContext = vi.fn(() => Promise.reject(refusal));
      state.adapter = { policyContext };
      await expect(
        enforceRootCommand(commandPath, undefined, { opts: () => ({}) } as unknown as Command)
      ).resolves.toBeUndefined();
      expect(policyContext).not.toHaveBeenCalled();
    }
  );

  // Bench round 5 (2026-12-23): `auth logout` exited 1 once the store of the config was deleted.
  it.each([
    ['a deleted store', new RemoteTokenRefreshError('store_mismatch', 'not your store')],
    ['an unreachable server', new Error('server unreachable')],
  ])('auth logout runs on %s and never opens the session', async (_label, failure) => {
    mockIsAgent.mockReturnValue(false);
    const policyContext = vi.fn(() => Promise.reject(failure));
    state.adapter = { policyContext };
    await expect(
      enforceRootCommand('auth logout', getCommand('auth logout'), new Command('logout'))
    ).resolves.toBeUndefined();
    expect(policyContext).not.toHaveBeenCalled();
  });

  it('auth logout runs though the org policy denies it; control: auth login is still judged', async () => {
    mockIsAgent.mockReturnValue(false);
    const deny = {
      org: {
        version: 1,
        defaults: { commands: { allow: ['*'], deny: ['auth logout', 'auth login'] } },
      },
      locked: [],
      ignoredLocked: [],
    };
    const opened = session({ orgRole: 'member', userEmail: 'm@example.com' }, deny);
    const run = (path: string) =>
      enforceRootCommand(path, getCommand(path), new Command(path.split(' ')[1]));
    await expect(run('auth logout')).resolves.toBeUndefined();
    expect(opened).not.toHaveBeenCalled();
    expect(await refusalCode(run('auth login'))).toBe('POLICY_DENIED');
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('control: a command that reads the store still opens the session and meets the refusal', async () => {
    mockIsAgent.mockReturnValue(false);
    state.config = { remote: { storeId: 's', configId: 'c', apiUrl: 'https://acct.example' } };
    const refusal = new RemoteTokenRefreshError('login_ip_mismatch', 'tied to another address');
    state.adapter = { policyContext: () => Promise.reject(refusal) };
    await expect(
      enforceRootCommand('machine list', undefined, { opts: () => ({}) } as unknown as Command)
    ).rejects.toBe(refusal);
  });

  // Operator 2026-11-30 (item #79b7e92e): `ops up --basic` under the production default config, whose login was tied to another address, failed POLICY_UNJUDGED and brought no VM up.
  describe('a local ops VM verb', () => {
    const REMOTE = { remote: { storeId: 's', configId: 'c', apiUrl: 'https://acct.example' } };
    const unrenewable = () =>
      new RemoteTokenRefreshError('login_ip_mismatch', 'tied to another address');
    const run = (commandPath: string) =>
      enforceRootCommand(commandPath, undefined, { opts: () => ({}) } as unknown as Command);

    beforeEach(() => {
      mockIsAgent.mockReturnValue(false);
      state.config = REMOTE;
    });

    it.each(['ops status', ...LOCAL_VM_COMMANDS])(
      'runs %s on a remote config whose session cannot be opened, never asking it',
      async (commandPath) => {
        const policyContext = vi.fn(() => Promise.reject(unrenewable()));
        const cachedPolicyContext = vi.fn(() => Promise.resolve(undefined));
        state.adapter = { policyContext, cachedPolicyContext };
        await expect(run(commandPath)).resolves.toBeUndefined();
        expect(policyContext).not.toHaveBeenCalled();
        expect(cachedPolicyContext).not.toHaveBeenCalled();
      }
    );

    it.each([...LOCAL_VM_COMMANDS])(
      'is not refused by the member policy of the active config (%s)',
      async (commandPath) => {
        const denying = {
          org: { version: 1, defaults: { commands: { allow: ['*'], deny: [commandPath] } } },
        };
        const policyContext = vi.fn(() =>
          Promise.resolve({ principal: { orgRole: 'member', userEmail: 'm@x' }, policy: denying })
        );
        state.adapter = { policyContext };
        await expect(run(commandPath)).resolves.toBeUndefined();
        expect(policyContext).not.toHaveBeenCalled();
      }
    );

    it('runs for an agent too, which meets only the agent rules', async () => {
      mockIsAgent.mockReturnValue(true);
      state.adapter = { policyContext: () => Promise.reject(unrenewable()) };
      await expect(run('ops up')).resolves.toBeUndefined();
    });

    it.each(['machine list', 'machine setup', 'repo list'])(
      'control: the machine command %s under the same config still opens the session and is refused',
      async (commandPath) => {
        const refusal = unrenewable();
        const policyContext = vi.fn(() => Promise.reject(refusal));
        state.adapter = { policyContext };
        await expect(run(commandPath)).rejects.toBe(refusal);
        expect(policyContext).toHaveBeenCalledTimes(1);
      }
    );

    it('names only live ops commands, none of them session-optional', () => {
      const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
      for (const path of LOCAL_VM_COMMANDS) {
        expect(live).toContain(path);
        expect(path.startsWith('ops ')).toBe(true);
        expect(SESSION_OPTIONAL_COMMANDS).not.toContain(path);
      }
    });
  });

  it('names only live commands as workstation-only', () => {
    const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
    for (const path of WORKSTATION_ONLY_COMMANDS) expect(live).toContain(path);
  });

  // Review df48a12a.1: a verb that changes the workstation or reaches machines is still judged by the member policy, with the one this device recorded when the session cannot be opened.
  describe('a session-optional workstation verb', () => {
    const REMOTE_ON_ACCT = {
      remote: { storeId: 's', configId: 'c', apiUrl: 'https://acct.example' },
    };
    const MEMBER = { orgRole: 'member', userEmail: 'm@example.com' };
    const allowing = { org: { version: 1, defaults: { commands: { allow: ['*'] } } } };
    const denying = {
      org: { version: 1, defaults: { commands: { allow: ['*'], deny: ['feedback report'] } } },
    };
    const unrenewable = () =>
      new RemoteTokenRefreshError('login_ip_mismatch', 'tied to another address');
    const run = (commandPath: string) =>
      enforceRootCommand(commandPath, undefined, { opts: () => ({}) } as unknown as Command);

    /** An adapter whose session fails with `failure` and whose token file recorded `kept`. */
    function offline(failure: Error, kept: unknown) {
      const policyContext = vi.fn(() => Promise.reject(failure));
      const cachedPolicyContext = vi.fn(() => Promise.resolve(kept));
      state.adapter = { policyContext, cachedPolicyContext };
      return { policyContext, cachedPolicyContext };
    }

    beforeEach(() => {
      mockIsAgent.mockReturnValue(false);
      state.config = REMOTE_ON_ACCT;
    });

    it.each([...SESSION_OPTIONAL_COMMANDS])(
      'still opens the session for %s (it is not workstation-only)',
      async (commandPath) => {
        expect(WORKSTATION_ONLY_COMMANDS).not.toContain(commandPath);
        const policyContext = vi.fn(() => Promise.resolve({ principal: MEMBER, policy: allowing }));
        state.adapter = { policyContext };
        await expect(run(commandPath)).resolves.toBeUndefined();
        expect(policyContext).toHaveBeenCalledTimes(1);
      }
    );

    it('runs feedback report with an unrenewable token when the recorded member policy allows it', async () => {
      const { cachedPolicyContext } = offline(unrenewable(), {
        principal: MEMBER,
        policy: allowing,
      });
      await expect(run('feedback report')).resolves.toBeUndefined();
      expect(cachedPolicyContext).toHaveBeenCalledTimes(1);
    });

    it('refuses feedback report with an unrenewable token when the recorded member policy denies it', async () => {
      offline(unrenewable(), { principal: MEMBER, policy: denying });
      expect(await refusalCode(run('feedback report'))).toBe('POLICY_DENIED');
    });

    it('refuses feedback report on an unreachable server when the recorded member policy denies it', async () => {
      offline(new RemoteUnreachableError('https://acct.example', new TypeError('fetch failed')), {
        principal: MEMBER,
        policy: denying,
      });
      expect(await refusalCode(run('feedback report'))).toBe('POLICY_DENIED');
    });

    it('fails closed for feedback report with an unrenewable token and no recorded judgement', async () => {
      offline(unrenewable(), undefined);
      const error = await run('feedback report').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CliExitError);
      expect((error as CliExitError).details?.[0]).toBe('POLICY_UNJUDGED');
      expect((error as Error).message).toContain('errors.agent.policyUnjudged');
      expect((error as Error).message).toContain('tied to another address');
    });

    it('never stands the record in for an account the server says left the store', async () => {
      const left = new RemoteTokenRefreshError('not_store_member', 'not a member');
      const { cachedPolicyContext } = offline(left, { principal: MEMBER, policy: allowing });
      await expect(run('feedback report')).rejects.toBe(left);
      expect(cachedPolicyContext).not.toHaveBeenCalled();
    });

    it('never stands the record in for a failure that is not a session outage', async () => {
      const broken = new Error('The config server named no org role');
      offline(broken, { principal: MEMBER, policy: allowing });
      await expect(run('feedback report')).rejects.toBe(broken);
    });

    // vm:check 2026-11-27 (item #e7bba8d5): `config init e2e-cli` under a remote default config whose token was tied to another address failed POLICY_UNJUDGED and wrote nothing.
    describe('config init <name>, which creates a fresh local config', () => {
      const init = (args: string[]) =>
        enforceRootCommand('config init', undefined, {
          opts: () => ({}),
          args,
        } as unknown as Command);

      it('is judged by the recorded member policy when the session cannot be opened, and allowed by it', async () => {
        const { policyContext, cachedPolicyContext } = offline(unrenewable(), {
          principal: MEMBER,
          policy: allowing,
        });
        await expect(init(['e2e-cli'])).resolves.toBeUndefined();
        expect(policyContext).toHaveBeenCalledTimes(1);
        expect(cachedPolicyContext).toHaveBeenCalledTimes(1);
      });

      it('is refused when the recorded member policy denies config init', async () => {
        const denyingInit = {
          org: { version: 1, defaults: { commands: { allow: ['*'], deny: ['config init'] } } },
        };
        offline(unrenewable(), { principal: MEMBER, policy: denyingInit });
        expect(await refusalCode(init(['e2e-cli']))).toBe('POLICY_DENIED');
      });

      it("is refused by the active config's member policy when the session opens", async () => {
        const denyingInit = {
          org: { version: 1, defaults: { commands: { allow: ['*'], deny: ['config init'] } } },
        };
        state.adapter = {
          policyContext: () => Promise.resolve({ principal: MEMBER, policy: denyingInit }),
        };
        expect(await refusalCode(init(['e2e-cli']))).toBe('POLICY_DENIED');
      });

      it('control: passes when the member policy has no deny rule for config init', async () => {
        state.adapter = {
          policyContext: () => Promise.resolve({ principal: MEMBER, policy: allowing }),
        };
        await expect(init(['e2e-cli'])).resolves.toBeUndefined();
      });

      it('fails closed when the member policy cannot be read and none was recorded', async () => {
        offline(unrenewable(), undefined);
        const error = await init(['e2e-cli']).catch((e: unknown) => e);
        expect((error as CliExitError).details?.[0]).toBe('POLICY_UNJUDGED');
      });

      it('control: under a local active config it is judged as the owner of the new config', async () => {
        state.config = { version: 3 } as typeof state.config;
        const policyContext = vi.fn();
        state.adapter = { policyContext };
        await expect(init(['e2e-cli'])).resolves.toBeUndefined();
        expect(policyContext).not.toHaveBeenCalled();
      });

      it('is allowed for an agent too when the recorded member policy allows it', async () => {
        mockIsAgent.mockReturnValue(true);
        offline(unrenewable(), { principal: MEMBER, policy: allowing });
        await expect(init(['e2e-cli'])).resolves.toBeUndefined();
      });

      it('control: the bare form re-initializes the active config and still fails closed', async () => {
        offline(unrenewable(), undefined);
        const error = await init([]).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(CliExitError);
        expect((error as CliExitError).details?.[0]).toBe('POLICY_UNJUDGED');
      });

      it('control: the bare form is still refused by a member policy that denies it', async () => {
        const denyingInit = {
          org: { version: 1, defaults: { commands: { allow: ['*'], deny: ['config init'] } } },
        };
        state.adapter = {
          policyContext: () => Promise.resolve({ principal: MEMBER, policy: denyingInit }),
        };
        expect(await refusalCode(init([]))).toBe('POLICY_DENIED');
      });
    });

    it('names only live commands as session-optional', () => {
      const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
      for (const path of SESSION_OPTIONAL_COMMANDS) expect(live).toContain(path);
    });
  });

  it('names only live commands as recovery commands, re-enrollment and auth login among them', () => {
    const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
    for (const path of SESSION_RECOVERY_COMMANDS) expect(live).toContain(path);
    expect(SESSION_RECOVERY_COMMANDS).toContain('vault enable');
    expect(SESSION_RECOVERY_COMMANDS).toContain('auth login');
  });
});

describe('an agent on a grand-guarded command', () => {
  beforeEach(() => mockIsAgent.mockReturnValue(true));

  it('is refused a grand with no opt-in, with the fork-first message', async () => {
    mockGetRepo.mockResolvedValue(GRAND);
    const error = await connect('mail').catch((e: unknown) => e);
    expect((error as CliExitError).details?.[0]).toBe('AGENT_OPT_IN_MISSING');
    expect((error as Error).message).toBe('errors.agent.grandGuard:{"name":"mail"}');
  });

  it('is let through on a fork', async () => {
    mockGetRepo.mockResolvedValue(FORK);
    await expect(connect('mail:t')).resolves.toBeUndefined();
  });

  it.each([
    [[], undefined],
    [['--cold'], 'AGENT_OPT_IN_MISSING'],
    [['--accept-identity-change'], 'AGENT_OPT_IN_MISSING'],
  ])('is judged for a backup of a grand by what the run changes: %o', async (given, code) => {
    mockGetRepo.mockResolvedValue(GRAND);
    const entry = getCommand('backup snapshot');
    const command = new Command('snapshot').exitOverride().argument('<repo-ref>');
    for (const option of entry?.options ?? []) command.option(option.flags);
    command.parse(['mail', ...given], { from: 'user' });
    const judged = enforceRootCommand('backup snapshot', entry, command);
    if (code) expect(await refusalCode(judged)).toBe(code);
    else await expect(judged).resolves.toBeUndefined();
  });

  it('is refused a repo the config does not name: unresolved counts as grand (fail closed)', async () => {
    mockGetRepo.mockResolvedValue(undefined);
    expect(await refusalCode(connect('nothere'))).toBe('AGENT_OPT_IN_MISSING');
  });

  it.each([
    ['*', 'mail'],
    ['mail', 'mail'],
    ['web,mail,db', 'mail'],
    [' web , mail ', 'mail'],
    ['web,*', 'mail'],
  ])('honours REDIACC_ALLOW_GRAND_REPO=%j for %s', async (value, ref) => {
    process.env.REDIACC_ALLOW_GRAND_REPO = value;
    mockGetRepo.mockResolvedValue(GRAND);
    await expect(connect(ref)).resolves.toBeUndefined();
  });

  it.each([
    ['web', 'mail'],
    ['web,db', 'mail'],
    ['Mail', 'mail'],
  ])('refuses with REDIACC_ALLOW_GRAND_REPO=%j for %s', async (value, ref) => {
    process.env.REDIACC_ALLOW_GRAND_REPO = value;
    mockGetRepo.mockResolvedValue(GRAND);
    expect(await refusalCode(connect(ref))).toBe('AGENT_OPT_IN_MISSING');
  });

  it('names an opt-in the agent set itself', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail';
    mockIsOverrideLegitimate.mockReturnValue(false);
    mockGetRepo.mockResolvedValue(GRAND);
    await expect(connect('mail')).rejects.toThrow('errors.agent.grandGuardOverride:');
  });

  it('names an opt-in whose origin cannot be verified on this platform', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail';
    mockIsOverrideLegitimate.mockReturnValue(false);
    mockOverrideOrigin.mockReturnValue('unverified');
    mockGetRepo.mockResolvedValue(GRAND);
    await expect(connect('mail')).rejects.toThrow('errors.agent.grandGuardUnverified:');
  });

  it('is asked to confirm a destructive command on a grand even with the opt-in (D21)', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail';
    mockGetRepo.mockResolvedValue(GRAND);
    const error = await restore('mail').catch((e: unknown) => e);
    expect((error as CliExitError).details?.[0]).toBe('CONFIRMATION_REQUIRED');
    expect((error as Error).message).toContain('errors.agent.confirmationRequired:');
    expect((error as Error).message).toContain('"value":"mail"');
    expect((error as CliExitError).details?.[2]).toBe('--confirm-grand mail');
  });

  it('control: --confirm-grand naming the repo confirms it', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail';
    mockGetRepo.mockResolvedValue(GRAND);
    setConfirmGrand('mail');
    await expect(restore('mail')).resolves.toBeUndefined();
  });

  it('a --confirm-grand naming another repo confirms nothing', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail';
    mockGetRepo.mockResolvedValue(GRAND);
    setConfirmGrand('web');
    expect(await refusalCode(restore('mail'))).toBe('CONFIRMATION_REQUIRED');
  });

  it('a --confirm-grand does not stand in for the opt-in', async () => {
    mockGetRepo.mockResolvedValue(GRAND);
    setConfirmGrand('mail');
    expect(await refusalCode(restore('mail'))).toBe('AGENT_OPT_IN_MISSING');
  });
});

describe('ops VM exemption (operator ruling 2026-10-15)', () => {
  const config = {
    resources: {
      machines: {
        'ops-worker': { ip: '192.168.111.11', user: 'muhammed' },
        'ops-worker-prod': { ip: '203.0.113.7', user: 'root' },
        'edge-112': { ip: '192.168.112.11', user: 'muhammed' },
      },
      datastores: { 'ops-pool': {} },
    },
    state: { datastores: { 'ops-pool': { attachedTo: 'ops-worker' } } },
  };
  const grandOn = (placement: RepositoryConfig['placement']): RepositoryConfig => ({
    repositoryGuid: 'abc-123',
    placement,
  });

  beforeEach(() => {
    mockIsAgent.mockReturnValue(true);
    state.config = config;
  });

  it('allows a grand-guarded change to a grand placed on an ops VM', async () => {
    mockGetRepo.mockResolvedValue(grandOn({ machine: 'ops-worker' }));
    await expect(connect('vmcheck-base')).resolves.toBeUndefined();
    await expect(restore('vmcheck-base')).resolves.toBeUndefined();
  });

  it('allows a grand on a datastore attached to an ops VM', async () => {
    mockGetRepo.mockResolvedValue(grandOn({ datastore: 'ops-pool' }));
    await expect(connect('vmcheck-base')).resolves.toBeUndefined();
  });

  it('still refuses an ops-looking machine name on a production address', async () => {
    mockGetRepo.mockResolvedValue(grandOn({ machine: 'ops-worker-prod' }));
    expect(await refusalCode(connect('mail'))).toBe('AGENT_OPT_IN_MISSING');
  });

  it('still refuses an address just outside the ops range', async () => {
    mockGetRepo.mockResolvedValue(grandOn({ machine: 'edge-112' }));
    expect(await refusalCode(connect('mail'))).toBe('AGENT_OPT_IN_MISSING');
  });

  it('still refuses a grand with no recorded placement', async () => {
    mockGetRepo.mockResolvedValue(grandOn(undefined));
    expect(await refusalCode(connect('mail'))).toBe('AGENT_OPT_IN_MISSING');
  });
});

describe('repo admin orphan delete: the machine marker decides grand or fork', () => {
  const GUID = '260f0a05-1111-4222-8333-444455556666';
  const orphan = (machine: string, isFork: boolean) =>
    enforceResolvedTarget(CMD.REPO_ADMIN_ORPHAN_DELETE, {
      machine,
      identified: { name: GUID, state: isFork ? 'fork' : 'grand' },
    });
  const machines = (ip: string) => {
    state.config = { resources: { machines: { box: { ip } } } };
  };

  beforeEach(() => mockIsAgent.mockReturnValue(true));

  it('lets an agent delete an orphan the machine marks as a fork', async () => {
    machines('203.0.113.7');
    await expect(orphan('box', true)).resolves.toBeUndefined();
    expect(mockGetRepo).not.toHaveBeenCalled();
  });

  it('lets an agent delete a non-fork orphan on a machine inside the ops fleet network', async () => {
    machines('192.168.111.11');
    await expect(orphan('box', false)).resolves.toBeUndefined();
  });

  it('refuses the same delete on a machine outside the ops fleet network', async () => {
    machines('203.0.113.7');
    await expect(orphan('box', false)).rejects.toThrow('errors.agent.grandGuard');
  });

  it('control: the opt-in naming the GUID lets it through', async () => {
    machines('203.0.113.7');
    process.env.REDIACC_ALLOW_GRAND_REPO = GUID;
    await expect(orphan('box', false)).resolves.toBeUndefined();
  });
});

describe('cluster operations (REDIACC_ALLOW_CLUSTER_OPS)', () => {
  const join = (cluster: string | undefined) =>
    enforceResolvedTarget(CMD.CLUSTER_JOIN, cluster ? { subject: cluster } : {});

  beforeEach(() => mockIsAgent.mockReturnValue(true));

  it('refuses an agent with no cluster opt-in', async () => {
    await expect(join('prod')).rejects.toThrow('errors.agent.clusterOpBlocked');
  });

  it('allows a named cluster and audits the honoured opt-in', async () => {
    process.env.REDIACC_ALLOW_CLUSTER_OPS = 'prod';
    await expect(join('prod')).resolves.toBeUndefined();
    expect(mockAuditLog).toHaveBeenCalledOnce();
    expect(mockAuditLog.mock.calls[0]?.[1]).toMatchObject({
      command: 'cluster join',
      paths: ['prod'],
      outcome: 'ok',
    });
  });

  it('a name-list opt-in does not unlock a different cluster', async () => {
    process.env.REDIACC_ALLOW_CLUSTER_OPS = 'staging';
    await expect(join('prod')).rejects.toThrow('errors.agent.clusterOpBlocked');
    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('a named opt-in does not cover a command that names no cluster; `*` does', async () => {
    process.env.REDIACC_ALLOW_CLUSTER_OPS = 'prod';
    await expect(join(undefined)).rejects.toThrow('errors.agent.clusterOpBlocked');
    process.env.REDIACC_ALLOW_CLUSTER_OPS = '*';
    await expect(join(undefined)).resolves.toBeUndefined();
  });

  it('refuses an opt-in the agent set itself', async () => {
    process.env.REDIACC_ALLOW_CLUSTER_OPS = '*';
    mockIsOverrideLegitimate.mockReturnValue(false);
    await expect(join('prod')).rejects.toThrow('errors.agent.clusterOpBlocked');
  });

  it('judges cluster rehearse as cluster fork', async () => {
    const rehearse = () => enforceResolvedTarget('cluster rehearse', { subject: 'prod' });
    await expect(rehearse()).rejects.toThrow(
      'errors.agent.clusterOpBlocked:{"command":"cluster fork"}'
    );
    process.env.REDIACC_ALLOW_CLUSTER_OPS = 'prod';
    await expect(rehearse()).resolves.toBeUndefined();
  });

  it('control: a human runs a cluster operation with no opt-in', async () => {
    mockIsAgent.mockReturnValue(false);
    await expect(join('prod')).resolves.toBeUndefined();
  });
});

describe('enforceResolvedTarget boundaries', () => {
  it('refuses a command the root hook judges (not on ACTION_RESOLVED_TARGETS)', async () => {
    mockIsAgent.mockReturnValue(false);
    await expect(enforceResolvedTarget(CMD.REPO_UP, { ref: 'mail' })).rejects.toThrow(
      'judged by the root hook'
    );
  });

  it('judges nothing inside an executor request (the executor already did)', async () => {
    mockIsAgent.mockReturnValue(true);
    mockGetRepo.mockResolvedValue(GRAND);
    const inRequest = runInRequestContext(
      {
        output: createOutputState(),
        stdout: [],
        stderr: [],
        config: createRequestConfigScope({} as never),
      },
      () => connect('mail')
    );
    await expect(inRequest).resolves.toBeUndefined();
    expect(mockGetRepo).not.toHaveBeenCalled();
  });

  it('every listed command carries a reason, and every judgedAs names a guarded command', () => {
    for (const [path, { reason, judgedAs }] of ACTION_RESOLVED_TARGETS) {
      expect(reason.length, path).toBeGreaterThan(10);
      if (judgedAs) expect(COMMAND_POLICIES.has(judgedAs as never), path).toBe(true);
    }
  });
});

describe('validateRemotePath', () => {
  it('accepts valid relative paths', () => {
    expect(() => validateRemotePath('data')).not.toThrow();
    expect(() => validateRemotePath('data/sub')).not.toThrow();
    expect(() => validateRemotePath('./data')).not.toThrow();
  });

  it('rejects ../ traversal', () => {
    expect(() => validateRemotePath('../etc')).toThrow('errors.sync.pathTraversalBlocked');
    expect(() => validateRemotePath('data/../../etc')).toThrow('errors.sync.pathTraversalBlocked');
  });

  it('rejects absolute paths', () => {
    expect(() => validateRemotePath('/etc/passwd')).toThrow('errors.sync.absolutePathBlocked');
  });
});

describe('policy consistency', () => {
  it('every forkBlocked entry also has grandGuard', () => {
    for (const [cmd, policy] of COMMAND_POLICIES) {
      if (policy.forkBlocked) {
        expect(policy.grandGuard, `${cmd} is forkBlocked but not grandGuard`).toBe(true);
      }
    }
  });

  it('all CMD values are unique', () => {
    const values = Object.values(CMD);
    expect(new Set(values).size).toBe(values.length);
  });

  it('every CMD value has a policy entry', () => {
    for (const [key, value] of Object.entries(CMD)) {
      expect(COMMAND_POLICIES.has(value), `${key} (${value}) missing from COMMAND_POLICIES`).toBe(
        true
      );
    }
  });
});
