import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type InterviewEndReason,
  type KeeperStart,
  type Transcript,
  transcriptSchema,
  type VoiceConnection,
  type VoiceErrorCode,
  type VoiceEvent,
  type VoiceProvider,
  VoiceProviderError,
  type VoiceSessionRef,
} from '../../../../private/account/src/services/interview/types.js';
import {
  FakeVoice,
  type FakeVoiceOptions,
} from '../../../../private/account/tests/integration/partner-program/interviews/fake-voice.js';

const sortEndedInterview = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../../../private/account/src/entry/cloudflare.js', () => ({
  default: { sortEndedInterview },
}));
vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

const { D1TranscriptStore, InterviewSession, InterviewSessionCore } = await import(
  '../interview-session.js'
);

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const INTERVIEW = 'interview-1';
const OPENING = { instructions: 'Ask the fixed questions.', say: 'Hello, I am an AI.' };

/** The rows and the alarm outlive an eviction; everything in memory does not. */
function objectStorage() {
  const db = new DatabaseSync(':memory:');
  return {
    alarm: null as number | null,
    exec(query: string, ...bindings: unknown[]) {
      const rows = db.prepare(query).all(...bindings);
      return { toArray: () => rows };
    },
    setAlarm(at: number): Promise<void> {
      this.alarm = at;
      return Promise.resolve();
    },
    /** Everything that is stored, as text. */
    dump(): string {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      return JSON.stringify(
        tables.map(({ name }) => db.prepare(`SELECT * FROM ${String(name)}`).all())
      );
    },
  };
}

type End = { reason: InterviewEndReason; endedAt: string; transcript: Transcript };

class MemoryStore {
  saved: Transcript = [];
  ends: End[] = [];
  /** Refuses this many calls of `finish`. */
  refuse = 0;
  /** Writes the end and then fails, as when the answer is lost on the way. */
  loseAnswer = 0;
  calls = 0;

  saveTranscript(_id: string, transcript: Transcript): Promise<void> {
    if (this.ends.length === 0) this.saved = transcript;
    return Promise.resolve();
  }

  finish(_id: string, end: End): Promise<void> {
    this.calls++;
    if (this.refuse > 0) {
      this.refuse--;
      return Promise.reject(new Error(`db down near ${JSON.stringify(end.transcript)}`));
    }
    if (this.ends.length === 0) this.ends.push(end);
    if (this.loseAnswer > 0) {
      this.loseAnswer--;
      return Promise.reject(new Error('answer lost'));
    }
    return Promise.resolve();
  }
}

/** The fake voice with connections that a test can cut and hang-ups that can fail. */
class TestVoice implements VoiceProvider {
  readonly fake: FakeVoice;
  opened = 0;
  hangUpTries = 0;
  failHangUps = 0;
  failOpens: VoiceErrorCode[] = [];
  private readonly open: VoiceConnection[] = [];

  constructor(options: FakeVoiceOptions = {}) {
    this.fake = new FakeVoice(options);
  }

  createSession(request: Parameters<VoiceProvider['createSession']>[0]) {
    return this.fake.createSession(request);
  }

  async openEvents(session: VoiceSessionRef, onEvent: (event: VoiceEvent) => void) {
    this.opened++;
    const refused = this.failOpens.shift();
    if (refused) throw new VoiceProviderError(refused);
    const connection = await this.fake.openEvents(session, onEvent);
    this.open.push(connection);
    return connection;
  }

  hangUp(session: VoiceSessionRef): Promise<void> {
    this.hangUpTries++;
    if (this.failHangUps > 0) {
      this.failHangUps--;
      return Promise.reject(new VoiceProviderError('unreachable'));
    }
    return this.fake.hangUp(session);
  }

  cutAll(): void {
    for (const connection of this.open.splice(0)) connection.close();
  }
}

const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

async function talk(options: FakeVoiceOptions = {}, voice = new TestVoice(options)) {
  const storage = objectStorage();
  const store = new MemoryStore();
  const logs: string[] = [];
  const boot = () =>
    new InterviewSessionCore({
      sql: storage,
      alarms: storage,
      voice,
      store,
      now: () => voice.fake.now().getTime(),
      sleep: () => Promise.resolve(),
      background: () => {},
      log: (line) => logs.push(line),
    });
  const session = await voice.createSession({ region: 'eu', offerSdp: 'v=0', language: 'en' });
  const startedAt = voice.fake.now();
  const input: KeeperStart = {
    interviewId: INTERVIEW,
    session: { region: session.region, sessionId: session.sessionId },
    opening: OPENING,
    startedAt: startedAt.toISOString(),
    endsAt: new Date(startedAt.getTime() + 10 * MINUTE).toISOString(),
  };
  const t = {
    voice,
    storage,
    store,
    logs,
    input,
    keeper: boot(),
    elapsed: () => voice.fake.now().getTime() - startedAt.getTime(),
    /** Moves the clock second by second and fires the storage alarm when it is due. */
    async play(ms: number) {
      for (let done = 0; done < ms; done += SECOND) {
        await voice.fake.advance(SECOND);
        await settled();
        if (storage.alarm !== null && storage.alarm <= voice.fake.now().getTime()) {
          storage.alarm = null;
          await t.keeper.alarm();
          await settled();
        }
      }
    },
    /** The object loses its memory and its connection; only the storage stays. */
    evict() {
      voice.cutAll();
      t.keeper = boot();
    },
    speech: (transcript: Transcript) =>
      transcript.flatMap((turn) => (turn.kind === 'speech' ? [turn] : [])),
    gaps: (transcript: Transcript) =>
      transcript.flatMap((turn) => (turn.kind === 'gap' ? [turn] : [])),
  };
  return t;
}

afterEach(() => vi.restoreAllMocks());

describe('the end of a talk', () => {
  it('writes each finished turn, and hangs up when the interviewer is done', async () => {
    const t = await talk();
    await t.keeper.start(t.input);
    await t.play(40 * SECOND);
    expect(t.speech(t.store.saved).length).toBeGreaterThanOrEqual(3);
    expect(t.store.ends).toEqual([]);
    await t.play(9 * MINUTE);
    expect(t.voice.fake.sent).toEqual([OPENING]);
    expect(t.voice.fake.running).toBe(false);
    const [end] = t.store.ends;
    expect(end.reason).toBe('finished');
    expect(t.speech(end.transcript).filter((turn) => turn.speaker === 'candidate')).toHaveLength(9);
    expect(t.gaps(end.transcript)).toEqual([]);
    expect(transcriptSchema.parse(end.transcript)).toEqual(end.transcript);
  });

  it('comes at the limit although the browser never stops', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(10 * MINUTE - SECOND);
    expect(t.voice.fake.running).toBe(true);
    await t.play(SECOND);
    expect(t.voice.fake.running).toBe(false);
    expect(t.store.ends).toHaveLength(1);
    expect(t.store.ends[0]).toMatchObject({ reason: 'time_limit', endedAt: t.input.endsAt });
  });

  it('comes at the limit after an eviction too, and with a connection that hangs', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    vi.spyOn(t.voice, 'openEvents').mockReturnValue(new Promise(() => {}));
    t.evict();
    await t.play(9 * MINUTE);
    expect(t.voice.fake.running).toBe(false);
    expect(t.store.ends).toHaveLength(1);
  });

  it('never comes later than ten minutes, whatever the caller asks for', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start({ ...t.input, endsAt: '2027-01-01T00:00:00.000Z' });
    await t.play(10 * MINUTE);
    expect(t.store.ends[0]).toMatchObject({ reason: 'time_limit' });
    const bad = await talk();
    await expect(bad.keeper.start({ ...bad.input, endsAt: 'soon' })).rejects.toThrow('internal');
  });

  it('comes at once when it is asked for, and the first reason stays', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    await t.keeper.end(INTERVIEW, 'stopped');
    expect(t.voice.fake.running).toBe(false);
    await t.keeper.end(INTERVIEW, 'failed');
    await t.play(MINUTE);
    expect(t.store.ends.map(({ reason }) => reason)).toEqual(['stopped']);
    expect(t.store.calls).toBe(1);
  });

  it('marks the sentence that was cut off', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    // The first question starts at 20 seconds and its final text comes at 26.
    await t.play(23 * SECOND);
    await t.keeper.end(INTERVIEW, 'stopped');
    expect(t.gaps(t.store.ends[0].transcript)).toEqual([
      {
        kind: 'gap',
        reason: 'not_transcribed',
        startedAt: '2026-12-22T09:00:20.000Z',
        endedAt: null,
      },
    ]);
  });
});

describe('the hang-up', () => {
  it('is tried again until it works, and the end is recorded meanwhile', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    t.voice.failHangUps = 2;
    await t.keeper.end(INTERVIEW, 'stopped');
    expect(t.voice.fake.running).toBe(true);
    expect(t.store.ends).toHaveLength(1);
    t.evict();
    await t.play(MINUTE);
    expect(t.voice.hangUpTries).toBe(3);
    expect(t.voice.fake.running).toBe(false);
    expect(t.store.calls).toBe(1);
  });
});

describe('a restart in the middle', () => {
  it('goes on from the storage, marks the gap and does not greet twice', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(2 * MINUTE);
    const before = t.speech(t.store.saved);
    t.evict();
    await t.play(2 * MINUTE);
    expect(t.voice.fake.sent).toHaveLength(1);
    await t.keeper.end(INTERVIEW, 'stopped');
    const { transcript } = t.store.ends[0];
    expect(t.speech(transcript).slice(0, before.length)).toEqual(before);
    expect(t.speech(transcript).length).toBeGreaterThan(before.length);
    const restarted = t.gaps(transcript).filter(({ reason }) => reason === 'keeper_restarted');
    expect(restarted).toHaveLength(1);
    expect(restarted[0].endedAt).not.toBeNull();
    expect(transcript.map((turn) => turn.startedAt)).toEqual(
      transcript.map((turn) => turn.startedAt).sort()
    );
  });

  it('repeating the start changes nothing; another session is refused', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.keeper.start(t.input);
    expect(t.voice.opened).toBe(1);
    const other = { ...t.input, session: { region: 'eu' as const, sessionId: 'other' } };
    await expect(t.keeper.start(other)).rejects.toThrow('busy');
    await t.keeper.end(INTERVIEW, 'stopped');
    await expect(t.keeper.start(t.input)).rejects.toThrow('session_gone');
    t.evict();
    await expect(t.keeper.start(t.input)).rejects.toThrow('session_gone');
    expect(t.voice.opened).toBe(1);
    expect(t.store.ends).toHaveLength(1);
  });
});

describe('a lost connection', () => {
  it('is opened again once and leaves a gap', async () => {
    const t = await talk({ talk: 'reconnect' });
    await t.keeper.start(t.input);
    await t.play(9 * MINUTE);
    const [end] = t.store.ends;
    expect(end.reason).toBe('finished');
    const lost = t.gaps(end.transcript).filter(({ reason }) => reason === 'connection_lost');
    expect(lost).toHaveLength(1);
    expect(lost[0].endedAt).not.toBeNull();
    expect(t.voice.opened).toBe(2);
  });

  it('ends the talk when it cannot be opened again', async () => {
    const t = await talk({ talk: 'drop' });
    await t.keeper.start(t.input);
    await t.play(3 * MINUTE);
    const [end] = t.store.ends;
    expect(end.reason).toBe('dropped');
    expect(t.gaps(end.transcript)).toContainEqual(
      expect.objectContaining({ reason: 'connection_lost', endedAt: null })
    );
    expect(t.voice.opened).toBe(2);
    expect(t.voice.hangUpTries).toBe(1);
  });

  it('at the start fails the talk, hangs up and tells the caller', async () => {
    const t = await talk({ talk: 'endless' });
    t.voice.failOpens = ['refused'];
    await expect(t.keeper.start(t.input)).rejects.toThrow('refused');
    expect(t.voice.fake.running).toBe(false);
    expect(t.store.ends[0].reason).toBe('failed');
  });
});

describe('the hand-over', () => {
  it('is repeated until it is stored, and then the text leaves the object', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    t.store.refuse = 1;
    await t.keeper.end(INTERVIEW, 'stopped');
    expect(t.store.ends).toEqual([]);
    expect(t.storage.dump()).toContain('accounting software');
    t.evict();
    await t.play(MINUTE);
    expect(t.store.ends).toHaveLength(1);
    expect(t.store.ends[0].reason).toBe('stopped');
    expect(t.speech(t.store.ends[0].transcript).length).toBeGreaterThan(1);
    expect(t.storage.dump()).not.toContain('accounting software');
    await t.play(5 * MINUTE);
    expect(t.store.calls).toBe(2);
  });

  it('leaves no number of the interview or the session once everything is done, and not before', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    t.voice.failHangUps = 1;
    await t.keeper.end(INTERVIEW, 'stopped');
    const { sessionId } = t.input.session;
    expect(t.storage.dump(), 'the hang-up still needs it').toContain(sessionId);
    t.evict();
    await t.play(MINUTE);
    expect(t.voice.fake.running).toBe(false);
    expect(t.storage.dump()).not.toContain(sessionId);
    expect(t.storage.dump()).not.toContain(INTERVIEW);
    expect(t.storage.alarm).toBeNull();
    expect(t.store.calls).toBe(1);
  });

  it('counts once when the answer of the store was lost', async () => {
    const t = await talk({ talk: 'endless' });
    await t.keeper.start(t.input);
    await t.play(MINUTE);
    t.store.loseAnswer = 1;
    await t.keeper.end(INTERVIEW, 'stopped');
    await t.play(MINUTE);
    expect(t.store.calls).toBe(2);
    expect(t.store.ends).toHaveLength(1);
  });

  it('writes no text, no session and no error text into the log', async () => {
    const t = await talk({ talk: 'drop' });
    await t.keeper.start(t.input);
    t.store.refuse = 1;
    t.voice.failHangUps = 1;
    await t.play(4 * MINUTE);
    expect(t.logs.length).toBeGreaterThan(1);
    const all = t.logs.join('\n');
    for (const secret of ['accounting', 'Hello', 'fake-session', 'db down'])
      expect(all).not.toContain(secret);
  });
});

/** The few columns of `partner_interviews` that the keeper touches. */
function interviewsDb() {
  const db = new DatabaseSync(':memory:');
  db.prepare(
    'CREATE TABLE partner_interviews (id TEXT PRIMARY KEY, status TEXT, session_ref TEXT, transcript_json TEXT, ended_at TEXT, ended_reason TEXT, updated_at TEXT)'
  ).all();
  db.prepare(
    "INSERT INTO partner_interviews (id, status, session_ref) VALUES ('interview-1', 'live', 'ref')"
  ).all();
  const d1 = {
    prepare: (sql: string) => ({
      // The write fence asks this way; the table it asks for is missing here, which means no fence.
      all: async () => ({ results: db.prepare(sql).all() }),
      bind: (...values: unknown[]) => ({
        run: () => Promise.resolve(db.prepare(sql).all(...values)),
      }),
    }),
  } as unknown as D1Database;
  const row = () => db.prepare('SELECT * FROM partner_interviews').all()[0];
  return { db, d1, row };
}

describe('the database', () => {
  const turn = {
    kind: 'speech' as const,
    speaker: 'candidate' as const,
    text: 'Yes.',
    startedAt: '2026-12-22T09:01:00.000Z',
    language: 'en',
  };
  const endedAt = '2026-12-22T09:02:00.000Z';

  it('takes the first end and ignores everything after it', async () => {
    const { d1, row } = interviewsDb();
    const store = new D1TranscriptStore(d1, () => Date.parse(endedAt));
    await store.saveTranscript(INTERVIEW, [turn]);
    expect(row()).toMatchObject({ status: 'live', transcript_json: JSON.stringify([turn]) });
    await store.finish(INTERVIEW, { reason: 'stopped', endedAt, transcript: [turn, turn] });
    await store.finish(INTERVIEW, { reason: 'failed', endedAt, transcript: [] });
    await store.saveTranscript(INTERVIEW, []);
    expect(row()).toMatchObject({
      status: 'ended',
      ended_reason: 'stopped',
      session_ref: null,
      ended_at: endedAt,
      transcript_json: JSON.stringify([turn, turn]),
    });
  });

  it('records a failed talk as failed and does not bring a deleted interview back', async () => {
    const { db, d1, row } = interviewsDb();
    const store = new D1TranscriptStore(d1, () => Date.parse(endedAt));
    await store.finish(INTERVIEW, { reason: 'failed', endedAt, transcript: [] });
    expect(row()).toMatchObject({ status: 'failed', ended_reason: 'failed' });
    db.prepare('DELETE FROM partner_interviews').all();
    await store.finish(INTERVIEW, { reason: 'stopped', endedAt, transcript: [turn] });
    expect(row()).toBeUndefined();
  });
});

describe('the object in the Worker', () => {
  function object(name: string, db = interviewsDb()) {
    const storage = objectStorage();
    const ctx = {
      id: { name },
      storage: { sql: storage, setAlarm: (at: number) => storage.setAlarm(at) },
      waitUntil: () => {},
    } as unknown as DurableObjectState;
    return { db, object: new InterviewSession(ctx, { DB: db.d1 }) };
  }

  it('refuses a talk without any interview configuration, and says so in the record', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db, object: session } = object(INTERVIEW);
    const now = Date.now();
    await expect(
      session.start({
        interviewId: INTERVIEW,
        session: { region: 'eu', sessionId: 's' },
        opening: OPENING,
        startedAt: new Date(now).toISOString(),
        endsAt: new Date(now + MINUTE).toISOString(),
      })
    ).rejects.toThrow('not_configured');
    expect(db.row()).toMatchObject({ status: 'failed', ended_reason: 'failed' });
  });

  it('starts the sorting only after the end was handed over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const started = {
      interviewId: INTERVIEW,
      session: { region: 'eu' as const, sessionId: 's' },
      opening: OPENING,
      startedAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + MINUTE).toISOString(),
    };
    sortEndedInterview.mockClear();
    const broken = interviewsDb();
    broken.db.prepare('DROP TABLE partner_interviews').all();
    await expect(object(INTERVIEW, broken).object.start(started)).rejects.toThrow('not_configured');
    expect(sortEndedInterview).not.toHaveBeenCalled();

    await expect(object(INTERVIEW).object.start(started)).rejects.toThrow('not_configured');
    expect(sortEndedInterview).toHaveBeenCalledExactlyOnceWith(expect.anything(), INTERVIEW);
  });

  it('refuses the talk of another interview', async () => {
    const { object: session } = object('someone-else');
    await expect(session.end(INTERVIEW, 'stopped')).rejects.toThrow('internal');
  });
});

describe('the wrangler configs', () => {
  const dir = fileURLToPath(new URL('../../', import.meta.url));
  const configs = readdirSync(dir).filter((name) => /^wrangler\..+\.toml$/.test(name));

  it('finds all six', () => expect(configs).toHaveLength(6));

  it.each(configs)('%s binds the class and adds one migration after the old ones', (name) => {
    const toml = readFileSync(`${dir}${name}`, 'utf8');
    expect(toml).toContain('name = "INTERVIEW_SESSION"\nclass_name = "InterviewSession"');
    const migrations = [...toml.matchAll(/tag = "(v\d+)"\nnew_sqlite_classes = \["(\w+)"\]/g)];
    expect(migrations.map(([, tag, cls]) => [tag, cls])).toEqual([
      ['v1', 'BackupReplicator'],
      ['v2', 'CreditLedger'],
      ['v3', 'FreeBudget'],
      ['v4', 'InterviewSession'],
    ]);
  });

  it('is exported by the Worker', () => {
    const source = readFileSync(`${dir}src/index.ts`, 'utf8');
    expect(source).toMatch(/export \{[^}]*\bInterviewSession\b[^}]*\}/);
  });
});
