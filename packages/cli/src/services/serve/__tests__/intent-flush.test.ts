/**
 * A sliced run hands its config change to the client BEFORE the machine acts on it
 * (PLAN-config-unlock-security Design E4; intent-flush.ts).
 *
 * `repo create` registers the repo (its credential, its network id) and then starts the create job.
 * Sent only on the result line, that change is lost when the stream drops after the job built the
 * encrypted volume. Here the real Commander tree runs `repo create` on a sliced document: the
 * `config-intents` line leaves, and the machine is called only once the client said the change is
 * saved; a client that could not save it stops the run before the machine is touched.
 */

import type { ConfigIntentsAck, StreamLine } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-intent-flush-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import type { ExecuteOptions, ExecuteResult, Executor } from '../../executor/types.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';
import { IntentAcks, IntentSaveError, intentFlusher } from '../intent-flush.js';
import type { SessionPrincipal } from '../sessions.js';
import { SliceIntentRecorder } from '../sliced-config.js';

const PRINCIPAL: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
};
const OWNER = { sessionId: 'sess-1', userId: 'user-1', orgId: 'org-1' };

function slicedDocument(): SliceIntentRecorder {
  const base = {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c1',
    version: 4,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {},
    },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
  return new SliceIntentRecorder(
    base,
    { storeId: 'store-1', configId: base.id, teamId: null },
    4,
    {} as EffectivePolicy,
    new Set(['/machines/m1', '/repositories/shop'])
  );
}

/** The order things happened in: lines written to the stream and machine calls. */
function harness(answer: (line: StreamLine, acks: IntentAcks) => void) {
  const order: string[] = [];
  const lines: StreamLine[] = [];
  const acks = new IntentAcks(5_000);
  const executor: Executor = {
    execute(options: ExecuteOptions): Promise<ExecuteResult> {
      order.push(`machine:${options.functionName}`);
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: '' });
    },
  };
  const emit = (line: StreamLine) => {
    order.push(`line:${line.kind}`);
    lines.push(line);
    // The client answers on its own request, after the line arrived.
    setTimeout(() => answer(line, acks), 5);
    return Promise.resolve();
  };
  return { order, lines, acks, executor, emit };
}

/** One ack without its flush id; Omit over the union would keep only the shared keys. */
type AckReply = ConfigIntentsAck extends infer A
  ? A extends unknown
    ? Omit<A, 'flushId'>
    : never
  : never;

function ack(line: StreamLine, acks: IntentAcks, reply: AckReply) {
  if (line.kind !== 'config-intents') return;
  expect(acks.answer({ ...reply, flushId: line.flushId } as ConfigIntentsAck, OWNER)).toBe(true);
}

describe('a sliced run flushes its config change before the machine call', () => {
  it('writes the change, waits for the save, then calls the machine', async () => {
    const recorder = slicedDocument();
    const h = harness((line, acks) => ack(line, acks, { ok: true, version: 5 }));
    const outcome = await dispatchCommand({
      prepared: prepareCommand('repo create', { machine: 'm1', size: '1G' }, { name: 'shop' }),
      executor: h.executor,
      onEvent: () => {},
      config: recorder.config,
      beforeMachineCall: intentFlusher({
        config: recorder.config,
        acks: h.acks,
        sessionId: OWNER.sessionId,
        principal: PRINCIPAL,
        emit: h.emit,
      }),
    });

    expect(outcome.result.success).toBe(true);
    const firstMachine = h.order.findIndex((entry) => entry.startsWith('machine:'));
    expect(firstMachine).toBeGreaterThan(0);
    expect(h.order[0]).toBe('line:config-intents');
    const flushed = h.lines[0] as Extract<StreamLine, { kind: 'config-intents' }>;
    const intents = flushed.intents as {
      baseVersion: number;
      intents: {
        op: string;
        pointer: string;
        value?: { tags?: Record<string, { credential?: string }> };
      }[];
    };
    expect(intents.baseVersion).toBe(4);
    const created = intents.intents.find((intent) => intent.pointer === '/repositories/shop');
    expect(created?.op).toBe('set');
    // The repo's credential is in the change the client saved before the volume is built.
    expect(created?.value?.tags?.latest?.credential).toBeTruthy();
    // Saved at version 5: what the result line would still carry starts from there.
    expect(h.acks.size()).toBe(0);
  });

  it('a change the client could not save stops the run before the machine is touched', async () => {
    const recorder = slicedDocument();
    const h = harness((line, acks) => ack(line, acks, { ok: false, message: 'version conflict' }));
    const outcome = await dispatchCommand({
      prepared: prepareCommand('repo create', { machine: 'm1', size: '1G' }, { name: 'shop' }),
      executor: h.executor,
      onEvent: () => {},
      config: recorder.config,
      beforeMachineCall: intentFlusher({
        config: recorder.config,
        acks: h.acks,
        sessionId: OWNER.sessionId,
        principal: PRINCIPAL,
        emit: h.emit,
      }),
    });

    expect(h.order).toEqual(['line:config-intents']);
    expect(outcome.result.success).toBe(false);
    expect(`${outcome.stdout}${outcome.stderr}`).toContain('version conflict');
  });
});

describe('the flush waits', () => {
  it('admit only the session and user that sent the run, and fail closed when nobody answers', async () => {
    vi.useFakeTimers();
    try {
      const acks = new IntentAcks(1_000);
      const { flushId, answer } = acks.expect(OWNER);
      expect(acks.answer({ flushId, ok: true, version: 1 }, { ...OWNER, sessionId: 'x' })).toBe(
        false
      );
      expect(acks.answer({ flushId, ok: true, version: 1 }, { ...OWNER, userId: 'x' })).toBe(false);
      expect(acks.answer({ flushId: 'unknown', ok: true, version: 1 }, OWNER)).toBe(false);
      vi.advanceTimersByTime(1_001);
      await expect(answer).resolves.toMatchObject({ ok: false });
      expect(acks.size()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a run with no change flushes nothing, and one with a change and no session refuses', async () => {
    const recorder = slicedDocument();
    const emit = vi.fn(() => Promise.resolve());
    const flush = intentFlusher({
      config: recorder.config,
      acks: new IntentAcks(),
      sessionId: OWNER.sessionId,
      principal: PRINCIPAL,
      emit,
    });
    await flush();
    expect(emit).not.toHaveBeenCalled();

    await recorder.write((config) => ({
      ...config,
      resources: {
        ...config.resources,
        machines: { ...config.resources?.machines, m9: { ip: '10.9.9.9', user: 'root', port: 22 } },
      },
    }));
    const orphan = intentFlusher({
      config: recorder.config,
      acks: new IntentAcks(),
      sessionId: undefined,
      principal: PRINCIPAL,
      emit,
    });
    await expect(orphan()).rejects.toBeInstanceOf(IntentSaveError);
    expect(emit).not.toHaveBeenCalled();
  });
});
