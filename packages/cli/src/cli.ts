import { CLI_CONTRACT_VERSION, getCommand } from '@rediacc/shared/cli-contract';
import { Command } from 'commander';
import { registerAdvisoryCommand } from './commands/advisory.js';
import { registerAuthCommands } from './commands/auth.js';
import { registerBackupCommands } from './commands/backup.js';
import { registerBlueprintCommands } from './commands/blueprint.js';
import { registerClusterCommands } from './commands/cluster/index.js';
import {
  createCompleteProgram,
  isCompleteInvocation,
  registerCompletionCommand,
} from './commands/completion.js';
import { registerConfigCommands } from './commands/config.js';
import { registerVaultCommands } from './commands/config-remote.js';
import { registerDatastoreCommands } from './commands/datastore.js';
import { registerDoctorCommand } from './commands/doctor.js';
import { registerExecutorDaemonCommands } from './commands/executor-daemon.js';
import { registerFeedbackCommand } from './commands/feedback.js';
import { registerForensicsCommand } from './commands/forensics.js';
import { registerIncidentCommand } from './commands/incident.js';
import { registerJobCommands } from './commands/job.js';
import { registerLegalCommand } from './commands/legal.js';
import { registerMachineCommands } from './commands/machine/index.js';
import { registerProviderCommands } from './commands/machine/provider.js';
import { registerMcpCommands } from './commands/mcp/index.js';
import { registerNoticesCommand } from './commands/notices.js';
import { registerOpsCommands } from './commands/ops/index.js';
import { printPreviewBanner, registerPreviewCommand } from './commands/preview.js';
import { registerRepoCommands } from './commands/repo.js';
import { registerServeCommand } from './commands/serve.js';
import { registerServerCommands } from './commands/server.js';
import { registerShortcuts } from './commands/shortcuts.js';
import { registerStackCommand } from './commands/stack.js';
import { registerPlanCommands } from './commands/subscription.js';
import { registerTelemetryCommand } from './commands/telemetry.js';
import { registerTermCommands } from './commands/term.js';
import { registerToolsCommands } from './commands/tools.js';
import { registerUpdateCommand } from './commands/update.js';
import { registerVersionCommand } from './commands/version.js';
import { registerVSCodeCommands } from './commands/vscode.js';
import { t } from './i18n/index.js';
import { setFreeLicenseRegion } from './services/account/free-license.js';
import { getSubscriptionTokenState } from './services/account/subscription-auth.js';
import { setAcceptTermsFlag } from './services/account/terms.js';
import { repeatOpenCancels } from './services/backup/open-mark-cancels.js';
import { configService } from './services/config/config-resources.js';
import { setInvocationCommand } from './services/config/push-visibility.js';
import { registerSealRecovery } from './services/config/seal-recovery.js';
import { setAllowStoredKeyFlag } from './services/config/stored-key-consent.js';
import { auditService } from './services/core/audit.js';
import { setOutputUse } from './services/core/closed-output.js';
import { outputUseOf } from './services/core/command-output-use.js';
import {
  chooseConsentLanguage,
  handedOverConsentLanguage,
  setConsentLanguage,
} from './services/core/context-language.js';
import { outputService } from './services/core/output.js';
import {
  commandOutcome,
  currentRequestConfig,
  currentRequestContext,
  exitProcess,
  noteYes,
} from './services/core/request-context.js';
import { setBackgroundRequested } from './services/executor/executor-factory.js';
import {
  assertDetachable,
  assertProxyCapable,
  proxyUrlFor,
  runCommandThroughProxy,
} from './services/executor/proxy-command.js';
import { printFeedbackHint } from './services/feedback/hint.js';
import { recordCommand } from './services/feedback/ring.js';
import { machineOfCommand } from './services/jobs/command-machine.js';
import {
  finishNotice,
  shouldRunNotice,
  startNoticeCheck,
} from './services/jobs/finished-notice.js';
import { liveNoticeDeps } from './services/jobs/remote-deps.js';
import { type CommandInputs, setProcessCommand } from './services/telemetry/command-span-inputs.js';
import { configNames } from './services/telemetry/config-names.js';
import {
  initContainerTelemetry,
  isContainerServe,
} from './services/telemetry/container-telemetry.js';
import {
  fetchCommandOtlpCredentials,
  serverOptionOf,
} from './services/telemetry/otlp-credentials.js';
import { currentRequestTelemetry } from './services/telemetry/request-telemetry.js';
import { isTelemetryDisabled, telemetryService } from './services/telemetry/telemetry.js';
import type { OutputFormat } from './types/index.js';
import { isAgentEnvironment } from './utils/agent-guard.js';
import { attachExamples } from './utils/attach-examples.js';
import {
  CONFIRM_GRAND_FLAG,
  enforceProxiedAgentCommand,
  enforceRootCommand,
  setConfirmGrand,
} from './utils/command-policy.js';
import { checkCommandRules } from './utils/command-rules.js';
import { getOutputFormat, handleError, setOutputFormat, ValidationError } from './utils/errors.js';
import { nameIdsOfCommand } from './utils/ids-as-names.js';
import { applyRegistry } from './utils/mode-guard.js';
import { isDevBuild } from './utils/platform.js';
import { rootOptionsOf } from './utils/root-options.js';
import { VERSION } from './version.js';

// Track if i18n has been initialized
const EXECUTOR_DAEMON_COMMAND = 'executor-daemon run';

/**
 * Telemetry state of one command run, keyed by the Commander action command and not
 * by the command's name: the executor runs many commands at once (two concurrent
 * `repo list` share a name), and each dispatch builds its own tree, so the action
 * command object is unique per run.
 *
 * `ready` is the deferred telemetry-setup chain started in preAction (credential
 * fetch, initialize, startCommand, user context). postAction awaits it before
 * closing the command span. A postAction without a matching preAction finds no
 * entry and never waits.
 */
interface ActionTelemetry {
  commandName: string;
  startTime: number;
  spanKey: string;
  ready: Promise<void>;
}
const actionTelemetry = new WeakMap<Command, ActionTelemetry>();
let spanSequence = 0;

// formatDuration removed, timeline handles all timing display

// Telemetry is initialized in the preAction hook after `fetchOtlpCredentials()` resolves so the OTel SDK is constructed with the correct per-region auth header from the start. Before that, any telemetry calls are no-ops.

/**
 * Get the full command name including parent commands.
 * For example: "auth login" or "machine list"
 */
function getFullCommandName(command: Command): string {
  const names: string[] = [];
  let current: Command | null = command;

  while (current) {
    const name = current.name();
    if (name && name !== 'rdc') {
      names.unshift(name);
    }
    current = current.parent;
  }

  return names.join(' ') || 'unknown';
}

/** The names in this process's config, read only while telemetry is on. */
let processConfigNames: string[] = [];

/** The inputs of one run as telemetry needs them. The output format and the language are fixed choices, not typed text. */
function commandInputs(command: Command): CommandInputs {
  let root = command;
  while (root.parent) root = root.parent;
  const globals = { ...root.opts() };
  delete globals.output;
  delete globals.lang;
  const served = currentRequestConfig();
  const names = served ? configNames(served.config) : processConfigNames;
  return { args: command.args, options: command.opts(), globals, names };
}

// The executor daemon runs for the client that spawned it, so it takes the language that client chose from the terminal of the person; its own system language says nothing. Any other command chooses anew, an inherited hand-over included. An executor request without `--lang` sets nothing, so it speaks the language its serving rdc was started with.
async function applyConsentLanguage(commandPath: string, flag: string | undefined): Promise<void> {
  if (currentRequestContext() && !flag) return;
  const handedOver =
    commandPath === EXECUTOR_DAEMON_COMMAND ? handedOverConsentLanguage() : undefined;
  setConsentLanguage(
    handedOver ?? chooseConsentLanguage({ flag, saved: await configService.getLanguage() })
  );
}

/** An agent without a sign-in reaches a wall on the first licensed command, so it is told early. */
function warnAgentWithoutToken(): void {
  try {
    if (!isAgentEnvironment() || isDevBuild()) return;
    if (getSubscriptionTokenState().kind !== 'ready') {
      outputService.warn(t('errors.subscription.tokenWarning'));
    }
  } catch {
    // An unreadable token file is reported by the command that needs it.
  }
}

const OUTPUT_FORMATS = ['table', 'json', 'yaml', 'csv'] as const satisfies readonly OutputFormat[];

/** Parse-time check of `-o`: an unknown format is refused with the usage-error exit code before any command runs. */
function parseOutputFormat(value: string): OutputFormat {
  if ((OUTPUT_FORMATS as readonly string[]).includes(value)) return value as OutputFormat;
  return handleError(
    new ValidationError(
      t('errors.invalidOutputFormat', { value, allowed: OUTPUT_FORMATS.join(', ') })
    )
  );
}

// Output-format precedence when --output not explicitly set: 1. REDIACC_DEFAULT_OUTPUT env var (whitelist: table|json|yaml|csv) 2. Auto-JSON for non-TTY or agent environments 3. Default 'table' from .option() Used by tutorial recording to keep human-readable output even though
// CLAUDECODE=1 in the parent shell triggers agent detection.
function resolveOutputFormat(optsValue: OutputFormat, source: string | undefined): OutputFormat {
  if (source !== 'default') {
    return optsValue;
  }
  const envOverride = process.env.REDIACC_DEFAULT_OUTPUT;
  if (
    envOverride === 'table' ||
    envOverride === 'json' ||
    envOverride === 'yaml' ||
    envOverride === 'csv'
  ) {
    return envOverride;
  }
  if (process.stdout.isTTY !== true || isAgentEnvironment()) {
    return 'json';
  }
  return optsValue;
}

/**
 * The contract key for a Commander command: its path with the root dropped,
 * space-joined. "rdc repo fork" becomes "repo fork".
 */
function commandPathOf(command: Command): string {
  const segments: string[] = [];
  for (let node: Command | null = command; node; node = node.parent) {
    if (node.parent) segments.unshift(node.name());
  }
  return segments.join(' ');
}

/**
 * Build a Commander tree.
 *
 * A FACTORY, not just a singleton, because the executor dispatches commands
 * in-process and serves many at once. Commander keeps parse state on the Command
 * objects themselves, so two concurrent parses of one shared tree write over each
 * other: one tenant's --tag could land in another tenant's running command.
 * Commander 15 happens to rebind its option store per parse, which hides most of
 * this today, but multi-tenant isolation must not rest on an implementation
 * detail of a dependency. Each dispatch takes a fresh tree
 * (services/serve/command-dispatch.ts); the CLI process keeps the shared `cli`
 * below, because it only ever parses once.
 */
export function createCli(): Command {
  const cli = new Command();

  cli
    .name('rdc')
    .description(t('cli.description'))
    .version(VERSION)
    .showHelpAfterError(true)
    .option('-o, --output <format>', t('options.output'), parseOutputFormat, 'table')
    .option('--config <name>', t('options.config'))
    .option('-l, --lang <code>', t('options.lang'))
    .option('-q, --quiet', t('options.quiet'))
    .option('-y, --yes', t('options.yes'))
    .option(`${CONFIRM_GRAND_FLAG} <name>`, t('options.confirmGrand'))
    .option('--fields <fields>', t('options.fields'))
    .option('--proxy <url>', t('options.proxy'))
    .option('--license-region <id>', t('options.licenseRegion'))
    .option('--accept-terms', t('options.acceptTerms'))
    .option('--allow-stored-key', t('options.allowStoredKey'))
    .option('-b, --background', t('options.background'))
    .hook('preAction', async (thisCommand, actionCommand) => {
      const opts = rootOptionsOf(thisCommand);
      setInvocationCommand(commandPathOf(actionCommand));
      const effectiveFormat = resolveOutputFormat(
        opts.output as OutputFormat,
        thisCommand.getOptionValueSource('output')
      );
      setOutputFormat(effectiveFormat);
      // What a closed output means for this command: it ends, or it runs on unseen. A served request prints into its own buffer.
      if (currentRequestContext() === undefined) {
        const entry = getCommand(commandPathOf(actionCommand));
        setOutputUse(outputUseOf(entry, actionCommand, opts.background === true), {
          quiet: opts.quiet === true,
          structured: effectiveFormat !== 'table',
        });
      }
      thisCommand.setOptionValue('output', effectiveFormat);
      // Set --yes flag globally for prompt bypass
      if (opts.yes) {
        noteYes();
        // Commander gives -y to this root option wherever it appears, so a
        // subcommand's own -y/--yes never fires; hand the value down.
        actionCommand.setOptionValue('yes', true);
      }
      // The confirmation a destructive change to a grand repo asks an agent for (PLAN-rmcp-decide.md D21). Not --yes: the local MCP server passes --yes on every call.
      setConfirmGrand(opts.confirmGrand as string | undefined);
      // Set --quiet mode to suppress informational output
      if (opts.quiet) {
        outputService.setQuiet(true);
      }
      // Set --fields for output filtering
      if (opts.fields) {
        outputService.setFields(opts.fields);
      }
      // Pick the account region a FREE licence is issued by (`--region` is taken by machine provisioning)
      if (opts.licenseRegion !== undefined) {
        setFreeLicenseRegion(opts.licenseRegion as string);
      }
      // Accept the Terms of Service for the anonymous Free License without asking (`RDC_ACCEPT_TERMS=1` is the env form)
      if (opts.allowStoredKey) {
        setAllowStoredKeyFlag(true);
      }
      if (opts.acceptTerms) {
        setAcceptTermsFlag(true);
      }
      // Set runtime config override if --config flag is provided
      if (opts.config) {
        configService.setRuntimeConfig(opts.config);
      }

      // The language of the consent texts. Before the proxy branch: a proxied run still renders here.
      await applyConsentLanguage(
        commandPathOf(actionCommand),
        thisCommand.getOptionValue('lang') as string | undefined
      );

      // The option rules the command declares (utils/command-rules.ts) refuse a broken flag combination before anything else runs: before the proxy, the policy decision and the handler, with a message the contract carries too.
      try {
        checkCommandRules(actionCommand);
      } catch (error) {
        handleError(error);
      }

      // While the config is on a preview, every command names it, its licence end and the way back (PLAN-preview-signer.md D8). stderr, so a machine-readable stdout is untouched.
      if (currentRequestContext() === undefined) printPreviewBanner();

      // Fire-and-forget: start the machine work as a detached job and return the instant it starts, leaving it running (finding #2 of the detach handoff). Refuse it up front for a command that cannot become a job, so the operator gets a clear message rather than a flag that silently did nothing. Set before the proxy branch, which never returns.
      if (opts.background) {
        const commandPath = commandPathOf(actionCommand);
        assertDetachable(commandPath, getCommand(commandPath));
        setBackgroundRequested(true);
      }

      // Finished-while-away notice (Design 8): a bounded check of this config's pending job tickets, printed on stderr in postAction.
      if (
        shouldRunNotice({
          commandPath: commandPathOf(actionCommand),
          quiet: Boolean(opts.quiet),
          format: effectiveFormat,
          inExecutorRequest: currentRequestContext() !== undefined,
        })
      ) {
        try {
          startNoticeCheck({
            ...liveNoticeDeps(),
            commandMachine: () =>
              machineOfCommand(getCommand(commandPathOf(actionCommand)), actionCommand),
          });
        } catch {
          // a config name the store rejects never blocks the command
        }
      }

      // Run the command at a remote executor instead of here. Explicit opt-in only: an inferred mode was what made the retired cloud adapter leak conditionals through every layer.
      //
      // Interception is at the COMMAND, not deeper. A command's action body reads and writes local config on its way to the executor seam, and a proxy client holds no config, so intercepting at the seam meant dying with "Repository not found in context" before the wire was ever touched. This hook runs before every action, so exiting here means the local action never runs at all,
      // which is what makes the client genuinely thin.
      // Named before anything can refuse the run, so that the JSON of a refusal says which command it was; the clock starts anew below.
      outputService.setCommandContext(getFullCommandName(actionCommand), Date.now());
      const proxyUrl = proxyUrlFor(
        commandPathOf(actionCommand),
        opts.proxy as string | undefined,
        process.env.REDIACC_PROXY_URL
      );
      if (proxyUrl) {
        // Refuse a command the proxy cannot serve (interactive TTY, client-side file transfer, or an effect that only exists on this laptop) up front, so the operator gets a clear message instead of a confusing failure mid-request.
        const commandPath = commandPathOf(actionCommand);
        const entry = getCommand(commandPath);
        assertProxyCapable(commandPath, entry?.proxyCapable ?? false, entry?.proxyBlockedReason);
        // The executor cannot tell an agent from a human, so the agent's opt-in is judged here, before the request leaves (PLAN-rmcp-decide.md D22).
        // A refusal renders the way an action's own error does (handleError), so a JSON caller gets the envelope.
        if (entry)
          await enforceProxiedAgentCommand(commandPath, entry, actionCommand).catch(handleError);

        // Never returns: it ends the process with the executor's exit code.
        await runCommandThroughProxy(commandPath, actionCommand, {
          baseUrl: proxyUrl,
          contractVersion: CLI_CONTRACT_VERSION,
          background: opts.background === true,
          getToken: () => {
            const state = getSubscriptionTokenState();
            if (state.kind !== 'ready') {
              throw new Error('Proxy mode needs an account login. Run "rdc auth login" first.');
            }
            return Promise.resolve(state.token.token);
          },
          getOrgId: async () => (await import('./services/account/license.js')).resolveLoginOrgId(),
        });
      }

      // The CLI's one enforcement point (PLAN-rmcp-decide.md Design 3): every local command is judged once here, before its action runs. A command whose action resolves its own target is named on ACTION_RESOLVED_TARGETS and judged there instead.
      {
        const commandPath = commandPathOf(actionCommand);
        await nameIdsOfCommand(getCommand(commandPath), actionCommand);
        await enforceRootCommand(commandPath, getCommand(commandPath), actionCommand).catch(
          handleError
        );
      }

      // Telemetry must never gate the user's command. The OTLP credential fetch (~100-300ms to the account server) used to be
      // awaited here on EVERY invocation; it now runs CONCURRENTLY with the
      // command. Ordering inside the chain is unchanged (credentials before
      // `initialize()` so the exporter gets its auth header). Executor paths that inject the credentials into renet env await the same memoized fetch, and the postAction hook awaits this chain before ending the command span, so no telemetry is lost, the span's duration comes from the startTime captured here.
      const commandName = getFullCommandName(actionCommand);
      const startTime = Date.now();
      const spanKey = `${commandName}#${++spanSequence}`;
      outputService.setCommandContext(commandName, startTime);
      // Inside an executor request the SDK already exists (the container initialised it at start), the user is the introspected caller, and profiling is process-wide: none of the per-process setup below applies, only the command span.
      const inRequest = currentRequestContext() !== undefined;
      if (!inRequest) setProcessCommand(commandName, () => commandInputs(actionCommand));
      const containerServe = !inRequest && isContainerServe(actionCommand);
      const ready = (async () => {
        // The switch itself is never measured: whoever turns it off, or looks whether it is off, must not send one more report by doing so.
        if (commandPathOf(actionCommand).startsWith('telemetry ')) return;
        if (inRequest) {
          telemetryService.startCommand(commandName, {
            inputs: () => commandInputs(actionCommand),
            spanKey,
          });
          const scope = currentRequestTelemetry();
          if (scope) scope.open = { commandName, spanKey };
          return;
        }
        if (containerServe) {
          // The container fetches its credential from its own account server (REDIACC_ACCOUNT_SERVER), initialises once under its own service name, and never profiles. There is no command span: `serve` runs until the container stops.
          await initContainerTelemetry();
          return;
        }
        if (!isTelemetryDisabled()) {
          processConfigNames = configNames(await configService.getCurrent().catch(() => null));
          try {
            const otlpCreds = await fetchCommandOtlpCredentials(actionCommand);
            telemetryService.setRuntimeOtlpCredentials(otlpCreds);
          } catch {
            // Any failure (network, malformed response) leaves the token null and telemetry disabled. Never blocks the actual command.
          }
        }
        await telemetryService.initialize({ serviceVersion: VERSION });
        telemetryService.startCommand(commandName, {
          inputs: () => commandInputs(actionCommand),
        });
        telemetryService.startProfiling(commandName);
        warnAgentWithoutToken();
      })().catch(() => {
        // Telemetry setup failures never surface into the command.
      });
      actionTelemetry.set(actionCommand, { commandName, startTime, spanKey, ready });

      // License auto-refresh is now handled per-operation in services/license.ts
    })
    .hook('postAction', async (_thisCommand, actionCommand) => {
      if (currentRequestContext() === undefined) await repeatOpenCancels();
      // Timeline rendering handles timing display for executor commands. No additional "Completed in X (total: Y)" message needed.

      // The deferred telemetry chain from preAction must land before the command span is closed, for fast commands it may still be in flight.
      const ctx = actionTelemetry.get(actionCommand);
      await ctx?.ready;

      // Stop profiling before ending telemetry (profiling is a process-wide singleton and is never started inside an executor request)
      if (currentRequestContext() === undefined) {
        await telemetryService.stopProfiling();
      }

      // End telemetry tracking for the command
      const commandName = ctx?.commandName ?? getFullCommandName(actionCommand);
      const duration = ctx ? Date.now() - ctx.startTime : 0;

      // A command that reported failure through setExitCode() returns normally and reaches this hook, so its span takes that exit status rather than an unconditional success (inside a dispatch the code lives on the request, on a laptop on process.exitCode).
      const outcome = commandOutcome(duration);
      telemetryService.endCommand(commandName, outcome, ctx?.spanKey ?? commandName);

      // The redacted ring buffer behind `rdc feedback report --last`; a failed write never reaches the command.
      recordCommand({ argv: process.argv.slice(2), exitCode: outcome.exitCode });
      // JSON mode carries the hint as the envelope's `next` option, so stderr stays clean for the parser.
      if (getOutputFormat() !== 'json')
        printFeedbackHint({ argv: process.argv.slice(2), exitCode: outcome.exitCode });

      const scope = currentRequestTelemetry();
      if (scope?.open && scope.open.spanKey === ctx?.spanKey) scope.open = undefined;
      actionTelemetry.delete(actionCommand);

      // Flush audit events (fire-and-forget, timeout-bounded)
      await auditService.flush(serverOptionOf(actionCommand));
      await finishNotice();
    });

  // Register all command groups
  registerJobCommands(cli);
  registerMachineCommands(cli);
  registerProviderCommands(cli);
  registerBackupCommands(cli);
  registerRepoCommands(cli);
  registerBlueprintCommands(cli);
  // A lost keyring key of a sealed config is recovered by a re-pull (D7).
  registerSealRecovery();
  registerConfigCommands(cli);
  registerVaultCommands(cli);
  registerDoctorCommand(cli);
  registerLegalCommand(cli);
  registerFeedbackCommand(cli);
  registerIncidentCommand(cli);
  registerForensicsCommand(cli);
  registerAdvisoryCommand(cli);
  registerStackCommand(cli);
  registerVersionCommand(cli);
  registerTelemetryCommand(cli);
  registerCompletionCommand(cli);
  registerClusterCommands(cli);
  registerTermCommands(cli);
  registerVSCodeCommands(cli);
  registerToolsCommands(cli);
  registerUpdateCommand(cli);
  registerPreviewCommand(cli);
  registerOpsCommands(cli);
  registerDatastoreCommands(cli);
  registerAuthCommands(cli);
  registerPlanCommands(cli);
  registerNoticesCommand(cli);
  registerMcpCommands(cli);
  registerServeCommand(cli);
  registerServerCommands(cli);
  registerExecutorDaemonCommands(cli);
  registerShortcuts(cli);

  // Apply mode guards, help tags, and domain grouping from the command registry
  applyRegistry(cli);

  // Append curated "Examples:" help blocks to every command that has them
  attachExamples(cli);

  // Add Key Concepts and Agent Mode sections for extended help (agents + --help-all)
  const showExtendedHelp = isAgentEnvironment() || process.argv.includes('--help-all');
  if (showExtendedHelp) {
    cli.addHelpText('after', t('help.keyConcepts'));
    if (isAgentEnvironment()) {
      cli.addHelpText('after', t('help.agentMode'));
    }
  }

  // Add usage examples to top-level help
  cli.addHelpText(
    'after',
    `
  ${t('help.examples')}
    $ rdc machine status server-1                    ${t('help.cli.machineQuery')}
    $ rdc term connect my-app                        ${t('help.cli.termRepo')}
    $ rdc repo up my-app@server-1                    ${t('help.cli.repoUp')}
    $ rdc repo sync upload my-app --local ./src      ${t('help.cli.syncUpload')}
    $ rdc repo sync download my-app --local ./out    ${t('help.cli.syncDownload')}
  `
  );

  // Provide a clear error for unsupported subcommands
  cli.on('command:*', (operands) => {
    const [first, second] = operands;
    const commandList = cli.commands
      .filter((c) => !(c as Command & { _hidden?: boolean })._hidden)
      .map((c) => c.name())
      .filter((n) => n && n !== 'help');
    const parent = first ? cli.commands.find((c) => c.name() === first) : undefined;

    if (parent && second) {
      const subcommands = parent.commands
        .filter((c) => !(c as Command & { _hidden?: boolean })._hidden)
        .map((c) => c.name())
        .filter((n) => n && n !== 'help')
        .join(', ');
      outputService.error(
        t('errors.unknownSubcommand', {
          command: `${first} ${second}`,
          parent: first,
          available: subcommands || '-',
        })
      );
      parent.outputHelp();
    } else {
      outputService.error(
        t('errors.unknownCommand', {
          command: operands.join(' '),
          available: commandList.join(', '),
        })
      );
      cli.outputHelp();
    }

    exitProcess(1);
  });

  return cli;
}

/**
 * The CLI process's program. One process, one parse. `rdc __complete` (the shell
 * completion name lookup) gets a program holding only that command, so it never
 * builds the full tree and stays out of the contract.
 */
export const cli = isCompleteInvocation(process.argv) ? createCompleteProgram() : createCli();
