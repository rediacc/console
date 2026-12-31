/**
 * What a converge pass left behind, in sentences: the apps whose restart failed, and the commands that go on. The one place for it:
 * `machine converge`, the end of `machine setup`, the pass beside another command, and a command that has `machine setup` run by a
 * child rdc (`server install`).
 *
 * renet says that the restart of an app failed, and not whether the app runs now. So that is what is said.
 */

import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import type { OutputFormat } from '../../types/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { createRepoNameResolver, loadGuidMap } from '../../utils/guid-resolver.js';
import { repoNamesInText } from '../../utils/names-at-hand.js';
import { rdcCommand } from '../config/config-name.js';
import { outputService } from '../core/output.js';
import { currentOutputFormat, isMachineReadable } from '../core/output-format.js';
import { reasonWithinLimits } from '../core/outside-names.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import type { ConvergeReport } from './runtime-converge.js';

/** The error code of a command that did its work, after which an app may not run that ran before. */
export const APP_NOT_BACK = 'APP_NOT_BACK';

/** An end that is not well: what is true, and the commands that go on. */
export interface PassEnding {
  message: string;
  next: NextAction;
}

type Step = NonNullable<NextAction['options']>[number];

const closed = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

/** A sentence with its reason, or closed without one. */
const because = (sentence: string, reason: string | undefined): string => {
  const why = reason?.trim();
  return closed(why ? `${sentence}: ${why}` : sentence);
};

/** The look at the machine, and `steps` that start or restart apps: those are for a person. */
function nextOf(machine: string, steps: Step[]): NextAction {
  const look = {
    description: t('commands.machine.converge.nextLook'),
    run: rdcCommand(`machine health ${machine}`),
  };
  if (isAiAsking()) return { summary: `${look.description}.`, options: [look] };
  return { summary: t('commands.machine.converge.nextSummary'), options: [look, ...steps] };
}

/** The apps whose restart failed, or null when there is none. The report is as this request may hear it (parseConvergeReport). */
export async function endingOfPass(
  machine: string,
  report: ConvergeReport
): Promise<PassEnding | null> {
  const failed = report.results.filter(({ status }) => status === 'failed');
  if (failed.length === 0) return null;
  const nameOf = createRepoNameResolver(await loadGuidMap());
  const inWords = await repoNamesInText();
  const sentences: string[] = [];
  const starts: Step[] = [];
  for (const row of failed) {
    const { name: app, source } = nameOf(row.guid, row.name);
    sentences.push(inWords(because(t('commands.machine.converge.appUnsure', { app }), row.error)));
    // Only an app of this config can be started by its name.
    if (source !== 'config') continue;
    starts.push({
      description: t('commands.machine.converge.nextStart', { app }),
      run: rdcCommand(`repo up ${app}@${machine}`),
    });
  }
  return { message: sentences.join(' '), next: nextOf(machine, starts) };
}

/** The end of a pass that gave no report: what it did to the apps is not known. The reason comes from the machine or the way to it. */
export const endingUnknown = (machine: string, reason?: string): PassEnding => ({
  message: because(
    t('commands.machine.converge.noReport', { machine }),
    reason && reasonWithinLimits(reason)
  ),
  next: nextOf(machine, [
    {
      description: t('commands.machine.converge.nextResume'),
      run: rdcCommand(`machine converge ${machine}`),
    },
  ]),
});

const linesOf = ({ options }: NextAction): string[] =>
  (options ?? []).map(({ description, run }) => `${description}: ${run}`);

/** The ending in one text, for a warning beside a command that goes on. */
export const inOneText = ({ message, next }: PassEnding): string =>
  [message, ...linesOf(next)].join('\n');

/** End the command with it: the exit code, the entry in `errors` of the JSON answer, and the text for a person. The caller prints its data. */
export function endWith(
  { message, next }: PassEnding,
  exitCode = 1,
  format: OutputFormat = currentOutputFormat()
): void {
  outputService.fail(exitCode, message, { code: APP_NOT_BACK, next });
  if (isMachineReadable(format)) return;
  outputService.error(message);
  for (const line of linesOf(next)) outputService.info(line);
}

/** The same ending behind another sentence that says what the command did. */
export const after = (done: string, { message, next }: PassEnding): PassEnding => ({
  message: `${closed(done)} ${message}`,
  next,
});

/** The ending that a child `rdc machine setup` gave in its JSON answer, or null when it ended for another reason. */
export function endingOfChild(stdout: string, machine: string): PassEnding | null {
  let answer: { errors?: { code?: string; message?: string; next?: NextAction }[] | null } | null;
  try {
    answer = parseCapturedJson(stdout) ?? null;
  } catch {
    return null;
  }
  const found = answer?.errors?.find((error) => error.code === APP_NOT_BACK);
  if (!found?.message || !found.next) return null;
  // The child does not know who has asked this command.
  return { message: found.message, next: isAiAsking() ? nextOf(machine, []) : found.next };
}
