/** What `machine health` says of the disks of apps that no app uses any more. */

import { formatSizeBytes } from '@rediacc/shared/renet-contract';
import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { waitingLines } from './waiting-copies.js';

/** A disk on the machine that is no app. An engine can name a kind that this rdc does not know. */
export interface LeftDisk {
  kind: string;
  guid: string;
  bytes?: number;
  app?: string;
  peer?: string;
  since?: string;
  /** For the copy of a move that waits, by this config (waiting-copies.ts): its app, and the commands about the move. */
  name?: string;
  go_on?: string;
  give_up?: string;
  /** What removes it, on the machine. A copy that waits has none: the machine it comes from decides about that one. */
  command?: string;
}

/** The disks, and what the machine says of them: a line for each kind, with the command that removes one. */
export interface LeftDisks {
  disks: LeftDisk[];
  text: string[];
}

/** The disks in the answer of the machine; nothing for one that names none. */
export const leftDisksIn = (disks: unknown, text: unknown): { leftDisks?: LeftDisks } =>
  Array.isArray(disks) && disks.length > 0
    ? { leftDisks: { disks, text: Array.isArray(text) ? text.map(String) : [] } }
    : {};

/** For a structured output. The machine's lines name a delete at once, so an AI gets the disks alone. */
export const leftDisksFields = ({ disks, text }: LeftDisks): object =>
  isAiAsking()
    ? { left_disks: disks.map(({ command: _forAPerson, ...disk }) => disk) }
    : { left_disks: disks, left_disks_text: text };

/** The lines about them. They change no verdict: nothing of it is an app that is down. */
export function leftDisksLines({ disks, text }: LeftDisks): string[] {
  const waiting = waitingLines(disks);
  if (text.length > 0 && !isAiAsking()) return [...text, ...waiting];
  const bytes = disks.reduce((sum, disk) => sum + (disk.bytes ?? 0), 0);
  const guids = disks.map(({ guid }) => guid).join(', ');
  return [
    t('commands.machine.health.leftDisks', {
      count: disks.length,
      size: formatSizeBytes(bytes),
      guids,
    }),
    ...waiting,
  ];
}
