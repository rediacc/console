/**
 * The babysitter's executor side (PLAN-ai-security-fixes-mobile Design B3, box BS2): the reads of one team's run as
 * rdc commands (`machine health <m>`, `machine status <m> --containers`), fed to the shared collector, which maps each
 * answer to `AgenticFinding`s through the one `FINDING_TABLE` and names the sources the run really checked. The
 * unattended executor (UW2) runs the same reads in-process; the browser runner sends them through the executor.
 * No model is called.
 */
import {
  type BabysitCollection,
  type BabysitProducers,
  type BackupStreamStatusRow,
  collectBabysitFindings,
} from '@rediacc/shared/findings';

export { type BabysitCollection, type BabysitProducers, collectBabysitFindings };

/** The contract path and params of each machine read a run makes. */
export const BABYSIT_READS = {
  health: { pathKey: 'machine health', params: {} },
  containers: { pathKey: 'machine status', params: { containers: true } },
  /** The machine detection scan; read only when a run asks for the advisory source. */
  advisory: { pathKey: 'repo scan', params: {} },
} as const;

/** Runs one machine-plane command for a machine and answers its envelope data; throws when it failed. */
export type MachineRead = (
  pathKey: string,
  machine: string,
  params: Record<string, unknown>
) => Promise<unknown>;

/** The producers of a run whose machine reads go through `read`. */
export function commandProducers(input: {
  machines: () => Promise<readonly string[]>;
  read: MachineRead;
  backupStreams?: () => Promise<readonly BackupStreamStatusRow[]>;
  /** Also read the machine detection scan, making `advisory` a checked source. */
  advisory?: boolean;
}): BabysitProducers {
  return {
    machines: input.machines,
    health: (m) => input.read(BABYSIT_READS.health.pathKey, m, { ...BABYSIT_READS.health.params }),
    containers: (m) =>
      input.read(BABYSIT_READS.containers.pathKey, m, { ...BABYSIT_READS.containers.params }),
    ...(input.advisory
      ? {
          advisoryScan: (m: string) =>
            input.read(BABYSIT_READS.advisory.pathKey, m, { ...BABYSIT_READS.advisory.params }),
        }
      : {}),
    ...(input.backupStreams ? { backupStreams: input.backupStreams } : {}),
  };
}
