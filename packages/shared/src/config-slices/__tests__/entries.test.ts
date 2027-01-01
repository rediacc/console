/**
 * What an entry of the settings is, when two writers changed the repositories: the GUID is the repository, never its name,
 * and a disk key goes only with a writer that itself saw its last holder go.
 */
import { describe, expect, it } from 'vitest';
import { mergeEntries } from '../entries.js';
import { type Json, LateResultRefusedError } from '../entry-view.js';
import {
  beforeMachineCall,
  diffSections,
  mergeWriteIntents,
  type RunSettings,
  settingsAfterSave,
  settingsReadBy,
} from '../write-intents.js';

/** A made-up document, edited freely. */
type Doc = ReturnType<typeof JSON.parse>;

const OLD = '2020-01-01T00:00:00.000Z';
const NOW = '2026-12-28T00:00:00.000Z';
const app = (id: string, key: unknown = `key-${id}`, more: Json = {}): Json => ({
  repositoryGuid: `guid-${id}`,
  credential: key,
  ...more,
});
const family = (tags: Doc, placement: Json = { machine: 'm1' }): Doc => ({
  placement,
  grand: 'latest',
  tags,
});
const record = (id: string, key: string, more: Json = {}): Json => ({
  ...app(id, key),
  ...{ name: 'old', tag: 'latest', deletedAt: OLD },
  ...more,
});

/** The settings after a run that read `read` and made `edit` answers, or undefined when it is refused. */
function late(read: Doc, edit: (doc: Doc) => void, newest: Doc): Doc | undefined {
  const mine = structuredClone(read);
  edit(mine);
  try {
    return mergeWriteIntents(newest, diffSections(read, mine), read).sections;
  } catch (error) {
    expect(error).toBeInstanceOf(LateResultRefusedError);
    return undefined;
  }
}
const changed = (doc: Doc, edit: (doc: Doc) => void): Doc => {
  const out = structuredClone(doc);
  edit(out);
  return out;
};
const rename =
  (to: string) =>
  (doc: Doc): void => {
    doc.repositories[to] = doc.repositories.mail;
    delete doc.repositories.mail;
    if (!doc.state) return;
    doc.state.repos[to] = doc.state.repos.mail;
    delete doc.state.repos.mail;
  };

const MAIL: Doc = {
  repositories: { mail: family({ latest: app('1') }) },
  state: { repos: { mail: { latest: { networkId: 7 } } } },
};

describe('a disk key', () => {
  const SHARED: Doc = {
    repositories: { mail: family({ latest: app('1') }), blog: family({ latest: app('F', 'k') }) },
    deletedRepositories: [record('R', 'k')],
  };
  const withoutBlog = changed(SHARED, (doc) => {
    delete doc.repositories.blog;
  });

  it('stays when a record went by age, and its other holder is gone meanwhile', () => {
    const expires = (doc: Doc) => {
      delete doc.deletedRepositories;
    };
    expect(late(SHARED, expires, SHARED)).toEqual({ repositories: SHARED.repositories });
    expect(late(SHARED, expires, withoutBlog)).toBeUndefined();
  });

  it('stays when two writers each remove one of its two holders, and goes with one that removes both', () => {
    const dropsBlog = (doc: Doc) => {
      delete doc.repositories.blog;
    };
    const withoutRecord = changed(SHARED, (doc) => {
      delete doc.deletedRepositories;
    });
    expect(late(SHARED, dropsBlog, withoutRecord)).toBeUndefined();
    const dropsBoth = (doc: Doc) => {
      dropsBlog(doc);
      delete doc.deletedRepositories;
    };
    expect(late(SHARED, dropsBoth, SHARED)).toEqual({
      repositories: { mail: SHARED.repositories.mail },
    });
  });

  it('stays in its old record when one result archives an app and drops the live holder', () => {
    const edit = (doc: Doc) => {
      doc.deletedRepositories.push(
        record('1', 'key-1', { name: 'mail', deletedAt: NOW, placement: { machine: 'm1' } })
      );
      delete doc.repositories;
    };
    for (const newest of [SHARED, changed(SHARED, (doc) => (doc.machines = { m1: {} }))]) {
      const keys = late(SHARED, edit, newest)?.deletedRepositories.map((r: Doc) => r.credential);
      expect(keys).toEqual(['k', 'key-1']);
    }
    // Something of the repositories changed too, so the whole merge runs.
    const other = changed(SHARED, (doc) => {
      doc.repositories.shop = family({ latest: app('S') });
    });
    const merged = late(SHARED, edit, other);
    expect(merged?.deletedRepositories.map((r: Doc) => r.credential)).toEqual(['k', 'key-1']);
    expect(Object.keys(merged?.repositories)).toEqual(['shop']);
  });

  it('decides again on the newest settings which old record a delete drops by age', () => {
    const deletes = (doc: Doc) => {
      delete doc.repositories.mail;
      doc.deletedRepositories = [record('1', 'key-1', { name: 'mail', deletedAt: NOW })];
    };
    // By age the record went, since `blog` held its key. `blog` is gone, so it stays, and the delete is saved.
    const merged = late(SHARED, deletes, withoutBlog);
    expect(merged?.deletedRepositories.map((r: Doc) => r.credential)).toEqual(['k', 'key-1']);
  });

  it('is compared before its record is dropped, and before its app is', () => {
    const read = { deletedRepositories: [record('R', 'k1')] };
    const drops = (doc: Doc) => {
      delete doc.deletedRepositories;
    };
    const rekeyed = { deletedRepositories: [record('R', 'k2')] };
    expect(late(read, drops, rekeyed)).toBeUndefined();
    // Nor when the new key is held elsewhere as well: it is not the record that was read.
    const held = { ...rekeyed, repositories: { blog: family({ latest: app('B', 'k2') }) } };
    expect(late(read, drops, held)).toBeUndefined();
  });

  it('may have a form this build does not know, in ordinary use', () => {
    const read = { repositories: { mail: family({ latest: app('1', { v: 2, data: 'x' }) }) } };
    const notes = (doc: Doc) => {
      doc.repositories.mail.tags.latest.secrets = { A: '1' };
    };
    expect(late(read, notes, read)?.repositories.mail.tags.latest.secrets).toEqual({ A: '1' });
    expect(late(read, notes, {})).toBeUndefined();
  });
});

describe('a name', () => {
  it('that a live app has is not given to a new one, and its secrets even less', () => {
    const makes = (doc: Doc) => {
      doc.repositories = { mail: family({ latest: app('2') }) };
    };
    const newest = {
      repositories: { mail: family({ latest: app('1', 'key-1', { secrets: { TOKEN: 'x' } }) }) },
      deletedRepositories: [record('1', 'key-1')],
    };
    expect(late({}, makes, newest)).toBeUndefined();
    const read = { machines: { m1: {} } };
    const mine = changed(read, makes);
    expect(() => mergeEntries({ read, mine, newest }, 'mine')).toThrow(LateResultRefusedError);
  });

  it('is one per app: two renames, or two restores of one record, do not leave it twice', () => {
    const renamed = changed(MAIL, rename('a'));
    expect(late(MAIL, rename('b'), renamed)).toBeUndefined();
    const read = { deletedRepositories: [record('R', 'k')] };
    const restore = (name: string) => (doc: Doc) => {
      delete doc.deletedRepositories;
      doc.repositories = { [name]: family({ latest: app('R', 'k') }) };
    };
    expect(late(read, restore('y'), changed(read, restore('x')))).toBeUndefined();
  });

  it('may have changed meanwhile: a note goes to the app, and a delete of the old name is refused', () => {
    const renamed = changed(MAIL, rename('a'));
    const notes = (doc: Doc) => {
      doc.repositories.mail.tags.latest.secrets = { A: '1' };
      doc.state.repos.mail.latest.registryPort = 5000;
    };
    const merged = late(MAIL, notes, renamed);
    expect(merged?.repositories).toEqual({
      a: family({ latest: app('1', 'key-1', { secrets: { A: '1' } }) }),
    });
    expect(merged?.state.repos).toEqual({ a: { latest: { networkId: 7, registryPort: 5000 } } });
    const deletes = (doc: Doc) => {
      doc.deletedRepositories = [record('1', 'key-1', { name: 'mail', deletedAt: NOW })];
      delete doc.repositories;
      delete doc.state;
    };
    expect(late(MAIL, deletes, renamed)).toBeUndefined();
    expect(late(MAIL, deletes, MAIL)?.repositories).toBeUndefined();
  });

  it('takes along what others noted meanwhile when it changes', () => {
    const noted = changed(MAIL, (doc) => {
      doc.repositories.mail.tags.latest.secrets = { A: '1' };
    });
    expect(late(MAIL, rename('a'), noted)?.repositories).toEqual({
      a: family({ latest: app('1', 'key-1', { secrets: { A: '1' } }) }),
    });
  });

  it('stands for a tag that is there: a copy that a rename leaves behind becomes the main one', () => {
    const copied = changed(MAIL, (doc) => {
      doc.repositories.mail.tags.test = app('2');
    });
    const merged = late(MAIL, rename('a'), copied);
    expect(merged?.repositories).toEqual({
      mail: { ...family({ test: app('2') }), grand: 'test' },
      a: family({ latest: app('1') }),
    });
  });
});

describe('one GUID under two names, as an older rdc could leave it', () => {
  const TWICE: Doc = {
    repositories: { a: family({ latest: app('1') }), b: family({ latest: app('1') }) },
  };
  const without = (name: string) => (doc: Doc) => {
    delete doc.repositories[name];
  };
  const noted = (name: string) =>
    changed(TWICE, (doc) => {
      doc.repositories[name].tags.latest.secrets = { S: 'theirs' };
    });

  it('is two entries: a removal takes the one it names, and a note of others stays at its own', () => {
    expect(late(TWICE, without('a'), TWICE)).toEqual(changed(TWICE, without('a')));
    expect(late(TWICE, without('a'), noted('b'))).toEqual(changed(noted('b'), without('a')));
    // Each writer removed one of the two: the key stays, and the later one hears it.
    expect(late(TWICE, without('b'), changed(TWICE, without('a')))).toBeUndefined();
  });

  it('is refused another name for one of them while others noted something there', () => {
    const renames = (doc: Doc) => {
      doc.repositories.c = doc.repositories.a;
      delete doc.repositories.a;
    };
    expect(Object.keys(late(TWICE, renames, noted('b'))?.repositories)).toEqual(['b', 'c']);
    expect(late(TWICE, renames, noted('a'))).toBeUndefined();
  });
});

it('a contradicting note on the runtime of an app stays as others wrote it, and the app is named', () => {
  const note = (doc: Doc, registryPort: number, more: Json = {}) => {
    Object.assign(doc.state.repos.mail.latest, { registryPort, ...more });
  };
  const read = changed(MAIL, (doc) => note(doc, 1));
  const newest = changed(MAIL, (doc) => note(doc, 2));
  const mine = changed(MAIL, (doc) => note(doc, 3, { head: 'x' }));
  expect(mergeWriteIntents(newest, diffSections(read, mine), read)).toEqual({
    sections: changed(newest, (doc) => note(doc, 2, { head: 'x' })),
    leftOut: ['mail:latest'],
  });
});

it('a run that gives an app another disk key hears that, and not that others changed something', () => {
  const rekeys = changed(MAIL, (doc) => {
    doc.repositories.mail.tags.latest.credential = 'new';
  });
  const save = () => mergeWriteIntents(MAIL, diffSections(MAIL, rekeys), MAIL);
  expect(save).toThrow(/would give "mail:latest" another disk key/);
  expect(save).not.toThrow(/while this command ran|"new"/);
});

describe('the answer to a run before it calls a machine', () => {
  it('is that its change is not saved when one of its notes was left out', () => {
    const saved = { ok: true as const, version: 7 };
    expect(beforeMachineCall(saved)).toBe(saved);
    expect(beforeMachineCall({ ...saved, leftOut: ['mail:latest'] })).toEqual({
      ok: false,
      message: expect.stringContaining('"mail:latest"'),
    });
  });
});

it('what a deleted app left under its name goes, though others have removed its entry first', () => {
  const deletes = (doc: Doc) => {
    delete doc.repositories;
    delete doc.state;
  };
  const { state } = MAIL;
  const other = { shop: family({ latest: app('S') }) };
  expect(late(MAIL, deletes, { repositories: other, state })).toEqual({ repositories: other });
});

describe('a place', () => {
  const to = (machine: string) => (doc: Doc) => {
    doc.repositories.mail.placement = { machine };
  };
  const copies = (doc: Doc) => {
    doc.repositories.mail.tags.test = app('2');
  };

  it('is not said of a copy that was made meanwhile on the old machine, nor the other way round', () => {
    expect(late(MAIL, to('m2'), MAIL)?.repositories.mail.placement).toEqual({ machine: 'm2' });
    expect(late(MAIL, to('m2'), changed(MAIL, copies))).toBeUndefined();
    expect(late(MAIL, copies, changed(MAIL, to('m2')))).toBeUndefined();
  });

  it('that changed meanwhile keeps the entry: a delete ran on the old machine', () => {
    const deletes = (doc: Doc) => {
      delete doc.repositories;
      delete doc.state;
    };
    expect(late(MAIL, deletes, changed(MAIL, to('m2')))).toBeUndefined();
  });
});

describe('a network ID', () => {
  const taken =
    (name: string, placement: Json, networkId = 2816) =>
    (doc: Doc) => {
      doc.repositories = { ...doc.repositories, [name]: family({ latest: app(name) }, placement) };
      const repos = { ...doc.state?.repos, [name]: { latest: { networkId } } };
      doc.state = { ...doc.state, repos };
    };
  const m1 = { machine: 'm1' };

  it('is one per machine, and a named datastore can lie on any of them', () => {
    const newest = changed({}, taken('mail', m1));
    expect(late({}, taken('shop', m1), newest)).toBeUndefined();
    expect(late({}, taken('shop', { datastore: 'fast' }), newest)).toBeUndefined();
    expect(late({}, taken('shop', { machine: 'm2' }), newest)).toBeDefined();
  });

  it('does not come twice to one machine by a late move', () => {
    const read = changed(changed({}, taken('mail', m1)), taken('shop', { machine: 'm2' }));
    const moves = (doc: Doc) => {
      doc.repositories.shop.placement = { machine: 'm3' };
    };
    const moved = changed(read, (doc) => {
      doc.repositories.mail.placement = { machine: 'm3' };
    });
    expect(late(read, moves, moved)).toBeUndefined();
  });

  it('that is taken is left out where the run noted nothing else of the app', () => {
    const read = changed(changed({}, taken('mail', m1, 1)), taken('shop', m1, 2));
    const newest = changed(read, (doc) => {
      doc.state.repos.mail.latest.networkId = 9;
    });
    const mine = changed(read, (doc) => {
      doc.state.repos.shop.latest.networkId = 9;
    });
    const merged = mergeWriteIntents(newest, diffSections(read, mine), read);
    expect(merged).toEqual({ sections: newest, leftOut: ['shop:latest'] });
  });
});

describe("a person's own command", () => {
  const secret = (value: string) => (doc: Doc) => {
    doc.repositories.mail.tags.latest.secrets = { A: value };
  };

  it('may give a name to another app that others have freed meanwhile', () => {
    const takes = changed(MAIL, (doc) => {
      doc.repositories.mail.tags.latest = app('2');
      doc.state.repos.mail.latest = { networkId: 8 };
    });
    const versions = { read: MAIL, mine: takes, newest: changed(MAIL, rename('a')) };
    const merged = mergeEntries(versions, 'mine');
    expect(merged.sections.repositories).toEqual({
      a: family({ latest: app('1') }),
      mail: family({ latest: app('2') }),
    });
    expect(merged.stayed).toEqual([{ from: 'mail:latest', to: 'a:latest' }]);
    // A run that answers late removed the app there, for all anybody can tell.
    expect(() => mergeEntries(versions, 'refuse')).toThrow(LateResultRefusedError);
  });

  it('keeps its value where two contradict, and says where', () => {
    const versions = {
      read: MAIL,
      mine: changed(MAIL, secret('mine')),
      newest: changed(MAIL, secret('theirs')),
    };
    const merged = mergeEntries(versions, 'mine');
    expect(merged.kept).toEqual(['/repositories/mail/tags/latest/secrets/A']);
    expect(merged.sections).toEqual(versions.mine);
    expect(() => mergeEntries(versions, 'refuse')).toThrow(/"mail:latest".*secrets/s);
  });
});

describe('the settings a change was made on', () => {
  const NONE: RunSettings = { saves: new Map() };
  const never = () => Promise.reject(new Error('not asked for'));

  it('are the run’s own after a save, and never the copy of the store', async () => {
    const v5 = { repositories: { mail: family({ latest: app('1') }) } };
    const v6 = { repositories: { mail: family({ latest: app('1'), test: app('2') }) } };
    const notes = (value: string) => (doc: Doc) => {
      doc.repositories.mail.tags.latest.secrets = { A: value };
    };
    const cut = { version: 5, sections: v5 };
    const first = diffSections(v5, changed(v5, notes('1')));
    const v7 = mergeWriteIntents(v6, first, v5).sections;
    const own = settingsAfterSave(cut, first);
    const second = diffSections(own, changed(own, notes('2')));
    const v8 = mergeWriteIntents(v7, second, own).sections;
    const saves = new Map([
      [7, own],
      [8, settingsAfterSave({ version: 7, sections: own }, second)],
    ]);
    // The run never heard of 8, so it says the second change once more.
    const read = await settingsReadBy({ baseVersion: 7, base: 'saved' }, { cut, saves }, never);
    expect(mergeWriteIntents(v8, second, read.sections).sections).toEqual(v8);
    expect(Object.keys((v8 as Doc).repositories.mail.tags)).toEqual(['latest', 'test']);
  });

  it('are refused when this client did not make that save', async () => {
    const wanted = settingsReadBy({ baseVersion: 7, base: 'saved' }, NONE, () =>
      Promise.resolve({})
    );
    await expect(wanted).rejects.toThrow('Version 7 of the settings');
  });

  it('are the store’s before the first save, although the client saved that version for the run', async () => {
    const saves = new Map([[7, { machines: { own: {} } }]]);
    const store = { machines: { own: {}, other: {} } };
    const read = { baseVersion: 7, base: 'read' as const };
    const fetched = await settingsReadBy(read, { saves }, () => Promise.resolve(store));
    expect(fetched.sections).toEqual(store);
    await expect(settingsReadBy(read, NONE, never)).rejects.toThrow('not asked for');
  });
});
