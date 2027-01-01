/**
 * `rdc repo logs` / `rdc repo exec` (spec 03 §5.4, R2-F14), the two verbs that
 * replace `term connect`'s container side door.
 *
 * The old shape was `term connect -m <m> -r <repo> --container <c> --log-lines
 * <n> --follow`: a SHELL command carrying container flags, which meant the only
 * way for an agent to read a log line was to ask for an interactive shell and type
 * into it. These are the first-class verbs instead, and they are what let `term`
 * be honestly excluded from MCP (§5.8) while an agent keeps both capabilities.
 *
 * Same verb, same meaning across runtimes (principle 2): docker = `docker
 * logs`/`exec` through the repo's own daemon; kubernetes = pod logs/exec in the
 * repo's namespace. The runtime is derived from the ref, never asked for.
 *
 * `repo exec` propagates the remote command's exit code VERBATIM (§1 deviation):
 * a wrapper that swallowed it would make `rdc repo exec app -- test -f x` useless.
 * This is end-to-end only because renet's `handleExecuteResult` re-raises the
 * child's code (cmd/renet/execute_command.go); it used to `os.Exit(1)`
 * unconditionally, which silently collapsed every remote code to 1 and made the
 * claim above false for years. If a remote `exit 7` ever reports 1 again, look
 * there first, not here. NOTE the unavoidable ambiguity this buys: rdc reserves
 * exit codes 2-15 for its own classes (types/index.ts), so a container exiting 7
 * is indistinguishable from rdc's own API_ERROR to anything reading `$?`.
 *
 * Both verbs set `passthroughOutput` because their output IS the answer. Without
 * it the executor's default handler keeps only step events and drops the rest,
 * which is why `repo exec` printed nothing at all unless run with --debug.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { setExitCode } from '../services/core/request-context.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteOptions, ExecuteResult } from '../services/executor/types.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { assertNotDedicatedWrapper } from '../utils/agent-guard.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { shellQuote } from '../utils/shell-quote.js';

/** Container names out of `docker ps --format json` output (one JSON object per line). */
function parseContainerNames(stdout: string | undefined): string[] {
  const names: string[] = [];
  for (const line of (stdout ?? '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const entry = JSON.parse(trimmed) as { Names?: unknown };
      if (typeof entry.Names === 'string') {
        names.push(...entry.Names.split(',').map((n) => n.trim()));
      }
    } catch {
      // not a container row
    }
  }
  return names.filter(Boolean);
}

/**
 * What the shell of the container gets (renet hands it to `/bin/sh -c` as it is). One word is the line for that shell, as
 * the person or the AI wrote it and as an approval shows it. Several words are the words of one command, and each is
 * quoted, so the shell splits none of them. An empty line would run nothing and end well, so it is refused.
 */
function lineForShell(cmd: readonly string[]): string {
  if (cmd.length !== 1) return cmd.map(shellQuote).join(' ');
  if (cmd[0].trim() === '') throw new ValidationError(t('commands.repo.exec.emptyLine'));
  return cmd[0];
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** The listed name closest to the typed one: a name containing it wins, else the smallest edit distance. */
function closestContainer(requested: string, names: string[]): string | undefined {
  const contained = names.find((n) => n.includes(requested) || requested.includes(n));
  if (contained) return contained;
  return [...names].sort((x, y) => editDistance(requested, x) - editDistance(requested, y))[0];
}

/** Whether `docker exec -c` would accept `requested` as an ID: the full ID or a unique ID prefix from the listing's `ID` fields. */
function matchesContainerId(stdout: string | undefined, requested: string): boolean {
  const ids: string[] = [];
  for (const line of (stdout ?? '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const entry = JSON.parse(trimmed) as { ID?: unknown };
      if (typeof entry.ID === 'string') ids.push(entry.ID);
    } catch {
      // not a container row
    }
  }
  return ids.filter((id) => id.startsWith(requested)).length === 1;
}

/** The container compose made for a service: its name ends with the service and a number. Undefined for none or several. */
function containerOfService(service: string, names: readonly string[]): string | undefined {
  const own = names.filter((name) => /^(.*)-\d+$/.exec(name)?.[1]?.endsWith(`-${service}`));
  return own.length === 1 ? own[0] : undefined;
}

/**
 * Which container the verb acts on: the one that is named, by its name, its ID or its compose service, or the only one there is,
 * running or not, since the log of a crashed app is the one that is needed. Several without a choice, an empty one included, is an error that lists them,
 * because picking one is how the wrong log gets read or a command runs in the wrong process. When the listing cannot be read the
 * call proceeds and renet decides.
 */
async function containerFor(
  call: ExecuteOptions,
  requested: string | undefined
): Promise<string | undefined> {
  const listing = await getExecutor().execute({
    functionName: 'container_list',
    machineName: call.machineName,
    datastore: call.datastore,
    params: { repository: call.params?.repository, all: true },
    captureOutput: true,
    ...(call.kubeCluster !== undefined && { kubeCluster: call.kubeCluster }),
  });
  if (!listing.success) return requested;
  const names = parseContainerNames(listing.stdout);
  if (names.length === 0) return requested;
  const repository = String(call.params?.repository ?? '');
  const containers = names.join(', ');
  if (!requested) {
    if (names.length === 1) return names[0];
    throw new ValidationError(t('errors.container.several', { repository, containers }));
  }
  if (names.includes(requested) || matchesContainerId(listing.stdout, requested)) return requested;
  const own = containerOfService(requested, names);
  if (own) return own;
  throw new ValidationError(
    t('errors.container.unknown', {
      container: requested,
      repository,
      containers,
      suggestion: closestContainer(requested, names) ?? '',
    })
  );
}

/** The call with its container named. */
async function withContainer(
  call: ExecuteOptions,
  requested: string | undefined
): Promise<ExecuteOptions> {
  const container = await containerFor(call, requested);
  return { ...call, params: { ...call.params, ...(container && { container }) } };
}

/**
 * Run the call as the verb's one job, or as a plain executor call when the form owns the terminal (`stream`). A job
 * handed back as a ticket (`--background`, the proxy window) returns undefined after setting the exit code the
 * executor reported; otherwise the finished result is returned, with the remote exit code in it.
 */
async function runBoundedOrStream(
  verb: string,
  call: ExecuteOptions,
  stream: boolean
): Promise<ExecuteResult | undefined> {
  if (stream) return getExecutor().execute(call);
  const outcome = await runCommandJob(verb, call, []);
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return undefined;
  }
  return outcome.result;
}

export function registerRepoContainerCommands(repo: Command): void {
  repo
    .command('logs')
    .summary(t('commands.repo.logs.descriptionShort'))
    .description(t('commands.repo.logs.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('-c, --container <name>', t('commands.repo.logs.containerOption'))
    .option('-f, --follow', t('commands.repo.logs.followOption'))
    .option('--lines <n>', t('commands.repo.logs.linesOption'), '100')
    .option('--timestamps', t('commands.repo.logs.timestampsOption'))
    .option('--debug', t('options.debug'))
    .action(
      async (
        ref: string,
        options: {
          container?: string;
          follow?: boolean;
          lines: string;
          timestamps?: boolean;
          debug?: boolean;
        }
      ) => {
        try {
          const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref, {
            readOnly: true,
          });
          const lines = Number(options.lines);
          if (!Number.isInteger(lines) || lines < 1) {
            throw new ValidationError(
              `--lines must be a positive integer, got "${options.lines}".`
            );
          }

          const call: ExecuteOptions = {
            functionName: 'container_logs',
            machineName,
            // #74: the container lives in the repo's compose project, which renet resolves through the repo's mount, the machine default is not it.
            datastore: await recordedDatastoreMount(repoKey),
            params: {
              repository: repoKey,
              lines,
              ...(options.follow && { follow: true }),
              ...(options.timestamps && { timestamps: true }),
            },
            debug: options.debug,
            passthroughOutput: true,
            ...(kubeCluster !== undefined && { kubeCluster }),
          };
          // The `-f` form streams to the terminal until interrupted (section 24), so it stays a plain call; the bounded form is one read job with no client follow-up.
          const result = await runBoundedOrStream(
            'repo logs',
            await withContainer(call, options.container),
            options.follow === true
          );
          if (!result) return;
          if (!result.success) {
            throw callFailed(result, result.error ?? t('errors.container.logsFailed'));
          }
        } catch (error) {
          handleError(error);
        }
      }
    );

  repo
    .command('exec')
    .summary(t('commands.repo.exec.descriptionShort'))
    .description(t('commands.repo.exec.description'))
    .argument('<ref>', t('options.repoRef'))
    .argument('<cmd...>', t('commands.repo.exec.cmdArgument'))
    .option('-c, --container <name>', t('commands.repo.exec.containerOption'))
    .option('-i, --interactive', t('commands.repo.exec.interactiveOption'))
    .option('-u, --user <user>', t('commands.repo.exec.userOption'))
    .option('--debug', t('options.debug'))
    .action(
      async (
        ref: string,
        cmd: string[],
        options: {
          container?: string;
          interactive?: boolean;
          user?: string;
          debug?: boolean;
        }
      ) => {
        try {
          const command = lineForShell(cmd);
          const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
          // The command runs inside the container (renet hands it to `/bin/sh -c` there), so it is judged in the container context.
          assertNotDedicatedWrapper(command, 'container');

          const call: ExecuteOptions = {
            functionName: 'container_exec',
            machineName,
            // #74: same as container_logs, the exec target is resolved through the repo's mount, so the recorded datastore has to travel.
            datastore: await recordedDatastoreMount(repoKey),
            params: {
              repository: repoKey,
              command,
              ...(options.user && { user: options.user }),
              ...(options.interactive && { tty: true }),
            },
            debug: options.debug,
            passthroughOutput: true,
            ...(kubeCluster !== undefined && { kubeCluster }),
          };
          // The interactive form (`-i`, tty) needs the local terminal (section 24) and stays a plain call; every other exec is one job whose exit code is the remote command's.
          const result = await runBoundedOrStream(
            'repo exec',
            await withContainer(call, options.container),
            options.interactive === true
          );
          if (!result) return;

          // The remote exit code IS the result (§1 deviation). Anything else makes `repo exec <ref> -- test -f /x` a command whose answer cannot be read.
          if (!result.success) {
            // A NON-ZERO remote exit is not a CLI failure, it is the answer. Only a dispatch failure (exitCode 0 with success false, or an SSH-level error) becomes an exception.
            if (result.exitCode !== 0) {
              setExitCode(result.exitCode);
              return;
            }
            throw callFailed(result, result.error ?? t('errors.container.execFailed'));
          }
        } catch (error) {
          handleError(error);
        }
      }
    );
}
