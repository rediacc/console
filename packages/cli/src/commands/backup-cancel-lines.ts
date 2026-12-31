/** What the machine prints while it cancels backups: the lines that are its answer, and the rest, which a person follows live. */

import { stripVTControlCharacters } from 'node:util';
import { isAgentCaller } from '../services/backup/strategy-cover-guard.js';
import { currentRequestContext, writeStderr } from '../services/core/request-context.js';
import { isQuietLogrusLine } from '../services/executor/output-lines.js';
import type { RenetEvent } from '../services/executor/types.js';

const ENDED = /^cancelled (\S+)\.service$/;
const ENDED_WITH_ERROR = /^This backup has ended with an error\b.*: (\S+)\.service$/;
/** What a backup says of an app that stays down. The names alone are read. */
const DOWN = /^\| ([\w.:-]+) DID NOT START AGAIN\b/;
/** What rdc has said itself before the wait. */
const SAID_BEFORE = 'The backup was told to stop.';

/** For `answerLines`: a line of a backup or of an app stands behind "| " and is none of these. */
export const CANCEL_ANSWERS = `${ENDED.source}|${ENDED_WITH_ERROR.source}|^${SAID_BEFORE.replaceAll('.', '[.]')}`;

export interface CancelAnswer {
  /** The units that have ended. */
  ended: ReadonlySet<string>;
  /** Those of them that ended with an error: an app can have stayed down. */
  withError: ReadonlySet<string>;
  /** The machine gave no output, or it began to stop a backup and named none that has ended. */
  isUnclear: boolean;
}

const namesIn = (lines: readonly string[], answer: RegExp): ReadonlySet<string> =>
  new Set(lines.flatMap((line) => answer.exec(line)?.[1] ?? []));

export function readCancelAnswer(stdout: string | undefined): CancelAnswer {
  const lines = (stdout ?? '').split('\n').map((line) => line.trimEnd());
  const ended = namesIn(lines, ENDED);
  const hasBegun = lines.some((line) => line.startsWith(SAID_BEFORE));
  return {
    ended,
    withError: namesIn(lines, ENDED_WITH_ERROR),
    isUnclear: stdout === undefined || (hasBegun && ended.size === 0),
  };
}

/** The apps that do not run again, for whoever follows the lines live: out of a request these lines are gone. */
export function appsDownIn(stdout: string | undefined): string[] {
  const lines = followsLive() ? (stdout ?? '').split('\n') : [];
  return [...namesIn(lines, DOWN)];
}

/**
 * Whether the lines are shown as they come: at the terminal of a person. An AI agent and a request get the answer.
 */
export const followsLive = (): boolean => currentRequestContext() === undefined && !isAgentCaller();

const isAnswer = (line: string): boolean => ENDED.test(line) || ENDED_WITH_ERROR.test(line);

/** Shows one event of the job on stderr, so stdout stays free for a document. */
export function showCancelLine(event: RenetEvent): void {
  if (event.type !== 'output') return;
  for (const raw of (event.msg ?? '').split('\n')) {
    const line = stripVTControlCharacters(raw).trimEnd();
    if (!line || isAnswer(line) || line.startsWith(SAID_BEFORE) || isQuietLogrusLine(line)) {
      continue;
    }
    writeStderr(`${line}\n`);
  }
}
