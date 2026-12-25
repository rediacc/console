import { DurableObject } from 'cloudflare:workers';
import accountApp from '../../../private/account/src/entry/cloudflare.js';
import {
  type InterviewEndReason,
  type InterviewKeeper,
  type InterviewTranscriptStore,
  type KeeperStart,
  speechTurnSchema,
  type Transcript,
  type TranscriptTurn,
  VOICE_ERROR_CODES,
  type VoiceConnection,
  type VoiceErrorCode,
  type VoiceEvent,
  type VoiceProvider,
  VoiceProviderError,
} from '../../../private/account/src/services/interview/types.js';
import { createVoiceProvider } from '../../../private/account/src/services/interview/voice-provider.js';
import {
  type InterviewEnvSource,
  interviewEnvOf,
} from '../../../private/account/src/services/partner-program-services.js';
import { fencedEnv } from './d1-fence.js';

/**
 * The session keeper of the agent interview (agent/plans/PLAN-partner-interview.md, IV3).
 *
 * One object per interview (`idFromName(interviewId)`) holds the server's own event connection of a talk, stores each finished turn, ends the talk at its limit and hands the transcript over. The sessions of a month are counted in D1 where the talk is claimed (session.service.ts), not here. `InterviewSessionCore` holds all decisions over a SQLite seam and an alarm; `InterviewSession` binds it to the Durable Object.
 *
 * Staying awake: an outgoing WebSocket cannot hibernate, and while it is open it keeps the object in memory for up to 15 minutes (Cloudflare docs, Durable Object lifecycle, read 2026-12-22). A talk ends after at most MAX_TALK_MS, so nothing else holds the object awake. A deploy or a crash may still evict it, and then no event would wake it. The storage alarm therefore also fires every HEARTBEAT_MS of a running talk: the first one after an eviction opens the connection again and marks the gap.
 *
 * Every decision is written to storage before the network call that follows from it. The alarm that repeats an unfinished hang-up or hand-over is set before the first try, so an eviction at any point leaves the work to the alarm.
 *
 * Log lines carry the interview id and a code, never the text, the session or an error's own message.
 */

/** The hard limit of D18, held here too, so that a wrong `endsAt` cannot make a talk longer. */
const MAX_TALK_MS = 10 * 60_000;
const HEARTBEAT_MS = 15_000;
/** The pause before a lost connection is opened again. */
const RECONNECT_DELAY_MS = 1_000;
/** A connection that keeps breaking ends the talk. */
const MAX_RECONNECTS = 5;
const CALL_TIMEOUT_MS = 10_000;
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 60_000;
/** Long after this the voice servers have ended the session themselves. */
const HANG_UP_GIVE_UP_MS = 24 * 60 * 60_000;

export interface InterviewSql {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

export interface InterviewSessionPorts {
  sql: InterviewSql;
  alarms: { setAlarm(atMs: number): Promise<void> };
  voice: VoiceProvider;
  store: InterviewTranscriptStore;
  now(): number;
  sleep(ms: number): Promise<void>;
  /** Lets work go on after the call that began it has returned. */
  background(work: Promise<unknown>): void;
  log(line: string): void;
}

interface TalkState {
  interviewId: string;
  session: KeeperStart['session'];
  /** Null once it was spoken: a second connection does not greet again. */
  opening: KeeperStart['opening'] | null;
  endsAtMs: number;
  /** The last moment at which the connection was known to work. */
  seenAtMs: number;
  /** Set while events are missing. */
  gap: { reason: 'connection_lost' | 'keeper_restarted'; fromMs: number } | null;
  reconnects: number;
  end: { reason: InterviewEndReason; atMs: number } | null;
  hungUp: boolean;
  handedOver: boolean;
  tries: number;
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS talk (id INTEGER PRIMARY KEY CHECK (id = 1), state_json TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS turns (seq INTEGER PRIMARY KEY, item_id TEXT UNIQUE, started_at TEXT NOT NULL, turn_json TEXT NOT NULL)',
  // Turns that began and have no final text yet.
  'CREATE TABLE IF NOT EXISTS open_items (item_id TEXT PRIMARY KEY, started_at TEXT NOT NULL)',
] as const;

const iso = (ms: number) => new Date(ms).toISOString();

function codeOf(error: unknown): VoiceErrorCode {
  return error instanceof VoiceProviderError ? error.code : 'internal';
}

/** Rejects after CALL_TIMEOUT_MS; a result that comes later goes to `late`. */
function withTimeout<T>(work: Promise<T>, late: (value: T) => void = () => {}): Promise<T> {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new VoiceProviderError('unreachable'));
    }, CALL_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        if (expired) late(value);
        else resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export class InterviewSessionCore implements InterviewKeeper {
  private connection: VoiceConnection | null = null;
  private connecting: Promise<void> | null = null;
  /** Events of an older connection are ignored. */
  private generation = 0;
  private settling: Promise<void> | null = null;
  /** Turns that came since the running copy was last complete. */
  private unsaved = 0;

  constructor(private readonly ports: InterviewSessionPorts) {
    for (const statement of SCHEMA) ports.sql.exec(statement);
  }

  async start(input: KeeperStart): Promise<void> {
    if (this.isOver()) throw new VoiceProviderError('session_gone');
    const known = this.load();
    if (known) {
      const same =
        known.interviewId === input.interviewId &&
        known.session.sessionId === input.session.sessionId &&
        known.session.region === input.session.region;
      if (!same) throw new VoiceProviderError('busy');
      if (!known.end && !this.connection) await this.resume(known);
      return;
    }
    const now = this.ports.now();
    const endsAtMs = Math.min(Date.parse(input.endsAt), now + MAX_TALK_MS);
    if (Number.isNaN(endsAtMs)) throw new VoiceProviderError('internal');
    this.save({
      interviewId: input.interviewId,
      session: { region: input.session.region, sessionId: input.session.sessionId },
      opening: input.opening,
      endsAtMs,
      seenAtMs: now,
      gap: null,
      reconnects: 0,
      end: null,
      hungUp: false,
      handedOver: false,
      tries: 0,
    });
    await this.ports.alarms.setAlarm(Math.min(endsAtMs, now + HEARTBEAT_MS));
    let failure: VoiceErrorCode | null = null;
    await this.connect(0, async (error) => {
      failure = codeOf(error);
      await this.finish('failed');
    });
    if (failure) throw new VoiceProviderError(failure);
  }

  async end(interviewId: string, reason: InterviewEndReason): Promise<void> {
    if (this.load()?.interviewId === interviewId) await this.finish(reason);
  }

  /** Never throws: the platform stops repeating an alarm that keeps failing. */
  async alarm(): Promise<void> {
    const state = this.load();
    if (!state) return;
    const now = this.ports.now();
    if (state.end || now >= state.endsAtMs) {
      await this.finish('time_limit');
      return;
    }
    if (this.connection) this.save({ ...state, seenAtMs: now });
    await this.ports.alarms.setAlarm(Math.min(state.endsAtMs, now + HEARTBEAT_MS));
    // Not awaited, so that a slow connection cannot hold back the next alarm.
    if (!this.connection) this.ports.background(this.resume(state));
  }

  // ─── Connection ─────────────────────────────────────────────────────

  /** A running talk without a connection in memory: the object was restarted. */
  private resume(state: TalkState): Promise<void> {
    if (this.connecting !== null) return this.connecting;
    if (!state.gap) {
      this.save({ ...state, gap: { reason: 'keeper_restarted', fromMs: state.seenAtMs } });
    }
    return this.connect(0, () => this.finish('dropped'));
  }

  private connect(delayMs: number, onFailure: (error: unknown) => Promise<void>): Promise<void> {
    this.connecting ??= (async () => {
      try {
        if (delayMs > 0) await this.ports.sleep(delayMs);
        await this.open();
      } catch (error) {
        this.log(`the event connection failed: ${codeOf(error)}`);
        await onFailure(error);
      }
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async open(): Promise<void> {
    const before = this.running();
    if (!before) return;
    const generation = ++this.generation;
    const connection = await withTimeout(
      this.ports.voice.openEvents(before.session, (event) => this.onEvent(generation, event)),
      (late) => late.close()
    );
    const state = this.running();
    if (!state || generation !== this.generation) {
      connection.close();
      if (!state) return;
      throw new VoiceProviderError('session_gone');
    }
    this.connection = connection;
    const now = this.ports.now();
    if (state.gap) this.addGap(state.gap.reason, state.gap.fromMs, iso(now));
    this.save({ ...state, gap: null, seenAtMs: now });
    if (!state.opening) return;
    await withTimeout(connection.send(state.opening));
    const sent = this.load();
    if (sent) this.save({ ...sent, opening: null });
  }

  private onEvent(generation: number, event: VoiceEvent): void {
    const state = this.running();
    if (!state || generation !== this.generation) return;
    switch (event.type) {
      case 'speech_started':
        this.openItem(event.itemId, event.at);
        break;
      case 'transcript':
        this.onTranscript(event);
        break;
      case 'interviewer_finished':
        this.finishLater('finished');
        break;
      case 'error':
        this.onError(event);
        break;
      case 'closed':
        if (event.reason === 'session_ended') this.finishLater('dropped');
        else this.onLost(state);
        break;
    }
    if (this.ports.now() >= state.endsAtMs) this.finishLater('time_limit');
  }

  private onError(event: Extract<VoiceEvent, { type: 'error' }>): void {
    const code = VOICE_ERROR_CODES.includes(event.code) ? event.code : 'internal';
    this.log(`the voice servers reported: ${code}`);
    if (event.fatal) this.finishLater('failed');
  }

  private onLost(state: TalkState): void {
    this.connection = null;
    this.generation++;
    const reconnects = state.reconnects + 1;
    const gap = state.gap ?? { reason: 'connection_lost' as const, fromMs: this.ports.now() };
    this.save({ ...state, reconnects, gap });
    if (reconnects > MAX_RECONNECTS) this.finishLater('dropped');
    else {
      this.ports.background(this.connect(RECONNECT_DELAY_MS, () => this.finish('dropped')));
    }
  }

  // ─── Transcript ─────────────────────────────────────────────────────

  private openItem(itemId: string, at: string): void {
    const started = Date.parse(at);
    this.ports.sql.exec(
      'INSERT OR IGNORE INTO open_items (item_id, started_at) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM turns WHERE item_id = ?)',
      itemId,
      iso(Number.isNaN(started) ? this.ports.now() : started),
      itemId
    );
  }

  private onTranscript(event: Extract<VoiceEvent, { type: 'transcript' }>): void {
    const { itemId, speaker, text, final, startedAt } = event;
    this.openItem(itemId, startedAt);
    // A turn whose final text is empty stays open and becomes a gap at the end.
    if (!final || text.trim() === '') return;
    const { sql } = this.ports;
    const item = sql.exec('SELECT started_at FROM open_items WHERE item_id = ?', itemId);
    const at = item.toArray()[0]?.started_at;
    // Already stored: a new connection may repeat it.
    if (typeof at !== 'string') return;
    const turn = { kind: 'speech' as const, speaker, text, startedAt: at };
    const language = speechTurnSchema.shape.language.safeParse(event.language);
    this.addTurn(itemId, { ...turn, language: language.success ? language.data : null });
    sql.exec('DELETE FROM open_items WHERE item_id = ?', itemId);
    const state = this.load();
    if (state) this.save({ ...state, seenAtMs: this.ports.now() });
    this.saveTranscript();
  }

  private addTurn(itemId: string | null, turn: TranscriptTurn): void {
    this.ports.sql.exec(
      'INSERT OR IGNORE INTO turns (item_id, started_at, turn_json) VALUES (?, ?, ?)',
      itemId,
      turn.startedAt,
      JSON.stringify(turn)
    );
  }

  private addGap(
    reason: 'connection_lost' | 'keeper_restarted' | 'not_transcribed',
    fromMs: number,
    endedAt: string | null
  ): void {
    this.addTurn(null, { kind: 'gap', reason, startedAt: iso(fromMs), endedAt });
  }

  private transcript(): Transcript {
    return this.ports.sql
      .exec('SELECT turn_json FROM turns ORDER BY started_at, seq')
      .toArray()
      .map((row) => JSON.parse(String(row.turn_json)) as TranscriptTurn);
  }

  /** The running copy in the store. It may fail: the object's own storage is what the end is written from. */
  private saveTranscript(): void {
    this.unsaved++;
    // The copy that is being written picks the new turn up when it is done.
    if (this.unsaved === 1) this.ports.background(this.saveRunning());
  }

  private async saveRunning(): Promise<void> {
    try {
      for (let saved = 0; saved !== this.unsaved; ) {
        const state = this.running();
        if (!state) break;
        saved = this.unsaved;
        await this.ports.store.saveTranscript(state.interviewId, this.transcript());
      }
    } catch {
      this.log('the running transcript was not saved');
    }
    this.unsaved = 0;
  }

  // ─── End ────────────────────────────────────────────────────────────

  private finishLater(reason: InterviewEndReason): void {
    // Written now, so that no later event of this talk is taken in.
    this.close(reason);
    this.ports.background(this.settle());
  }

  private async finish(reason: InterviewEndReason): Promise<void> {
    this.close(reason);
    await this.settle();
  }

  /** Writes the end; the first reason stays. */
  private close(reason: InterviewEndReason): void {
    const state = this.running();
    if (!state) return;
    const { sql } = this.ports;
    const now = this.ports.now();
    if (state.gap) this.addGap(state.gap.reason, state.gap.fromMs, null);
    for (const item of sql.exec('SELECT started_at FROM open_items').toArray()) {
      const from = String(item.started_at);
      const next = sql
        .exec(
          'SELECT MIN(started_at) AS at FROM turns WHERE item_id IS NOT NULL AND started_at > ?',
          from
        )
        .toArray()[0]?.at;
      this.addGap('not_transcribed', Date.parse(from), typeof next === 'string' ? next : null);
    }
    sql.exec('DELETE FROM open_items');
    this.save({ ...state, opening: null, gap: null, end: { reason, atMs: now } });
    this.generation++;
    this.connection?.close();
    this.connection = null;
  }

  /** Hangs up and hands over, whichever of the two is not done; the alarm repeats what failed. */
  private settle(): Promise<void> {
    this.settling ??= this.settleOnce().finally(() => {
      this.settling = null;
    });
    return this.settling;
  }

  private async settleOnce(): Promise<void> {
    const state = this.load();
    if (!state?.end) return;
    this.save({ ...state, tries: state.tries + 1 });
    const delay = Math.min(RETRY_BASE_MS * 2 ** Math.min(state.tries, 10), RETRY_MAX_MS);
    await this.ports.alarms.setAlarm(this.ports.now() + delay);
    await Promise.all([
      state.hungUp ? undefined : this.hangUp(state, state.end.atMs),
      state.handedOver ? undefined : this.handOver(state, state.end),
    ]);
    const after = this.load();
    if (after?.hungUp && after.handedOver) this.forget();
  }

  private async hangUp(state: TalkState, endedAtMs: number): Promise<void> {
    try {
      await withTimeout(this.ports.voice.hangUp(state.session));
    } catch (error) {
      const code = codeOf(error);
      if (code !== 'session_gone') {
        const giveUp = this.ports.now() - endedAtMs >= HANG_UP_GIVE_UP_MS;
        this.log(`the hang-up failed${giveUp ? ' for the last time' : ''}: ${code}`);
        if (!giveUp) return;
      }
    }
    this.update({ hungUp: true });
  }

  private async handOver(
    state: TalkState,
    end: { reason: InterviewEndReason; atMs: number }
  ): Promise<void> {
    try {
      await this.ports.store.finish(state.interviewId, {
        reason: end.reason,
        endedAt: iso(end.atMs),
        transcript: this.transcript(),
      });
    } catch {
      this.log('the transcript was not handed over yet');
      return;
    }
    this.update({ handedOver: true });
    // The interview's own row is now the only copy, so deleting that one deletes the text.
    this.ports.sql.exec('DELETE FROM turns');
  }

  /**
   * Nothing is left to do, so the numbers of the interview and of the session go too. An empty mark stays, so that a
   * late start is refused. The last alarm finds no talk.
   */
  private forget(): void {
    this.ports.sql.exec("INSERT OR REPLACE INTO talk (id, state_json) VALUES (1, 'null')");
  }

  private isOver(): boolean {
    const [row] = this.ports.sql.exec('SELECT state_json FROM talk WHERE id = 1').toArray();
    return row?.state_json === 'null';
  }

  // ─── State ──────────────────────────────────────────────────────────

  private load(): TalkState | null {
    const row = this.ports.sql.exec('SELECT state_json FROM talk WHERE id = 1').toArray()[0];
    return row ? (JSON.parse(String(row.state_json)) as TalkState | null) : null;
  }

  private running(): TalkState | null {
    const state = this.load();
    return state && !state.end ? state : null;
  }

  private save(state: TalkState): void {
    this.ports.sql.exec(
      'INSERT OR REPLACE INTO talk (id, state_json) VALUES (1, ?)',
      JSON.stringify(state)
    );
  }

  private update(change: Partial<TalkState>): void {
    const state = this.load();
    if (state) this.save({ ...state, ...change });
  }

  private log(what: string): void {
    this.ports.log(`[interview] ${this.load()?.interviewId ?? '-'}: ${what}`);
  }
}

/**
 * The interview's row in D1. Only a live interview without an end is written: a repeated hand-over changes nothing, and an interview that was deleted in the meantime does not come back.
 */
export class D1TranscriptStore implements InterviewTranscriptStore {
  constructor(
    private readonly db: D1Database,
    private readonly now: () => number = Date.now
  ) {}

  async saveTranscript(interviewId: string, transcript: Transcript): Promise<void> {
    await this.db
      .prepare(
        "UPDATE partner_interviews SET transcript_json = ?, updated_at = ? WHERE id = ? AND status = 'live' AND ended_at IS NULL"
      )
      .bind(JSON.stringify(transcript), iso(this.now()), interviewId)
      .run();
  }

  async finish(
    interviewId: string,
    end: { reason: InterviewEndReason; endedAt: string; transcript: Transcript }
  ): Promise<void> {
    await this.db
      .prepare(
        "UPDATE partner_interviews SET status = ?, ended_reason = ?, ended_at = ?, transcript_json = ?, session_ref = NULL, updated_at = ? WHERE id = ? AND status = 'live' AND ended_at IS NULL"
      )
      .bind(
        end.reason === 'failed' ? 'failed' : 'ended',
        end.reason,
        end.endedAt,
        JSON.stringify(end.transcript),
        iso(this.now()),
        interviewId
      )
      .run();
  }
}

export interface InterviewSessionEnv extends InterviewEnvSource {
  DB: D1Database;
}

/** The Durable Object, bound as INTERVIEW_SESSION (wrangler.*.toml). Its stub is an `InterviewKeeper`. */
export class InterviewSession extends DurableObject<InterviewSessionEnv> {
  private readonly core: InterviewSessionCore;

  constructor(ctx: DurableObjectState, env: InterviewSessionEnv) {
    super(ctx, env);
    const fenced = fencedEnv(env);
    const store = new D1TranscriptStore(fenced.DB);
    this.core = new InterviewSessionCore({
      sql: ctx.storage.sql as unknown as InterviewSql,
      alarms: ctx.storage,
      // Without the voice settings every call is refused with `not_configured`.
      voice: createVoiceProvider(interviewEnvOf(env)),
      store: {
        saveTranscript: (id, transcript) => store.saveTranscript(id, transcript),
        finish: async (id, end) => {
          await store.finish(id, end);
          // Not awaited: it can take minutes, and the daily run repeats one that fails or is cut off.
          ctx.waitUntil(accountApp.sortEndedInterview(fenced as never, id));
        },
      },
      now: Date.now,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      background: (work) => ctx.waitUntil(work),
      log: (line) => console.warn(line),
    });
  }

  async start(input: KeeperStart): Promise<void> {
    this.checkName(input.interviewId);
    await this.core.start(input);
  }

  async end(interviewId: string, reason: InterviewEndReason): Promise<void> {
    this.checkName(interviewId);
    await this.core.end(interviewId, reason);
  }

  override async alarm(): Promise<void> {
    await this.core.alarm();
  }

  /** An object found by another name would never see the calls for this interview. */
  private checkName(interviewId: string): void {
    const { name } = this.ctx.id;
    if (name !== undefined && name !== interviewId) throw new VoiceProviderError('internal');
  }
}
