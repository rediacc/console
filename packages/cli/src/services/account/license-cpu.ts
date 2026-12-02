/**
 * The per-machine CPU ceiling and the repository cap as the CLI prints them (PLAN-pricing-cpu-ceiling Design 5,
 * PLAN-pricing-seat-repo-caps Design 3). The server judges both; the CLI only forwards the machine's online CPU
 * count with an issuance and shows what comes back, so nothing here can refuse work.
 */
import { t } from "../../i18n/index.js";
import { outputService } from "../core/output.js";

/** The refusal code of a new original repository past the plan's repository cap. */
export const REPOSITORY_LIMIT_REACHED = "REPOSITORY_LIMIT_REACHED";
/** The refusal code of an issuance on a machine over its CPU ceiling once the grace has ended. */
export const CPU_CEILING_EXCEEDED = "CPU_CEILING_EXCEEDED";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The `cpuCeiling` block a licence response carries while a machine is over its ceiling. */
export interface CpuCeilingStatus {
  machineId: string;
  cpuCount: number;
  ceiling: number;
  firstOverAt: string;
  graceEndsAt: string;
  graceEnded: boolean;
}

/** Whole days from `now` to the grace end, never below 0. */
export function cpuGraceDaysLeft(status: CpuCeilingStatus, now: Date = new Date()): number {
  const left = new Date(status.graceEndsAt).getTime() - now.getTime();
  return Number.isFinite(left) ? Math.max(0, Math.ceil(left / DAY_MS)) : 0;
}

/** One warning line for a machine over its ceiling; nothing when the response carries no block. */
export function warnCpuCeiling(status: CpuCeilingStatus | undefined, now: Date = new Date()): void {
  if (!status) return;
  const key = status.graceEnded
    ? "errors.subscription.cpuCeilingGraceEnded"
    : "errors.subscription.cpuCeilingWarning";
  outputService.warn(
    t(key, {
      count: status.cpuCount,
      ceiling: status.ceiling,
      days: cpuGraceDaysLeft(status, now),
    }),
  );
}
