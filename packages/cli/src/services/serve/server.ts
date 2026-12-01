/**
 * The executor's HTTP surface: `rdc serve`.
 *
 * One artifact, two placements. The same app runs inside an org-keyed warm
 * Cloudflare Container (the convenience tier) and as a daemon on a customer's
 * own host (the strict tier). Nothing here knows which it is, apart from the
 * `mode` it reports in server-info.
 *
 * Dispatch is IN-PROCESS: a request runs the very same Commander tree the CLI
 * runs, rather than shelling out to `rdc`. That is what lets a warm executor keep
 * its SSH connection pool and decrypted-config cache across commands, which is
 * the entire economic argument for keeping it warm.
 *
 * The request pipeline, in order, and each step matters:
 *   1. authenticate  - resolve the caller with the ACCOUNT server (never trust
 *                      a client-asserted identity)
 *   2. version check - refuse a client whose contract disagrees with ours
 *   3. authorize     - evaluate the policy document from the ENCRYPTED config
 *   4. execute       - run it, streaming renet's events back verbatim; a
 *                      mutating command first records its `started` event and
 *                      is refused (AUDIT_UNAVAILABLE) when that cannot be
 *                      delivered
 *   5. audit         - ship the outcome event, awaited, before the result line
 *                      lands
 */

import { CLI_CONTRACT_VERSION, type ContractCommand } from '@rediacc/shared/cli-contract';
import {
  CONTRACT_VERSION_HEADER,
  CommandRequestSchema,
  PROXY_ROUTES,
  type ServerInfo,
  type StreamLine,
} from '@rediacc/shared/cli-contract/wire';
import {
  decodeRunDescriptor,
  RUN_DESCRIPTOR_HEADER,
  verifyRunDescriptor,
  verifySealedApproval,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { Hono } from 'hono';
import { streamText } from 'hono/streaming';
import { VERSION } from '../../version.js';
import { AiApprovalLedger } from '../ai/approvals.js';
import { AiConversationStore } from '../ai/autonomy.js';
import { AiTranscripts } from '../ai/recorder.js';
import { outputService } from '../core/output.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import { traceProxyRequest } from '../executor/proxy-trace.js';
import { type AiChatRecording, registerAiRoutes } from './ai-routes.js';
import { AUDIT_UNAVAILABLE, AuditUnavailableError } from './audit.js';
import { AuthError, type AuthVerifier } from './auth.js';
import { createBusyCounter } from './busy.js';
import { dispatchCommand, prepareCommand } from './command-dispatch.js';
import { cekGenerationOf } from './config-writeback.js';
import type { ExecutorAuditEvent, ServeDeps } from './deps.js';
import { createEgressReporter, EGRESS_UNREACHABLE_CODE, egressGuidance } from './egress-report.js';
import { statusFor } from './error-status.js';
import { CekHandoffBlobSchema } from './handoff-schema.js';
import { type JobRouteHelpers, pollJobStatus, registerJobRoutes } from './job-routes.js';
import { registerMcpCallRoute } from './mcp-call-route.js';
import { clusterSubjectOf, isReadOnlyCommand, resolveExecutorTarget } from './policy.js';
import { openingSteps, requestTimingOf } from './request-timing.js';
import { type JobFollow, settledRunState } from './run-index.js';
import { attestationOf, sealedChannelMiddleware, sealedContextOf } from './sealed-channel.js';

/**
 * Names the session whose granted key a command should run under.
 *
 * Sent by the web console (relayed opaquely by the account worker); absent for
 * CLI proxy clients, whose key is found by principal via sessionFor(). A
 * literal here and in the worker's console route, rather than a shared wire
 * constant, because this wave pins the wire module (CommandRequestSchema and
 * friends) untouched, no regen.
 */
const CONFIG_SESSION_HEADER = 'x-config-session';

/** Seconds between heartbeat lines on a quiet attach window. */
const HEARTBEAT_INTERVAL_MS = 10_000;

/** The heartbeat period, with the test override REDIACC_PROXY_HEARTBEAT_MS (a positive integer). */
function heartbeatIntervalMs(): number {
  const raw = process.env.REDIACC_PROXY_HEARTBEAT_MS;
  return raw !== undefined && /^[1-9]\d*$/.test(raw)
    ? Number.parseInt(raw, 10)
    : HEARTBEAT_INTERVAL_MS;
}

let sharedEgressReporter: ReturnType<typeof createEgressReporter> | undefined;
/** The container tier's reporter, built on first use so a daemon never creates one. */
function defaultEgressReporter(): ReturnType<typeof createEgressReporter> {
  sharedEgressReporter ??= createEgressReporter();
  return sharedEgressReporter;
}

export function createServeApp(deps: ServeDeps): Hono {
  const app = new Hono();
  // Dispatches running now, which the proxy's alarm asks before it stops an idle container.
  const busy = createBusyCounter();

  // Ahead of every route: a request naming a sealed session is opened here and its answer sealed (box E7).
  app.use(
    '*',
    sealedChannelMiddleware(deps.sessions, (header) => authenticate(header, deps))
  );

  app.get(PROXY_ROUTES.health, (c) => c.json({ ok: true }));

  // The container tier only: a daemon has no Durable Object alarm to keep awake.
  if (deps.mode === 'container') {
    app.get(PROXY_ROUTES.busy, (c) => c.json({ busy: busy.count() }));
  }

  app.get(PROXY_ROUTES.serverInfo, (c) => {
    const info: ServerInfo = {
      cliVersion: VERSION,
      contractVersion: CLI_CONTRACT_VERSION,
      mode: deps.mode,
      ...(deps.scope ? { scope: deps.scope } : {}),
    };
    return c.json(info);
  });

  /**
   * Open a session: mint an ephemeral X25519 keypair so the client can seal the
   * config key to it, and sign the offer with the executor identity so the client
   * can tell this executor's key from one substituted on the way. The server never
   * sees the key any other way.
   */
  app.post(PROXY_ROUTES.session, async (c) => {
    try {
      const principal = await authenticate(c.req.header('authorization'), deps);
      const { sessionId, offer } = await deps.sessions.open(
        principal,
        deps.crypto.generateEphemeralKeyPair,
        deps.crypto.exportPublicKey
      );
      // The key to seal to travels only inside the signed offer: a client that takes a bare key off the wire has nothing to take.
      return c.json({ sessionId, offer });
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
  });

  /** Accept the sealed CEK for a session. It is held in RAM and never written. */
  app.post(PROXY_ROUTES.sessionCekPattern, async (c) => {
    try {
      // The grant is bound to the principal who OPENED the session: this is the same identity, resolved by the account server, that grantCek checks the session against. A valid token for a different user cannot complete someone else's grant.
      const principal = await authenticate(c.req.header('authorization'), deps);
      const blob = CekHandoffBlobSchema.parse(await c.req.json());
      const sessionId = c.req.param('id');
      await deps.sessions.grantCek(sessionId, blob, principal);
      if (deps.recordGrant) {
        try {
          // The bearer that completed the grant is the account server's proof that this user granted the session; without the record no config token is minted for it (PLAN-backup-program S7).
          await deps.recordGrant(sessionId, bearerOf(c.req.header('authorization')));
        } catch (error) {
          // A key the account server will not serve a config under is dropped rather than held: nothing in RAM outlives a grant the server refused.
          deps.sessions.close(sessionId);
          throw error;
        }
      }
      return c.json({ ok: true });
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
  });

  /**
   * Run a command, named the way an operator names it.
   *
   * The only execution route. The executor resolves command to renet function
   * itself, by running its own CLI, so a caller needs no CLI of its own: that is
   * what lets the web console drive every command, and what lets `rdc --proxy` be
   * a genuinely thin client rather than one that quietly needs the config it is
   * not supposed to have.
   *
   * Responds with NDJSON: renet's events verbatim, then exactly one result line
   * carrying the execution envelope and whatever the command printed.
   */
  app.post(PROXY_ROUTES.command, async (c) => {
    // The request's account and routing legs, measured from this receipt (request-timing.ts).
    const timing = requestTimingOf(c.req.raw.headers);
    let principal: Awaited<ReturnType<AuthVerifier['verify']>>;
    let request: ReturnType<typeof CommandRequestSchema.parse>;

    try {
      principal = await authenticate(c.req.header('authorization'), deps);
      request = CommandRequestSchema.parse(await c.req.json());
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }

    traceProxyRequest('received', request);

    const clientContract = c.req.header(CONTRACT_VERSION_HEADER) ?? request.contractVersion;
    if (clientContract !== CLI_CONTRACT_VERSION) {
      return c.json(
        {
          error: 'contract_version_mismatch',
          clientContractVersion: clientContract,
          executorContractVersion: CLI_CONTRACT_VERSION,
          executorCliVersion: VERSION,
        },
        409
      );
    }

    // Refuse before the stream opens, and before policy. prepareCommand rejects an unknown command, a non-proxyable one (config ssh show, repo sync, ...), or a smuggled flag. This is a hard gate independent of the org's rules: a permissive `allow: ['repo *']` still cannot reach `repo sync upload`, because that refusal happens here, above authorize(). And it must happen pre-stream,
    // since once the stream is open the status is already 200 and a rejection could only be described inside the body.
    let prepared: ReturnType<typeof prepareCommand>;
    try {
      prepared = prepareCommand(request.pathKey, request.params, request.positionals);
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
    const entry = prepared.entry;

    // A sealed run: the clear descriptor the account server decided on must be this run's, and an
    // approval sealed beside it must be for this exact run and vouched for (Design E2-E3).
    const sealed = sealedContextOf(c.req.raw);
    if (sealed) {
      try {
        const descriptor = await verifyRunDescriptor(
          decodeRunDescriptor(c.req.header(RUN_DESCRIPTOR_HEADER)),
          entry,
          {
            pathKey: request.pathKey,
            requestId: request.requestId ?? '',
            params: request.params,
            positionals: request.positionals ?? {},
          }
        );
        await verifySealedApproval({
          approval: sealed.approval,
          attestation: attestationOf(c),
          digest: descriptor.digest,
          bearer: bearerOf(c.req.header('authorization')),
          userId: principal.userId,
          orgId: principal.orgId,
          sessionId: sealed.sessionId,
          now: Date.now(),
        });
      } catch (error) {
        const { status, message, code } = statusFor(error);
        return c.json({ error: message, ...(code ? { code } : {}) }, status);
      }
    }

    // Policy is evaluated on the path the caller asked for, and the executor then runs THAT path. There is no second name for the client to disagree with. The target is read from both the flag and positional bindings, so a positional-addressed command scopes exactly as a flag-addressed one does.
    const trimmedSession = c.req.header(CONFIG_SESSION_HEADER)?.trim();
    // A whitespace-only header collapses to "no session", not the empty string, `??` cannot express that, so the empty case is normalized explicitly.
    const configSessionId = trimmedSession === '' ? undefined : trimmedSession;
    let requestConfig: RdcConfig | undefined;
    try {
      // A named session must exist and belong to the REQUEST principal, the same ownership rule grantCek enforces, before it may select the config the command runs against. Validated here, above the loader, so the rule holds in every tier, including a daemon whose loader ignores sessions.
      if (configSessionId) deps.sessions.sessionForExec(principal, configSessionId);
      const config = await deps.loadConfig(principal, configSessionId);
      requestConfig = requestScopedConfig(deps, config);
      const machineName = targetFrom(
        entry.machineOption,
        entry.machinePositional,
        request.params,
        request.positionals
      );
      // Resolved here, from the config the command will run against, never taken from the client: the one repo resolver every path uses decides grand, fork or unresolved (unresolved counts as grand) and the ops-VM exemption.
      const target = await resolveExecutorTarget(
        entry,
        {
          ref: targetFrom(
            entry.repoOption,
            entry.repoPositional,
            request.params,
            request.positionals
          ),
          machine: machineName,
          subject: clusterSubjectOf(entry, request.positionals),
        },
        requestConfig
      );
      // The principal's team slug, resolved by the account server, picks the team tier of the policy.
      deps.authorize({ principal, commandPath: request.pathKey, config, machineName, target });
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }

    const auditGate = await checkAuditCapability(deps, entry, request.pathKey);
    if (auditGate.refusal) return c.json({ error: auditGate.refusal }, 503);
    const auditWarning = auditGate.warning;
    if (auditWarning) outputService.warn(`${auditWarning} (caller: ${principal.userEmail})`);

    const requestedMachine = targetFrom(
      entry.machineOption,
      entry.machinePositional,
      request.params,
      request.positionals
    );
    // A mutating command is recorded BEFORE it runs, as `started`: a change the executor cannot record is not made. Refused here, before the stream opens and before any host call (PLAN-rmcp-writeback.md Design 8). Its terminal outcome is the post-dispatch event (or a poll's, for a job that outlives the attach window).
    const recordsIntent = !!deps.audit && !isReadOnlyCommand(entry);
    if (recordsIntent) {
      try {
        await deps.audit?.({
          principal,
          commandPath: request.pathKey,
          ...(request.requestId ? { requestId: request.requestId } : {}),
          machineName: requestedMachine,
          params: request.params,
          success: true,
          exitCode: 0,
          durationMs: 0,
          destructive: entry.destructive ?? false,
          outcome: 'started',
        });
      } catch (error) {
        if (!(error instanceof AuditUnavailableError)) throw error;
        return c.json(
          {
            error: `The executor refuses "rdc ${request.pathKey}": its audit record could not be delivered (${error.message}), and a change it cannot record is not made. Retry when the account server is reachable.`,
            code: AUDIT_UNAVAILABLE,
          },
          503
        );
      }
    }

    // The run index records the command from here: authorized, audited, about to dispatch. A run refused above never reaches it.
    const run = deps.runIndex?.begin({
      principal,
      ...(request.requestId ? { runId: request.requestId } : {}),
      pathKey: request.pathKey,
      ...(requestedMachine ? { machine: requestedMachine } : {}),
      ...optionalRepo(
        targetFrom(entry.repoOption, entry.repoPositional, request.params, request.positionals)
      ),
      // The executor follows a job it handed back itself, so the run ends without a client poll. The config is re-read per follow from the live session and never held; a session that is gone ends the follow, and the run's lease lapses to `lost`.
      followJob: (jobId, machine) =>
        followHandedBackJob(deps, principal, configSessionId, jobId, machine),
      // Read at sealing time, so the recorder never holds key material.
      cek: () => {
        try {
          return deps.sessions.cekBytes(deps.sessions.sessionForExec(principal, configSessionId));
        } catch {
          return Promise.resolve(undefined);
        }
      },
      originMs: timing.originMs,
    });

    return streamText(c, (stream) => busy.track(() => runDispatch(stream)));

    async function runDispatch(stream: Parameters<Parameters<typeof streamText>[1]>[0]) {
      const write = async (streamLine: StreamLine) => {
        await stream.write(`${JSON.stringify(streamLine)}\n`);
      };

      // A client that left (a mobile link dropping) must not fail the dispatch: the job runs on, and the write is dropped.
      const safeWrite = (streamLine: StreamLine) => {
        write(streamLine).catch(() => undefined);
      };
      // A quiet attach window still carries a heartbeat every 10 s, so NAT mappings and idle timers stay alive.
      const heartbeat = setInterval(() => {
        safeWrite({ kind: 'heartbeat', ts: new Date().toISOString() });
      }, heartbeatIntervalMs());

      const started = Date.now();
      // The run opens with the legs before this executor and its own wait to dispatch. The run index keeps them now; the stream carries them once the dispatch returns, so the job line still comes before any event.
      const opening = openingSteps(timing, 'executor_admit', started);
      for (const step of opening) run?.stepDone(step);
      // Only the dispatch sits in the try: the success audit and the result write come after it, so a throw while writing the result (a closed stream) can never reach the failure audit and ship a second event for the same command.
      let dispatched: Awaited<ReturnType<typeof dispatchCommand>>;
      try {
        dispatched = await dispatchCommand({
          prepared,
          executor: deps.executor,
          ...(requestConfig ? { config: requestConfig } : {}),
          ...(principal.tokenId ? { principalTokenId: principal.tokenId } : {}),
          caller: {
            userId: principal.userId,
            orgId: principal.orgId,
            userEmail: principal.userEmail,
          },
          // The executor seam gives every call of a served dispatch the attach window (executor-factory attachDecorator), so a job that outlives it returns its ticket and the client follows with polls.
          ...(request.requestId ? { requestId: request.requestId } : {}),
          ...(request.background ? { background: true } : {}),
          // Announce the job the instant it starts, before any event, so a dropped request can be followed by polling it.
          onJobStarted: (jobId, machine, overlaps) => {
            run?.job(jobId, machine);
            safeWrite({
              kind: 'job',
              jobId,
              machine,
              sinceLine: 0,
              ...(overlaps && overlaps.length > 0 ? { overlaps } : {}),
            });
          },
          onEvent: (event, line) => {
            if (event.type === 'step_start' && event.name) run?.step(event.name);
            if (event.type === 'step_done') run?.stepDone(event);
            safeWrite({ kind: 'event', event, ...(line == null ? {} : { line }) });
          },
        });
        for (const step of opening) safeWrite({ kind: 'event', event: step });
      } catch (error) {
        clearInterval(heartbeat);
        const message =
          error instanceof Error ? error.message : 'The executor failed to run this command.';
        // The run ends here whether or not the client is still reading.
        const failedEnd = run?.end({ state: 'failed', exitCode: 1, stderr: message });
        // A dispatch that threw still ran, or tried to run, on the caller's behalf: its outcome is recorded on this path too. The function it may have reached is unknown here, so it records by path.
        const failedNotice = await auditOutcome(deps, entry, request.pathKey, {
          principal,
          commandPath: request.pathKey,
          ...(request.requestId ? { requestId: request.requestId } : {}),
          machineName: requestedMachine,
          params: request.params,
          success: false,
          exitCode: 1,
          durationMs: Date.now() - started,
          destructive: entry.destructive ?? false,
        });
        await write({
          kind: 'result',
          result: {
            success: false,
            exitCode: 1,
            error: message,
            durationMs: Date.now() - started,
          },
          ...(failedNotice ? { stderr: failedNotice } : {}),
        });
        await failedEnd;
        return;
      }
      clearInterval(heartbeat);
      const { functionName, functionParams, machineName, stdout, stderr } = dispatched;
      let { result } = dispatched;

      // The audited function is the one the command actually called, observed as it went past, not one reconstructed from a table. A command that reached no machine has none, and is audited by its path alone.
      // A job handed back running is `started`, and the polls add the terminal event; a mutating command already recorded its `started` before dispatch, so it is not recorded twice.
      const handedBack = result.state === 'running';
      const outcomeNotice =
        handedBack && recordsIntent
          ? undefined
          : await auditOutcome(deps, entry, request.pathKey, {
              principal,
              commandPath: request.pathKey,
              ...(request.requestId ? { requestId: request.requestId } : {}),
              ...(functionName ? { functionName } : {}),
              ...(functionParams ? { functionParams } : {}),
              // Prefer the machine the command actually reached (the only source for a derived-machine verb, whose machine is resolved from placement inside the action body); fall back to the request for verbs that still name the machine explicitly (backup, job).
              machineName: machineName ?? requestedMachine,
              params: request.params,
              success: result.success,
              exitCode: result.exitCode,
              durationMs: result.durationMs,
              destructive: entry.destructive ?? false,
              ...(result.jobId ? { jobId: result.jobId } : {}),
              ...(result.state
                ? { outcome: result.state === 'running' ? 'started' : result.state }
                : {}),
            });

      // An unanswered connect is reported through the account egress, the one path that works from a container whose route to the machine is dropped, and the answer decides the guidance. Only a result that names the address it never reached is reported, since the proxy probes that address before the report counts. Awaited, so the report finishes before the result line.
      const { connectTarget, ...served } = result;
      result = served;
      if (
        deps.mode === 'container' &&
        !result.success &&
        result.errorCode === EGRESS_UNREACHABLE_CODE &&
        connectTarget
      ) {
        const report = deps.reportEgressUnreachable ?? defaultEgressReporter();
        // A reporter that throws synchronously is caught too: the result line is always written.
        const answer = await Promise.resolve()
          .then(() => report(connectTarget))
          .catch(() => undefined);
        result = { ...result, errorGuidance: egressGuidance(answer, connectTarget) };
      }

      // Started before the result line is written, so a client that left (a write that throws) still produces the end event.
      const ended = run?.end({
        state: settledRunState(result, stdout, handedBack),
        exitCode: result.exitCode,
        ...(result.errorCode ? { errorCode: result.errorCode } : {}),
        stdout,
        stderr,
      });
      try {
        await write({
          kind: 'result',
          result,
          stdout,
          ...(dispatched.stdoutBytes
            ? { stdoutBase64: Buffer.from(dispatched.stdoutBytes).toString('base64') }
            : {}),
          stderr: withNotices(stderr, [auditWarning, outcomeNotice]),
        });
      } finally {
        // The response closes at the result line; the end report may take minutes against a slow account server, so it
        // finishes in the background, still counted by the busy counter so the container is not stopped mid-delivery.
        if (ended !== undefined) void busy.track(() => ended);
      }
    }
  });

  const routeHelpers: JobRouteHelpers = {
    authenticate: (header) => authenticate(header, deps),
    statusFor,
    requestScopedConfig: (config) => requestScopedConfig(deps, config),
    withRequestConfig,
    configSession: (header) => {
      const trimmed = header?.trim();
      return trimmed === '' ? undefined : trimmed;
    },
    followJob: (principal, configSessionId, jobId, machine) =>
      followHandedBackJob(deps, principal, configSessionId, jobId, machine),
  };
  registerJobRoutes(app, deps, routeHelpers);

  // The AI mode, approval, chat and test routes (AP7 of PLAN-console-ai-providers).
  registerAiRoutes(app, deps, routeHelpers, {
    modes: new AiConversationStore(),
    approvals: new AiApprovalLedger(),
    chat: {
      busy,
      ...(deps.aiConfigs ? { aiConfigs: deps.aiConfigs } : {}),
      ...(deps.aiRecorder ? { recording: chatRecording(deps, deps.aiRecorder) } : {}),
    },
  });

  // The MCP call route under an agent grant: the split secret in the body is its credential, in both placements.
  registerMcpCallRoute(app, deps, { busy });

  return app;
}

/**
 * Whether the executor may run this command given what it can audit.
 *
 * An executor that cannot record what it runs must not change anything. This is
 * checked before the stream opens, before a mutating command's `started` event
 * is even attempted. A read still runs, flagged loudly, since it changes nothing
 * a missing record would hide. With no audit sink configured at all there is
 * nothing to check.
 */
async function checkAuditCapability(
  deps: ServeDeps,
  entry: ContractCommand,
  pathKey: string
): Promise<{ refusal?: string; warning?: string }> {
  if (!deps.audit) return {};
  const capability = await deps.auth.canWriteAudit();
  if (capability.ok) return {};
  const fix = `Give the executor's token the audit:write scope alongside proxy:exec.`;
  if (!isReadOnlyCommand(entry)) {
    return {
      refusal: `The executor refuses "rdc ${pathKey}": it cannot record it in the audit trail, because ${capability.reason}. ${fix}`,
    };
  }
  return {
    warning: `WARNING: "rdc ${pathKey}" ran WITHOUT an audit record, because ${capability.reason}. ${fix}`,
  };
}

/**
 * Ship a command's post-dispatch audit event (its outcome). The command already
 * ran, so a record the sink could not deliver after its retry does not change
 * the result; the notice returned for the result's stderr says the record is
 * missing: `audit_failed:` for a mutating command, a WARNING for a read
 * (PLAN-rmcp-writeback.md Design 8). Undefined when it was delivered.
 */
async function auditOutcome(
  deps: ServeDeps,
  entry: ContractCommand,
  pathKey: string,
  event: ExecutorAuditEvent
): Promise<string | undefined> {
  if (!deps.audit) return undefined;
  try {
    await deps.audit(event);
    return undefined;
  } catch (error) {
    if (!(error instanceof AuditUnavailableError)) throw error;
    return isReadOnlyCommand(entry)
      ? `WARNING: "rdc ${pathKey}" ran WITHOUT an audit record: ${error.message}.`
      : `audit_failed: "rdc ${pathKey}" ran, but its audit record could not be delivered: ${error.message}.`;
  }
}

/**
 * The config a command must run against in place of the disk, if any.
 *
 * The container tier's config exists only as the plaintext it decrypted for
 * the session, so the dispatched command must be handed it. A daemon's loader
 * reads its enrolled config file, which the dispatched command reads too, and
 * whose writes must land on disk, so it gets none.
 */
function requestScopedConfig(deps: ServeDeps, config: RdcConfig): RdcConfig | undefined {
  return deps.mode === 'container' ? config : undefined;
}

/**
 * How the chat route records a turn: sealed under the session's granted key, at the CEK generation
 * the config store wrapped the session's config under. A config the store named no generation for
 * (the daemon's enrolled file) cannot be sealed for the store, and the turn goes unrecorded.
 */
export function chatRecording(deps: ServeDeps, recorder: NonNullable<ServeDeps['aiRecorder']>) {
  const recording: AiChatRecording = {
    transcripts: new AiTranscripts(recorder),
    keyOf: (principal, config, configSessionId) => {
      const cekGeneration = cekGenerationOf(config);
      if (cekGeneration === undefined) {
        return 'the config store named no CEK generation for this config, so its messages cannot be sealed';
      }
      return {
        cekGeneration,
        // Read at sealing time, so the recorder never holds key material.
        cek: () => {
          try {
            return deps.sessions.cekBytes(deps.sessions.sessionForExec(principal, configSessionId));
          } catch {
            return Promise.resolve(undefined);
          }
        },
      };
    },
    onUnrecorded: (reason, conversationId) => {
      outputService.warn(`AI conversation ${conversationId} is not recorded: ${reason}`);
    },
  };
  return recording;
}

/**
 * Run `fn` under a request-scoped config when there is one. The scope carries
 * the writeback bound to the loader's config (createRequestConfigScope), so a
 * job route's settle steps (a failed create's rollback, an identity refresh)
 * push their config writes exactly as a dispatched command does.
 */
function withRequestConfig<T>(config: RdcConfig | undefined, fn: () => Promise<T>): Promise<T> {
  if (!config) return fn();
  return runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(config),
    },
    fn
  );
}

/** Append the executor's own notices to what the command wrote to stderr. */
function withNotices(stderr: string, notices: (string | undefined)[]): string {
  return [stderr, ...notices].filter((line): line is string => !!line).join('\n');
}

/** One read of a handed-back job for the run index (run-index.ts JobFollow). */
export async function followHandedBackJob(
  deps: ServeDeps,
  principal: Awaited<ReturnType<AuthVerifier['verify']>>,
  configSessionId: string | undefined,
  jobId: string,
  machine: string | undefined
): Promise<JobFollow> {
  if (!machine) return 'unfollowable';
  let config: RdcConfig;
  try {
    if (configSessionId) deps.sessions.sessionForExec(principal, configSessionId);
    config = await deps.loadConfig(principal, configSessionId);
  } catch {
    return 'unfollowable';
  }
  const { state, exitCode } = await withRequestConfig(requestScopedConfig(deps, config), () =>
    pollJobStatus(machine, jobId)
  );
  if (state === 'succeeded' || state === 'failed' || state === 'cancelled') {
    return { state, ...(exitCode === undefined ? {} : { exitCode }) };
  }
  return { state: 'running' };
}

function optionalRepo(repo: string | undefined): { repo?: string } {
  return repo ? { repo } : {};
}

/**
 * The machine or repo a request targets, for the policy check.
 *
 * Read from BOTH bags: the FLAG binding (`machineOption` / `repoOption`, in
 * params) and the POSITIONAL binding (`machinePositional` / `repoPositional`, in
 * positionals). A positional-addressed command (`repo up shop`) puts its target
 * in the positionals bag, so reading only the flag would resolve `undefined` and
 * a machine- or repo-scoped policy rule would SILENTLY stop matching, a
 * fail-open. Which binding names the target is a property of the COMMAND, not
 * something the client asserts, so a caller cannot dodge a scoped rule by
 * renaming a field.
 */
function targetFrom(
  option: string | null,
  positional: string | null,
  params: Record<string, unknown>,
  positionals: Record<string, unknown>
): string | undefined {
  const fromFlag = option ? params[option] : undefined;
  if (typeof fromFlag === 'string') return fromFlag;
  const fromPositional = positional ? positionals[positional] : undefined;
  return typeof fromPositional === 'string' ? fromPositional : undefined;
}

/** The raw bearer token of an Authorization header, or '' when there is none. */
function bearerOf(header: string | undefined): string {
  return header?.replace(/^Bearer\s+/i, '').trim() ?? '';
}

function authenticate(header: string | undefined, deps: ServeDeps) {
  const token = bearerOf(header);
  if (!token) {
    throw new AuthError(
      'This request carried no token. Authenticate with the account server.',
      401
    );
  }
  return deps.auth.verify(token);
}
