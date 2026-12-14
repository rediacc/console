/**
 * Which scenario a sample chat's run plays and the invented names it reports (`run_data`), by chat, so the picture
 * names what the chat's text names. Pure and shared: the server resolves the hero chats' runs with it
 * (chat-stage-data.ts) and the constellation's lazy loader resolves the solution chats' runs in the browser
 * (solution-chat-loader.ts). The names are invented (sample regions, sample apps); the fixtures are synthetic.
 *
 * The names come from the chat's own command line (the run the picture plays under, picture-run.ts; the first run
 * by default; read by command-args.ts): the repo, its machine, the restored copy (`--as`), a move's source and
 * target, a fork's parent and name. A move chat's line holds the region placeholders (`{source}`), which the island
 * fills per play (regions.ts).
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { commandArgs, commandLabels } from './command-args';
import type { RunData } from './family-replay-data';

const GIB_2 = 2_147_483_648;

/**
 * Names a family draws even when its fixture's scenario reports none: a move's machines, a fork's two names, the
 * object an inspection or a removal acts on. Every other family labels only what its
 * fixture reports (a restore's `artifact`, `machine`, `as`; a check's `machine`).
 */
const FAMILY_LABELS: Readonly<Record<string, readonly string[]>> = {
  transfer: ['repo', 'source', 'target'],
  'cow-clone': ['parent', 'fork'],
  inspect: ['repo', 'machine'],
  destructive: ['repo', 'machine'],
};

/**
 * What a chat's picture shows that its command line does not carry: a move's size (the tutorial's 2 GiB repo,
 * tutorial-live-migration.cast), the machine of a check whose command names none, a cluster's source.
 */
export const RUN_DATA_EXTRA: Readonly<Record<string, RunData>> = {
  'move-a-repo': { bytes: GIB_2 },
  'migration-safety': { bytes: GIB_2 },
  'backup-verification': { machine: 'fra-1' },
  'continuous-security-testing': { machine: 'par-1' },
  'kubernetes-cluster-mobility': { source: 'fra-cluster' },
};

/** The chat fields the run data reads. */
export interface RunDataChat {
  id: string;
  family: string | null;
  messages: readonly AiMessageBody[];
}

/** The first run's command line and path, the one the picture plays under. */
export function firstCommand(
  messages: readonly AiMessageBody[]
): { commandLine: string; pathKey: string } | undefined {
  for (const message of messages) {
    for (const run of message.runs ?? []) {
      if (run.commandLine && run.pathKey)
        return { commandLine: run.commandLine, pathKey: run.pathKey };
    }
  }
  return undefined;
}

/** The text keys a stream reports as `run_data`. */
function reportedNames(events: readonly WireEvent[]): Set<string> {
  const keys = new Set<string>();
  for (const e of events) {
    if (e.type === 'run_data' && e.key !== undefined && typeof e.value === 'string')
      keys.add(e.key);
  }
  return keys;
}

/**
 * The invented `run_data` of a chat's run: the names its command carries (`command`, the run the picture plays
 * under; the first run by default), limited to those its family draws or its fixture's events report, then
 * RUN_DATA_EXTRA.
 */
export function runDataOf(
  chat: RunDataChat,
  events: readonly WireEvent[],
  command: { commandLine: string; pathKey: string } | undefined = firstCommand(chat.messages)
): RunData {
  const args = command ? commandArgs(command.commandLine, command.pathKey) : undefined;
  const wanted = reportedNames(events);
  for (const key of FAMILY_LABELS[chat.family ?? ''] ?? []) wanted.add(key);
  const labels = args ? commandLabels(args) : {};
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(labels)) if (wanted.has(key)) out[key] = value;
  // A move's size belongs to its transfer picture only: another answer of the move chat (the target's health
  // check) would print it as a raw "bytes 2147483648" row (blind panel QC).
  const extra = Object.entries(RUN_DATA_EXTRA[chat.id] ?? {}).filter(
    ([key]) => key !== 'bytes' || chat.family === 'transfer'
  );
  return { ...out, ...Object.fromEntries(extra) };
}

/**
 * Numbers a chat's fixture reports that its chat must not show: the cluster move has no measured size or
 * downtime (the fixture's 2 GiB and 20.5 s are a repo's, tutorial-live-migration.cast).
 */
export const RUN_DATA_OMIT: Readonly<Record<string, readonly string[]>> = {
  'kubernetes-cluster-mobility': ['bytes', 'downtimeMs'],
};

/** The scenario a chat's run plays when not the one that succeeded. */
export const SCENARIO: Readonly<Record<string, string>> = {
  // The backup question is a status check (the verification variant).
  'check-backups': 'status',
  // The check succeeds (exit 0) and finds an exposure: the picture finishes with warnings for the finding.
  'fix-a-cve': 'warnings',
  'continuous-security-testing': 'warnings',
};

/** The events without the numbers a chat must not show (RUN_DATA_OMIT). */
export function omitRunData(events: readonly WireEvent[], keys: readonly string[]): WireEvent[] {
  if (keys.length === 0) return [...events];
  return events.filter(
    (e) => !(e.type === 'run_data' && e.key !== undefined && keys.includes(e.key))
  );
}
