import type { AiQuestion } from '@rediacc/shared/ai/question';
import type { AiApprovalCommand, AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { ApprovalState } from '../ai/approvals.js';
import type { AiConversationFacts } from '../ai/guards/pipeline.js';
import { guardCardIdOf } from './ai-routes-heard.js';

/** What one turn holds for the guard pipeline between a stopped or held call and what the user sees of it. */
export interface TurnGuards {
  /** The conversation facts the turn's tool calls carry. */
  facts: AiConversationFacts;
  /** The question card to stream right after `event`: the executor's own, for the call a guard stopped (GR4). */
  cardAfter(event: AiEvent): AiEvent | undefined;
  /** Whether a guard asked a card for this call; the turn stops after its step. */
  askedByExecutor(toolCallId: string): boolean;
  /** The target state of a call held for a card, which its approval token records (GR25). */
  stateOf(toolCallId: string): ApprovalState | undefined;
}

/**
 * The guard side of one turn, shared by the served route and by a host that drives the same turn
 * without a route. `heard` is what the host heard the user say, never a page's history or the model;
 * `approved` reads the state behind the grant a command just spent.
 */
export function turnGuardsOf(
  heard: AiConversationFacts,
  approved: (command: AiApprovalCommand) => ApprovalState | undefined
): TurnGuards {
  const heldStates = new Map<string, ApprovalState>();
  // Each card by the stopped call's id, until it streams.
  const cards = new Map<string, AiQuestion[]>();
  // The ids of those calls, kept after the card streams.
  const asked = new Set<string>();
  return {
    facts: {
      ...heard,
      questions: {
        ask: (toolCallId, questions) => {
          asked.add(toolCallId);
          cards.set(toolCallId, questions);
        },
      },
      approvalState: {
        held: (toolCallId, state) => heldStates.set(toolCallId, state),
        approved,
      },
    },
    cardAfter: (event) => {
      if (event.type !== 'tool_result') return undefined;
      const questions = cards.get(event.toolCallId);
      if (!questions) return undefined;
      cards.delete(event.toolCallId);
      return { type: 'question', toolCallId: guardCardIdOf(event.toolCallId), questions };
    },
    askedByExecutor: (toolCallId) => asked.has(toolCallId),
    stateOf: (toolCallId) => heldStates.get(toolCallId),
  };
}
