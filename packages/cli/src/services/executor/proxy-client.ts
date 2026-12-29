/**
 * The `--proxy` client: run a COMMAND at an `rdc serve` executor.
 *
 * This replaced a client that intercepted at the executor seam, which sits inside
 * each command's action body. That was too deep, and the reason is worth keeping:
 * a command does config work on its way to the seam. `repo up` reads the
 * repository out of local config and writes back a network id before it ever
 * reaches an executor. A proxy client holds no config at all, by design, so it
 * died with "Repository not found in context" before the wire was touched. The
 * seam was invisible to the config the command needed.
 *
 * So interception moved up, to the whole command. The client parses argv, refuses
 * what cannot be proxied, prompts, and renders. Everything else, config included,
 * happens at the executor. That is what the design always claimed the client was,
 * and now it is true: this file holds no config, no SSH key, and no vault.
 *
 * The response is rendered as if the command had run locally, because it is the
 * same event stream: renet's events, forwarded verbatim, through the same
 * timeline helpers a local run uses. An operator should not be able to tell from
 * the output that the work happened somewhere else.
 */

import { randomUUID } from 'node:crypto';
import { getCommand } from '@rediacc/shared/cli-contract';
import {
  CLI_VERSION_HEADER,
  CONTRACT_VERSION_HEADER,
  type CommandRequest,
  type JobPollResponse,
  JobPollResponseSchema,
  PROXY_ROUTES,
  type ServerInfo,
} from '@rediacc/shared/cli-contract/wire';
import { ExecutorIdentityError } from '@rediacc/shared/config-crypto';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { VERSION } from '../../version.js';
import type { TicketStore } from '../jobs/ticket-store.js';
import { assertPurgeMayLeave } from '../repo/purge-for-person.js';
import { annotatePolled } from './job-span.js';
import { grantExecutorSession, runDescriptorHeaders, sessionLost } from './proxy-client-grant.js';
import type { ProxyClientOptions, ReattachTarget } from './proxy-client-options.js';
import {
  commandBody,
  deliverPage,
  describeProxyFailure,
  ExecutorSessionUnknownError,
  fetchWithTimeout,
  isFinal,
  noteStartFailure,
  openProxyTicket,
  ProxyStreamTruncatedError,
  proxyRequestTimeoutMs,
  proxyWayOf,
  recordTicket,
  recordTicketFinished,
  sealedSessionRequired,
} from './proxy-client-support.js';
import {
  type ClientStreamState,
  emptyOutcome,
  endedSilently,
  isTerminalState,
  jittered,
  lostOutcome,
  MAX_START_RETRIES,
  nextPollDelayMs,
  POLL_FIRST_DELAY_MS,
  POLL_MAX_LINES,
  PROXY_LOST_BUDGET_MS,
  type ProxyCommandOutcome,
  pumpCommandStream,
  recoverBrokenStream,
  type StreamState,
  terminalOutcome,
} from './proxy-follow.js';
import type { SealedProxySession } from './proxy-sealed-session.js';
import type { ProxySessionCache } from './proxy-session-cache.js';
import type { ProxySliceHandle, ProxySlicer } from './proxy-slice.js';
import { type FollowedRun, ProxyRunSlicing, type SealedExtras } from './proxy-slice-run.js';
import { traceProxyRequest } from './proxy-trace.js';

import type { RenetEvent } from './types.js';

/** The waits before start retry 1, 2 and 3: the head of the poll ladder (2 s, then 3 s, then 4.5 s). */
const START_RETRY_DELAYS_MS = [2000, 3000, 4500] as const;

export type { ProxyClientOptions, ReattachTarget } from './proxy-client-options.js';
export { nextPollDelayMs, type ProxyCommandOutcome };

/**
 * Grants already made by this process, keyed by executor and token, so a
 * process grants once however many commands it sends. Holds the promise of the
 * granted sealed session (undefined for a daemon), so concurrent callers share
 * one grant, and one counter sequence, rather than racing two sessions.
 */
const grantedSessions = new Map<string, Promise<SealedProxySession | undefined>>();

/** Forget every grant this process made. For tests. */
export function resetProxySessions(): void {
  grantedSessions.clear();
}

export class ProxyClient {
  private readonly baseUrl: string;
  /** `sealed`: a run goes over a sealed session, or it does not go. Decided by the host, never by an answer. */
  private readonly way: ReturnType<typeof proxyWayOf>;
  private readonly getToken: () => Promise<string>;
  private readonly contractVersion: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly getCek: (() => Promise<CryptoKey>) | undefined;
  private readonly getOrgId: (() => Promise<string | undefined>) | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly lostBudgetMs: number;
  private readonly ticketStore: TicketStore | null | undefined;
  private readonly sessionCache: ProxySessionCache | null;
  private readonly slicer: ProxySlicer | undefined;
  /** The CEK, read once per client: slices and tail keys derive from it, here only. */
  private cek: Promise<CryptoKey> | undefined;

  constructor(options: ProxyClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.way = proxyWayOf(this.baseUrl);
    this.getToken = options.getToken;
    this.contractVersion = options.contractVersion;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? proxyRequestTimeoutMs();
    this.getCek = options.getCek;
    this.getOrgId = options.getOrgId;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;
    this.lostBudgetMs = options.lostBudgetMs ?? PROXY_LOST_BUDGET_MS;
    this.ticketStore = options.ticketStore;
    this.sessionCache = options.sessionCache ?? null;
    this.slicer = options.slicer;
  }

  /** The CEK, read once; a failed read is not remembered. */
  private readCek(): Promise<CryptoKey> {
    if (!this.getCek) return Promise.reject(new Error('This client holds no config key.'));
    if (!this.cek) {
      const pending = this.getCek();
      this.cek = pending;
      pending.catch(() => {
        if (this.cek === pending) this.cek = undefined;
      });
    }
    return this.cek;
  }

  /** The slice side of one sealed run (proxy-slice-run.ts). */
  private runSlicing(request: FollowedRun): ProxyRunSlicing {
    return new ProxyRunSlicing(
      {
        slicer: this.slicer,
        cek: () => this.readCek(),
        orgId: () => this.getOrgId?.() ?? Promise.resolve(undefined),
        baseUrl: this.baseUrl,
        headers: () => this.headers(),
      },
      request
    );
  }

  /**
   * Make sure a CONTAINER executor holds a sealed session for this caller, once
   * per process.
   *
   * A host of the product is granted one without a question (`executorWayOf`). Any other: ask the executor what it is; if it is a container, open a session (it mints
   * an X25519 keypair and returns the public half, signed by its identity) and
   * post a v3 grant to that key. The grant seals no key (Design E4): the CEK
   * never leaves this process, and each request carries the slice and scoped
   * keys it needs beside it (proxy-slice-run.ts). A daemon, which derives its
   * own key, is sent neither.
   *
   * The session is SEALED (proxy-sealed-session.ts):
   * every command and poll on it travels sealed end to end. Its channel keys and
   * counter live only in this process, so a sealed session is never reused from
   * the cross-process session cache, which keeps only that an executor is a
   * daemon. Resolves to the session id the commands name (undefined for a
   * daemon, or a client with no key to give).
   */
  async ensureSession(): Promise<string | undefined> {
    return (await this.sealedSession())?.sessionId;
  }

  /** The process's sealed session for this caller, granted once; undefined for a daemon or a client with no key. */
  private async sealedSession(): Promise<SealedProxySession | undefined> {
    if (!this.getCek) {
      if (this.way === 'sealed') throw sealedSessionRequired(this.baseUrl);
      // A client with no key to give (a test harness, a caller that manages its own sessions) leaves the grant to whoever holds one.
      return undefined;
    }
    const token = await this.getToken();
    const key = `${this.baseUrl}\u0000${token}`;
    let grant = grantedSessions.get(key);
    if (!grant) {
      grant = this.cachedOrGrantedSession(token);
      grantedSessions.set(key, grant);
      // A failed grant must not be remembered as done: the next command retries it.
      grant.catch(() => grantedSessions.delete(key));
    }
    return grant;
  }

  /**
   * Drop the session this process and the cache hold for this caller, and grant
   * a new one. Called once when the executor answers EXECUTOR_SESSION_UNKNOWN.
   */
  private async regrantSession(): Promise<SealedProxySession | undefined> {
    const token = await this.getToken();
    grantedSessions.delete(`${this.baseUrl}\u0000${token}`);
    await this.sessionCache?.delete(this.baseUrl, token);
    return this.sealedSession();
  }

  /**
   * Where the way is `sealed`, a grant or a refusal, whatever was kept or is answered. Else a cached daemon skips the grant; a
   * container is granted afresh, since a sealed session never leaves its process.
   */
  private async cachedOrGrantedSession(token: string): Promise<SealedProxySession | undefined> {
    if (this.way === 'sealed') return this.grantSession();
    const cached = await this.sessionCache?.get(this.baseUrl, token);
    if (cached?.mode === 'daemon') return undefined;
    if ((await this.serverInfo()).mode === 'container') return this.grantSession();
    await this.sessionCache?.set(this.baseUrl, token, { mode: 'daemon' });
    return undefined;
  }

  /** Grant a v3 session and answer it. */
  private grantSession(): Promise<SealedProxySession> {
    return grantExecutorSession({
      baseUrl: this.baseUrl,
      getOrgId: this.getOrgId,
      post: (path, body) => this.post(path, body),
      fetchTimed: (url, init) => this.fetchTimed(url, init),
    });
  }

  /**
   * Run one command at the executor, forwarding its events as they arrive.
   *
   * The request is the operator's intent and nothing else: a command path and
   * its options. No function name (the executor derives it), no machine address,
   * no key, no config.
   */
  async run(
    pathKey: string,
    params: Record<string, unknown>,
    positionals: Record<string, unknown>,
    onEvent: (event: RenetEvent) => void,
    reattach?: ReattachTarget,
    options: { background?: boolean; confirmed?: boolean } = {}
  ): Promise<ProxyCommandOutcome> {
    assertPurgeMayLeave(pathKey, params, positionals);
    let session = await this.sealedSession();

    // One id for the invocation: a POST that dropped before the job line is retried with it, so the executor attaches to the job the first one started instead of starting a second.
    const requestId = randomUUID();
    const request = {
      contractVersion: this.contractVersion,
      pathKey,
      params,
      positionals,
      requestId,
      ...(options.background ? { background: true } : {}),
      ...(isAgentEnvironment() ? { agent: true } : {}),
      ...(options.confirmed ? { confirmed: true } : {}),
    } satisfies CommandRequest;
    traceProxyRequest('sent', request);
    // A sealed session holds no key: the run's slice and tail key ride beside each of its requests.
    const slicing = session ? this.runSlicing(request) : undefined;

    const state: ClientStreamState = {
      eventsSeen: 0,
      highestLine: 0,
      unorderedSeen: 0,
      unorderedSkip: 0,
      reached: false,
    };
    try {
      await this.startCommand(request, onEvent, state, reattach?.machine, session, slicing);
    } catch (error) {
      if (!(error instanceof ExecutorSessionUnknownError)) throw error;
      // The executor no longer holds the session (a redeploy, an idle eviction) or its channel fell out of step: grant a new one once and retry with the same request id, so a job the first attempt started is attached to, not started twice.
      session = await this.regrantSession();
      await this.startCommand(request, onEvent, state, reattach?.machine, session, slicing);
    }
    // The change the run made after its last machine call rides on the result line.
    if (state.resultIntents !== undefined) await slicing?.save(state.resultIntents);
    const outcome = await this.finishOrPoll(
      pathKey,
      requestId,
      onEvent,
      state,
      reattach,
      options.background === true,
      slicing
    );
    return slicing ? slicing.settle(outcome) : outcome;
  }

  /**
   * POST the command and read its stream into `state`. A POST that dropped, or a stream that
   * broke before the job line, is retried with the same request id (the executor attaches to
   * the job the first one started); after the job line the polls recover the job.
   */
  private async startCommand(
    request: CommandRequest,
    onEvent: (event: RenetEvent) => void,
    state: ClientStreamState,
    fallbackMachine: string | undefined,
    session: SealedProxySession | undefined,
    slicing: ProxyRunSlicing | undefined
  ): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      const step = await this.tryStart(
        request,
        onEvent,
        state,
        fallbackMachine,
        attempt < MAX_START_RETRIES,
        session,
        slicing
      );
      if (step === 'done') return;
      // The retry waits on the poll ladder (Design 5): 2 s, then 3 s, then 4.5 s.
      await this.sleep(
        jittered(START_RETRY_DELAYS_MS[Math.min(attempt, MAX_START_RETRIES - 1)], this.random)
      );
    }
  }

  private async tryStart(
    request: CommandRequest,
    onEvent: (event: RenetEvent) => void,
    state: ClientStreamState,
    fallbackMachine: string | undefined,
    retriable: boolean,
    session: SealedProxySession | undefined,
    slicing: ProxyRunSlicing | undefined
  ): Promise<'done' | 'retry'> {
    let response: Response;
    // The slice is cut before the POST: a store it cannot be cut from fails the run here, unsent.
    const extras = slicing ? await slicing.commandExtras() : {};
    try {
      response = await this.postCommand(request, session, extras);
    } catch (error) {
      const failure = noteStartFailure(error, state);
      // An answer that sends the run on is an answer: only what dropped is sent again.
      if (retriable && !isFinal(failure)) return 'retry';
      throw failure;
    }
    state.reached = true;
    const body = await commandBody(response, this.contractVersion);
    // A retried attempt replays from the start: what an earlier attempt rendered without an ordinal is skipped.
    state.unorderedSkip = state.unorderedSeen;
    const onIntents =
      slicing && session
        ? (line: Parameters<ProxyRunSlicing['answer']>[0]) => slicing.answer(line, session)
        : undefined;
    try {
      await pumpCommandStream(body, onEvent, state, onIntents);
      // A clean close with neither a job line, a result nor any output (heartbeats only) dropped before the start was announced: a detachable command is retried like a broken stream. One that printed may have run a command the request id does not dedupe, so it is not re-sent.
      // The request id dedupes machine job starts only, so another command that ran silently is never sent twice.
      return endedSilently(state) && retriable && getCommand(request.pathKey)?.detachable
        ? 'retry'
        : 'done';
    } catch (error) {
      return recoverBrokenStream(error, state, fallbackMachine, retriable);
    }
  }

  /** Probe the executor. Used by `--proxy` startup checks and the loopback harness. */
  async serverInfo(): Promise<ServerInfo> {
    const response = await this.fetchTimed(`${this.baseUrl}${PROXY_ROUTES.serverInfo}`, {
      headers: await this.headers(),
    });
    if (!response.ok) {
      throw new Error(await describeProxyFailure(response));
    }
    return (await response.json()) as ServerInfo;
  }

  /**
   * Return the outcome, or follow the job by polls.
   *
   * A result line that says the job finished is done. A `running` result, or a
   * stream that ended with a job line but no result (the request dropped), means
   * the job outlived the attach window: the client writes the ticket (`via:
   * proxy`) and follows with short polls until a terminal state. A stream with
   * neither a result nor a job is a truncation, surfaced as before.
   */
  private async finishOrPoll(
    pathKey: string,
    requestId: string,
    onEvent: (event: RenetEvent) => void,
    state: StreamState,
    reattach: ReattachTarget | undefined,
    background: boolean,
    slicing: ProxyRunSlicing | undefined
  ): Promise<ProxyCommandOutcome> {
    const machine = state.machine ?? reattach?.machine;
    if (state.outcome && !state.running) {
      return state.outcome;
    }
    if (!(state.jobId && machine)) {
      if (state.outcome) return state.outcome;
      throw new ProxyStreamTruncatedError(state.eventsSeen);
    }

    const ticket = openProxyTicket(this.ticketStore);
    recordTicket(ticket, 'started', requestId, {
      jobId: state.jobId,
      machine,
      verb: pathKey,
      state: 'running',
      via: { kind: 'proxy', url: this.baseUrl },
      names: slicing?.names,
    });
    // `-b`: the ticket is the answer. The job keeps running at the executor, and `rdc job wait <id>` follows it through the proxy later.
    if (background) {
      return { ...(state.outcome ?? emptyOutcome()), jobId: state.jobId, running: true, machine };
    }
    return await this.followByPolls(
      machine,
      state.jobId,
      onEvent,
      state,
      requestId,
      ticket,
      slicing
    );
  }

  /**
   * Follow a job this client started earlier (a `-b` ticket with `via: proxy`) by
   * short polls until it is terminal, from `fromLine`. Returns undefined when
   * `signal` aborts first, or when the executor stays unreachable past the lost
   * budget; the job keeps running either way.
   *
   * On a sealed session each poll carries the slice of `run`, the command that started the job, as the polls of the run
   * itself do, and a change that the end of the job makes is saved; one that could not be saved is an error.
   */
  async followJob(
    machine: string,
    jobId: string,
    fromLine: number,
    onEvent: (event: RenetEvent, line?: number) => void,
    signal?: AbortSignal,
    run?: FollowedRun
  ): Promise<JobPollResponse['status'] | undefined> {
    const session = await this.sealedSession();
    const slicing = session && run ? this.runSlicing(run) : undefined;
    const pace = { delay: POLL_FIRST_DELAY_MS };
    const failing: { since?: number } = {};
    let nextLine = fromLine;
    while (!signal?.aborted) {
      const poll = await this.fetchPoll(machine, jobId, nextLine, slicing);
      if (!poll) {
        if (await this.retryLostPoll(pace, failing)) continue;
        return undefined;
      }
      failing.since = undefined;
      nextLine = poll.nextLine;
      const done = deliverPage(poll, onEvent);
      if (done) {
        slicing?.assertSaved();
        return poll.status;
      }
      await this.pausePoll(pace, poll);
    }
    return undefined;
  }

  /** Wait out one failed poll on the ladder. False once failures have lasted the lost budget. */
  private async retryLostPoll(
    pace: { delay: number },
    failing: { since?: number }
  ): Promise<boolean> {
    failing.since ??= Date.now();
    if (Date.now() - failing.since >= this.lostBudgetMs) return false;
    await this.sleep(jittered(pace.delay, this.random));
    pace.delay = nextPollDelayMs(pace.delay);
    return true;
  }

  /**
   * Follow a job by short polls (Design 4 and 5): each poll returns the lines past
   * `sinceLine` and the job's status. A page with `more` is followed at once;
   * an empty page waits 2 s, then 3, 4.5 ... up to 30 s (jitter +-20 %); a page
   * with lines resets the pacing. A transport failure or a 5xx is retried on the
   * same offset for up to the lost budget, then the follow is given up with the
   * ticket kept: FOLLOW_LOST. A 4xx (policy, unknown job) is final.
   */
  private async followByPolls(
    machine: string,
    jobId: string,
    onEvent: (event: RenetEvent) => void,
    state: StreamState,
    requestId: string,
    ticket: TicketStore | undefined,
    slicing: ProxyRunSlicing | undefined
  ): Promise<ProxyCommandOutcome> {
    const first = state.outcome;
    const pace = { delay: POLL_FIRST_DELAY_MS };
    let nextLine = 0;
    const failing: { since?: number } = {};
    let polls = 0;
    let fn = '';
    let lastState: string | undefined;
    for (;;) {
      const poll = await this.fetchPoll(machine, jobId, nextLine, slicing);
      polls += 1;
      if (!poll) {
        if (await this.retryLostPoll(pace, failing)) continue;
        annotatePolled(jobId, fn, lastState, polls);
        return lostOutcome(jobId, machine, first);
      }
      failing.since = undefined;
      fn = poll.status.function;
      lastState = poll.status.state;
      this.deliver(poll, onEvent, state, ticket, requestId);
      nextLine = poll.nextLine;
      if (isTerminalState(poll.status.state) && !poll.more) {
        recordTicketFinished(ticket, requestId, poll.status);
        annotatePolled(jobId, fn, poll.status.state, polls);
        return terminalOutcome(poll.status, jobId, first);
      }
      await this.pausePoll(pace, poll);
    }
  }

  /** Hand a page's events to the renderer and note the offset on the ticket. */
  private deliver(
    poll: JobPollResponse,
    onEvent: (event: RenetEvent) => void,
    state: StreamState,
    ticket: TicketStore | undefined,
    requestId: string
  ): void {
    for (const entry of poll.events) {
      state.eventsSeen += 1;
      onEvent(entry.event);
    }
    recordTicket(ticket, 'seen', requestId, { lastSeenLine: poll.nextLine });
  }

  /**
   * One poll: the page, or undefined for a failure worth retrying (transport, 5xx, a body that is not a poll). A 4xx is final.
   * A poll of a sliced run carries the run's slice cut again with a fresh expiry, and the change of the steps it settled is saved on that slice.
   */
  private async fetchPoll(
    machine: string,
    jobId: string,
    sinceLine: number,
    slicing?: ProxyRunSlicing
  ): Promise<JobPollResponse | undefined> {
    const sent = await this.sendPoll(machine, jobId, sinceLine, slicing);
    if (!sent) return undefined;
    const { response, pollSlice } = sent;
    if (await sessionLost(response)) {
      // The session is gone or out of step: the next poll goes out on a fresh grant, from the same line.
      // A grant that fails now (transport, a 5xx at the new offer) is one more poll to retry, not a thrown follow; an executor identity the client refuses is final, and the follow ends with that cause.
      await this.regrantSession().catch((error: unknown) => {
        if (error instanceof ExecutorIdentityError) throw error;
      });
      return undefined;
    }
    if (!response.ok) {
      if (response.status < 500) throw new Error(await describeProxyFailure(response));
      return undefined;
    }
    const parsed = JobPollResponseSchema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) return undefined;
    if (parsed.data.configIntents !== undefined) {
      await slicing?.save(parsed.data.configIntents, pollSlice);
    }
    return parsed.data;
  }

  /** Send one poll, sealed with a fresh slice on a sealed session; undefined when it could not be sent. */
  private async sendPoll(
    machine: string,
    jobId: string,
    sinceLine: number,
    slicing: ProxyRunSlicing | undefined
  ): Promise<{ response: Response; pollSlice?: ProxySliceHandle } | undefined> {
    const query = `machine=${encodeURIComponent(machine)}&sinceLine=${sinceLine}&maxLines=${POLL_MAX_LINES}`;
    const path = `${PROXY_ROUTES.jobPoll(jobId)}?${query}`;
    let session: SealedProxySession | undefined;
    try {
      session = await this.sealedSession();
    } catch {
      return undefined;
    }
    if (!session) {
      return this.fetchTimed(`${this.baseUrl}${path}`, { headers: await this.headers() }).then(
        (response) => ({ response }),
        () => undefined
      );
    }
    // A slice that cannot be cut fails the follow loudly rather than retrying a poll the executor refuses.
    const pollSlice = await slicing?.pollSlice();
    const request = {
      // The machine and the lines asked for travel only in the sealed path.
      url: `${this.baseUrl}${PROXY_ROUTES.jobPoll(jobId)}`,
      method: 'GET' as const,
      executorPath: path,
      headers: await this.headers(),
      ...(pollSlice ? { slice: pollSlice.slice } : {}),
    };
    return session.send(request).then(
      (response) => ({ response, ...(pollSlice ? { pollSlice } : {}) }),
      () => undefined
    );
  }

  /** Wait before the next poll: none after a page that says more, the first delay after a page with lines, and a growing one after an empty page. */
  private async pausePoll(pace: { delay: number }, poll: JobPollResponse): Promise<void> {
    if (poll.more) {
      pace.delay = POLL_FIRST_DELAY_MS;
      return;
    }
    if (poll.events.length > 0) pace.delay = POLL_FIRST_DELAY_MS;
    await this.sleep(jittered(pace.delay, this.random));
    if (poll.events.length === 0) pace.delay = nextPollDelayMs(pace.delay);
  }

  /**
   * fetch with a deadline on the RESPONSE HEADERS and a readable failure.
   *
   * The timer is cleared once fetch resolves, so it never reaches into the body stream. A rejection is
   * rethrown as a NETWORK_ERROR naming the executor host and undici's cause, which fetch itself drops
   * behind a bare "fetch failed".
   */
  private fetchTimed(url: string, init: RequestInit): Promise<Response> {
    return fetchWithTimeout(this.fetchImpl, this.timeoutMs, url, init);
  }

  /**
   * POST one command: sealed with its clear run descriptor on a sealed session (the executor
   * recomputes the descriptor from the request it opens and refuses one that differs), in clear
   * to a daemon.
   */
  private async postCommand(
    request: CommandRequest,
    session: SealedProxySession | undefined,
    extras: SealedExtras
  ): Promise<Response> {
    if (!session) return this.post(PROXY_ROUTES.command, request);
    const descriptor = await runDescriptorHeaders(request, extras.slice);
    return session.send({
      url: `${this.baseUrl}${PROXY_ROUTES.command}`,
      method: 'POST',
      executorPath: PROXY_ROUTES.command,
      headers: { ...(await this.headers()), ...descriptor },
      body: JSON.stringify(request),
      ...extras,
    });
  }

  private async post(path: string, body: unknown): Promise<Response> {
    return this.fetchTimed(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        ...(await this.headers()),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  }

  private async headers(): Promise<Record<string, string>> {
    return {
      authorization: `Bearer ${await this.getToken()}`,
      accept: 'application/x-ndjson',
      [CLI_VERSION_HEADER]: VERSION,
      [CONTRACT_VERSION_HEADER]: this.contractVersion,
    };
  }
}
