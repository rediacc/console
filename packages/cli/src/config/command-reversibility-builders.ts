/**
 * The vocabulary the reversibility rows are written in: the row type, the approval-tier constants
 * and the `row` and `rowRp` builders. The rows are in command-reversibility-rows-*.ts, assembled in
 * command-reversibility-table.ts.
 */

import type {
  AiAccess,
  ApprovalTier,
  CommandSeverity,
  CommandTouches,
  ContractReversibility,
  PermitKind,
  ReversibilityClass,
} from '@rediacc/shared/cli-contract/types';

/** One row: the contract's reversibility fields plus the one-line reason the operator signed. */
export interface ReversibilityRow extends ContractReversibility {
  reason: string;
  /** The options that raise the level of a run that sets them; absent when none does. */
  optionLevels?: readonly OptionLevel[];
}

/** The level of a run that sets any of `options`, in place of the command's own. It is never lower. */
export interface OptionLevel {
  /** Long option names without dashes. */
  options: readonly string[];
  /** The level holds for every run that leaves out one of these switches. */
  unless?: true;
  class: ReversibilityClass;
  severity: CommandSeverity;
  permitKind: PermitKind;
  reason: string;
}

const tiers = (grand: ApprovalTier, fork: ApprovalTier = grand): PermitKind => ({ grand, fork });

/** Runs with no prompt anywhere. */
export const FREE = tiers('none');
/** An Approve click anywhere. */
export const CLICK = tiers('click');
/** A security-key tap anywhere. */
export const TAP = tiers('tap');
/** An Approve click on a grand, no prompt on a fork. */
export const CLICK_ON_GRAND = tiers('click', 'none');
/** A security-key tap on a grand, no prompt on a fork. */
export const TAP_ON_GRAND = tiers('tap', 'none');
/** The drafting rule for a destructive row: a tap on a grand, a click on a fork. */
export const DESTRUCTIVE = tiers('tap', 'click');
/** `repo push`: a click from a grand, a tap when it overwrites an existing grand on the other machine. */
export const PUSH: PermitKind = {
  ...CLICK_ON_GRAND,
  when: { condition: 'overwrites-grand', tier: 'tap' },
};
/** `machine add`: a click, a tap when it logs in with a password to put the config's key on the machine. */
export const FIRST_LOGIN: PermitKind = {
  ...CLICK,
  when: { condition: 'first-login', tier: 'tap' },
};
/** `config prune`: a tap, nothing when it runs as a preview. */
export const PRUNE: PermitKind = { ...TAP, when: { condition: 'preview', tier: 'none' } };

/** A row's class, what it touches and its AI access, in that order: `'U target tool'`. */
type RowSpec = `${ReversibilityClass} ${CommandTouches} ${AiAccess}`;

export function row(spec: RowSpec, permitKind: PermitKind, reason: string): ReversibilityRow {
  const [cls, touches, aiAccess] = spec.split(' ') as [
    ReversibilityClass,
    CommandTouches,
    AiAccess,
  ];
  return { class: cls, touches, needsRecoveryPoint: false, aiAccess, permitKind, reason };
}

/** A row whose command needs a recovery point on an original repo first (R14). */
export function rowRp(spec: RowSpec, permitKind: PermitKind, reason: string): ReversibilityRow {
  return { ...row(spec, permitKind, reason), needsRecoveryPoint: true };
}

/** `base` with the options that raise its level. */
export function withOptions(
  base: ReversibilityRow,
  ...optionLevels: readonly OptionLevel[]
): ReversibilityRow {
  return { ...base, optionLevels };
}

/** `--to` of a fork: all data of the app goes to another machine. */
export const LEAVES_MACHINE: OptionLevel = {
  options: ['to'],
  class: 'R',
  severity: 'caution',
  permitKind: CLICK,
  reason: 'Puts all data of the app, stored passwords included, on another machine.',
};

/** `--provision` of a transfer: the target machine is made at a cloud provider first. */
export const PROVISIONS: OptionLevel = {
  options: ['provision'],
  class: 'X',
  severity: 'destructive',
  permitKind: TAP,
  reason: 'Makes a new machine at a cloud provider, which costs money.',
};
