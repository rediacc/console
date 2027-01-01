/**
 * Whether a provider of Rediacc AI refuses our account, or is down, and what ops-health was told about it.
 *
 * The proxy says after each call how its provider answered (`CreditLedgerGate.reportProvider`); one object of the
 * CREDIT_LEDGER namespace per provider keeps the state, so the news goes out once and not with every call. The
 * account Worker posts it, since it already holds the ingest address and a token that speaks for this Worker's own
 * sources alone: the proxy gets no new access. An Enterprise company's Worker sees the calls of that company only
 * and reports under its masked key.
 *
 * Two pieces of news, each a source of its own: `ai-account` (the provider or the gateway refuses us, told at the
 * first refusal) and `ai-outage` (many calls in a row fail with a 5xx or without an answer). Nothing says that a
 * refusal is over but a call that is served, so without calls it stays red.
 *
 * The object is one of the `CreditLedger` class rather than of a class of its own, which would need a Durable
 * Object migration and so make the release one that cannot be rolled back.
 */

import type {
  AccountReason,
  AiProvider,
  ProviderReport,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import {
  type HeartbeatEnv,
  heartbeatConfigured,
  postProviderNews,
} from '../../../private/account/src/services/cron-heartbeat.js';

/** The name of the object that keeps a provider's state. An organization's object is named by its id, a UUID. */
export const providerObjectName = (provider: AiProvider): string => `provider:${provider}`;

/** An outage: this many failures in a row, over at least this long, so that the retries of one call are none. */
const OUTAGE_CALLS = 5;
const OUTAGE_SPAN_MS = 60_000;
/** Answers in a row that end an outage. */
const OUTAGE_OVER_CALLS = 2;
/** A lasting refusal is told again after this long, so that ops-health does not take the report for an old one. */
const REPEAT_MS = 24 * 3_600_000;
const RETRY_MS = 60_000;
const MAX_RETRY_MS = 3_600_000;

const TOPICS = ['account', 'outage'] as const;
type Topic = (typeof TOPICS)[number];

interface Told {
  /** What ops-health took last; '' for good. */
  cause: string;
  atMs: number;
}

interface State {
  account: { reason: AccountReason; status: number } | null;
  refusedSentAtMs: number;
  outage: boolean;
  failures: number;
  firstFailureMs: number;
  failedSentAtMs: number;
  failedStatus: number;
  answers: number;
  answeredSentAtMs: number;
  told: Record<Topic, Told>;
  /** Rounds in a row in which ops-health did not take all there was to tell. */
  misses: number;
}

const FRESH: State = {
  account: null,
  refusedSentAtMs: 0,
  outage: false,
  failures: 0,
  firstFailureMs: 0,
  failedSentAtMs: 0,
  failedStatus: 0,
  answers: 0,
  answeredSentAtMs: 0,
  told: { account: { cause: '', atMs: 0 }, outage: { cause: '', atMs: 0 } },
  misses: 0,
};

const NAMES: Record<AiProvider, string> = {
  anthropic: 'Anthropic',
  cloudflare: 'Cloudflare Workers AI',
};

const REASONS: Record<AccountReason, string> = {
  credit: 'no credit is left, or the payment failed; top up the account at the provider',
  'spend-limit':
    'a spend limit at the provider is reached; raise it there or wait until it starts anew',
  key: 'our key is not accepted: wrong, revoked or expired',
  permission: 'our key may not do this; check its workspace and rights at the provider',
  blocked: 'our organization is disabled at the provider; write to its support',
  gateway:
    "Cloudflare's AI gateway refuses the call before the provider is asked; check the gateway, its token and its billing",
  budget:
    'a budget we set on the AI gateway is spent; raise the policy or wait until it starts anew',
};

function afterFailure(state: State, status: number, sentAtMs: number, nowMs: number): State {
  // It left before a call that was answered since: slow, not a new failure.
  if (sentAtMs < state.answeredSentAtMs) return state;
  const failures = state.failures + 1;
  const firstFailureMs = state.failures === 0 ? nowMs : state.firstFailureMs;
  const lasting = failures >= OUTAGE_CALLS && nowMs - firstFailureMs >= OUTAGE_SPAN_MS;
  return {
    ...state,
    failures,
    firstFailureMs,
    failedSentAtMs: Math.max(sentAtMs, state.failedSentAtMs),
    failedStatus: status,
    answers: 0,
    outage: state.outage || lasting,
  };
}

/** Any answer, a refusal too, shows that the provider is up, unless the call left before the last failure. */
function afterAnswer(state: State, sentAtMs: number): State {
  if (sentAtMs < state.failedSentAtMs) return state;
  const answers = state.answers + 1;
  return {
    ...state,
    failures: 0,
    answers,
    answeredSentAtMs: Math.max(sentAtMs, state.answeredSentAtMs),
    outage: state.outage && answers < OUTAGE_OVER_CALLS,
  };
}

/** The state after one report. */
function next(state: State, { outcome, sentAtMs }: ProviderReport, nowMs: number): State {
  if (outcome.kind === 'failed') return afterFailure(state, outcome.status, sentAtMs, nowMs);
  const answered = afterAnswer(state, sentAtMs);
  if (outcome.kind === 'refused') {
    return {
      ...answered,
      account: { reason: outcome.reason, status: outcome.status },
      refusedSentAtMs: Math.max(sentAtMs, state.refusedSentAtMs),
    };
  }
  const served = outcome.kind === 'ok' && sentAtMs >= state.refusedSentAtMs;
  return served ? { ...answered, account: null } : answered;
}

const answerOf = (status: number) => (status === 0 ? 'no answer' : `HTTP ${status}`);

/** What is wrong with `topic` now: a cause to compare with the one told, and the words; both '' when nothing is. */
function wrong(state: State, topic: Topic, provider: AiProvider): { cause: string; words: string } {
  if (topic === 'account') {
    if (!state.account) return { cause: '', words: '' };
    const { reason, status } = state.account;
    const words = `${NAMES[provider]} refuses our calls: ${REASONS[reason]} (HTTP ${status})`;
    return { cause: reason, words };
  }
  if (!state.outage) return { cause: '', words: '' };
  const last = answerOf(state.failedStatus);
  return {
    cause: 'outage',
    words: `${NAMES[provider]} is down or cannot be reached: ${state.failures} calls in a row failed, the last with ${last}; this is not about our account`,
  };
}

/** The slice of a Durable Object the state needs: a value per key, and the alarm. */
export interface ProviderStore {
  read(): string | undefined;
  write(value: string): void;
  setAlarm(atMs: number): Promise<void>;
}

/** One provider's state and its news. */
export class ProviderHealth {
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly provider: AiProvider,
    private readonly store: ProviderStore,
    private readonly env: HeartbeatEnv
  ) {}

  private load(): State {
    const held = this.store.read();
    return held ? { ...FRESH, ...(JSON.parse(held) as State) } : FRESH;
  }

  private save(state: State): void {
    this.store.write(JSON.stringify(state));
  }

  async take(report: ProviderReport): Promise<void> {
    this.save(next(this.load(), report, Date.now()));
    // While ops-health does not answer, the alarm asks it again, not every call.
    await this.inTurn(async () => {
      if (this.load().misses === 0) await this.post();
    });
  }

  /** Posts what ops-health does not know yet; what it does not take is posted again by the alarm. */
  tell(): Promise<void> {
    return this.inTurn(() => this.post());
  }

  /** One after the other, so that nothing is posted twice and a change during a post is told after it. */
  private inTurn(work: () => Promise<void>): Promise<void> {
    const run = this.chain.then(work);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async post(): Promise<void> {
    if (!heartbeatConfigured(this.env)) return;
    let missed = false;
    for (const topic of TOPICS) if (!(await this.tellTopic(topic))) missed = true;
    const state = this.load();
    const misses = missed ? state.misses + 1 : 0;
    if (misses !== state.misses) this.save({ ...state, misses });
    if (!missed) return;
    console.error(`[provider-health] ops-health did not take the news about ${this.provider}`);
    await this.store.setAlarm(Date.now() + Math.min(RETRY_MS * 2 ** state.misses, MAX_RETRY_MS));
  }

  /** False when there was news of the topic and ops-health did not take it. */
  private async tellTopic(topic: Topic): Promise<boolean> {
    const state = this.load();
    const now = Date.now();
    const { cause, words } = wrong(state, topic, this.provider);
    const told = state.told[topic];
    if (cause === told.cause && !(cause !== '' && now - told.atMs >= REPEAT_MS)) return true;
    const detail = words || `${NAMES[this.provider]} serves our calls again`;
    const taken = await postProviderNews(
      this.env,
      `ai-${topic}-${this.provider}`,
      cause === '' ? 'green' : 'red',
      detail
    );
    if (!taken) return false;
    // Reports taken in the meantime have moved the state on.
    const current = this.load();
    this.save({ ...current, told: { ...current.told, [topic]: { cause, atMs: now } } });
    return true;
  }
}
