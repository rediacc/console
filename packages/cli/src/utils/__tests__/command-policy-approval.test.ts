/**
 * The `needs_tap` verdict of the root hook (PLAN-cli-approval-tap D4, box AP4). A remote config whose session asks
 * for approval taps raises an action request for a gated command before its action runs, and runs the action only
 * on a receipt for that exact command; a decline stops it with a non-zero exit; a non-gated command, and a device
 * the server asks no tap of, raise nothing. Driven through `createCli`, so the parsed arguments, the contract
 * bindings and the hook order are the real ones; the account server is the tap seam's stub.
 */

import { hashedStepDigest } from '@rediacc/shared/advisory';
import { actionMatchCode, type RaiseActionRequest, runStepDigest } from '@rediacc/shared/approval';
import { getCommand } from '@rediacc/shared/cli-contract';
import { approvalChallenge, newApprovalNonce, toBase64Url } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionRequestPoll } from '../../services/approval/action-request-client.js';

import type { ProxyRunContext } from '../../services/executor/proxy-command.js';

const m = vi.hoisted(() => ({
  reached: vi.fn(),
  proxied: vi.fn<(context: ProxyRunContext) => void>(),
  asksHere: vi.fn(() => true),
}));

vi.mock('../agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agent-guard.js')>()),
  isAgentEnvironment: vi.fn(() => false),
}));
vi.mock('../ops-vm.js', () => ({
  isOpsVmPlacement: vi.fn(() => Promise.resolve(false)),
  isOpsVmMachine: vi.fn(() => Promise.resolve(false)),
}));
// `repo delete`'s action asks first whether the repo's machine left the config: reaching it means the hook let the
// command through.
vi.mock('../../commands/repo-delete-machine-gone.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../commands/repo-delete-machine-gone.js')>()),
  goneMachineOf: vi.fn(() => {
    m.reached();
    throw new Error('REACHED the action');
  }),
}));

// `vault enable`'s action asks for secure storage before anything else: reaching it means the hook let it through.
vi.mock('../secure-storage.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../secure-storage.js')>()),
  getSecureStorage: vi.fn(() => {
    m.reached();
    throw new Error('REACHED the action');
  }),
}));

// A `--proxy` run ends at the executor dispatch: reaching it means the hook let the request leave.
vi.mock('../../services/executor/proxy-command.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/executor/proxy-command.js')>()),
  runCommandThroughProxy: vi.fn(
    async (_path: string, _command: unknown, context: ProxyRunContext) => {
      // A service that redeems no approval: the client asks here before it sends (proxy-approval.ts).
      if (m.asksHere()) await context.gate?.askHere();
      m.proxied(context);
      throw new Error('REACHED the executor dispatch');
    }
  ),
}));

const { createCli } = await import('../../cli.js');
const { isAgentEnvironment } = await import('../agent-guard.js');
const { configService } = await import('../../services/config/config-resources.js');
const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const policy = await import('../command-policy.js');

class Exited extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`);
  }
}

const STEP_KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const REMOTE = {
  apiUrl: 'https://portal.example',
  storeId: '00000000-0000-4000-8000-000000000001',
  configId: '00000000-0000-4000-8000-000000000002',
  storageKeyId: 'device-key-1',
};

let out = '';
let restoreDeps: ReturnType<typeof policy.setTapDeps> | null = null;
let restoreTerminal: (() => boolean) | null = null;
const raised: RaiseActionRequest[] = [];
let answer: (r: RaiseActionRequest) => Promise<ActionRequestPoll>;

/** A receipt the approver's tap would redeem for `digest`, signed over the real challenge. */
async function receiptFor(digest: string, requesterId = REMOTE.storageKeyId) {
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const clientDataJSON = toBase64Url(new TextEncoder().encode(JSON.stringify({ challenge })));
  return {
    requestId: 'req-1',
    digest,
    userId: 'user-1',
    requesterId,
    nonce,
    assertion: { id: 'c', response: { clientDataJSON, authenticatorData: 'AA', signature: 'AA' } },
    expiresAt: Date.now() + 120_000,
  };
}

function useRemote(approvalTap: boolean) {
  vi.spyOn(configFileStorage, 'exists').mockResolvedValue(true);
  vi.spyOn(configFileStorage, 'load').mockResolvedValue({ remote: REMOTE } as never);
  vi.spyOn(configService, 'getActiveRemoteAdapter').mockResolvedValue({
    policyContext: () =>
      Promise.resolve({
        principal: { orgRole: 'owner', userEmail: 'owner@example.com' },
        policy: { locked: [], ignoredLocked: [] },
        ...(approvalTap ? { approvalTap: true } : {}),
      }),
  } as never);
}

beforeEach(() => {
  raised.length = 0;
  out = '';
  vi.spyOn(configService, 'getRepository').mockResolvedValue({
    repositoryGuid: 'f-1',
    grandGuid: 'g-1',
    parentGuid: 'g-1',
  });
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  vi.spyOn(process, 'exit').mockImplementation((code?: unknown) => {
    throw new Exited(code as number | undefined);
  });
  restoreTerminal = policy.setPersonAtTerminal(() => true);
  restoreDeps = policy.setTapDeps(() => ({
    server: {
      raise: async (body) => {
        raised.push(body);
        return {
          request: {
            id: 'req-1',
            status: 'pending',
            requesterKind: body.requesterKind,
            requesterId: body.requesterId,
            stepDigest: body.stepDigest,
            summary: body.summary,
            step: body.step,
            matchCode: await actionMatchCode(body.stepDigest, 'req-1'),
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            decidedAt: null,
          },
          approveUrl: 'https://portal.example/account/approve/req-1',
        };
      },
      withdraw: () => Promise.resolve(),
      poll: () => {
        const body = raised[0];
        if (!body) return Promise.reject(new Error('polled before a raise'));
        return answer(body);
      },
    },
    write: () => undefined,
    sleep: async () => undefined,
    now: () => Date.now(),
    stepKey: () => Promise.resolve(STEP_KEY),
  }));
});

afterEach(() => {
  if (restoreDeps) policy.setTapDeps(restoreDeps);
  if (restoreTerminal) policy.setPersonAtTerminal(restoreTerminal);
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const run = (args: string[]) =>
  createCli()
    .parseAsync(['node', 'rdc', '-o', 'json', ...args])
    .catch((e: unknown) => e);

function errorDetails(): unknown[] {
  if (!out.trim()) return [];
  const envelope = JSON.parse(out) as { errors?: { details?: unknown[] }[] };
  return envelope.errors?.[0]?.details ?? [];
}

describe('the needs_tap verdict', () => {
  it('tapVerdict names a gated run only when the server asks for taps', () => {
    const entry = getCommand('repo delete');
    const list = getCommand('repo list');
    if (!entry || !list) throw new Error('contract entry missing');
    const run = { params: {}, positionals: { ref: 'mail:t' } };
    expect(policy.tapVerdict(entry, run, true)).toEqual({
      verdict: 'needs_tap',
      reasons: ['destructive', 'delete'],
    });
    expect(policy.tapVerdict(entry, run, false)).toEqual({ verdict: 'allow' });
    expect(policy.tapVerdict(list, { params: {} }, true)).toEqual({ verdict: 'allow' });
  });

  it('a gated command raises, waits, and reaches its action only on the receipt for its own digest', async () => {
    useRemote(true);
    answer = async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest) });
    await run(['repo', 'delete', 'mail:t']);
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({
      requesterKind: 'cli',
      requesterId: REMOTE.storageKeyId,
      step: { pathKey: 'repo delete' },
    });
    expect(raised[0]?.stepDigest).toBe(await hashedStepDigest(raised[0]?.step ?? { pathKey: '' }));
    expect(m.reached).toHaveBeenCalled();
    expect(policy.currentTapReceipt()?.digest).toBe(raised[0]?.stepDigest);
  });

  it('a declined request exits non-zero and the action never runs', async () => {
    useRemote(true);
    answer = async () => ({ status: 'declined' });
    const outcome = await run(['repo', 'delete', 'mail:t']);
    expect(m.reached).not.toHaveBeenCalled();
    expect(outcome).toBeInstanceOf(Exited);
    expect((outcome as Exited).code).not.toBe(0);
    expect(errorDetails()[0]).toBe('APPROVAL_DECLINED');
  });

  it('a receipt for another digest is refused before the action runs', async () => {
    useRemote(true);
    const other = await runStepDigest(
      { pathKey: 'repo delete', positionals: { ref: 'other:t' } },
      STEP_KEY
    );
    answer = async () => ({ status: 'consumed', receipt: await receiptFor(other) });
    await run(['repo', 'delete', 'mail:t']);
    expect(m.reached).not.toHaveBeenCalled();
    expect(errorDetails()[0]).toBe('APPROVAL_DIGEST_MISMATCH');
  });

  it('a script is told at once that nobody can answer, and nothing is raised or run', async () => {
    policy.setPersonAtTerminal(() => false);
    useRemote(true);
    const outcome = await run(['repo', 'delete', 'mail:t']);
    expect(raised).toHaveLength(0);
    expect(m.reached).not.toHaveBeenCalled();
    expect((outcome as Exited).code).not.toBe(0);
    expect(errorDetails()[0]).toBe('APPROVAL_NO_TERMINAL');
    expect(JSON.parse(out)).toMatchObject({ success: false, command: 'repo delete' });
    // Control: where the organization does not ask, the same script runs.
    useRemote(false);
    await run(['repo', 'delete', 'mail:t']);
    expect(m.reached).toHaveBeenCalled();
  });

  it('a non-gated command raises nothing', async () => {
    useRemote(true);
    answer = async () => ({ status: 'pending' });
    await run(['repo', 'up', 'mail:t', '--dry-run']);
    expect(raised).toHaveLength(0);
  });

  it('a device the server asks no tap of raises nothing for a gated command', async () => {
    useRemote(false);
    answer = async () => ({ status: 'pending' });
    await run(['repo', 'delete', 'mail:t']);
    expect(raised).toHaveLength(0);
    expect(m.reached).toHaveBeenCalled();
  });
});

describe('a recovery run whose session could not be opened (review 8a89f5a1.3)', () => {
  /** A remote config whose session fails; the device's record of its last session is `kept`. */
  function withFailedSession(kept: Record<string, unknown> | undefined) {
    vi.spyOn(configFileStorage, 'exists').mockResolvedValue(true);
    vi.spyOn(configFileStorage, 'load').mockResolvedValue({ remote: REMOTE } as never);
    vi.spyOn(configService, 'getActiveRemoteAdapter').mockResolvedValue({
      policyContext: () => Promise.reject(new Error('session down')),
      cachedPolicyContext: () => Promise.resolve(kept),
    } as never);
  }
  const PRINCIPAL = { orgRole: 'owner', userEmail: 'owner@example.com' };
  const POLICY = { locked: [], ignoredLocked: [] };

  it('a gated run is refused when the last session asked for taps, and nothing is raised', async () => {
    withFailedSession({ principal: PRINCIPAL, policy: POLICY, approvalTap: true });
    await run(['vault', 'enable', '--machine-secret', 'ms-1']);
    expect(m.reached).not.toHaveBeenCalled();
    expect(raised).toHaveLength(0);
    expect(errorDetails()[0]).toBe('APPROVAL_TAP_UNAVAILABLE');
  });

  it('a gated run is refused when the device holds no record of a session (fail closed)', async () => {
    withFailedSession(undefined);
    await run(['vault', 'enable', '--machine-secret', 'ms-1']);
    expect(m.reached).not.toHaveBeenCalled();
    expect(errorDetails()[0]).toBe('APPROVAL_TAP_UNAVAILABLE');
  });

  it('runs when the last session asked no taps, and a non-gated recovery run always runs (controls)', async () => {
    withFailedSession({ principal: PRINCIPAL, policy: POLICY });
    await run(['vault', 'enable', '--machine-secret', 'ms-1']);
    expect(m.reached).toHaveBeenCalledTimes(1);
    withFailedSession({ principal: PRINCIPAL, policy: POLICY, approvalTap: true });
    await run(['vault', 'enable']);
    expect(m.reached).toHaveBeenCalledTimes(2);
  });
});

describe('a --proxy run (box AP4, the proxy path of D4)', () => {
  const PROXY = ['--proxy', 'https://executor.example'] as const;

  it('a gated proxied command raises, waits, and leaves for the executor only on the receipt for its own digest', async () => {
    useRemote(true);
    answer = async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest) });
    await run([...PROXY, 'repo', 'delete', 'mail:t']);
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({
      requesterKind: 'cli',
      requesterId: REMOTE.storageKeyId,
      step: { pathKey: 'repo delete' },
    });
    expect(m.proxied).toHaveBeenCalledTimes(1);
    expect(policy.currentTapReceipt()?.digest).toBe(raised[0]?.stepDigest);
  });

  it('a declined proxied request exits non-zero and nothing is sent to the executor', async () => {
    useRemote(true);
    answer = async () => ({ status: 'declined' });
    const outcome = await run([...PROXY, 'repo', 'delete', 'mail:t']);
    expect(m.proxied).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ exitCode: 4, details: ['APPROVAL_DECLINED', 'request req-1'] });
  });

  it('a proxied receipt for another digest is refused before anything is sent', async () => {
    useRemote(true);
    const other = await runStepDigest(
      { pathKey: 'repo delete', positionals: { ref: 'other:t' } },
      STEP_KEY
    );
    answer = async () => ({ status: 'consumed', receipt: await receiptFor(other) });
    const outcome = await run([...PROXY, 'repo', 'delete', 'mail:t']);
    expect(m.proxied).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ details: ['APPROVAL_DIGEST_MISMATCH', 'request req-1'] });
  });

  it('leaves the question to the client, which knows whether the service redeems the approval itself', async () => {
    useRemote(true);
    m.asksHere.mockReturnValueOnce(false).mockReturnValueOnce(false);
    await run([...PROXY, 'repo', 'delete', 'mail:t']);
    await run([...PROXY, 'machine', 'prune', 'web-1']);
    expect(raised).toHaveLength(0);
    const gates = m.proxied.mock.calls.map(([context]) => context.gate);
    // A command on a whole server is let in by the service with the passkey alone.
    expect(gates.map((gate) => gate?.needsPass)).toEqual([false, true]);
    expect(gates[0]?.reasons).toContain('delete');
    // A command that asks back is sent twice, and the approval that is asked for here is for both.
    answer = async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest) });
    await gates[0]?.askHere();
    await gates[0]?.askHere();
    expect(raised).toHaveLength(1);
  });

  it('an agent caller is tapped on the proxy path too', async () => {
    vi.mocked(isAgentEnvironment).mockReturnValue(true);
    useRemote(true);
    answer = async () => ({ status: 'declined' });
    await run([...PROXY, 'repo', 'down', 'mail:t', '--confirm-grand', 'mail']);
    expect(m.proxied).not.toHaveBeenCalled();
    expect(raised).toHaveLength(1);
    expect(errorDetails()[0]).toBe('APPROVAL_DECLINED');
  });

  it('a non-gated proxied command raises nothing and opens no session (control)', async () => {
    useRemote(true);
    answer = async () => ({ status: 'pending' });
    await run([...PROXY, 'repo', 'up', 'mail:t', '--dry-run']);
    expect(raised).toHaveLength(0);
    expect(configService.getActiveRemoteAdapter).not.toHaveBeenCalled();
    expect(m.proxied).toHaveBeenCalledTimes(1);
  });

  it('a device the server asks no tap of sends a gated proxied command with no request (control)', async () => {
    useRemote(false);
    answer = async () => ({ status: 'pending' });
    await run([...PROXY, 'repo', 'delete', 'mail:t']);
    expect(raised).toHaveLength(0);
    expect(m.proxied).toHaveBeenCalledTimes(1);
  });
});
