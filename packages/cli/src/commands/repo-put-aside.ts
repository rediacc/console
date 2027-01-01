/**
 * What `repo pull`, `repo migrate` and the first copies of a family's move say about a copy they put aside, and the
 * structured result of a pull. renet prints one line: {"pull_result": {..., "putAside": {...}}}, `migrate_result` for a
 * move. A renet that does not print it leaves nothing to say.
 */

import { outputService } from '../services/core/output.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import { sayArrived } from '../services/repo/arrived.js';
import { putAsideSentence } from '../services/repo/put-aside.js';
import { telemetryService } from '../services/telemetry/telemetry.js';
import type { OutputFormat } from '../types/index.js';
import { sayLeftStopped } from './repo-pull-left.js';

const RESULT_KEYS = ['push_result', 'pull_result', 'migrate_result'] as const;
type ResultKey = (typeof RESULT_KEYS)[number];
type TransferResult = Record<string, unknown>;

/** The object a line of renet's output holds behind its `[function] ` prefix; empty for a log line, or a part of one. */
function objectIn(line: string): Record<string, unknown> {
  const start = line.indexOf('{');
  if (start < 0) return {};
  try {
    return JSON.parse(line.slice(start)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** The result line of a transfer in renet's output. */
function extractTransferResult(
  output: string | undefined
): { key: ResultKey; result: TransferResult } | undefined {
  for (const line of (output ?? '').split('\n')) {
    const parsed = objectIn(line);
    const key = RESULT_KEYS.find((k) => typeof parsed[k] === 'object' && parsed[k] !== null);
    if (key) return { key, result: parsed[key] as TransferResult };
  }
  return undefined;
}

/** Say that a copy was put aside on `machine`. A warning, so a structured output carries it as well. */
export function reportPutAside(repo: string, machine: string, result: object | undefined): void {
  const putAside = (result as { putAside?: unknown } | undefined)?.putAside;
  if (putAside) outputService.warn(putAsideSentence(repo, machine, putAside));
}

bindStepHandler('reportTransfer', async ({ machine, params, output, own }) => {
  const text = (name: string) => (typeof params[name] === 'string' ? params[name] : undefined);
  let found: ReturnType<typeof extractTransferResult>;
  // A report never fails the transfer: the steps after it start the repository or delete a source.
  try {
    found = extractTransferResult(output);
    if (!found) return;
    if (found.key === 'pull_result' && typeof params.format === 'string') {
      if (params.format !== 'table') {
        outputService.print(found.result, params.format as OutputFormat);
      }
    }
    const target = typeof params.target === 'string' ? params.target : machine;
    reportPutAside(String(params.repo), target, found.result);
    // A push says it with its numbers.
    if (found.key !== 'push_result') sayArrived(found.result, target);
  } catch (error) {
    telemetryService.trackError(error, { operation: 'repo.report_transfer' });
    return;
  }
  if (params.isLeftStopped !== true) return;
  // Not under the guard above: a start that a person has asked for and that fails is said.
  await sayLeftStopped({
    repository: String(params.repo),
    entry: text('entry'),
    machine,
    datastore: text('datastore'),
    notStarted: found.result.notStarted,
    canAsk: own === true && params.format === 'table',
  });
});
