/**
 * The record of one chat turn as the AI routes run it (ai-routes.ts): which messages the account
 * server did not take, told to the page as one warning card per batch of fresh reasons.
 */

import type { AiEvent, StreamLine } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { type TurnRecord, turnRecordOf } from './ai-chat-history.js';
import type { BuiltModel, ChatSession } from './ai-chat-tools.js';
import type { ChatRequest } from './ai-request-schemas.js';
import type { AiChatRecording } from './ai-route-types.js';
import type { RequestTiming } from './request-timing.js';
import type { SessionPrincipal } from './sessions.js';
import type { TurnStations } from './turn-stations.js';

/** The id prefix of the warning card a turn emits when it went unrecorded; numbered per card. */
export const UNRECORDED_CARD_ID = 'conversation-not-saved';
/** The warning card's title. */
const UNRECORDED_TITLE = 'This conversation is not being saved';
/** The card's text bound, the status card's own limit (AiPresentCardSchema). */
const UNRECORDED_TEXT_MAX = 4000;

/** One turn as run: its model, session, request, record, and why it went unrecorded so far. */
export interface RecordedTurn {
  built: BuiltModel;
  session: ChatSession;
  body: ChatRequest;
  record: TurnRecord;
  /** The distinct reasons a message of this turn was not recorded, in order. */
  unrecorded: string[];
  /** How many of `unrecorded` the page has been told, so a resumed step never repeats a card. */
  told?: number;
  /** The turn request's account and routing legs, which its tool runs open with. */
  timing?: RequestTiming;
  /** When the turn passed its stations. */
  stations: TurnStations;
}

/**
 * The turn's record, with every reason it went unrecorded collected in `unrecorded`: the
 * recording's own refusal (no key to seal under) and each message the account server did not take.
 */
export function recordedTurnOf(
  base: AiChatRecording | undefined,
  turn: {
    principal: SessionPrincipal;
    config: RdcConfig;
    body: ChatRequest;
    configSessionId: string | undefined;
    /** The turn request, whose sealed keys carry the conversation key. */
    request?: Request;
  }
): Pick<RecordedTurn, 'record' | 'unrecorded'> {
  const unrecorded: string[] = [];
  const note = (reason: string): void => {
    if (!unrecorded.includes(reason)) unrecorded.push(reason);
  };
  const recording: AiChatRecording | undefined = base && {
    ...base,
    transcripts: base.transcripts.reporting(note),
    onUnrecorded: (reason, conversationId) => {
      base.onUnrecorded?.(reason, conversationId);
      note(reason);
    },
  };
  return {
    record: turnRecordOf(recording, turn),
    unrecorded,
  };
}

/** Emit the reasons the page has not been told that the turn went unrecorded as one warning card, and mark them told on the turn. */
export function warnUnrecorded(turn: RecordedTurn, emit: (event: AiEvent) => void): void {
  const from = turn.told ?? 0;
  const fresh = turn.unrecorded.slice(from);
  if (fresh.length === 0) return;
  emit({
    type: 'present',
    toolCallId: `${UNRECORDED_CARD_ID}-${from}`,
    card: {
      type: 'status',
      tone: 'warn',
      title: UNRECORDED_TITLE,
      text: fresh.join('\n').slice(0, UNRECORDED_TEXT_MAX),
    },
  });
  turn.told = turn.unrecorded.length;
}

/** The end of a turn: what the store did not take of it, then the times of its stations for the client that reads it. */
export async function closeTurn(
  turn: RecordedTurn,
  io: { emit: (event: AiEvent) => void; emitLine?: (line: StreamLine) => Promise<void> }
): Promise<void> {
  turn.stations.pass('stored');
  warnUnrecorded(turn, io.emit);
  await io.emitLine?.(turn.stations.line());
}
