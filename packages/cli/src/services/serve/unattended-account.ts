/**
 * The account calls of an unattended run, made with the executor's own token (PLAN-ai-security-fixes-mobile Design
 * C2-C5): the window heartbeat, the machine key's sealed copy and the configs it opens, and the question card a held
 * window call becomes in the finding's automated chat.
 */

import { type AiMessageBody, sealAiMessage } from '@rediacc/shared/ai/seal';
import { type CekHandoffBlob, exportAesKey } from '@rediacc/shared/config-crypto';
import {
  type AgenticFinding,
  deriveSubjectKey,
  firstMessageText,
  toBabysitReport,
} from '@rediacc/shared/findings';
import { FINDING_TABLE } from '@rediacc/shared/services/machine/findings';
import { z } from 'zod';
import { deadlineFetch } from './account-fetch.js';
import type { HeartbeatAnswer, HeldAsk } from './unattended.js';

/** The machine key's sealed copy as `GET /portal/unattended/machine-keys/:id/sealed` serves it. */
export interface SealedMachineKey {
  id: string;
  publicKey: string;
  wrappedCek: CekHandoffBlob;
}

const heartbeatAnswerSchema = z.object({
  state: z.enum(['open', 'ending', 'stopped', 'closed']),
  endChoice: z.enum(['continue', 'remove']).nullable(),
  endsAt: z.string(),
  removeBy: z.string(),
  stopNewWork: z.boolean(),
  dropKey: z.boolean(),
});

/** Account calls of the executor's own token: the window heartbeat and the machine key's sealed copy. */
export interface ExecutorAccountOptions {
  accountUrl: string;
  /** The executor's own token; carries proxy:exec. */
  executorToken: string;
  fetchImpl?: typeof fetch;
}

async function accountJson(
  options: ExecutorAccountOptions,
  path: string,
  init: RequestInit
): Promise<unknown> {
  const doFetch = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
  const response = await doFetch(`${options.accountUrl.replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${options.executorToken}`,
      'content-type': 'application/json',
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { code?: unknown } | null)?.code;
    const error = (body as { error?: unknown } | null)?.error;
    throw new AccountCallError(
      `${path} answered ${response.status}${typeof error === 'string' ? `: ${error}` : ''}`,
      response.status,
      typeof code === 'string' ? code : undefined
    );
  }
  return body;
}

/** An account call that answered a refusal; `status` 410 is a revoked machine key. */
export class AccountCallError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'AccountCallError';
  }
}

/** `POST /portal/unattended/windows/:id/heartbeat` with this executor's id (account box UW1). */
export function createWindowHeartbeat(
  options: ExecutorAccountOptions & { executorId: () => Promise<string> }
): (windowId: string) => () => Promise<HeartbeatAnswer> {
  return (windowId) => async () => {
    const body = await accountJson(
      options,
      `/account/api/v1/portal/unattended/windows/${encodeURIComponent(windowId)}/heartbeat`,
      { method: 'POST', body: JSON.stringify({ executorId: await options.executorId() }) }
    );
    return heartbeatAnswerSchema.parse(body);
  };
}

const sealedSchema = z.object({
  id: z.string(),
  publicKey: z.string(),
  wrappedCek: z.object({
    v: z.number(),
    eph: z.string(),
    salt: z.string(),
    iv: z.string(),
    ct: z.string(),
  }),
});

/** `GET /portal/unattended/machine-keys/:id/sealed` with the executor's token; a revoked key throws a 410. */
export async function fetchSealedMachineKey(
  options: ExecutorAccountOptions,
  keyId: string
): Promise<SealedMachineKey> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/unattended/machine-keys/${encodeURIComponent(keyId)}/sealed`,
    { method: 'GET' }
  );
  return sealedSchema.parse(body) as SealedMachineKey;
}

/** One config of the org's store, still CEK-encrypted, as `GET /portal/unattended/machine-keys/:id/configs` serves it. */
const machineConfigSchema = z.object({
  sdk_derived: z.string(),
  configData: z.string(),
  envelope: z.looseObject({
    configId: z.string(),
    teamId: z.string().nullable(),
    version: z.number(),
  }),
  hmac: z.string().nullable().optional(),
  policy: z.unknown().optional(),
});
const machineConfigsSchema = z.object({
  storeId: z.string(),
  cekGeneration: z.number(),
  configs: z.array(machineConfigSchema),
});
type MachineKeyConfigs = z.infer<typeof machineConfigsSchema>;

/** `GET /portal/unattended/machine-keys/:id/configs` with the executor's token; a revoked key throws a 410. */
export async function fetchMachineKeyConfigs(
  options: ExecutorAccountOptions,
  keyId: string
): Promise<MachineKeyConfigs> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/unattended/machine-keys/${encodeURIComponent(keyId)}/configs`,
    { method: 'GET' }
  );
  return machineConfigsSchema.parse(body);
}

const heldTargetSchema = z.object({
  findingId: z.string(),
  conversationId: z.string(),
  ownerUserId: z.string(),
  last: z.object({ id: z.string(), seq: z.number() }).nullable(),
  cekGeneration: z.number(),
});

/** The card's header (the question card keeps at most 40 characters). */
const HELD_HEADER = 'Held fix';
/** The option that lets the fix run, and the one that leaves it. */
export const HELD_RUN = 'Run the fix';
export const HELD_LEAVE = 'Leave it';

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}\u2026`;
}

/**
 * The card a held call becomes: the finding as the babysitter's first message reads it, why the window held it, and
 * one approver question with Run and Leave. A data-loss hold recommends leaving it; anything else recommends nothing.
 */
export function heldQuestionBody(
  finding: AgenticFinding,
  held: Pick<HeldAsk, 'code' | 'reason'>,
  toolCallId: string,
  dataLoss: boolean
): AiMessageBody {
  const intro = (FINDING_TABLE as Record<string, unknown>)[finding.code]
    ? firstMessageText(finding)
    : `${finding.code}: ${finding.subject}`;
  return {
    role: 'assistant',
    text: `${intro}\n\nThe unattended window held this fix (${held.code}): ${held.reason}`,
    question: {
      toolCallId,
      questions: [
        {
          header: HELD_HEADER,
          question: clip(`Run the ${finding.code} fix on ${finding.subject}?`, 500),
          options: [
            { label: HELD_RUN, description: clip(held.reason, 300) },
            { label: HELD_LEAVE, ...(dataLoss ? { recommended: true } : {}) },
          ],
          approver: true,
        },
      ],
    },
  };
}

export interface HeldQuestionOptions extends ExecutorAccountOptions {
  /** The executor id the window was opened for. */
  executorId: () => Promise<string>;
  /** The org the executor serves: the subject key is derived per org. */
  orgId: string;
  /** A card that could not be posted; the hold stands and the next pass asks again. */
  onFailure?: (reason: string) => void;
  newId?: () => string;
}

/**
 * The question-card asker of one window. Each held finding is asked once per window: the finding is opened by its
 * code, severity and subject hash (the subject never leaves the executor in the clear), the card is sealed under the
 * CEK for the conversation, owner and place the account names, and written as the window's opener. A call whose
 * finding carries no source or severity cannot be named and is only held.
 */
export function createHeldQuestionPoster(
  options: HeldQuestionOptions
): (windowId: string) => (held: HeldAsk) => Promise<void> {
  return (windowId) => {
    const asked = new Set<string>();
    const base = `/account/api/v1/portal/unattended/windows/${encodeURIComponent(windowId)}/held`;
    return async (held) => {
      const finding = namedFinding(held.call.finding);
      const key = finding && `${held.code}\u0000${finding.code}\u0000${finding.subject}`;
      if (!finding || !key || asked.has(key)) return;
      asked.add(key);
      await postHeldQuestion(options, base, finding, held).catch((error: unknown) => {
        asked.delete(key);
        options.onFailure?.(errorText(error));
      });
    };
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The finding as the account names it, or null when the call carries no source or severity. */
function namedFinding(f: HeldAsk['call']['finding']): AgenticFinding | null {
  const { source, severity, detail, fix, ...rest } = f;
  if (!source || !severity) return null;
  const finding: AgenticFinding = { ...rest, source, severity, detail: detail ?? '' };
  if (fix) finding.fix = fix;
  return finding;
}

/** Open the finding on the account, seal the card where the account says, and write it. */
async function postHeldQuestion(
  options: HeldQuestionOptions,
  base: string,
  finding: AgenticFinding,
  held: HeldAsk
): Promise<void> {
  const { cek } = held;
  const report = await toBabysitReport(await deriveSubjectKey(cek, options.orgId), finding);
  const executorId = await options.executorId();
  const target = heldTargetSchema.parse(
    await accountJson(options, base, {
      method: 'POST',
      body: JSON.stringify({
        executorId,
        finding: {
          source: report.source,
          code: report.code,
          severity: report.severity,
          subjectHash: report.subjectHash,
        },
      }),
    })
  );
  const messageId = (options.newId ?? (() => crypto.randomUUID()))();
  const place = {
    messageId,
    parentId: target.last?.id ?? null,
    seq: target.last ? target.last.seq + 1 : 0,
  };
  const dataLoss = (held.call.dataLoss ?? 'none') !== 'none';
  const card = heldQuestionBody(finding, held, `held-${messageId}`, dataLoss);
  const ctx = {
    orgId: options.orgId,
    userId: target.ownerUserId,
    conversationId: target.conversationId,
    cekGeneration: target.cekGeneration,
  };
  const raw = await exportAesKey(cek);
  let body: string;
  try {
    body = await sealAiMessage(raw, ctx, place, card);
  } finally {
    raw.fill(0);
  }
  await accountJson(options, `${base}/${encodeURIComponent(target.findingId)}/question`, {
    method: 'POST',
    body: JSON.stringify({ executorId, ...place, body, cekGeneration: target.cekGeneration }),
  });
}
