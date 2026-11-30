/**
 * `repo create` by a local agent, judged by decide()'s create rule (rule 7, `createsGrand` in
 * command-metadata.ts) in the root `preAction` hook, before the action runs. The rule replaced
 * the action's own ancestry-keyed create-gate, so this file is the proof that the CLI still
 * refuses an agent creating a grand repo: with no opt-in, with an opt-in naming another repo, and
 * with an opt-in the agent set itself; and that the human-set opt-in naming the repo, a wildcard,
 * and an ops-VM placement (a machine, or a datastore attached to one) still let it through.
 *
 * Driven through `createCli` with the real contract binding of `<name>` and the real ops-VM
 * predicate (ops-vm.ts) reading the fixture config below.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  isAgent: vi.fn(() => true),
  legit: vi.fn((_name?: string) => true),
  reached: vi.fn(),
}));

vi.mock('../agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agent-guard.js')>()),
  isAgentEnvironment: m.isAgent,
}));
vi.mock('../process-ancestry.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../process-ancestry.js')>()),
  isOverrideLegitimate: m.legit,
  isAncestryVerificationAvailable: vi.fn(() => true),
}));
// The machine form's first step after the hook: reaching it means the hook let the create through.
vi.mock('../../commands/_validate.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../commands/_validate.js')>()),
  assertMachineExists: vi.fn(() => {
    m.reached();
    throw new Error('REACHED the action');
  }),
}));

// `ops-worker` and `ops-ds-host` sit on the ops fleet's network, `prod-1` does not; `ops-ceph` is a cluster datastore attached to an ops VM, which stays protected.
const CONFIG = {
  resources: {
    machines: {
      'prod-1': { ip: '10.0.0.5', user: 'root' },
      'ops-worker': { ip: '192.168.111.11', user: 'dev' },
      'ops-ds-host': { ip: '192.168.111.12', user: 'dev' },
    },
    datastores: {
      'ops-pool': {
        backend: { kind: 'local', machine: 'ops-ds-host', path: '/mnt/pool' },
      },
      'prod-pool': {
        backend: { kind: 'local', machine: 'prod-1', path: '/mnt/pool' },
      },
      'ops-ceph': {
        cluster: 'ops-k8s',
        backend: { kind: 'local', machine: 'ops-worker', path: '/x' },
      },
    },
  },
  state: {
    datastores: {
      'ops-pool': { attachedTo: 'ops-ds-host' },
      'prod-pool': { attachedTo: 'prod-1' },
      'ops-ceph': { attachedTo: 'ops-worker' },
    },
  },
};

const { createCli } = await import('../../cli.js');
const { configService } = await import('../../services/config/config-resources.js');
const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const { t } = await import('../../i18n/index.js');
const { CMD, enforceResolvedTarget } = await import('../command-policy.js');

class Exited extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`);
  }
}

const saved = { ...process.env };
let out = '';
beforeEach(() => {
  delete process.env.REDIACC_ALLOW_GRAND_REPO;
  delete process.env.REDIACC_ALLOW_CLUSTER_OPS;
  m.isAgent.mockReturnValue(true);
  m.legit.mockReturnValue(true);
  vi.spyOn(configFileStorage, 'exists').mockResolvedValue(false);
  vi.spyOn(configService, 'getRepository').mockResolvedValue(undefined);
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(
    CONFIG as unknown as Awaited<ReturnType<typeof configService.getCurrent>>
  );
  out = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process, 'exit').mockImplementation((code?: unknown) => {
    throw new Exited(code as number | undefined);
  });
});
afterEach(() => {
  process.env = { ...saved };
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const run = (args: string[]) =>
  createCli()
    .parseAsync(['node', 'rdc', '-o', 'json', ...args])
    .catch((e: unknown) => e);

interface Envelope {
  errors?: { message?: string; details?: unknown[] }[];
}

const envelope = (): Envelope => (out.trim() ? (JSON.parse(out) as Envelope) : {});

/** The decision code of the refusal envelope, or undefined when the hook let the command through. */
const decisionCode = (): unknown => envelope().errors?.[0]?.details?.[0];

describe('a local agent creating a grand repo', () => {
  it('is refused in the hook with no opt-in, naming repo creation, and the action never runs', async () => {
    await run(['repo', 'create', 'shop', '-m', 'prod-1', '--size', '1G']);
    expect(decisionCode()).toBe('AGENT_OPT_IN_MISSING');
    expect(envelope().errors?.[0]?.message).toBe(t('errors.agent.createGuard', { name: 'shop' }));
    expect(m.reached).not.toHaveBeenCalled();
  });

  it('is refused when the human-set opt-in names another repo', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'mail,web';
    await run(['repo', 'create', 'shop', '-m', 'prod-1', '--size', '1G']);
    expect(decisionCode()).toBe('AGENT_OPT_IN_MISSING');
    expect(m.reached).not.toHaveBeenCalled();
  });

  it('is refused when the agent set the opt-in itself, with the override text', async () => {
    process.env.REDIACC_ALLOW_GRAND_REPO = 'shop';
    m.legit.mockReturnValue(false);
    await run(['repo', 'create', 'shop', '-m', 'prod-1', '--size', '1G']);
    expect(decisionCode()).toBe('AGENT_OPT_IN_MISSING');
    expect(envelope().errors?.[0]?.message).toBe(
      t('errors.agent.createGuardOverride', {
        name: 'shop',
        platform: process.platform,
      })
    );
    expect(m.reached).not.toHaveBeenCalled();
  });

  it('is refused on a datastore attached to a production machine', async () => {
    await run(['repo', 'create', 'shop', '--datastore', 'prod-pool', '--size', '1G']);
    expect(decisionCode()).toBe('AGENT_OPT_IN_MISSING');
  });

  it('is refused on a cluster datastore, even one attached to an ops VM', async () => {
    await run(['repo', 'create', 'shop', '--datastore', 'ops-ceph']);
    expect(decisionCode()).toBe('AGENT_OPT_IN_MISSING');
  });

  it('reaches the action with a human-set opt-in naming the repo, or a wildcard', async () => {
    for (const optIn of ['shop', 'mail,shop', '*']) {
      out = '';
      m.reached.mockClear();
      process.env.REDIACC_ALLOW_GRAND_REPO = optIn;
      await run(['repo', 'create', 'shop', '-m', 'prod-1', '--size', '1G']);
      expect(out).not.toContain('AGENT_OPT_IN_MISSING');
      expect(m.reached).toHaveBeenCalled();
    }
  });

  it('reaches the action on an ops-VM machine with no opt-in', async () => {
    await run(['repo', 'create', 'vmcheck-base', '-m', 'ops-worker', '--size', '1G']);
    expect(out).not.toContain('AGENT_OPT_IN_MISSING');
    expect(m.reached).toHaveBeenCalled();
  });

  it('reaches the action on a datastore attached to an ops VM with no opt-in', async () => {
    // No --size: the action's own size check answers, which proves the hook let it through.
    await run(['repo', 'create', 'vmcheck-base', '--datastore', 'ops-pool']);
    expect(out).not.toContain('AGENT_OPT_IN_MISSING');
    expect(envelope().errors?.[0]?.message).toBe(t('commands.repo.create.sizeRequiredDocker'));
  });

  it('control: a human with no policy reaches the action with no opt-in', async () => {
    m.isAgent.mockReturnValue(false);
    await run(['repo', 'create', 'shop', '-m', 'prod-1', '--size', '1G']);
    expect(out).not.toContain('AGENT_OPT_IN_MISSING');
    expect(m.reached).toHaveBeenCalled();
  });
});

describe('a local agent restoring or uploading under a new name (grand guard, action-resolved)', () => {
  const codeOf = (error: unknown): unknown =>
    (error as { details?: unknown[] } | undefined)?.details?.[0];

  it('refuses a new name on a production machine or datastore with no opt-in', async () => {
    for (const target of [{ machine: 'prod-1' }, { datastore: 'prod-pool' }, {}]) {
      const refused = await enforceResolvedTarget(CMD.BACKUP_RESTORE, {
        ref: 'shop',
        ...target,
      }).catch((e: unknown) => e);
      expect(codeOf(refused), JSON.stringify(target)).toBe('AGENT_OPT_IN_MISSING');
    }
  });

  it('lets a new name on an ops-VM machine or datastore through with no opt-in', async () => {
    await expect(
      enforceResolvedTarget(CMD.BACKUP_RESTORE, { ref: 'vmcheck-base', machine: 'ops-worker' })
    ).resolves.toBeUndefined();
    await expect(
      enforceResolvedTarget(CMD.BACKUP_UPLOAD, { ref: 'vmcheck-base', datastore: 'ops-pool' })
    ).resolves.toBeUndefined();
  });
});
