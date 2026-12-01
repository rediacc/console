/**
 * Held window calls as question cards and the machine key's configs (PLAN-ai-security-fixes-mobile Design C2, C5):
 *
 * - a window run puts every held call (an `auto-with-backup` fix, a data-loss call) to the asker with its hold code
 *   and the CEK, while an `auto-safe` fix runs and is not asked;
 * - the poster opens the finding by code, severity and subject hash (the subject never reaches the account), seals
 *   an approver card under the CEK for the conversation, owner and place the account named, asks each finding once
 *   per window, and asks again after a failed post;
 * - the machine key's configs open with the CEK the key unwrapped and carry their policy; another CEK opens nothing.
 */

import { openAiMessage } from '@rediacc/shared/ai/seal';
import {
  encryptPolicyRecord,
  exportAesKey,
  generateCek,
  generateSdkMaster,
  sdkDerive,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { buildConfigPushPayload, type RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it, vi } from 'vitest';
import { AI_HOLD_DATA_LOSS } from '../../ai/autonomy.js';
import { boundEffectivePolicy } from '../../config/policy-record.js';
import { openMachineKeyConfigs } from '../machine-key.js';
import {
  type HeartbeatAnswer,
  type HeldAsk,
  UNATTENDED_HOLD_NOT_AUTO_SAFE,
  type UnattendedCall,
  UnattendedRun,
} from '../unattended.js';
import { createHeldQuestionPoster, HELD_LEAVE, HELD_RUN } from '../unattended-account.js';

const ACCOUNT = 'https://account.test';
const HOUR = 60 * 60_000;

function call(code: string, cls: string | undefined, dataLoss = 'none'): UnattendedCall {
  return {
    finding: {
      source: 'health',
      code: code as UnattendedCall['finding']['code'],
      severity: 'error',
      subject: 'm1: web',
      detail: 'container exited',
      ...(cls ? { fix: { class: cls } as UnattendedCall['finding']['fix'] } : {}),
    },
    dataLoss,
    machine: 'm1',
  };
}

const open: HeartbeatAnswer = {
  state: 'open',
  endChoice: null,
  endsAt: new Date(Date.now() + 8 * HOUR).toISOString(),
  removeBy: new Date(Date.now() + 10 * HOUR).toISOString(),
  stopNewWork: false,
  dropKey: false,
};

describe('held window calls', () => {
  it('asks every held call with its hold code and the CEK, and never an admitted auto-safe fix', async () => {
    const cek = await generateCek();
    const asked: HeldAsk[] = [];
    const applied: string[] = [];
    const run = new UnattendedRun({
      mode: 'window',
      cek,
      checkIntervalMs: HOUR,
      deps: {
        heartbeat: () => Promise.resolve(open),
        runChecks: () =>
          Promise.resolve([
            call('container.exited', 'auto-safe'),
            call('backup.failed', 'auto-with-backup'),
            call('repo.data', 'auto-safe', 'certain'),
          ]),
        applyFix: (c) => {
          applied.push(c.finding.code);
          return Promise.resolve();
        },
        holds: { hold: () => Promise.resolve() },
        taskRunning: () => false,
        removeContainer: () => Promise.resolve(),
        ask: (held) => {
          asked.push(held);
          return Promise.resolve();
        },
      },
    });
    await run.tick();
    expect(applied).toEqual(['container.exited']);
    expect(asked.map((a) => [a.call.finding.code, a.code])).toEqual([
      ['backup.failed', UNATTENDED_HOLD_NOT_AUTO_SAFE],
      ['repo.data', AI_HOLD_DATA_LOSS],
    ]);
    expect(asked.every((a) => a.cek === cek)).toBe(true);
  });

  it('keeps the hold when the asker fails', async () => {
    const held: string[] = [];
    const run = new UnattendedRun({
      mode: 'window',
      cek: await generateCek(),
      checkIntervalMs: HOUR,
      deps: {
        heartbeat: () => Promise.resolve(open),
        runChecks: () => Promise.resolve([call('backup.failed', 'auto-with-backup')]),
        applyFix: () => Promise.resolve(),
        holds: {
          hold: (e) => {
            held.push(e.code);
            return Promise.resolve();
          },
        },
        taskRunning: () => false,
        removeContainer: () => Promise.resolve(),
        ask: () => Promise.reject(new Error('account down')),
      },
    });
    await run.tick();
    expect(held).toEqual([UNATTENDED_HOLD_NOT_AUTO_SAFE]);
    expect(run.state()).toBe('running');
  });
});

describe('createHeldQuestionPoster', () => {
  function fakeAccount(fail = { target: false }) {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      requests.push({ url: u, body });
      if (u.endsWith('/held')) {
        if (fail.target) return Promise.resolve(new Response('{"error":"down"}', { status: 503 }));
        return Promise.resolve(
          Response.json({
            findingId: 'f-1',
            conversationId: 'conv-1',
            ownerUserId: 'user-owner',
            writerUserId: 'user-admin',
            last: { id: 'msg-0', seq: 3 },
            cekGeneration: 2,
          })
        );
      }
      return Promise.resolve(
        Response.json({ ok: true, conversationId: 'conv-1', created: false, shared: 0 })
      );
    }) as unknown as typeof fetch;
    return { requests, fetchImpl };
  }

  const poster = (fetchImpl: typeof fetch, onFailure = vi.fn()) =>
    createHeldQuestionPoster({
      accountUrl: ACCOUNT,
      executorToken: 'exec',
      fetchImpl,
      executorId: () => Promise.resolve('exec-key-1'),
      orgId: 'org-1',
      onFailure,
      newId: () => 'msg-held-1',
    })('win-1');

  it('names the finding by its hash, seals an approver card where the account said, and asks once', async () => {
    const cek = await generateCek();
    const { requests, fetchImpl } = fakeAccount();
    const ask = poster(fetchImpl);
    const held: HeldAsk = {
      call: call('backup.failed', 'auto-with-backup'),
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
      reason: 'backup.failed has no auto-safe fix',
      cek,
    };
    await ask(held);
    expect(requests.map((r) => r.url)).toEqual([
      `${ACCOUNT}/account/api/v1/portal/unattended/windows/win-1/held`,
      `${ACCOUNT}/account/api/v1/portal/unattended/windows/win-1/held/f-1/question`,
    ]);
    const target = requests[0].body as { executorId: string; finding: Record<string, string> };
    expect(target.executorId).toBe('exec-key-1');
    expect(Object.keys(target.finding).sort((a, b) => a.localeCompare(b))).toEqual([
      'code',
      'severity',
      'source',
      'subjectHash',
    ]);
    expect(target.finding.subjectHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(requests)).not.toContain('m1: web');

    const q = requests[1].body as {
      messageId: string;
      parentId: string;
      seq: number;
      body: string;
      cekGeneration: number;
    };
    expect(q).toMatchObject({
      messageId: 'msg-held-1',
      parentId: 'msg-0',
      seq: 4,
      cekGeneration: 2,
    });
    const card = await openAiMessage(
      await exportAesKey(cek),
      { orgId: 'org-1', userId: 'user-owner', conversationId: 'conv-1', cekGeneration: 2 },
      { messageId: 'msg-held-1', parentId: 'msg-0', seq: 4 },
      q.body
    );
    expect(card.role).toBe('assistant');
    expect(card.text).toContain(UNATTENDED_HOLD_NOT_AUTO_SAFE);
    const question = card.question?.questions[0];
    expect(question?.approver).toBe(true);
    expect(question?.options.map((o) => o.label)).toEqual([HELD_RUN, HELD_LEAVE]);

    // The same held finding is asked once per window.
    await ask(held);
    expect(requests).toHaveLength(2);
  });

  it('recommends leaving a data-loss call, skips an unnamed finding, and asks again after a failure', async () => {
    const cek = await generateCek();
    const failing = fakeAccount({ target: true });
    const onFailure = vi.fn();
    const ask = poster(failing.fetchImpl, onFailure);
    const lossy: HeldAsk = {
      call: call('repo.data', 'auto-safe', 'certain'),
      code: AI_HOLD_DATA_LOSS,
      reason: 'can lose data',
      cek,
    };
    await ask(lossy);
    expect(onFailure).toHaveBeenCalledTimes(1);
    await ask(lossy);
    expect(failing.requests).toHaveLength(2);

    const ok = fakeAccount();
    const ask2 = poster(ok.fetchImpl);
    await ask2(lossy);
    const q = ok.requests[1].body as { body: string };
    const card = await openAiMessage(
      await exportAesKey(cek),
      { orgId: 'org-1', userId: 'user-owner', conversationId: 'conv-1', cekGeneration: 2 },
      { messageId: 'msg-held-1', parentId: 'msg-0', seq: 4 },
      q.body
    );
    expect(card.question?.questions[0].options[1]).toMatchObject({
      label: HELD_LEAVE,
      recommended: true,
    });

    const unnamed = fakeAccount();
    const ask3 = poster(unnamed.fetchImpl);
    const bare = call('backup.failed', 'auto-with-backup');
    delete (bare.finding as { source?: string }).source;
    await ask3({ ...lossy, call: bare });
    expect(unnamed.requests).toHaveLength(0);
  });
});

describe('openMachineKeyConfigs', () => {
  const POLICY: PolicyDocument = { version: 1, defaults: { commands: { allow: ['*'] } } };

  async function served(cek: CryptoKey) {
    const sdkEpoch = 4242;
    const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
    const config = {
      schemaVersion: 3,
      id: '00000000-0000-4000-8000-0000000000e1',
      version: 1,
      credentials: { ssh: { privateKey: 'KEY' } },
      resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
      state: {},
      encryption: { mode: 'plaintext' },
    } as unknown as RdcConfig;
    const pushed = await buildConfigPushPayload(config, {
      storeId: 'store-1',
      version: 1,
      sdkEpoch,
      sdkDerived,
      cek,
      cekGeneration: 1,
    });
    const policy = await encryptPolicyRecord(POLICY, cek, {
      storeId: 'store-1',
      configId: config.id,
      teamId: null,
      version: 1,
      cekGeneration: 1,
    });
    return {
      storeId: 'store-1',
      cekGeneration: 1,
      configs: [
        {
          sdk_derived: toBase64(await exportAesKey(sdkDerived)),
          configData: pushed.encryptedBlob,
          envelope: { ...pushed.envelope, configId: config.id, teamId: null, version: 1 },
          hmac: pushed.hmac ?? null,
          policy,
        },
      ],
    };
  }

  it('opens each served config with the unwrapped CEK and binds its policy', async () => {
    const cek = await generateCek();
    const body = await served(cek);
    const fetchImpl = vi.fn((url: string | URL | Request) => {
      expect(String(url)).toBe(
        `${ACCOUNT}/account/api/v1/portal/unattended/machine-keys/mk-1/configs`
      );
      return Promise.resolve(Response.json(body));
    }) as unknown as typeof fetch;
    const opened = await openMachineKeyConfigs(
      { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl },
      'mk-1',
      cek
    );
    expect(opened).toHaveLength(1);
    expect(opened[0].teamId).toBeNull();
    expect(Object.keys(opened[0].config.resources?.machines ?? {})).toEqual(['m1']);
    expect(boundEffectivePolicy(opened[0].config)).toBeDefined();

    // Another CEK opens nothing.
    await expect(
      openMachineKeyConfigs(
        { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl },
        'mk-1',
        await generateCek()
      )
    ).rejects.toThrow();
  });
});
