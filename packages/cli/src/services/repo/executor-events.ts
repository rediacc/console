/** The events of the executor's list, joined onto the verdicts about the images of a machine (`repo admin orphan list --executor-events`). */

import { readFile } from 'node:fs/promises';
import { t } from '../../i18n/index.js';
import type { MachineRepoVerdict } from './orphan-repos.js';

/** One line of `executor_orphans list --json` (.ci/rediacc_ci/ops/executor_orphans.py): an executor-created repo, fork or machine. */
export interface ExecutorEvent {
  machine: string | null;
  repo: string | null;
  guid: string | null;
  at: string | null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Parse the tool's JSON lines (blank lines skipped). A line that is not a JSON object is a hard error naming its number. */
export function parseExecutorEvents(text: string): ExecutorEvent[] {
  const events: ExecutorEvent[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      parsed = null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(
        t('commands.repo.admin.orphan.list.executorEventsBadLine', { line: index + 1 })
      );
    }
    const row = parsed as Record<string, unknown>;
    events.push({
      machine: textOrNull(row.machine),
      repo: textOrNull(row.repo),
      guid: textOrNull(row.guid),
      at: textOrNull(row.at),
    });
  }
  return events;
}

export async function readExecutorEvents(file: string): Promise<ExecutorEvent[]> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new Error(
      t('commands.repo.admin.orphan.list.executorEventsUnreadable', {
        file,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
  return parseExecutorEvents(text);
}

/** A GUID-less event names the repo as the executor saw it: the whole archived ref (`name` or `name:tag`) or its name part. */
function namesEvent(ref: string | null, repo: string | null): boolean {
  // A GUID-less event that names no repo cannot place itself on any orphan.
  return ref !== null && repo !== null && (ref === repo || ref.split(':')[0] === repo);
}

/**
 * Join the executor's events onto the verdicts. Only an event whose machine is `machine` counts: an event naming no
 * machine cannot place the image on this one. An event carrying a GUID matches the image with that GUID; an event
 * carrying none (one recorded before the executor shipped the GUID) matches each orphan whose archived ref is the event's
 * repo or whose name part (before the tag) is the event's repo: an event `alpha:v2` marks only `alpha:v2`, while an event
 * `alpha` cannot tell the tags apart and marks every orphan `alpha:*` on the machine. A matched orphan gets the executor reason with the event time. A protected image keeps its verdict
 * and reason, and an unmatched orphan keeps its own reason: another cause produced it.
 */
export function applyExecutorEvents(
  rows: MachineRepoVerdict[],
  events: ExecutorEvent[],
  machine: string
): MachineRepoVerdict[] {
  const onMachine = events.filter((e) => e.machine === machine);
  return rows.map((row) => {
    if (row.verdict !== 'orphaned') return row;
    const guid = row.guid.toLowerCase();
    const hit = onMachine.find((e) =>
      e.guid === null ? namesEvent(row.name, e.repo) : e.guid.toLowerCase() === guid
    );
    if (!hit) return row;
    return {
      ...row,
      reason: t('commands.repo.admin.orphan.list.executorReason', { at: hit.at ?? '-' }),
    };
  });
}
