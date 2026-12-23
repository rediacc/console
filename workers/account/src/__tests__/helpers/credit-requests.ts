import { PRICE_TABLE } from '../../../../../packages/shared/src/ai-credits/index.js';

/** What the credit ledger suites ask the ledger for. */

export const MODEL = PRICE_TABLE[0]?.model ?? '';
/** An expiry no suite reaches. */
export const FUTURE = '2027-11-25T10:00:00.000Z';

export function request(
  id: string,
  over: Partial<{
    conversationId: string;
    bodyBytes: number;
    maxTokens: number;
    model: string;
  }> = {}
) {
  return {
    reservationId: id,
    userId: 'u1',
    conversationId: 'c1',
    model: MODEL,
    bodyBytes: 3000,
    maxTokens: 1000,
    ...over,
  };
}
