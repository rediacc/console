/**
 * First-contact enrolment (agent/plans/PLAN-machine-access-approvals.md MA15): one password login,
 * the trust line installed through renet, the host key recorded, the password forgotten.
 */

import { describe, expect, it } from 'vitest';
import {
  ENROL_NOT_ALLOWED,
  type EnrolDeps,
  type EnrolInput,
  enrolMachine,
  renetTrustInstallCommand,
} from '../enrol.js';

const PASSWORD = 'hunter2-first-contact';

function harness(overrides: Partial<EnrolDeps> = {}) {
  const log: string[] = [];
  const calls = {
    connect: 0,
    exec: [] as { command: string; stdin?: string }[],
    recorded: [] as string[],
    raised: 0,
  };
  let secretSpent = false;
  const deps: EnrolDeps = {
    takePassword: () => {
      if (secretSpent) return { ok: false, message: 'The secret was already used' };
      secretSpent = true;
      return { ok: true, value: PASSWORD };
    },
    scanHostKey: () => Promise.resolve('host ssh-ed25519 AAAA'),
    recordHostKey: (_machine, line) => {
      calls.recorded.push(line);
      return Promise.resolve();
    },
    fetchNotice: () => Promise.resolve('{"notice":1}'),
    connect: () => {
      calls.connect += 1;
      return Promise.resolve({
        exec: (command, stdin) => {
          calls.exec.push({ command, stdin });
          return Promise.resolve({ code: 0, stdout: '', stderr: '' });
        },
        close: () => undefined,
      });
    },
    raiseApproval: () => {
      calls.raised += 1;
      return Promise.resolve({ requestId: 'req-1' });
    },
    log: (line) => log.push(line),
    ...overrides,
  };
  return { deps, log, calls };
}

const input: EnrolInput = {
  machine: 'srv',
  host: '10.0.0.5',
  port: 22,
  user: 'root',
  role: 'admin',
};

describe('enrolMachine', () => {
  it('installs the trust line through renet, records the host key, and logs no password', async () => {
    const h = harness();
    const result = await enrolMachine(h.deps, input);
    expect(result.status).toBe('enrolled');
    expect(h.calls.recorded).toEqual(['host ssh-ed25519 AAAA']);
    expect(h.calls.exec).toHaveLength(1);
    expect(h.calls.exec[0].command).toBe(renetTrustInstallCommand());
    expect(h.calls.exec[0].stdin).toBe('{"notice":1}');
    expect(JSON.stringify([h.log, h.calls.exec, result])).not.toContain(PASSWORD);
  });

  it('a second use of the same handle runs nothing', async () => {
    const h = harness();
    await enrolMachine(h.deps, input);
    h.calls.connect = 0;
    h.calls.exec.length = 0;
    h.calls.recorded.length = 0;
    await expect(enrolMachine(h.deps, input)).rejects.toThrow(/already used/);
    expect(h.calls.connect).toBe(0);
    expect(h.calls.exec).toHaveLength(0);
    expect(h.calls.recorded).toHaveLength(0);
  });

  it('keeps the password out of a failure message and the log', async () => {
    const h = harness({
      connect: () => Promise.reject(new Error(`auth failed for password ${PASSWORD}`)),
    });
    const error = await enrolMachine(h.deps, input).catch((e: Error) => e);
    expect((error as Error).message).not.toContain(PASSWORD);
    expect(h.log.join('\n')).not.toContain(PASSWORD);
  });

  it('raises an approval for a member and runs nothing', async () => {
    const h = harness();
    const result = await enrolMachine(h.deps, { ...input, role: 'member' });
    expect(result).toEqual({ status: 'pending', requestId: 'req-1' });
    expect(h.calls.raised).toBe(1);
    expect(h.calls.connect).toBe(0);
    expect(h.calls.recorded).toHaveLength(0);
  });

  it('refuses an unknown role without raising', async () => {
    const h = harness();
    await expect(enrolMachine(h.deps, { ...input, role: 'stranger' as never })).rejects.toThrow(
      ENROL_NOT_ALLOWED
    );
    expect(h.calls.raised).toBe(0);
  });

  it('records the host key only after the install succeeded', async () => {
    const h = harness({
      connect: () =>
        Promise.resolve({
          exec: () => Promise.resolve({ code: 1, stdout: '', stderr: 'renet: not root' }),
          close: () => undefined,
        }),
    });
    await expect(enrolMachine(h.deps, input)).rejects.toThrow(/not root/);
    expect(h.calls.recorded).toHaveLength(0);
  });
});
