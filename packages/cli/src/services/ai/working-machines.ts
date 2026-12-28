/**
 * Which machines did what was asked in this turn. A command's answer can say that the server software of a machine is of
 * another version, and the assistant then offered to update it under a plain list (operator, 2026-12-28). That is no step
 * the person asked about, and it changes the machine for every app on it: the button is offered only where a command
 * failed there, or where nothing but the machine itself was asked about.
 */
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { AiToolResult } from './tools/types.js';

const UPDATE = 'machine setup';

const DOES_ITS_WORK: ReadonlySet<AiToolResult['status']> = new Set(['ok', 'warnings', 'running']);

export class WorkingMachines {
  private readonly works = new Set<string>();
  private readonly fails = new Set<string>();

  /** A command of this turn has ended on `machine`. One about the machine itself says nothing of the work on it. */
  note(pathKey: string, machine: string | undefined, status: AiToolResult['status']): void {
    if (machine === undefined || pathKey.startsWith('machine ')) return;
    (DOES_ITS_WORK.has(status) ? this.works : this.fails).add(machine);
  }

  /** Why a next step is not offered, or null. */
  problem({ pathKey, positionals }: AiApprovalCommand): string | null {
    const { name } = positionals;
    if (pathKey !== UPDATE || typeof name !== 'string') return null;
    if (!this.works.has(name) || this.fails.has(name)) return null;
    return `${name} just did what was asked, so an update of its server software is not offered: another version alone is no reason. Do not advise it either, unless the user asks.`;
  }
}
