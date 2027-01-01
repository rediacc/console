/**
 * The licensing rule values that live outside packages/shared: renet's machine-id grace (private/renet
 * pkg/license/types.go `MachineIDGracePeriod`, `FreeMachineIDGracePeriod`) and the account server's renewal windows
 * (private/account/src/services/subscription.service.ts `computeRepoLicenseWindows`). The
 * values are read from `license-rule-values.generated.json`, which `check-rule-registry.ts --write-values` writes from
 * those sources and the gate holds to them wherever the submodules are checked out, so the website, the rule registry
 * and the docs gate state them without typing them by hand.
 */
import data from './license-rule-values.generated.json' with { type: 'json' };

const HOURS_PER_DAY = 24;

export const LICENSE_RULE_VALUES = {
  /** Machine-id grace in days (renet `MachineIDGracePeriod`): a licence stays valid this long after the machine id stops matching. */
  machineIdGraceDays: data.renet.machineIdGraceHours / HOURS_PER_DAY,
  /** The same grace in hours on a free or free-eligible basis whose organization never paid (renet `FreeMachineIDGracePeriod`). */
  freeMachineIdGraceHours: data.renet.freeMachineIdGraceHours,
  /** Days after its issue on which an original repository's licence is due for refresh (account `computeRepoLicenseWindows`, grand). */
  originalRefreshDays: data.account.originalRefreshDays,
  /** Days after its issue on which a copy's (fork's) licence is due for refresh (account `computeRepoLicenseWindows`, fork). */
  copyRenewalDays: data.account.copyRenewalDays,
  /** Days a copy's (fork's) licence lasts at most before it must renew (account `computeRepoLicenseWindows`, fork). */
  copyLicenseDays: data.account.copyLicenseDays,
} as const;
