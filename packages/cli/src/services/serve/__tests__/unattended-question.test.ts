/**
 * Held unattended calls as question cards with no CEK on the executor (PLAN-ai-security-fixes-mobile Design C2,
 * PLAN-config-unlock-security Design E4):
 *
 * - a window run puts every held call to the asker with its hold code, while an `auto-safe` fix runs and is not asked;
 * - the poster names the finding by its subject hash under the subject key the slice carries (the subject never
 *   reaches the account), seals an approver card under the window's card key for the conversation, owner and place
 *   the account named, which the browser opens with the key the CEK derives for that window; it asks each finding
 *   once per window, asks again after a failed post, and posts nothing for a slice whose card keys name another
 *   window or that carries none.
 */

import { openAiMessage, unattendedCardOf } from '@rediacc/shared/ai/seal';
import {
  deriveUnattendedCardKey,
  toBase64,
  type UnattendedCardKeys,
} from '@rediacc/shared/config-crypto';
import { deriveSubjectKey, deriveSubjectKeyBytes, subjectHash } from '@rediacc/shared/findings';
import { describe, expect, it, vi } from 'vitest';
import { AI_HOLD_DATA_LOSS } from '../../ai/autonomy.js';
import {
  type HeartbeatAnswer,
  UNATTENDED_HOLD_NOT_AUTO_SAFE,
  type UnattendedCall,
  UnattendedRun,
} from '../unattended.js';
import {
  createHeldQuestionPoster,
  HELD_LEAVE,
  HELD_RUN,
  type HeldAsk,
} from '../unattended-question.js';
import { sliceStore, x25519 } from './unattended-slice-fixture.js';

const ACCOUNT = 'https://account.test';
const HOUR = 60 * 60_000;
const CEK = crypto.getRandomValues(new Uint8Array(32));
const CTX = { orgId: 'org-1', userId: 'user-owner', conversationId: 'conv-1', cekGeneration: 2 };
const PLACE = { messageId: 'msg-held-1', parentId: 'msg-0', seq: 4 };

function call(
  code: string,
  cls: string | undefined,
  dataLoss: UnattendedCall['dataLoss'] = 'none'
): UnattendedCall {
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

async function cards(windowId = 'win-1'): Promise<UnattendedCardKeys> {
  return {
    windowId,
    cardKey: toBase64(await deriveUnattendedCardKey(CEK, { orgId: 'org-1', windowId })),
    subjectKey: toBase64(await deriveSubjectKeyBytes(CEK, 'org-1')),
  };
}

function fakeAccount(fail = { target: false }) {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchImpl = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    requests.push({
      url: u,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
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
  });

/** Open a posted card the way the browser does: the card names its window, whose key the CEK derives. */
async function openCard(sealed: string) {
  const card = unattendedCardOf(sealed);
  if (!card) throw new Error('not an unattended card');
  const key = await deriveUnattendedCardKey(CEK, { orgId: 'org-1', windowId: card.windowId });
  return openAiMessage(key, CTX, PLACE, card.inner);
}

describe('a window run asks every held call', () => {
  it('asks each held call with its hold code and never an admitted auto-safe fix', async () => {
    const store = await sliceStore();
    const { payload } = await store.seal({ recipientSpki: (await x25519()).publicKeySpki });
    const asked: [string, string][] = [];
    const open: HeartbeatAnswer = {
      state: 'open',
      endChoice: null,
      endsAt: new Date(Date.now() + 8 * HOUR).toISOString(),
      removeBy: new Date(Date.now() + 10 * HOUR).toISOString(),
      stopNewWork: false,
      dropKey: false,
    };
    const run = new UnattendedRun({
      mode: 'window',
      payload,
      checkIntervalMs: HOUR,
      deps: {
        heartbeat: () => Promise.resolve(open),
        runChecks: () =>
          Promise.resolve([
            call('container.exited', 'auto-safe'),
            call('backup.failed', 'auto-with-backup'),
            call('repo.data', 'auto-safe', 'certain'),
          ]),
        applyFix: () => Promise.resolve(),
        holds: { hold: () => Promise.resolve() },
        taskRunning: () => false,
        removeContainer: () => Promise.resolve(),
        ask: (held) => {
          asked.push([held.call.finding.code, held.code]);
          return Promise.resolve();
        },
      },
    });
    await run.tick();
    expect(asked).toEqual([
      ['backup.failed', UNATTENDED_HOLD_NOT_AUTO_SAFE],
      ['repo.data', AI_HOLD_DATA_LOSS],
    ]);
  });
});

describe('createHeldQuestionPoster', () => {
  it('names the finding by its hash, seals an approver card the browser opens, and asks once', async () => {
    const { requests, fetchImpl } = fakeAccount();
    const ask = poster(fetchImpl)('win-1', await cards());
    const held: HeldAsk = {
      call: call('backup.failed', 'auto-with-backup'),
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
      reason: 'backup.failed has no auto-safe fix',
    };
    await ask(held);
    expect(requests.map((r) => r.url)).toEqual([
      `${ACCOUNT}/account/api/v1/portal/unattended/windows/win-1/held`,
      `${ACCOUNT}/account/api/v1/portal/unattended/windows/win-1/held/f-1/question`,
    ]);
    const target = requests[0]?.body as { executorId: string; finding: Record<string, string> };
    expect(target.executorId).toBe('exec-key-1');
    // The hash is the one the CEK's own subject key gives: the browser and the executor name the finding alike.
    expect(target.finding.subjectHash).toBe(
      await subjectHash(await deriveSubjectKey(CEK, 'org-1'), held.call.finding)
    );
    expect(JSON.stringify(requests)).not.toContain('m1: web');

    const q = requests[1]?.body as { body: string; seq: number; cekGeneration: number };
    expect(q).toMatchObject({ seq: 4, cekGeneration: 2 });
    const card = await openCard(q.body);
    expect(card.text).toContain(UNATTENDED_HOLD_NOT_AUTO_SAFE);
    expect(card.question?.questions[0]?.approver).toBe(true);
    expect(card.question?.questions[0]?.options.map((o) => o.label)).toEqual([
      HELD_RUN,
      HELD_LEAVE,
    ]);

    await ask(held);
    expect(requests).toHaveLength(2);
  });

  it('recommends leaving a data-loss call, asks again after a failure, and skips an unnamed finding', async () => {
    const failing = fakeAccount({ target: true });
    const onFailure = vi.fn();
    const lossy: HeldAsk = {
      call: call('repo.data', 'auto-safe', 'certain'),
      code: AI_HOLD_DATA_LOSS,
      reason: 'can lose data',
    };
    const ask = poster(failing.fetchImpl, onFailure)('win-1', await cards());
    await ask(lossy);
    expect(onFailure).toHaveBeenCalledTimes(1);
    await ask(lossy);
    expect(failing.requests).toHaveLength(2);

    const ok = fakeAccount();
    await poster(ok.fetchImpl)('win-1', await cards())(lossy);
    const card = await openCard((ok.requests[1]?.body as { body: string }).body);
    expect(card.question?.questions[0]?.options[1]).toMatchObject({
      label: HELD_LEAVE,
      recommended: true,
    });

    const unnamed = fakeAccount();
    const bare = call('backup.failed', 'auto-with-backup');
    delete (bare.finding as { source?: string }).source;
    await poster(unnamed.fetchImpl)('win-1', await cards())({ ...lossy, call: bare });
    expect(unnamed.requests).toHaveLength(0);
  });

  it('posts nothing for a slice with no card keys or with keys of another window', async () => {
    const held: HeldAsk = {
      call: call('backup.failed', 'auto-with-backup'),
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
      reason: 'held',
    };
    const none = fakeAccount();
    await poster(none.fetchImpl)('win-1', undefined)(held);
    const other = fakeAccount();
    await poster(other.fetchImpl)('win-1', await cards('win-2'))(held);
    expect(none.requests).toHaveLength(0);
    expect(other.requests).toHaveLength(0);
  });
});
