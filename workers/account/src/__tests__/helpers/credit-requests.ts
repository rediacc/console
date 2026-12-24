/** What the credit ledger suites ask the ledger for. */

/** The dearer model, so that a small call still costs several credits. */
export const MODEL = 'anthropic/claude-sonnet-5.6';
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
