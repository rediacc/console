/**
 * A held unattended call as a question card in the finding's automated chat (PLAN-ai-security-fixes-mobile Design C2,
 * PLAN-config-unlock-security Design E4).
 *
 * The executor holds no CEK, so a window's slice carries what the card needs instead (shared config-crypto
 * `UnattendedCardKeys`): the window's card key, which seals the card (ai/seal.ts `sealUnattendedCard`, the card names
 * its window so the browser derives the same key), and the org's subject key, which names the finding by its subject
 * hash so the subject never leaves the executor in the clear. A routine or a machine key carries neither and only holds.
 */

import { type AiMessageBody, sealUnattendedCard } from '@rediacc/shared/ai/seal';
import { fromBase64, type UnattendedCardKeys } from '@rediacc/shared/config-crypto';
import {
  type AgenticFinding,
  firstMessageText,
  importSubjectKey,
  toBabysitReport,
} from '@rediacc/shared/findings';
import { FINDING_TABLE } from '@rediacc/shared/services/machine/findings';
import { z } from 'zod';
import type { UnattendedCall } from './unattended.js';
import { accountJson, type ExecutorAccountOptions } from './unattended-account.js';

/** A held call as the question card asks it: the call and its hold. */
export interface HeldAsk {
  call: UnattendedCall;
  code: string;
  reason: string;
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
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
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
  /** The org the executor serves. */
  orgId: string;
  /** A card that could not be posted; the hold stands and the next pass asks again. */
  onFailure?: (reason: string) => void;
  newId?: () => string;
}

/**
 * The question-card asker of one window, given the card keys its slice carries. Each held finding is asked once per
 * window: the finding is opened by its code, severity and subject hash, the card is sealed under the window's card key
 * for the conversation, owner and place the account names, and written as the window's opener. A call whose finding
 * carries no source or severity cannot be named and is only held. A slice whose card keys name another window posts
 * nothing.
 */
export function createHeldQuestionPoster(
  options: HeldQuestionOptions
): (windowId: string, cards: UnattendedCardKeys | undefined) => (held: HeldAsk) => Promise<void> {
  return (windowId, cards) => {
    if (cards?.windowId !== windowId) return () => Promise.resolve();
    const asked = new Set<string>();
    const base = `/account/api/v1/portal/unattended/windows/${encodeURIComponent(windowId)}/held`;
    return async (held) => {
      const finding = namedFinding(held.call.finding);
      const key = finding && `${held.code}\u0000${finding.code}\u0000${finding.subject}`;
      if (!finding || !key || asked.has(key)) return;
      asked.add(key);
      await postHeldQuestion(options, { base, windowId, cards }, finding, held).catch(
        (error: unknown) => {
          asked.delete(key);
          options.onFailure?.(error instanceof Error ? error.message : String(error));
        }
      );
    };
  };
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
  where: { base: string; windowId: string; cards: UnattendedCardKeys },
  finding: AgenticFinding,
  held: HeldAsk
): Promise<void> {
  const report = await toBabysitReport(
    await importSubjectKey(fromBase64(where.cards.subjectKey)),
    finding
  );
  const executorId = await options.executorId();
  const target = heldTargetSchema.parse(
    await accountJson(options, where.base, {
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
  const cardKey = fromBase64(where.cards.cardKey);
  let body: string;
  try {
    body = await sealUnattendedCard(cardKey, where.windowId, ctx, place, card);
  } finally {
    cardKey.fill(0);
  }
  await accountJson(options, `${where.base}/${encodeURIComponent(target.findingId)}/question`, {
    method: 'POST',
    body: JSON.stringify({ executorId, ...place, body, cekGeneration: target.cekGeneration }),
  });
}
