/**
 * Made-up histories: three runs with several saves each, on different versions, and edits by hand between them. Whatever the
 * order, no key is lost, nothing of others is changed, and what is saved is saved whole or refused.
 *
 * The numbers are the same on every run of the test. `HISTORIES=25000` takes longer and finds more.
 */
import { describe, expect, it } from 'vitest';
import { omitKey } from '../../utils/omit-key.js';
import { boundArchive } from '../archive.js';
import {
  diffSections,
  mergeWriteIntents,
  settingsAfterSave,
  settingsReadBy,
} from '../write-intents.js';

/** A made-up document, edited freely. */
type Doc = ReturnType<typeof JSON.parse>;

const HISTORIES = Number(process.env.HISTORIES ?? 700);
const NAMES = ['mail', 'blog', 'shop', 'wiki'] as const;
const PLACES = [{ machine: 'm1' }, { machine: 'm2' }, { datastore: 'fast' }, undefined];

/** Numbers that are the same on every run of the test (mulberry32). */
class Random {
  constructor(private state: number) {}

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)] as T;
  }
}

interface Live {
  name: string;
  tag: string;
  entry: Doc;
}
const liveIn = (doc: Doc): Live[] =>
  Object.entries<Doc>(doc.repositories ?? {}).flatMap(([name, { tags }]) =>
    Object.entries<Doc>(tags).map(([tag, entry]) => ({ name, tag, entry }))
  );
const archiveIn = (doc: Doc): Doc[] => doc.deletedRepositories ?? [];
const keysIn = (doc: Doc): Set<string> =>
  new Set([...liveIn(doc).map(({ entry }) => entry), ...archiveIn(doc)].map((e) => e.credential));

/** Removes what is empty, as every writer of the settings does. */
function tidy(doc: Doc): void {
  const families = Object.entries<Doc>(doc.repositories ?? {}).map(([name, { tags }]) => ({
    ...{ all: doc.repositories, name, held: tags },
  }));
  const runtimes = Object.entries<Doc>(doc.state?.repos ?? {}).map(([name, held]) => ({
    ...{ all: doc.state.repos, name, held },
  }));
  const parts = ['repositories', 'state', 'deletedRepositories'].filter((name) => name in doc);
  const dropEmpty = (all: Doc, name: string, held: Doc) => {
    if (Object.keys(held ?? {}).length === 0) delete all[name];
  };
  for (const { all, name, held } of [...families, ...runtimes]) dropEmpty(all, name, held);
  if (doc.state) dropEmpty(doc.state, 'repos', doc.state.repos);
  for (const name of parts) dropEmpty(doc, name, doc[name]);
}

let count = 0;

/** What a writer can do to its document. */
class Writer {
  constructor(
    private readonly random: Random,
    private readonly doc: Doc
  ) {}

  private runtimes(): Doc {
    this.doc.state ??= {};
    this.doc.state.repos ??= {};
    return this.doc.state.repos;
  }

  private note({ name, tag }: Pick<Live, 'name' | 'tag'>, more: Doc): void {
    const repos = this.runtimes();
    repos[name] = { ...repos[name], [tag]: { ...repos[name]?.[tag], ...more } };
  }

  private add(name: string, tag: string, entry: Doc, placement?: Doc): boolean {
    if (this.doc.repositories?.[name]?.tags[tag]) return false;
    this.doc.repositories ??= {};
    this.doc.repositories[name] ??= { ...(placement && { placement }), grand: 'latest', tags: {} };
    this.doc.repositories[name].tags[tag] = entry;
    const next = this.doc.state?.networkIds?.next ?? 2816;
    this.note({ name, tag }, { networkId: next });
    this.doc.state.networkIds = { next: next + 64 };
    return true;
  }

  private drop({ name, tag }: Live): void {
    delete this.doc.repositories[name].tags[tag];
    delete this.runtimes()[name]?.[tag];
  }

  private made(credential = `key-${count}`): Doc {
    return { repositoryGuid: `guid-${count}`, credential };
  }

  private readonly alone: Record<string, () => void> = {
    create: () => {
      this.add(this.random.pick(NAMES), 'latest', this.made(), this.random.pick(PLACES));
    },
    machine: () => {
      const name = this.random.pick(['m1', 'm2']);
      this.doc.machines = { ...this.doc.machines, [name]: { ip: `ip-${count}` } };
    },
    restore: () => {
      const record = this.random.pick(archiveIn(this.doc));
      if (!record) return;
      const { placement } = record;
      const rest = ['name', 'tag', 'deletedAt', 'placement', 'networkId', 'push'];
      const entry = rest.reduce((left: Doc, name) => omitKey(left, name), record);
      if (liveIn(this.doc).some((live) => live.entry.repositoryGuid === entry.repositoryGuid))
        return;
      if (!this.add(this.random.pick(NAMES), 'latest', entry, placement)) return;
      this.doc.deletedRepositories = archiveIn(this.doc).filter((one) => one !== record);
    },
    purge: () => {
      const record = this.random.pick(archiveIn(this.doc));
      this.doc.deletedRepositories = archiveIn(this.doc).filter((one) => one !== record);
    },
    expire: () => {
      this.doc.deletedRepositories = boundArchive(
        archiveIn(this.doc) as never,
        liveIn(this.doc).map(({ entry }) => entry)
      );
    },
  };

  private readonly onOne: Record<string, (live: Live) => void> = {
    fork: ({ name, entry }) => {
      const made = { ...this.made(entry.credential), parentGuid: entry.repositoryGuid };
      this.add(name, this.random.pick(['a', 'b']), made);
    },
    secret: ({ entry }) => {
      entry.secrets = { ...entry.secrets, [`S${count}`]: 'x' };
    },
    note: (live) => {
      const push = this.runtimes()[live.name]?.[live.tag]?.push;
      this.note(live, { push: { ...push, [`p${count}`]: 'x' } });
    },
    move: ({ name }) => {
      const machine = this.random.pick(['m1', 'm2', 'm3']);
      this.doc.repositories[name].placement = { machine };
    },
    swap: ({ name, tag }) => {
      const { tags } = this.doc.repositories[name];
      const other = this.random.pick(Object.keys(tags));
      [tags[tag], tags[other]] = [tags[other], tags[tag]];
    },
    drop: (live) => this.drop(live),
    remake: (live) => {
      const { placement } = this.doc.repositories[live.name];
      this.drop(live);
      this.add(live.name, live.tag, this.made(), placement);
    },
    archive: (live) => {
      const { placement } = this.doc.repositories[live.name];
      const runtime = this.runtimes()[live.name]?.[live.tag];
      const entry = omitKey(live.entry as Doc, 'secrets');
      const ms = String(count % 1000).padStart(3, '0');
      const year = this.random.next() < 0.4 ? 2000 : 2026;
      this.drop(live);
      this.doc.deletedRepositories = [
        ...archiveIn(this.doc),
        {
          ...{ ...entry, ...(placement && { placement }), ...runtime },
          ...{ name: live.name, tag: live.tag, deletedAt: `${year}-12-28T00:00:00.${ms}Z` },
        },
      ];
    },
    rename: ({ name }) => {
      const to = this.random.pick(NAMES);
      if (this.doc.repositories[to]) return;
      const repos = this.runtimes();
      for (const all of [this.doc.repositories, repos]) {
        if (all[name]) all[to] = all[name];
        delete all[name];
      }
    },
  };

  step(): void {
    count += 1;
    const live = liveIn(this.doc);
    const steps = [...Object.keys(this.alone), ...Object.keys(this.onOne), 'secret', 'note'];
    const step = live.length === 0 ? 'create' : this.random.pick(steps);
    if (step in this.alone) this.alone[step]();
    else this.onOne[step](this.random.pick(live));
    tidy(this.doc);
  }

  steps(most: number): void {
    const number = 1 + Math.floor(this.random.next() * most);
    for (let i = 0; i < number; i++) this.step();
  }
}

// ---------------------------------------------------------------------------------------------------------------------

/** One saved result: the settings before and after it, and what the run read and ended with. */
interface Saved {
  before: Doc;
  after: Doc;
  read: Doc;
  mine: Doc;
}

const byGuid = (doc: Doc): Map<string, Live> =>
  new Map(liveIn(doc).map((live) => [live.entry.repositoryGuid, live]));
const placeIn = (doc: Doc, live: Live): string =>
  JSON.stringify(doc.repositories[live.name].placement);

/** A key goes only when the run read it and its own document ended without it, and no app gets another one. */
function brokenKeys({ before, after, read, mine }: Saved): string[] {
  const [was, is, seen, ended] = [before, after, read, mine].map(keysIn);
  const lost = [...was].filter((key) => !is.has(key) && !(seen.has(key) && !ended.has(key)));
  const live = byGuid(before);
  const replaced = liveIn(after).filter(({ entry }) => {
    const old = live.get(entry.repositoryGuid);
    return old !== undefined && old.entry.credential !== entry.credential;
  });
  return [...lost.map(() => 'a key was lost'), ...replaced.map(() => 'a key was replaced')];
}

/** What became of an app that the run never read, or nothing when it stands as it was, where it was. */
function brokenApp(
  { before, after }: Saved,
  live: Live,
  now: Live | undefined
): string | undefined {
  if (!now) return 'an app of others is gone';
  if (JSON.stringify(now) !== JSON.stringify(live)) return 'an app of others changed';
  return placeIn(before, live) === placeIn(after, now)
    ? undefined
    : 'an app of others lies elsewhere';
}

/** Nothing of others is changed, nothing comes back, and nothing is there twice. */
function brokenForOthers(saved: Saved): string[] {
  const { before, after, read, mine } = saved;
  const [was, is, seen, ended] = [before, after, read, mine].map(byGuid);
  const others = [...was]
    .filter(([guid]) => !seen.has(guid) && !ended.has(guid))
    .flatMap(([guid, live]) => brokenApp(saved, live, is.get(guid)) ?? []);
  const back = [...is.keys()].filter((guid) => !was.has(guid) && seen.has(guid));
  const isTwice = liveIn(after).length !== is.size;
  return [
    ...others,
    ...back.map(() => 'an app came back'),
    ...(isTwice ? ['an app is there twice'] : []),
  ];
}

const secretsOf = (live: Live | undefined): string[] => Object.keys(live?.entry.secrets ?? {});

/** Saved means all of it. */
function brokenForTheRun({ after, read, mine }: Saved): string[] {
  const [is, seen, ended] = [after, read, mine].map(byGuid);
  const left = [...seen.keys()].filter((guid) => !ended.has(guid) && is.has(guid));
  const missing = [...ended.keys()].filter((guid) => !seen.has(guid) && !is.has(guid));
  const unsaid = [...ended].filter(([guid, live]) => {
    const [old, now] = [secretsOf(seen.get(guid)), secretsOf(is.get(guid))];
    return (
      is.has(guid) && secretsOf(live).some((name) => !old.includes(name) && !now.includes(name))
    );
  });
  return [
    ...left.map(() => 'a removed app is still there'),
    ...missing.map(() => 'a new app is missing'),
    ...unsaid.map(() => 'a secret is missing'),
  ];
}

/** The network IDs that two apps have at one place, by the two GUIDs. A named datastore can lie on any machine. */
function clashesIn(doc: Doc): Set<string> {
  const live = liveIn(doc).map((one) => ({
    guid: one.entry.repositoryGuid as string,
    id: doc.state?.repos?.[one.name]?.[one.tag]?.networkId,
    machine: doc.repositories[one.name].placement?.machine,
  }));
  const clashes = live.flatMap((a, i) =>
    live.slice(i + 1).flatMap((b) => {
      const isElsewhere = a.machine && b.machine && a.machine !== b.machine;
      return a.id !== undefined && a.id === b.id && !isElsewhere
        ? [[a.guid, b.guid].sort((x, y) => (x < y ? -1 : 1)).join()]
        : [];
    })
  );
  return new Set(clashes);
}

const brokenNetworks = ({ before, after, mine }: Saved): string[] =>
  [...clashesIn(after)]
    .filter((pair) => !clashesIn(before).has(pair) && !clashesIn(mine).has(pair))
    .map(() => 'a network ID is there twice');

const brokenIn = (saved: Saved): string[] =>
  [brokenKeys, brokenForOthers, brokenForTheRun, brokenNetworks].flatMap((check) => check(saved));

// ---------------------------------------------------------------------------------------------------------------------

interface Tally {
  saved: number;
  refused: number;
  broken: Record<string, number[]>;
}

/** One run: its document, the one its last known save left it with, and what the client keeps of it. */
class Run {
  private readonly saves = new Map<number, Doc>();
  private base: 'read' | 'saved' = 'read';
  private last: Doc;

  constructor(
    private readonly doc: Doc,
    private version: number
  ) {
    this.last = structuredClone(doc);
  }

  /** It changes something and answers. An answer that gets lost has it say the change again, with the next one. */
  async answer(random: Random, store: Map<number, Doc>): Promise<Saved | undefined> {
    new Writer(random, this.doc).steps(3);
    const intents = diffSections(this.last, this.doc);
    if (intents.length === 0) return undefined;
    const on = { baseVersion: this.version, base: this.base };
    const read = await settingsReadBy(on, { saves: this.saves }, (version) =>
      Promise.resolve(structuredClone(store.get(version)))
    );
    const before = store.get(store.size);
    const frozen = JSON.stringify(before);
    const { sections: after } = mergeWriteIntents(before, intents, read.sections);
    expect(JSON.stringify(before)).toBe(frozen);
    expect(mergeWriteIntents(before, intents, read.sections).sections).toEqual(after);
    const saved = { before, after, read: this.last, mine: structuredClone(this.doc) };
    store.set(store.size + 1, after);
    this.saves.set(store.size, settingsAfterSave(read, intents));
    const isHeard = random.next() > 0.2;
    if (isHeard) {
      [this.version, this.base, this.last] = [store.size, 'saved', structuredClone(this.doc)];
    }
    return saved;
  }
}

async function history(seed: number, tally: Tally): Promise<void> {
  const random = new Random(seed);
  const start: Doc = {};
  new Writer(random, start).steps(6);
  const store = new Map<number, Doc>([[1, start]]);
  const runs: (Run | undefined)[] = [undefined, undefined, undefined];
  for (let turn = 0; turn < 10; turn++) {
    const newest = structuredClone(store.get(store.size));
    const who = Math.floor(random.next() * 4);
    const run = runs[who];
    if (who === 3) {
      new Writer(random, newest).step();
      store.set(store.size + 1, newest);
    } else if (run) {
      if (!(await answered(run, random, store, tally, seed))) runs[who] = undefined;
    } else runs[who] = new Run(newest, store.size);
  }
}

/** Whether the run goes on after its answer. */
async function answered(
  run: Run,
  random: Random,
  store: Map<number, Doc>,
  tally: Tally,
  seed: number
): Promise<boolean> {
  try {
    const saved = await run.answer(random, store);
    if (!saved) return true;
    tally.saved += 1;
    for (const what of brokenIn(saved)) (tally.broken[what] ??= []).push(seed);
    return true;
  } catch (error) {
    expect((error as Error).name).toMatch(/^(LateResultRefused|WriteIntentRefused)Error$/);
    tally.refused += 1;
    return false;
  }
}

describe('three runs and a person at one config', () => {
  it('lose no key, change nothing of others, and save all or nothing', async () => {
    const tally: Tally = { saved: 0, refused: 0, broken: {} };
    for (let seed = 1; seed <= HISTORIES; seed++) await history(seed, tally);
    expect(tally.broken).toEqual({});
    // Both ways, saved and refused, are taken often enough to mean something.
    expect(tally.saved).toBeGreaterThan(HISTORIES);
    expect(tally.refused).toBeGreaterThan(HISTORIES / 10);
  }, 600_000);

  it('is saved exactly as it ended when a run is alone', () => {
    for (let seed = 1; seed <= HISTORIES; seed++) {
      const random = new Random(seed);
      const read: Doc = {};
      new Writer(random, read).steps(6);
      const mine = structuredClone(read);
      new Writer(random, mine).steps(3);
      const { sections, leftOut } = mergeWriteIntents(read, diffSections(read, mine), read);
      // The client builds an archive record itself, and drops by age: so of those only the keys are compared.
      const live = (doc: Doc) => omitKey(doc, 'deletedRepositories');
      expect(live(sections)).toEqual(live(mine));
      expect(keysIn(sections)).toEqual(keysIn(mine));
      expect(leftOut).toEqual([]);
    }
  }, 600_000);
});
