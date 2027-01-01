/**
 * Which command row of a chat (or of one answer of its question card) carries the run picture: the first run whose
 * command plays the picture's family, else the first run. A move that opens with a snapshot fork draws its
 * transfer picture under the move, not under the fork (move-a-repo, snapshot first), and a backup check that
 * opens with a status read draws the backup under the snapshot. Pure: the server resolves the runs with it
 * (chat-stage-data.ts, solution-chat-loader.ts).
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';

/**
 * The animation family of each command path a sample chat runs, as its overlay names it
 * (packages/shared/src/cli-contract/animations/overlay/<path>.json `family`; a test holds the two equal and fails
 * on a path a sample chat runs that this table lacks).
 */
export const PATH_FAMILY: Readonly<Record<string, string>> = {
  'advisory check': 'health-check',
  'backup immutability show': 'inspect',
  'backup restore': 'backup-vault',
  'backup retention preview': 'inspect',
  'backup snapshot': 'backup-vault',
  'backup status': 'inspect',
  'backup verify': 'health-check',
  'cluster migrate': 'transfer',
  'cluster status': 'inspect',
  'config show': 'inspect',
  'machine health': 'health-check',
  'repo delete': 'destructive',
  'repo fork': 'cow-clone',
  'repo freeze': 'lifecycle',
  'repo health': 'health-check',
  'repo migrate': 'transfer',
  'repo admin autostart list': 'inspect',
  'repo promote': 'traffic',
  'repo status': 'inspect',
  'repo route reset': 'traffic',
  'repo route switch': 'traffic',
  'repo thaw': 'lifecycle',
  'repo up': 'lifecycle',
};

/** A run a picture plays under: its call id, command line and path. */
export interface PictureRun {
  toolCallId: string;
  commandLine: string;
  pathKey: string;
}

/** The run of the messages that plays `family` (the first that does, else the first run); undefined with none. */
export function pictureRunOf(
  messages: readonly AiMessageBody[],
  family: string | null
): PictureRun | undefined {
  const runs = messages
    .flatMap((m) => m.runs ?? [])
    .filter((r): r is typeof r & PictureRun => Boolean(r.commandLine && r.pathKey));
  const own = runs.find((r) => PATH_FAMILY[r.pathKey] === family) ?? runs[0];
  return own
    ? { toolCallId: own.toolCallId, commandLine: own.commandLine, pathKey: own.pathKey }
    : undefined;
}

/** The run of the messages that plays exactly `family`, or undefined (a trunk that runs none of it). */
export function familyRunOf(
  messages: readonly AiMessageBody[],
  family: string | null
): PictureRun | undefined {
  const run = pictureRunOf(messages, family);
  return run && PATH_FAMILY[run.pathKey] === family ? run : undefined;
}
