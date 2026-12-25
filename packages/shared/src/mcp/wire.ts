/**
 * The words of a tool as an MCP client gets them. The registry's texts also feed our own chat, which has no
 * introduction to hold what repeats, so they stay whole there and are shortened here, for both servers alike.
 * Every client that loads all tools at once pays for each character.
 */

/** Said once in the introduction (instructions.ts, "Long runs"). */
const JOB_SENTENCE =
  / Returns the result, or a job id when the run outlasts about \d+ s \(follow it with job_status or job_logs\)\./;

const SHORT_FIELDS: ReadonlyMap<string, string> = new Map([
  [
    'Repository ref: name, or name:tag, optionally with @machine (for example shop or shop:test)',
    'Repository: name or name:tag, @machine optional',
  ],
  [
    'Start the job and return its job id at once instead of waiting for it.',
    'Return the job id at once',
  ],
]);

export const wireDescription = (description: string): string =>
  description.replace(JOB_SENTENCE, '');

export const wireFieldDescription = (description: string): string =>
  SHORT_FIELDS.get(description) ?? description;

/** The name a client shows a person: the tool's own, readable. */
export function wireTitle(name: string): string {
  const words = name.replaceAll('_', ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}
