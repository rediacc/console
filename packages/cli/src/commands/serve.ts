/**
 * `rdc serve`, run this process as an executor.
 *
 * The same binary that operators run on a laptop becomes the thing that runs
 * commands on their behalf. Two placements, one artifact:
 *
 *   --mode daemon     on a customer's own host. It enrolled like any other
 *                     CLI (`rdc vault enable`), so it can
 *                     derive the config key by itself and needs no per-session
 *                     grant. This is the strict tier: SSH never leaves the
 *                     customer's network.
 *
 *   --mode container  inside an org-keyed Cloudflare Container. It starts with
 *                     NO key at all and cannot do anything until a client grants
 *                     one for the session (X25519 handoff). This is the
 *                     convenience tier.
 *
 * In both, the config key lives in RAM only, and the SSH keys never leave the
 * executor.
 */

import { serve as honoServe } from '@hono/node-server';
import type { ExecutorIdentity } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { getSubscriptionServerUrl } from '../services/account/subscription-auth.js';
import { createAiRecorder } from '../services/ai/recorder.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { localExecutorService } from '../services/executor/local-executor.js';
import { AgentGrantSessions } from '../services/serve/agent-grant-session.js';
import { createExecutorAudit } from '../services/serve/audit.js';
import { AuthVerifier, resolveExecutorOrgId } from '../services/serve/auth.js';
import { resolveServeBind, serveListenOptions } from '../services/serve/bind.js';
import {
  createContainerConfigLoaders,
  createExecutorGrantRecorder,
  routeAgentPrincipals,
  teamOverSharedAiConfigs,
} from '../services/serve/container-config.js';
import { serveCrypto } from '../services/serve/crypto.js';
import type { ExecutorAuditEvent, ServeDeps } from '../services/serve/deps.js';
import { serveExecutorIdentity } from '../services/serve/identity.js';
import {
  createMachineKeyFile,
  machineKeyPath,
  readMachineKeyFile,
  startMachineKeyRun,
} from '../services/serve/machine-key.js';
import { authorize } from '../services/serve/policy.js';
import { createServeRunIndex } from '../services/serve/run-index-overlay.js';
import { createServeApp } from '../services/serve/server.js';
import { type SessionPrincipal, SessionStore } from '../services/serve/sessions.js';
import { INTERVAL_MS, UnattendedWindows } from '../services/serve/unattended.js';
import { createWindowHeartbeat, fetchSealedSlice } from '../services/serve/unattended-account.js';
import { createHeldQuestionPoster } from '../services/serve/unattended-question.js';
import { openSliceConfigs } from '../services/serve/unattended-slice.js';
import { createExecutorHolds, sliceWork } from '../services/serve/unattended-work.js';
import { handleError, ValidationError } from '../utils/errors.js';

interface ServeOptions {
  port: string;
  host?: string;
  mode: 'daemon' | 'container';
  tlsCert?: string;
  tlsKey?: string;
  machineKeyInit?: boolean;
  machineKey?: string;
}

/** How often a machine key runs the checks: the babysitter's 1-hour interval. */
const MACHINE_KEY_INTERVAL = '1h' as const;

export function registerServeCommand(program: Command): void {
  program
    .command('serve')
    .summary(t('commands.serve.summary'))
    .description(t('commands.serve.description'))
    .option('-p, --port <port>', t('commands.serve.optionPort'), '8080')
    // No Commander default: the default depends on --mode (services/serve/bind.ts DEFAULT_HOST).
    .option('--host <host>', t('commands.serve.optionHost'))
    .option('--tls-cert <path>', t('commands.serve.optionTlsCert'))
    .option('--tls-key <path>', t('commands.serve.optionTlsKey'))
    .addOption(
      new Option('--mode <mode>', t('commands.serve.optionMode'))
        .choices(['daemon', 'container'])
        .default('daemon')
    )
    .option('--machine-key-init', t('commands.serve.optionMachineKeyInit'))
    .option('--machine-key <key-id>', t('commands.serve.optionMachineKey'))
    .action(async (options: ServeOptions) => {
      try {
        if (await machineKeyOnly(options)) return;
        // --mode is constrained by Commander's .choices(), so an invalid value never reaches here.
        const executorToken = process.env.REDIACC_TOKEN;
        if (!executorToken) {
          throw new ValidationError(
            'The executor needs its own account token to verify callers. ' +
              'Set REDIACC_TOKEN to a token carrying the proxy:exec scope.'
          );
        }

        // Refused here, before anything listens: a daemon off loopback without TLS would carry bearer tokens in the clear.
        const bind = resolveServeBind(options);

        const accountUrl = getSubscriptionServerUrl();
        // A container is pinned by its environment, a daemon by the org of its own token; both open agent grant sessions for it.
        const orgId = await resolveExecutorOrgId(options.mode, process.env, {
          accountUrl,
          executorToken,
        });

        // Each session offer is signed with the identity this deployment was provisioned (REDIACC_EXECUTOR_TARGET, REDIACC_EXECUTOR_IDENTITY_KEY).
        const identity = serveExecutorIdentity(process.env, {
          container: options.mode === 'container',
        });
        const sessions = new SessionStore({ identity });

        // The daemon reads its enrolled config off disk. The container has no disk and no enrollment: it pulls the config encrypted and opens it with the key the caller granted for the session.
        const loading = configLoading({
          mode: options.mode,
          accountUrl,
          executorToken,
          sessions,
          orgId,
        });

        const deps: ServeDeps = {
          mode: options.mode,
          identity,
          auth: new AuthVerifier({ accountUrl, executorToken, pinnedOrgId: orgId }),
          sessions,
          executor: localExecutorService,
          crypto: serveCrypto,
          ...loading,
          // The container's config token is minted only under a grant the account server recorded (PLAN-backup-program S7).
          ...(options.mode === 'container'
            ? { recordGrant: createExecutorGrantRecorder({ accountUrl, executorToken }) }
            : {}),
          authorize,
          runIndex: createServeRunIndex({
            accountUrl,
            executorToken,
            // The index is a view: a lost event is reported and the command is untouched.
            onFailure: (reason, event) => {
              outputService.warn(
                `Run index event ${event.seq} (${event.state}) of run ${event.runId} was not delivered: ${reason}`
              );
            },
          }),
          ...aiChatDeps({
            mode: options.mode,
            accountUrl,
            executorToken,
            loadConfig: loading.loadConfig,
          }),
          audit: createExecutorAudit({
            accountUrl,
            executorToken,
            // A record the audit route refused or could not take is never swallowed: a refused `started` record means the command did not run, a refused `finished` one means it ran unrecorded.
            onFailure: (error, event) => {
              outputService.warn(auditFailureNotice(error, event));
            },
          }),
        };
        // Unattended windows (PLAN-config-unlock-security Design E7): an opened window hands this executor a slice sealed to its encryption key.
        const holds = createExecutorHolds((held) => {
          outputService.warn(t('commands.serve.unattendedHeld', { ...held }));
        });
        const windows = unattendedWindows({
          deps,
          identity,
          accountUrl,
          executorToken,
          holds,
          orgId,
        });
        deps.unattended = windows;

        const app = createServeApp(deps);
        const port = Number.parseInt(options.port, 10);

        const server = honoServe({ fetch: app.fetch, port, ...serveListenOptions(bind) });

        outputService.info(
          t('commands.serve.listening', {
            scheme: bind.tls ? 'https' : 'http',
            host: bind.hostname,
            port,
            mode: options.mode,
          })
        );
        outputService.info(t('commands.serve.hint'));

        const stopMachineKey = await runMachineKey({
          keyId: options.machineKey,
          account: { accountUrl, executorToken },
          deps,
          orgId,
          holds,
        });

        // A container gets SIGTERM and then 15 minutes before SIGKILL. Stop accepting new work immediately, but let commands already in flight finish rather than orphaning an operation halfway through a machine. Every unattended run drops its key first.
        const shutdown = () => {
          outputService.info(t('commands.serve.draining'));
          void runShutdown([() => windows.stopAll(), () => stopMachineKey()]).then((code) =>
            server.close(() => process.exit(code))
          );
        };
        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);
      } catch (error) {
        handleError(error);
      }
    });
}

/**
 * Runs the shutdown stops together. allSettled: a stop that rejects must not leave the server open or the rejection
 * unhandled. Each rejection is logged, and the exit code is 1 when any stop rejected, 0 otherwise.
 */
export async function runShutdown(stops: Array<() => Promise<unknown>>): Promise<number> {
  const results = await Promise.allSettled(stops.map((stop) => stop()));
  let code = 0;
  for (const result of results) {
    if (result.status === 'rejected') {
      code = 1;
      const error = result.reason instanceof Error ? result.reason.message : String(result.reason);
      outputService.error(t('commands.serve.shutdownStopFailed', { error }));
    }
  }
  return code;
}

/**
 * The machine-key options checked before anything listens: `--machine-key-init` prints the key and ends the command
 * (true); `--machine-key` is refused outside a daemon.
 */
export async function machineKeyOnly(options: ServeOptions): Promise<boolean> {
  if (options.machineKeyInit) {
    await printMachineKey();
    return true;
  }
  if (options.machineKey && options.mode !== 'daemon') {
    throw new ValidationError(t('commands.serve.machineKey.daemonOnly'));
  }
  return false;
}

/**
 * The executor's unattended windows. The heartbeat names this executor by its identity key id, the id the browser
 * opened the window for; the window's slice opens with the identity's encryption key, and its checks and fixes run as
 * its opener on the configs the slice opens.
 */
function unattendedWindows(input: {
  deps: ServeDeps;
  identity: () => Promise<ExecutorIdentity>;
  accountUrl: string;
  executorToken: string;
  holds: ReturnType<typeof createExecutorHolds>;
  orgId: string;
}): UnattendedWindows {
  const account = { accountUrl: input.accountUrl, executorToken: input.executorToken };
  const executorId = async () => (await input.identity()).keyId;
  return new UnattendedWindows({
    identity: input.identity,
    fetchSlice: (sliceId) => fetchSealedSlice(account, sliceId),
    heartbeatFor: createWindowHeartbeat({ ...account, executorId }),
    workFor: (principal, sliceId) =>
      sliceWork(input.deps, principal, (payload) => openSliceConfigs(account, sliceId, payload)),
    holds: input.holds,
    // A held call reaches the team as a question card, sealed under the window's card key its slice carries.
    askFor: createHeldQuestionPoster({
      ...account,
      executorId,
      orgId: input.orgId,
      onFailure: (reason) => {
        outputService.warn(t('commands.serve.unattendedQuestionFailed', { reason }));
      },
    }),
  });
}

/** `rdc serve --machine-key-init`: create (or keep) this machine's key pair and print its public key. */
async function printMachineKey(): Promise<void> {
  const path = machineKeyPath();
  const { file, created } = await createMachineKeyFile(path);
  outputService.info(
    created
      ? t('commands.serve.machineKey.created', { path })
      : t('commands.serve.machineKey.exists', { path })
  );
  outputService.info(t('commands.serve.machineKey.publicKey'));
  outputService.print(file.publicKey);
  outputService.info(t('commands.serve.machineKey.next'));
}

/**
 * `rdc serve --machine-key <id>` on a daemon: open the key's approved slice with the key file's private key and run
 * the unattended checks with no window, as a machine principal of the executor's org. The checks run against the
 * configs the slice opens, on its approved machines; a revoke or the slice's expiry ends the run and drops the
 * payload, and the executor keeps serving.
 */
async function runMachineKey(input: {
  /** Absent: no machine key runs, and the stop does nothing. */
  keyId: string | undefined;
  account: { accountUrl: string; executorToken: string };
  deps: ServeDeps;
  orgId: string;
  holds: ReturnType<typeof createExecutorHolds>;
}): Promise<() => Promise<void>> {
  const keyId = input.keyId;
  if (!keyId) return () => Promise.resolve();
  const file = await readMachineKeyFile(machineKeyPath());
  const principal: SessionPrincipal = {
    orgId: input.orgId,
    teamId: null,
    userId: `machine-key:${keyId}`,
    userEmail: '',
    // A machine acts with a member's rights under the org policy, never an owner's.
    orgRole: 'member',
  };
  const { stop } = await startMachineKeyRun({
    account: input.account,
    keyId,
    orgId: input.orgId,
    file,
    checkIntervalMs: INTERVAL_MS[MACHINE_KEY_INTERVAL],
    // The configs come from the account, opened with the slice's leaf keys, never from the daemon's disk.
    work: sliceWork(input.deps, principal, (payload) =>
      openSliceConfigs(input.account, payload.sliceId, payload)
    ),
    holds: input.holds,
    onEnd: (reason) => {
      outputService.warn(t('commands.serve.machineKey.ended', { id: keyId, reason }));
    },
  });
  outputService.info(
    t('commands.serve.machineKey.running', {
      id: keyId,
      minutes: INTERVAL_MS[MACHINE_KEY_INTERVAL] / 60_000,
    })
  );
  return stop;
}

/**
 * How the executor loads the config a request runs against.
 *
 * The daemon reads its enrolled config off disk; the container has no disk and no enrollment, and opens the config it
 * pulled with the key the caller granted. An agent grant (Design 4 of PLAN-rmcp-agent-grants.md) has neither: its config
 * comes from its own grant session, opened by the secret each `/v1/mcp/call` carries, and the loader routes an agent
 * principal there, never to a user-keyed session. Both placements open grant sessions for the org they serve (Design 8):
 * the container's pinned org, the daemon's own token's org.
 */
export function configLoading(input: {
  mode: 'daemon' | 'container';
  accountUrl: string;
  executorToken: string;
  sessions: SessionStore;
  orgId: string;
  fetchImpl?: typeof fetch;
}): Pick<ServeDeps, 'loadConfig' | 'loadSlicedConfig'> & { agentGrants: AgentGrantSessions } {
  const { mode, accountUrl, executorToken, sessions, orgId, fetchImpl } = input;
  const container =
    mode === 'container'
      ? createContainerConfigLoaders({ accountUrl, executorToken, sessions })
      : undefined;
  const baseLoader = container?.loadConfig ?? loadDaemonConfig;
  const agentGrants = new AgentGrantSessions({
    accountUrl,
    executorToken,
    orgId,
    ...(fetchImpl ? { fetchImpl } : {}),
  });
  return {
    loadConfig: routeAgentPrincipals(baseLoader, agentGrants),
    ...(container ? { loadSlicedConfig: container.loadSlicedConfig } : {}),
    agentGrants,
  };
}

/**
 * What the AI chat routes take from the executor's wiring. A chat's messages, sealed under the
 * session key, are what the account's conversation row (and with it every page approval) is made
 * of. The container opens the org's shared config beside the team's for profile resolution; the
 * daemon has one enrolled config.
 */
function aiChatDeps(input: {
  mode: 'daemon' | 'container';
  accountUrl: string;
  executorToken: string;
  loadConfig: ServeDeps['loadConfig'];
}): Pick<ServeDeps, 'aiRecorder' | 'aiConfigs'> {
  const aiRecorder = createAiRecorder({
    accountUrl: input.accountUrl,
    executorToken: input.executorToken,
    onFailure: (reason, message) => {
      outputService.warn(
        `AI message ${message.messageId} of conversation ${message.conversationId} was not recorded: ${reason}`
      );
    },
    onUsageFailure: (reason, report) => {
      outputService.warn(
        `AI usage of ${report.calls} call(s) in conversation ${report.conversationId} was not recorded: ${reason}`
      );
    },
  });
  if (input.mode !== 'container') return { aiRecorder };
  return { aiRecorder, aiConfigs: teamOverSharedAiConfigs(input.loadConfig) };
}

/** The warning the daemon prints for an audit record the account server did not take. */
export function auditFailureNotice(
  error: unknown,
  event: Pick<ExecutorAuditEvent, 'commandPath' | 'principal'>
): string {
  return (
    `Could not record "${event.commandPath}" for ${event.principal.userEmail}: ` +
    `${error instanceof Error ? error.message : String(error)}`
  );
}

/**
 * The config a DAEMON executor runs commands against: the enrolled config on
 * disk, which headless enrollment already taught this host to decrypt. No
 * per-session grant is involved, and no config leaves the customer's network.
 *
 * It is the whole decrypted RdcConfig, policy document included. It used to be
 * getLocalConfig(), a machines-and-SSH projection with no `policy` field cast
 * to RdcConfig, so authorize() always saw "no policy document" and a daemon
 * never enforced one.
 *
 * The container tier's loader lives in services/serve/container-config.ts, where
 * the config is pulled encrypted and opened with the key the caller granted.
 */
export async function loadDaemonConfig(): Promise<RdcConfig> {
  const config = await configService.getDecryptedConfig();
  if (!config) {
    throw new ValidationError(
      `The executor has no config named "${configService.getEffectiveConfigName()}" to run commands against.`
    );
  }
  return config;
}
