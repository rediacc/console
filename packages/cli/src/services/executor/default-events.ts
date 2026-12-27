/** How a call shows the events of its job when nobody asked for another way. */

import { createAnswerFilter } from './coded-answer.js';
import { renderJobEvent } from './job-remote.js';
import type { RenetEvent } from './types.js';

/**
 * Steps and problems show, the output of renet does not: it is chatter for every verb that did not ask for it. A coded refusal in
 * the log does not show either, nor what repeats it, since the command says it once and in the words for the one who asks.
 * `reword` changes the text that is shown; what is a refusal is judged by the text as it came.
 */
export function defaultEventRenderer(
  reword: (text: string) => string = (text) => text
): (event: RenetEvent) => void {
  const answers = createAnswerFilter();
  return (event) => {
    if (event.type === 'log' && answers.hides(event.msg ?? '')) return;
    if (event.type === 'output') return;
    renderJobEvent(event.msg ? { ...event, msg: reword(event.msg) } : event);
  };
}
