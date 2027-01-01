/**
 * CLI contract — the machine-readable description of the `rdc` command surface.
 *
 * Generated from the live Commander tree joined with COMMAND_METADATA, the
 * command registry, and the English i18n catalogue
 * (packages/cli/scripts/generate-cli-contract.ts). One contract drives three
 * consumers: the web console, the `rdc --proxy` thin client, and the executor.
 *
 * The contract is English only: `label`, `summary` and the other texts carry the
 * English string, and each `*Key` names the same text in ./data/i18n/en.json.
 * The web console keeps its own translated command summaries under these keys
 * (private/account/web/src/i18n/locales/<language>/commandTexts.json).
 */

/**
 * Where a command executes.
 *
 * - `machine`: reaches a customer machine (renet execute, SSH, SFTP, or cloud
 *   VM provisioning). Only these are candidates for remote execution.
 * - `config`: local CLI config and resource state only.
 * - `other`: local tooling (self-update, diagnostics, local dev VMs, the MCP
 *   server) and account-server HTTPS calls. An account-server call is not
 *   `machine`.
 */
export type CommandPlane = 'config' | 'machine' | 'other';

/** Timeout class carried over from the MCP annotations. */
export type TimeoutClass = 'read' | 'write';

/** Registry grouping used for help and navigation. */
export type CommandGroup =
  'INFRASTRUCTURE' | 'REPOSITORIES' | 'EXECUTION' | 'ORGANIZATION' | 'TOOLS';

/**
 * What a positional token names, so a consumer can bind a picker to it without
 * guessing from the argument's spelling.
 *
 * This is the load-bearing field of a positional. `repo-ref` means "this token
 * is a repository reference", which is what lets the console render a repo
 * picker for `rdc repo up <ref>` exactly as it renders one for `--repo`. The
 * generator derives it from the argument's name against the per-noun table in
 * the addressing grammar (docs/design/spec/03-cli-contracts.md §2.2); anything
 * it cannot classify is `plain`, an ordinary text token.
 */
export type PositionalKind =
  | 'repo-ref'
  | 'machine'
  | 'datastore-ref'
  | 'cluster'
  | 'storage'
  | 'strategy'
  | 'artifact-ref'
  | 'job-id'
  | 'target'
  | 'file'
  | 'provider'
  | 'plain';

/**
 * A kind of resource an option can be BOUND to, so a console can offer a picker
 * fed from the operator's decrypted config or a discovery command.
 *
 * This is a HINT, not a constraint. Unlike {@link ContractOption.choices} (a
 * HARD closed set the CLI itself rejects out-of-set values for), `kinds` says
 * "these are the resources this flag usually names" — the console renders a
 * pick-or-type combobox, never a blocking Select. A consumer MUST NOT promote
 * `kinds` to a hard constraint: an operator can always type a value the picker
 * did not list (a machine that is not yet in config, a fork tag typed by hand).
 *
 * The 11 kinds are the noun set the addressing grammar binds. Six resolve
 * from config families (machine/repo/datastore/cluster/provider/strategy);
 * five resolve by running a discovery command
 * (container/template/snapshot/job/artifact). The mapping lives in
 * {@link RESOURCE_DISCOVERY} (./discovery). There are deliberately NO
 * branch/commit kinds in v1.
 */
export type ResourceKind =
  | 'machine'
  | 'repo'
  | 'datastore'
  | 'cluster'
  | 'provider'
  | 'container'
  | 'template'
  | 'snapshot'
  | 'job'
  | 'strategy'
  | 'artifact';

/**
 * A rendering hint for a free-form option value, so a console can pick a control
 * (a stepper for `integer`, a masked/validated box for `cidr`) and validate
 * client-side. Purely cosmetic: the CLI does not enforce it, and an absent hint
 * means an ordinary text box. Distinct from {@link ContractOption.choices}
 * (a closed value set) and {@link ContractOption.kinds} (a resource binding).
 */
export type FormatHint =
  | 'size'
  | 'cron'
  | 'duration'
  | 'integer'
  | 'port'
  | 'path'
  | 'ip'
  | 'ipv4'
  | 'ipv6'
  | 'cidr'
  | 'domain'
  | 'url'
  | 'percent'
  | 'guid'
  | 'bandwidth';

/**
 * How prominent an option is in a rendered form. `common` options show by
 * default; `advanced` options fold behind a disclosure. Derived by the
 * generator (mandatory, resource-bound, or enum options are always `common`);
 * an override may never demote a mandatory option to `advanced`.
 */
export type OptionTier = 'common' | 'advanced';

/**
 * How much a command can cost the operator if run by mistake, so a console can
 * pick its confirmation step. `destructive` deletes or overwrites state that is
 * not trivially undone, or does what nothing takes back (it spends money, moves
 * a machine or a cluster, gives a key out); `caution` changes state in another
 * way; `none` only reads.
 * Curated for every command in packages/cli/src/config/command-safety.ts.
 */
export type CommandSeverity = 'none' | 'caution' | 'destructive';

/**
 * Which way a command's preview flag points. `opt-in`: giving the flag makes
 * the run a preview (`--dry-run`). `default`: the command previews unless the
 * flag is given (`--apply`).
 */
export type PreviewPolarity = 'opt-in' | 'default';

/**
 * A command's reversibility class (PLAN-sma-guardrails Design 5), curated per command in
 * packages/cli/src/config/command-reversibility.ts. `R`: reversible by a declared inverse, or a
 * read. `U`: a data risk in place, which on an original repo may need a recovery point first.
 * `X`: irreversible (machine and cluster changes, money, host access, deletes with no way back).
 */
export type ReversibilityClass = 'R' | 'U' | 'X';

/**
 * How an AI may reach a command. `tool`: it calls it. `permit`: it proposes it on a permit card
 * and a passkey tap on exactly that line runs it once. `handoff`: it hands the user a copyable
 * line and never runs it. `never`: it does not offer the command at all.
 */
export type AiAccess = 'tool' | 'permit' | 'handoff' | 'never';

/**
 * The approval an AI-run command needs: `none` runs with no prompt, `click` waits for an Approve
 * click, `tap` waits for a security-key (passkey) tap. A human pre-approval (a grand-repo opt-in)
 * stands in for a `click`, never for a `tap` (decide.ts rule 5).
 */
export type ApprovalTier = 'none' | 'click' | 'tap';

/**
 * What a command changes. `target`: the repo it names, in place. `source-only`: reads the repo it
 * names and writes somewhere new (a fork, a commit, a copy on another machine). `machine`: a
 * machine as a whole, or something on it that is not one repo. `local`: the CLI's own config,
 * account or session state.
 */
export type CommandTouches = 'target' | 'source-only' | 'machine' | 'local';

/** A run-time fact that moves a command's approval tier away from its base tier. */
export type ApprovalCondition =
  /** The command would overwrite an existing grand repo at its destination (`repo push`). */
  | 'overwrites-grand'
  /** The command logs in with a password to put the config's public key on a new machine (`machine add` with a password). */
  | 'first-login'
  /** The command runs as a preview, which changes nothing (`config prune` without `--apply`). */
  | 'preview';

/**
 * The approval tiers of one command. For `target` and `source-only` commands the tier follows the
 * named repo: `fork` when its GUID says it is a fork, `grand` otherwise (an unresolvable repo counts
 * as a grand). For `machine` and `local` commands the two are equal. `when` replaces the tier when
 * its condition holds.
 */
export interface PermitKind {
  grand: ApprovalTier;
  fork: ApprovalTier;
  when?: { condition: ApprovalCondition; tier: ApprovalTier };
}

/** One command's row of the signed reversibility table, as the contract carries it. */
export interface ContractReversibility {
  class: ReversibilityClass;
  touches: CommandTouches;
  /** On an original (grand) repo the command needs a recovery point made within 5 minutes (R14). */
  needsRecoveryPoint: boolean;
  aiAccess: AiAccess;
  permitKind: PermitKind;
  /** The options that raise the level of a run that sets them; absent when none does. */
  optionLevels?: readonly ContractOptionLevel[];
}

/** The level of a run that sets any of `options`, in place of the command's own. It is never lower. */
export interface ContractOptionLevel {
  /** Long option names without dashes. */
  options: readonly string[];
  /** Turns the level around: it holds for every run that leaves out one of these switches (`machine setup` without `--no-converge`). */
  unless?: true;
  class: ReversibilityClass;
  severity: CommandSeverity;
  permitKind: PermitKind;
}

/** The switch that turns a command's preview on or off (see {@link PreviewPolarity}). */
export interface CommandPreview {
  /** Long name of a boolean option of the same command, e.g. "dry-run". */
  flag: string;
  polarity: PreviewPolarity;
}

/**
 * Who an error is down to. `user`: input, auth, permission or plan limits.
 * `environment`: the network, a machine, SSH, Docker or disk. `rediacc`: a
 * defect or outage on Rediacc's side.
 */
export type ErrorOrigin = 'user' | 'environment' | 'rediacc';

/**
 * One CLI error code with its origin. A consumer of the served stream reads the
 * `code` from an error envelope and looks its origin up here, so the wire schema
 * carries no origin of its own.
 */
export interface ContractErrorCode {
  /** The envelope code or a named code, e.g. "SSH_ERROR". */
  code: string;
  origin: ErrorOrigin;
}

/**
 * A worked example of a command, e.g. `rdc repo fork shop --tag test`.
 *
 * `command` is the full argv a laptop would type (concrete dummy values such as
 * `shop` / `prod-1`, never `<placeholders>`). `values` is that same example
 * parsed back into a field-name → value map by the generator, so a console can
 * offer click-to-fill: applying `values` to the form reproduces `command`. The
 * generator's parse doubles as a gate — an unknown flag, bad arity, or
 * out-of-choices value fails generation.
 */
export interface CommandExample {
  /** The full example argv, e.g. "rdc repo fork shop --tag test". */
  command: string;
  /** The example parsed into form field name → value, for click-to-fill. */
  values: Record<string, string>;
  /** i18n key for the one-line description of what the example does. */
  descriptionKey: string;
  /** English description, always present. */
  label: string;
}

/**
 * How a console should tabulate this command's `-o json` output: which column
 * identifies a row (so a click routes to a detail page) and the column order to
 * show. Present only on list-shaped commands; when present, BOTH fields are
 * required and `primaryKey` must be one of `columns`.
 */
export interface OutputHints {
  /** The column that identifies a row (a name or id). Must be in `columns`. */
  primaryKey: string;
  /** Column keys in display order. */
  columns: string[];
}

/**
 * A positional argument of a command, e.g. the `<ref>` in `rdc repo up <ref>`.
 *
 * Positionals are serialised in DECLARED order (variadic last), between the
 * command path and its flags. A consumer rebuilds the argv a laptop would have
 * typed by emitting each value bare, in this order.
 */
export interface ContractPositional {
  /** Argument.name(), e.g. "ref". The form field key and the positionals-bag key. */
  name: string;
  /** What the token names, so a consumer can bind a picker without guessing. */
  kind: PositionalKind;
  /** `<ref>` (required) vs `[ref]` (optional). */
  required: boolean;
  /** `<refs...>`: collects the remaining tokens. */
  variadic: boolean;
  /** i18n key for the description, or null (see ContractOption.descriptionKey). */
  descriptionKey: string | null;
  /** English description, always present (may be empty). */
  label: string;
  /**
   * The value is a secret (a token, a password, a key), declared in the command source with
   * `sensitiveArgument` (packages/cli/src/commands/sensitive-argument.ts). `maskParams` masks it
   * by contract whatever its name. Absent means the name rule alone decides.
   */
  sensitive?: boolean;
  /**
   * The value travels readable on an action request so the approve page can draw it
   * (`slotDisplay` in advisory/step-display.ts). Absent means the kind decides; a sensitive
   * positional is never readable.
   */
  display?: 'readable';
}

export interface ContractOption {
  /** Raw Commander flags string, e.g. "-m, --machine <machine>". */
  flags: string;
  /** Long flag without the leading dashes, e.g. "machine". */
  long: string;
  /** Short flag without the leading dash, e.g. "m". */
  short?: string;
  /** False for a boolean switch; true when the flag takes a value. */
  valueTaking: boolean;
  /** The flag may be repeated / collects multiple values. */
  variadic: boolean;
  /** Declared with requiredOption() — the CLI refuses to run without it. */
  mandatory: boolean;
  /** Serialised default, or null when there is none. */
  defaultValue: string | null;
  /**
   * The closed set of accepted values, when the option declared one via
   * Commander's `.choices()`. Absent for a free-form value, so a consumer can
   * render a hard Select exactly when this is present and a text input
   * otherwise. The CLI itself rejects an out-of-set value.
   */
  choices?: string[];
  /**
   * Resource kinds this option usually names, so a console can render a
   * pick-or-type combobox fed from config/discovery. A HINT, never a hard
   * constraint (see {@link ResourceKind}): free text is always allowed. Nonempty
   * when present, and only on a value-taking option. Absent for options that
   * name no resource.
   */
  kinds?: ResourceKind[];
  /**
   * Rendering hint for a free-form value (see {@link FormatHint}), so a console
   * can pick a control and validate client-side. Absent means a plain text box.
   */
  format?: FormatHint;
  /**
   * How prominent this option is in a rendered form (see {@link OptionTier}).
   * Always emitted by the generator.
   */
  tier: OptionTier;
  /**
   * The value is a secret (a token, a password). A console redacts it in run
   * history and masks the input. Absent means an ordinary value.
   */
  sensitive?: boolean;
  /**
   * False for an option that only works in the caller's own terminal (it prompts, or it reads the
   * caller's environment), on a command that is itself proxyCapable. A console leaves it out of its
   * form, and the command refuses it in a served request. Absent means the option can be served.
   */
  proxyCapable?: false;
  /**
   * The value travels readable on an action request so the approve page can draw it
   * (`slotDisplay` in advisory/step-display.ts). Absent means the option's shape decides; a
   * sensitive option is never readable.
   */
  display?: 'readable';
  /**
   * i18n key for the description, or null when the English string could not be
   * traced back to a key (a handful of factory-generated CRUD descriptions are
   * built at runtime and have no static key).
   */
  descriptionKey: string | null;
  /** English description, always present. */
  label: string;
}

/**
 * An option rule a command declares (packages/cli/src/utils/command-rules.ts): a constraint on which arguments may or must appear together that no single option's `mandatory` can state. A name is an option's `long` or a positional's `name`. The CLI refuses a call that breaks one before the handler runs.
 *
 * - `oneOf`: at most one of `names`; with `required`, exactly one, unless the `unless` argument is given (then at most one).
 * - `anyOf`: at least one of `names` (a single name makes that argument required).
 * - `requires`: `name`, when given, needs every one of `needs`.
 * - `excludes`: `name`, when given, cannot be combined with any of `conflicts`.
 * - `shape`: the value of `name` has the stated shape (`place`: a ref ending in `@place`).
 */
export type ContractRule =
  | { kind: 'oneOf'; names: string[]; required: boolean; unless?: string }
  | { kind: 'anyOf'; names: string[] }
  | { kind: 'requires'; name: string; needs: string[] }
  | { kind: 'excludes'; name: string; conflicts: string[] }
  | { kind: 'shape'; name: string; shape: 'place' };

export interface ContractCommand {
  /** Path segments, e.g. ["repo", "secret", "list"]. */
  path: string[];
  /** Space-joined path — the stable identity of a command, e.g. "repo secret list". */
  pathKey: string;
  /** Top-level command name, e.g. "repo". Always defined; group by this. */
  domain: string;
  /**
   * Registry grouping for the domain, or null when the domain has no registry
   * entry (today: `cluster` and `credits`).
   */
  group: CommandGroup | null;
  /** Where this command runs. */
  plane: CommandPlane;
  /** i18n key for the description, or null (see ContractOption.descriptionKey). */
  descriptionKey: string | null;
  /** English description, always present. */
  label: string;
  /**
   * i18n key of the one-line summary (`commands.<path>.descriptionShort`), or
   * null when the summary could not be traced back to a key.
   */
  summaryKey: string | null;
  /**
   * English one-line summary from Commander's `.summary()`, always present.
   * At most 100 characters (SUMMARY_MAX_LENGTH, checked by checkContractInvariants).
   */
  summary: string;
  /** How costly a mistaken run is; the console's confirmation step reads this. */
  severity: CommandSeverity;
  /**
   * The command's preview switch, when it has one. `flag` names a boolean
   * option of this command (checkContractInvariants). Absent when the command
   * cannot preview.
   */
  preview?: CommandPreview;
  options: ContractOption[];
  /**
   * Positional arguments, in declared order. Empty for the options-only leaves
   * that make up most of the surface. A consumer serialises these bare, before
   * the flags, to rebuild the argv a laptop would have typed.
   */
  positionals: ContractPositional[];
  /**
   * True when this command also has subcommands — a runnable group such as
   * `repo replicate`. Its subcommands are separate entries.
   */
  hasSubcommands: boolean;
  /**
   * The option rules this command declares, in the order the CLI checks them (see {@link ContractRule}). Absent when the command declares none.
   */
  rules?: ContractRule[];

  // ── Console affordances (examples, search, output shape) ────────────────
  /**
   * Worked examples of this command (see {@link CommandExample}), for the CLI
   * help "Examples:" block and console click-to-fill. Absent when the command
   * has no curated example.
   */
  examples?: CommandExample[];
  /**
   * Lowercase english search tokens for palette/command search, beyond the
   * words already in the path and label. Untranslated by design (the palette
   * scores against the operator's typing, which is language-neutral for CLI
   * nouns). Absent when the command needs no extra tokens.
   */
  keywords?: string[];
  /**
   * How a console should tabulate this command's list output (see
   * {@link OutputHints}). Present only on list-shaped commands.
   */
  output?: OutputHints;

  // ── Policy and agent annotations (from COMMAND_METADATA) ────────────────
  /**
   * The MCP `destructiveHint` annotation. Undefined when the command has no MCP
   * annotation; {@link ContractCommand.severity} is the field that covers every
   * command. A command annotated `true` is never severity `none`.
   */
  destructive?: boolean;
  /** Re-running with the same arguments converges. Undefined when unannotated. */
  idempotent?: boolean;
  /** Timeout class from the MCP annotation. */
  timeout?: TimeoutClass;
  /** Resolved timeout in milliseconds, so a consumer need not duplicate the constants. */
  timeoutMs?: number;
  /** Name of the option that carries the repository, per the MCP annotation. */
  repoArg?: string;
  /** Blocks grand (non-fork) repos in agent mode. */
  grandGuard?: boolean;
  /**
   * The command makes a new grand repo, named by this positional; an agent needs a grand-repo
   * opt-in naming it (decide.ts rule 7).
   */
  createsGrand?: { namePositional: string; nameOption?: string };
  /** Nonsensical against a fork. */
  forkBlocked?: boolean;
  /** Never available to an agent, with no override. */
  agentBlocked?: boolean;
  /**
   * Only reads the repo it names and writes a new one (a fork): the named repo is never changed,
   * so the AI chat runs it without the grand-repo approval.
   */
  readsGrandOnly?: boolean;
  /** Why this command is not exposed over MCP. */
  mcpExcludeReason?: string;
  /**
   * The command's row of the signed reversibility table (command-reversibility.ts): its class,
   * what it touches, whether it needs a recovery point, how an AI reaches it and the approval tier
   * it needs. The generator refuses a command with no row, so a current contract always carries it;
   * it stays optional only for a contract generated before the table existed.
   */
  reversibility?: ContractReversibility;

  // ── Execution capability ───────────────────────────────────────────────
  /**
   * Needs a TTY or never returns on its own (interactive shell, $EDITOR, a
   * tunnel or stream held until Ctrl+C, a browser callback).
   */
  interactive: boolean;
  /**
   * Safe to run through a remote executor on the operator's behalf. True only
   * when the command reaches a machine (`plane === 'machine'`), is not
   * interactive, and is not excluded because it does client-side file transfer
   * or because its effect lands in the caller's own config.
   *
   * This is the field the CLI's `--proxy` guard reads to refuse a command.
   */
  proxyCapable: boolean;
  /**
   * Why the command cannot be proxied, phrased for the operator. Present
   * exactly when `proxyCapable` is false, so a refusal always has a message.
   */
  proxyBlockedReason?: string;
  /**
   * i18n key of `proxyBlockedReason` under `commands.proxyBlocked.*`, so a
   * console can show the refusal translated. Present only beside a
   * `proxyBlockedReason`.
   */
  proxyBlockedReasonKey?: string;
  /**
   * Safe to run as a DETACHED renet job: start it under a transient unit and
   * follow its spool, so a dropped connection does not lose the work.
   *
   * Derived as `proxyCapable && domain !== 'job'` minus the section 24
   * exceptions of agent/plans/PLAN-detached-jobs.md (DETACH_EXCLUSIONS in
   * generate-cli-contract.ts): every proxyable machine-plane command runs its
   * renet calls as one machine job, `rdc job *` reads the spool (a job per job
   * query is circular), and an exception makes no renet call or cannot run as a
   * root unit. `--background` is accepted exactly where this is true.
   */
  detachable: boolean;
  /**
   * Why a proxyable command does not run as a machine job, phrased for the
   * operator. Present exactly when the command is proxyCapable, not a `job`
   * verb, and not detachable, so a `--background` refusal always has a message.
   */
  detachBlockedReason?: string;

  // ── Resource binding (how a caller targets this command) ────────────────
  /**
   * Long flag naming the target machine, or null when the command takes none.
   * Resolved as: `--machine` when present; otherwise `--name` on the `machine`
   * domain, where the machine is named by --name.
   */
  machineOption: string | null;
  /**
   * Long flag naming the target repository, or null.
   * Resolved as: the MCP `repoArg` when annotated; otherwise `--repo` when
   * present; otherwise `--name` on the `repo` domain.
   */
  repoOption: string | null;
  /**
   * Name of the POSITIONAL that names the target machine, or null. The flag
   * binding (`machineOption`) and the positional binding are kept distinct so a
   * policy check can scope on whichever the caller actually used: a positional
   * value lives in the positionals bag, not in params, and reading only the flag
   * would silently unscope a positional-addressed command (a fail-open).
   */
  machinePositional: string | null;
  /**
   * Name of the POSITIONAL that names the target repository (a `repo-ref`
   * positional), or null. Kept distinct from `repoOption` for the same reason as
   * `machinePositional`.
   */
  repoPositional: string | null;
}

/**
 * A top-level command group with its own line, as the CLI source sets it on the group command
 * (`.summary()` and `.description()`, D10 of agent/plans/PLAN-ui-findings-docs-proof.md). The
 * console popup, `rdc --help` and the CLI docs read the same two strings.
 */
export interface ContractGroup {
  /** The top-level command name, e.g. "repo". */
  name: string;
  /** The help-group heading the registry files it under, or null when unregistered. */
  group: CommandGroup | null;
  /** i18n key of the one-line form. */
  groupDescriptionShortKey: string;
  /** English one-line form, at most SUMMARY_MAX_LENGTH characters. */
  groupDescriptionShort: string;
  /** i18n key of the longer form. */
  groupDescriptionKey: string;
  /** English longer form. */
  groupDescription: string;
}

export interface CliContract {
  /** Injected at build time; 'dev' in a working tree (see CLI_CONTRACT_VERSION). */
  version: string;
  /** The languages the texts are written in: English alone. */
  languages: string[];
  commands: ContractCommand[];
  /** One entry per top-level command name, sorted by name. */
  groups: ContractGroup[];
  /** Every CLI error code with its origin; codes are unique. */
  errorCodes: ContractErrorCode[];
}

/** The texts of ./data/i18n/en.json: key -> English string. */
type ContractStrings = Record<string, string>;

export type { ContractStrings };
