/**
 * A late result is merged into the newest settings: a run that answers after others wrote changes what it changed and
 * nothing else. What an entry is has its own cases (entries.test.ts), and so has any order of answers (histories.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { assertKeysKept } from '../entry-archive.js';
import { LateResultRefusedError } from '../entry-view.js';
import { diffSections, mergeWriteIntents, type WriteIntent } from '../write-intents.js';

type Json = Record<string, unknown>;
type Tags = Record<string, Json>;

const app = (n: number | string, more: Json = {}): Json => ({
  repositoryGuid: `guid-${n}`,
  credential: `key-${n}`,
  ...more,
});
const family = (tags: Tags, machine = 'm1'): Json => ({
  placement: { machine },
  grand: 'latest',
  tags,
});
const settings = (repositories: Json, runtimes: Json = {}, more: Json = {}): Json => ({
  ...(Object.keys(repositories).length > 0 ? { repositories } : {}),
  ...(Object.keys(runtimes).length > 0 ? { state: { repos: runtimes } } : {}),
  ...more,
});

const familiesOf = (doc: Json) => (doc.repositories ?? {}) as Record<string, { tags: Tags } & Json>;
const runtimesOf = (doc: Json) =>
  ((doc.state as Json | undefined)?.repos ?? {}) as Record<string, Tags>;

/** The settings after the merge, where nothing is left out. */
function merge(newest: Json, intents: WriteIntent[], read: Json): Json {
  const { sections, leftOut } = mergeWriteIntents(newest, intents, read);
  expect(leftOut).toEqual([]);
  return sections;
}

/** What a run that read `read` sends after `change`. */
function runOn(read: Json, change: (doc: Json) => void): WriteIntent[] {
  const mine = structuredClone(read);
  change(mine);
  return diffSections(read, mine);
}

const READ = settings({ mail: family({ latest: app(1) }) }, { mail: { latest: { networkId: 7 } } });
const notesPush = (doc: Json) => {
  runtimesOf(doc).mail.latest.pushState = { m2: { lastPushAt: 'today' } };
};
const notesSecret = (doc: Json) => {
  familiesOf(doc).mail.tags.latest.secrets = { TOKEN: 'x' };
};

describe('a run that answers late', () => {
  it('leaves a copy that was made meanwhile in the settings', () => {
    const newest = structuredClone(READ);
    familiesOf(newest).mail.tags.test = app(2, { credential: 'key-1' });
    runtimesOf(newest).mail.test = { networkId: 8 };
    const merged = merge(
      newest,
      runOn(READ, (doc) => {
        notesPush(doc);
        notesSecret(doc);
      }),
      READ
    );
    expect(Object.keys(familiesOf(merged).mail.tags)).toEqual(['latest', 'test']);
    expect(familiesOf(merged).mail.tags.latest).toEqual(app(1, { secrets: { TOKEN: 'x' } }));
    expect(runtimesOf(merged).mail).toEqual({
      latest: { networkId: 7, pushState: { m2: { lastPushAt: 'today' } } },
      test: { networkId: 8 },
    });
  });

  it('never writes to an app that was made anew under the name', () => {
    const newest = settings(
      { mail: family({ latest: app(9) }) },
      { mail: { latest: { networkId: 9 } } }
    );
    const before = structuredClone(newest);
    const save = () => merge(newest, runOn(READ, notesSecret), READ);
    expect(save).toThrow(LateResultRefusedError);
    expect(save).toThrow(/"mail:latest".*not saved: secrets/s);
    expect(newest).toEqual(before);
  });

  it('leaves out the note on an app that is another one now, says which, and saves the rest', () => {
    const read = settings(
      { mail: family({ latest: app(1) }), blog: family({ latest: app(2) }) },
      { mail: { latest: { networkId: 7 } }, blog: { latest: { networkId: 8 } } }
    );
    const intents = runOn(read, (doc) => {
      notesPush(doc);
      runtimesOf(doc).blog.latest.pushState = { m2: { lastPushAt: 'today' } };
    });
    const remade = structuredClone(read);
    familiesOf(remade).mail.tags.latest = app(9);
    const { sections, leftOut } = mergeWriteIntents(remade, intents, read);
    expect(leftOut).toEqual(['mail:latest']);
    expect(sections.repositories).toEqual(remade.repositories);
    expect(runtimesOf(sections)).toEqual({
      mail: { latest: { networkId: 7 } },
      blog: { latest: { networkId: 8, pushState: { m2: { lastPushAt: 'today' } } } },
    });
    // Nor does a note bring a deleted app back.
    expect(mergeWriteIntents({}, runOn(READ, notesPush), READ)).toEqual({
      sections: {},
      leftOut: ['mail:latest'],
    });
  });

  it('does not bring back a deleted app when it changed its entry', () => {
    expect(() => merge({}, runOn(READ, notesSecret), READ)).toThrow(LateResultRefusedError);
  });

  it('says in the refusal what is missing in the settings: names and places, and no key', () => {
    const makes = runOn(READ, (doc) => {
      familiesOf(doc).shop = family(
        { latest: app(3, { secrets: { TOKEN: 'hidden' } }) },
        'm2'
      ) as never;
      runtimesOf(doc).shop = { latest: { networkId: 2816 } };
      notesSecret(doc);
      doc.machines = { m2: { ip: '192.0.2.1' } };
    });
    const said = (() => {
      try {
        return JSON.stringify(merge({}, makes, READ));
      } catch (error) {
        return (error as Error).message;
      }
    })();
    expect(said).toContain('"shop:latest" is new on machine m2 (GUID guid-3, network ID 2816)');
    expect(said).toContain('"mail:latest" has another secrets');
    expect(said).toContain('"machines/m2" was changed');
    expect(said).not.toMatch(/key-|hidden/);
  });

  it('removes only the app it read, never the one that has its name now', () => {
    const removes = runOn(READ, (doc) => {
      delete doc.repositories;
      delete doc.state;
    });
    expect(merge(READ, removes, READ)).toEqual({});
    const remade = settings(
      { mail: family({ latest: app(9) }) },
      { mail: { latest: { networkId: 9 } } }
    );
    expect(merge(remade, removes, READ)).toEqual(remade);
    // The same GUID with another key is not the entry the run read.
    const rekeyed = settings({ mail: family({ latest: app(1, { credential: 'key-new' }) }) });
    expect(() => merge(rekeyed, removes, READ)).toThrow(LateResultRefusedError);
  });

  it('writes nothing to an app that has another key now, though it kept its GUID', () => {
    const rekeyed = settings({ mail: family({ latest: app(1, { credential: 'key-new' }) }) });
    expect(() => merge(rekeyed, runOn(READ, notesSecret), READ)).toThrow(/"mail:latest".*secrets/s);
  });

  it('has a last word on the keys, whatever the merge did', () => {
    const both = settings({ mail: family({ latest: app(1), test: app(2) }) });
    const one = settings({ mail: family({ latest: app(1) }) });
    const kept = (read: Json, mine: Json, newest: Json, merged: Json) => () =>
      assertKeysKept({ read, mine, newest }, merged, 'refuse');
    expect(kept(both, both, both, one)).toThrow(/"mail:test"/);
    // The run read it, and its own document holds it nowhere.
    expect(kept(both, one, both, one)).not.toThrow();
    const swapped = settings({ mail: family({ latest: app(1, { credential: 'key-2' }) }) });
    expect(kept(one, one, one, swapped)).toThrow(LateResultRefusedError);
    // A person's own command may give an app a new key, and nothing else may.
    expect(() =>
      assertKeysKept({ read: one, mine: swapped, newest: one }, swapped, 'mine')
    ).not.toThrow();
    expect(kept(one, swapped, one, swapped)).toThrow(LateResultRefusedError);
  });

  it('archives only the app it read, with the key it read', () => {
    const at = '2026-12-28T00:00:00.000Z';
    const archives = runOn(READ, (doc) => {
      delete doc.repositories;
      delete doc.state;
      doc.deletedRepositories = [{ ...app(1), name: 'mail', tag: 'latest', deletedAt: at }];
    });
    expect(archives.map(({ op }) => op)).toEqual(['archive']);
    const rekeyed = settings({ mail: family({ latest: app(1, { credential: 'key-new' }) }) });
    expect(() => merge(rekeyed, archives, READ)).toThrow(LateResultRefusedError);
    const saved = merge(READ, archives, READ);
    expect(saved.repositories).toBeUndefined();
    expect(saved.deletedRepositories).toMatchObject([{ credential: 'key-1' }]);
  });

  it('moves two repositories to the tags of each other, and what others noted goes along', () => {
    const read = settings({ mail: family({ latest: app(1), test: app(2) }) });
    const promotes = runOn(read, (doc) => {
      const { tags } = familiesOf(doc).mail;
      [tags.latest, tags.test] = [tags.test, tags.latest];
    });
    expect(familiesOf(merge(read, promotes, read)).mail.tags).toEqual({
      latest: app(2),
      test: app(1),
    });
    const changed = structuredClone(read);
    familiesOf(changed).mail.tags.latest.secrets = { NEW: 'y' };
    expect(familiesOf(merge(changed, promotes, read)).mail.tags).toEqual({
      latest: app(2),
      test: app(1, { secrets: { NEW: 'y' } }),
    });
    const gone = settings({ mail: family({ latest: app(1) }) });
    expect(() => merge(gone, promotes, read)).toThrow(LateResultRefusedError);
  });

  it('does not bring back a copy that was archived meanwhile, by putting it under another tag', () => {
    const read = settings({ mail: family({ latest: app(1), test: app(2) }) });
    const promotesAndDrops = runOn(read, (doc) => {
      familiesOf(doc).mail.tags = { latest: app(2) };
    });
    const archived = settings({ mail: family({ latest: app(1) }) });
    expect(() => merge(archived, promotesAndDrops, read)).toThrow(LateResultRefusedError);
  });

  it('says a new place only of the app that still lies at the old one', () => {
    const moves = runOn(READ, (doc) => {
      familiesOf(doc).mail.placement = { machine: 'm2' };
    });
    expect(familiesOf(merge(READ, moves, READ)).mail.placement).toEqual({
      machine: 'm2',
    });
    const remade = settings({ mail: family({ latest: app(9) }) });
    const elsewhere = settings({ mail: family({ latest: app(1) }, 'm3') });
    for (const newest of [remade, elsewhere, {}]) {
      expect(() => merge(newest, moves, READ)).toThrow(LateResultRefusedError);
    }
  });

  it('refuses the later of two runs that took the same free network ID', () => {
    const read = settings({ mail: family({ latest: app(1) }) }, {}, {});
    const taking = (name: string, n: number, machine = 'm1') =>
      runOn(read, (doc) => {
        familiesOf(doc)[name] = family({ latest: app(n) }, machine) as never;
        doc.state = { repos: { [name]: { latest: { networkId: 5 } } }, networkIds: { next: 6 } };
      });
    const first = merge(read, taking('blog', 2), read);
    expect(() => merge(first, taking('shop', 3), read)).toThrow(/shop:latest.*networkId/s);
    // An ID counts on its machine: the same one elsewhere is another network.
    const both = merge(first, taking('shop', 3, 'm2'), read);
    expect(Object.keys(runtimesOf(both))).toEqual(['blog', 'shop']);
  });

  it('lets a run swap the network IDs of two tags', () => {
    const at = (latest: number, test: number) =>
      settings({}, { mail: { latest: { networkId: latest }, test: { networkId: test } } });
    expect(merge(at(1, 2), diffSections(at(1, 2), at(2, 1)), at(1, 2))).toEqual(at(2, 1));
  });

  it('never moves the next free network ID back', () => {
    const at = (next: number) => settings({}, {}, { state: { networkIds: { next } } });
    const merged = merge(at(20), diffSections(at(5), at(6)), at(5));
    expect(merged).toEqual(at(20));
  });

  it('adds its note of a left copy beside the first one of another run, and takes only its own away', () => {
    const at = (...guids: string[]): Json =>
      guids.length === 0
        ? {}
        : {
            leftCopies: {
              temporaryForks: Object.fromEntries(guids.map((g) => [g, { machine: 'm1' }])),
            },
          };
    expect(merge(at('b'), diffSections(at(), at('a')), at())).toEqual(at('a', 'b'));
    expect(merge(at('a', 'b'), diffSections(at('a'), at()), at('a'))).toEqual(at('b'));
  });

  it('changes and drops what it says of an archive it wrote whole, and never a key in it', () => {
    const record = (n: number, more: Json = {}) => ({
      ...app(n),
      name: `r${n}`,
      tag: 'latest',
      deletedAt: `2026-0${n}-01T00:00:00.000Z`,
      ...more,
    });
    const read = { deletedRepositories: [record(1), record(2)] };
    const writes = (value: Json[]): WriteIntent[] => [
      { op: 'set', pointer: '/deletedRepositories', value },
    ];
    const newest = { deletedRepositories: [record(1), record(2), record(3)] };
    expect(merge(newest, writes([record(1, { asideOn: 'm1' })]), read)).toEqual({
      deletedRepositories: [record(1, { asideOn: 'm1' }), record(3)],
    });
    const rekeys = writes([record(1, { credential: 'key-wrong' }), record(2)]);
    expect(() => merge(newest, rekeys, read)).toThrow(/"r1:latest".*credential/s);
  });

  it('merges two changes of one machine, and refuses two different values of one field', () => {
    const machine = (more: Json) => ({ machines: { prod: { ip: '10.0.0.1', ...more } } });
    const sets = diffSections(machine({}), machine({ user: 'root' }));
    expect(merge(machine({ port: 2222 }), sets, machine({}))).toEqual(
      machine({ user: 'root', port: 2222 })
    );
    expect(() => merge(machine({ user: 'ada' }), sets, machine({}))).toThrow(
      /"machines\/prod".*user/s
    );
    expect(() => merge({}, sets, machine({}))).toThrow(LateResultRefusedError);
  });
});
