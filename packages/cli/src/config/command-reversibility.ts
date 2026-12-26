/**
 * The reversibility table (PLAN-sma-guardrails Design 5, box GR7): one row per contract command.
 * Signed-Off: ASKED:2026-12-18T20:47Z (operator, batch 5 of worklist #3a041999; Design 6 follow-ups batch 6, 20:49Z; aiAccess permit for backup schedule and backup strategy bind, set, unbind: ASKED:2026-12-23T16:43Z; the levels checked against what each command does, and the option levels: ASKED:2026-12-25T20:05Z; which command takes a click and which the passkey: the operator's answers of 2026-12-26)
 *
 * Each row carries the command's class (`R` reversible by a declared inverse or a read, `U` a data
 * risk in place, `X` irreversible), what it touches (`target`, `source-only`, `machine`, `local`),
 * whether an original repo needs a recovery point first (R14), how an AI reaches it (`aiAccess`),
 * its approval tiers (`permitKind`) and a one-line reason.
 *
 * Approval is the class plus one run-time fact: does the command touch its named repo, and is that
 * repo a grand. Grand or fork is decided by GUID (`repoStateOfRecord`, never by the name or a
 * `:tag`), and an unresolvable repo counts as a grand ({@link approvalTier}).
 *
 * The signed table (ASKED:2026-12-18T20:47Z) settles the 18 commands whose two older flags
 * disagreed (severity `caution`, MCP `destructive`): on a fork every one runs with no prompt; on a
 * grand `repo fork`, `repo checkout` and `repo commit` are free, `repo up`, `repo exec`,
 * `repo migrate`, `backup repair`, `backup reconcile` and `repo create` need an Approve click, and
 * `repo merge`, `repo pull`, `backup restore` and a `repo push` that overwrites an existing grand on
 * the other machine need a security-key tap. Machine-wide `machine restart-services`,
 * `machine converge`, `backup toc-key sync` and `config prune` (none as a preview) need a click,
 * `machine provision` a tap. Every other row follows the drafting rule: the stricter of
 * `COMMAND_SEVERITY` and the MCP `destructive` flag; destructive on a fork is a click, destructive
 * on a grand or irreversible (money, machine removal) a tap; a caution row is a click.
 *
 * A row can carry `optionLevels`: options that make a run cost more than the command's own level says
 * (`repo sync upload --mirror`). {@link dangerOf} answers for one run. {@link reversibilityProblems}
 * keeps the tables together: the severity, the row and the MCP annotation of a command must agree, and
 * a command that stands apart on purpose is named in {@link KNOWN_APART} with its reason.
 *
 * Until the `Signed-Off:` line above exists, {@link effectiveRow} gives those 18 commands the
 * union of the two flags (class at least `U`, a tap on a grand and a click on a fork), so no hold
 * loosens before the operator signs. scripts/gen/reversibility.ts checks the table against the
 * commands; the contract generator copies each row into `ContractCommand.reversibility`.
 */

import type {
  ApprovalCondition,
  ApprovalTier,
  CommandSeverity,
  ContractReversibility,
  ReversibilityClass,
} from '@rediacc/shared/cli-contract/types';
import type { RepoState } from '@rediacc/shared/policy';
import {
  DESTRUCTIVE,
  type OptionLevel,
  type ReversibilityRow,
} from './command-reversibility-builders.js';
import { COMMAND_REVERSIBILITY } from './command-reversibility-table.js';

export { COMMAND_REVERSIBILITY, type OptionLevel, type ReversibilityRow };

/** The signature the header's `Signed-Off:` line carries; `null` before the operator signs. */
export const REVERSIBILITY_SIGNED_OFF: string | null = 'ASKED:2026-12-18T20:47Z';

/** The canary family and `repo replicate refresh` stay hand-off only until their R34 proofs land (GR27). */
export const HANDOFF_UNTIL_PROVEN: ReadonlySet<string> = new Set([
  'repo canary create',
  'repo canary remove',
  'repo canary status',
  'repo canary weight',
  'repo replicate refresh',
]);

/** The fields of a command the table is checked against: today's two flags and its MCP exclusion. */
export interface ReversibilityInput {
  pathKey: string;
  severity: CommandSeverity;
  /** The MCP `destructive` annotation, when the command carries one. */
  destructive?: boolean;
  mcpExcludeReason?: string;
}

/** Whether today's two flags disagree on a command: severity `caution` but MCP `destructive`. */
export function flagsDisagree(input: ReversibilityInput): boolean {
  return input.severity === 'caution' && input.destructive === true;
}

const CLASS_RANK: Record<ReversibilityClass, number> = { R: 0, U: 1, X: 2 };
const SEVERITY_RANK: Record<CommandSeverity, number> = { none: 0, caution: 1, destructive: 2 };
const TIER_RANK: Record<ApprovalTier, number> = { none: 0, click: 1, tap: 2 };

/** The level of one run: what an approval surface needs to know about it. */
export interface Danger extends Pick<OptionLevel, 'class' | 'severity' | 'permitKind'> {}

/** An option counts as set unless its value is plainly absent or off, so a doubtful one raises the level. */
function isSet(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== false && value !== '';
}

const strictest = <T extends string>(rank: Record<T, number>, a: T, b: T): T =>
  rank[a] >= rank[b] ? a : b;

/**
 * The level of a run with `params`: the command's own, raised by every option level the run sets. A
 * raised level drops the row's `when`, which speaks about the command without those options. Whether
 * the run is a preview is the caller's question (`isPreviewRun`).
 */
export function dangerOf(
  rowOf: ReversibilityRow,
  severity: CommandSeverity,
  params: Readonly<Record<string, unknown>>
): Danger {
  let danger: Danger = { class: rowOf.class, severity, permitKind: rowOf.permitKind };
  for (const level of rowOf.optionLevels ?? []) {
    if (!level.options.some((option) => isSet(params[option]))) continue;
    danger = {
      class: strictest(CLASS_RANK, danger.class, level.class),
      severity: strictest(SEVERITY_RANK, danger.severity, level.severity),
      permitKind: {
        grand: strictest(TIER_RANK, danger.permitKind.grand, level.permitKind.grand),
        fork: strictest(TIER_RANK, danger.permitKind.fork, level.permitKind.fork),
      },
    };
  }
  return danger;
}

/** The rules of {@link reversibilityProblems} a command may stand apart from. */
type ApartRule = 'mcp-destructive' | 'tool-exists' | 'irreversible';

const FORK_FAMILY =
  'its row and its annotation are being reworked together with the commands of forks';
const OPERATOR_ASKED = 'the whole line waits for an answer of the operator';

/** The commands that stand apart from one rule, each with its reason. An entry the tables no longer need is refused. */
export const KNOWN_APART: Readonly<Record<string, { rule: ApartRule; reason: string }>> = {
  'repo fork': { rule: 'mcp-destructive', reason: FORK_FAMILY },
  'repo checkout': { rule: 'mcp-destructive', reason: FORK_FAMILY },
  'repo commit': { rule: 'mcp-destructive', reason: FORK_FAMILY },
  'repo create': {
    rule: 'mcp-destructive',
    reason: 'the annotation is stricter than the row, and only the operator lowers it',
  },
  'repo admin autostart disable': { rule: 'tool-exists', reason: OPERATOR_ASKED },
  'repo policy set': { rule: 'tool-exists', reason: OPERATOR_ASKED },
  'repo privilege grant': { rule: 'tool-exists', reason: OPERATOR_ASKED },
  'vscode expose': { rule: 'tool-exists', reason: OPERATOR_ASKED },
  'plan redeem': {
    rule: 'irreversible',
    reason:
      'a code redeems once and cannot be given back, but it takes nothing away and costs nothing',
  },
};

/**
 * The row holds apply. Signed, it is the row itself. Unsigned, a command whose flags disagree takes
 * their union: class at least `U` and the destructive tiers (a tap on a grand, a click on a fork).
 */
export function effectiveRow(
  rowOf: ReversibilityRow,
  input: ReversibilityInput,
  signedOff: string | null = REVERSIBILITY_SIGNED_OFF
): ReversibilityRow {
  if (signedOff !== null || !flagsDisagree(input)) return rowOf;
  const cls = CLASS_RANK[rowOf.class] < CLASS_RANK.U ? 'U' : rowOf.class;
  return { ...rowOf, class: cls, permitKind: DESTRUCTIVE };
}

/** The contract's MCP `destructive` annotation derived from the class: `U` and `X` are destructive. */
export function destructiveOfClass(cls: ReversibilityClass): boolean {
  return cls !== 'R';
}

/**
 * The approval an AI-run command needs. A `target` or `source-only` command reads its tier from the
 * named repo's state: `fork` only when its GUID says so, a grand otherwise, and an unresolvable or
 * absent repo counts as a grand. A `machine` or `local` command has one tier. A condition named by
 * the row's `when` replaces the tier when the caller reports it holds.
 */
export function approvalTier(
  rowOf: Pick<ReversibilityRow, 'touches' | 'permitKind'>,
  repo: RepoState | undefined,
  holds: ReadonlySet<ApprovalCondition> = new Set()
): ApprovalTier {
  const { permitKind, touches } = rowOf;
  if (permitKind.when && holds.has(permitKind.when.condition)) return permitKind.when.tier;
  const onRepo = touches === 'target' || touches === 'source-only';
  return onRepo && repo === 'fork' ? permitKind.fork : permitKind.grand;
}

/** The table's `permit` rows: the commands a form may carry on a permit card (GR18's list). */
export function permitRows(
  table: Readonly<Record<string, ReversibilityRow>> = COMMAND_REVERSIBILITY
): string[] {
  return Object.keys(table)
    .filter((pathKey) => table[pathKey]?.aiAccess === 'permit')
    .sort((a, b) => a.localeCompare(b));
}

const TOUCHES: ReadonlySet<string> = new Set(['target', 'source-only', 'machine', 'local']);

/** The rules of Design 5 and R34 a row breaks against its command's flags. */
function flagProblems(input: ReversibilityInput, rowOf: ReversibilityRow, at: string): string[] {
  const problems: string[] = [];
  if (input.severity === 'destructive' && rowOf.class === 'R') {
    problems.push(`${at}: class R, but COMMAND_SEVERITY says destructive`);
  }
  if (input.mcpExcludeReason && rowOf.aiAccess === 'tool') {
    problems.push(`${at}: aiAccess tool, but the command is excluded from MCP`);
  }
  if (HANDOFF_UNTIL_PROVEN.has(input.pathKey) && rowOf.aiAccess !== 'handoff') {
    problems.push(`${at}: must stay aiAccess handoff until its R34 proof lands (GR27)`);
  }
  return problems;
}

/** The disagreements of a command's tables, by the rule each one breaks; every text names both values. */
function apartProblems(
  { severity, destructive }: ReversibilityInput,
  rowOf: ReversibilityRow
): Partial<Record<ApartRule, string>> {
  const found: Partial<Record<ApartRule, string>> = {};
  const byClass = destructiveOfClass(rowOf.class);
  if (destructive !== undefined && destructive !== byClass) {
    found['mcp-destructive'] =
      `class ${rowOf.class} says destructive ${byClass}, but its MCP annotation says destructive ${destructive}`;
  }
  const isTool = destructive !== undefined;
  if (isTool !== (rowOf.aiAccess === 'tool')) {
    found['tool-exists'] =
      `aiAccess ${rowOf.aiAccess}, but it has ${isTool ? 'an' : 'no'} MCP tool`;
  }
  if (rowOf.class === 'X' && severity !== 'destructive') {
    found.irreversible = `class X, but COMMAND_SEVERITY says ${severity}`;
  }
  return found;
}

/** Whether the severity `none` and the row agree that the command only reads. */
function readProblems(
  { severity }: ReversibilityInput,
  { class: cls, permitKind }: ReversibilityRow
): string[] {
  const free = permitKind.grand === 'none' && permitKind.fork === 'none';
  return severity === 'none' && (cls !== 'R' || !free)
    ? [
        `COMMAND_SEVERITY says none, but the row says class ${cls} with ${permitKind.grand}/${permitKind.fork}`,
      ]
    : [];
}

/** The option levels of a row that lower the command's own level, or do not raise it. */
function optionProblems(input: ReversibilityInput, rowOf: ReversibilityRow): string[] {
  const own = { class: rowOf.class, severity: input.severity, permitKind: rowOf.permitKind };
  const ranks = (d: Danger): number[] => [
    CLASS_RANK[d.class],
    SEVERITY_RANK[d.severity],
    TIER_RANK[d.permitKind.grand],
    TIER_RANK[d.permitKind.fork],
  ];
  const says = (d: Danger): string =>
    `${d.class} ${d.severity} ${d.permitKind.grand}/${d.permitKind.fork}`;
  const base = ranks(own);
  return (rowOf.optionLevels ?? []).flatMap((level) => {
    const raised = ranks(level).map((rank, i) => rank - (base[i] ?? 0));
    if (raised.every((by) => by >= 0) && raised.some((by) => by > 0)) return [];
    return [
      `--${level.options.join(', --')} says ${says(level)}, which does not raise the command's own ${says(own)}`,
    ];
  });
}

/** Where the tables of one command disagree, but for the one rule {@link KNOWN_APART} lifts for it. */
function agreementProblems(input: ReversibilityInput, rowOf: ReversibilityRow): string[] {
  const apart = apartProblems(input, rowOf);
  const known = KNOWN_APART[input.pathKey];
  const problems = [...readProblems(input, rowOf), ...optionProblems(input, rowOf)];
  for (const [rule, text] of Object.entries(apart)) if (rule !== known?.rule) problems.push(text);
  if (known && apart[known.rule] === undefined) {
    problems.push(`its tables agree now, so its entry in KNOWN_APART (${known.rule}) goes`);
  }
  return problems;
}

/** The rules a row breaks on its own: its tiers, its recovery point and its reason. */
function shapeProblems(rowOf: ReversibilityRow, at: string): string[] {
  const problems: string[] = [];
  const onRepo = rowOf.touches === 'target' || rowOf.touches === 'source-only';
  if (!onRepo && rowOf.permitKind.grand !== rowOf.permitKind.fork) {
    problems.push(`${at}: a ${rowOf.touches} command has one tier, but grand and fork differ`);
  }
  if (rowOf.needsRecoveryPoint && rowOf.touches !== 'target') {
    problems.push(`${at}: needs a recovery point, but does not touch its named repo`);
  }
  if (rowOf.reason.trim() === '' || rowOf.reason.includes('\n')) {
    problems.push(`${at}: the reason must be one non-empty line`);
  }
  return problems;
}

/** The problems of one row against its command; empty when the row is sound. */
function rowProblems(input: ReversibilityInput, rowOf: ReversibilityRow): string[] {
  const at = `COMMAND_REVERSIBILITY["${input.pathKey}"]`;
  if (!TOUCHES.has(rowOf.touches as string)) {
    return [`${at}: no \`touches\` (target, source-only, machine or local)`];
  }
  return [
    ...flagProblems(input, rowOf, at),
    ...shapeProblems(rowOf, at),
    ...agreementProblems(input, rowOf).map((problem) => `${at}: ${problem}`),
  ];
}

/**
 * Every problem of `table` against `commands`: a command with no row, a row with no command, and
 * each row rule of Design 5 (no `touches`, destructive with class R, MCP-excluded with
 * `aiAccess: tool`, the R34 hand-off rows, one tier for a machine or local command), and each
 * command whose severity, row and MCP annotation disagree.
 */
export function reversibilityProblems(
  commands: readonly ReversibilityInput[],
  table: Readonly<Record<string, ReversibilityRow>> = COMMAND_REVERSIBILITY
): string[] {
  const problems: string[] = [];
  const known = new Set(commands.map((c) => c.pathKey));
  for (const input of commands) {
    const rowOf = table[input.pathKey];
    if (rowOf === undefined) {
      problems.push(
        `COMMAND_REVERSIBILITY["${input.pathKey}"]: missing; every command needs a row`
      );
      continue;
    }
    problems.push(...rowProblems(input, rowOf));
  }
  for (const pathKey of Object.keys(table)) {
    if (!known.has(pathKey)) {
      problems.push(`COMMAND_REVERSIBILITY["${pathKey}"]: no such command`);
    }
  }
  return problems;
}

/** The signature a file's header `Signed-Off:` line carries, or `null` when it has none. */
export function signedOffOf(source: string): string | null {
  const match = /^ \* Signed-Off: (ASKED:[0-9T:-]+Z)/m.exec(source);
  return match?.[1] ?? null;
}

function withoutReason<T extends { reason: string }>(signed: T): Omit<T, 'reason'> {
  const fields: Partial<T> = { ...signed };
  delete fields.reason;
  return fields as Omit<T, 'reason'>;
}

/** The contract fields of one command's row. The reasons, its own and those of its option levels, stay in this table. */
export function contractReversibility(
  input: ReversibilityInput,
  signedOff: string | null = REVERSIBILITY_SIGNED_OFF
): ContractReversibility | undefined {
  const rowOf = COMMAND_REVERSIBILITY[input.pathKey];
  if (rowOf === undefined) return undefined;
  const { optionLevels, ...fields } = withoutReason(effectiveRow(rowOf, input, signedOff));
  return optionLevels ? { ...fields, optionLevels: optionLevels.map(withoutReason) } : fields;
}
