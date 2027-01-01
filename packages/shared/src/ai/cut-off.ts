/** The end of a chat answer that hit its length limit, read the same way by the executor and by the page. */

/** What the user reads when a reply hit its length limit before its first word (a model that thought until then). */
export const CUT_OFF_TEXT =
  'The answer was cut off at its length limit before it began. Ask again, or ask for one step at a time.';

/** Whether an answer stops in the middle at its length limit, and does not say so itself. */
export function isCutShort(finishReason: string, text: string): boolean {
  return finishReason === 'length' && !text.trimEnd().endsWith(CUT_OFF_TEXT);
}
