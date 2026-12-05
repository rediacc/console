/**
 * Leaf-level 3-way merge of config documents (PLAN-config-change-awareness.md D1).
 *
 * A conflict's `undefined` side means "absent": the key does not exist on that side.
 */

import { describe, expect, it } from "vitest";
import { CONFIG_KEYED_LISTS, merge3, resolve } from "../merge3.js";

const machine = (host: string, extra: Record<string, unknown> = {}) => ({
  ip: host,
  user: "root",
  port: 22,
  ...extra,
});

const doc = (
  machines: Record<string, unknown>,
  rest: Record<string, unknown> = {},
) => ({
  schemaVersion: 3,
  resources: { machines },
  ...rest,
});

describe("merge3: leaves", () => {
  it("keeps disjoint leaf edits of one machine from both sides", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({ m1: machine("10.0.0.2") });
    const remote = doc({ m1: machine("10.0.0.1", { port: 2222 }) });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({ m1: machine("10.0.0.2", { port: 2222 }) }));
  });

  it("reports the same leaf changed two ways as one conflict holding the remote value", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({ m1: machine("10.0.0.2") });
    const remote = doc({ m1: machine("10.0.0.3") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([
      {
        pointer: "/resources/machines/m1/ip",
        base: "10.0.0.1",
        local: "10.0.0.2",
        remote: "10.0.0.3",
      },
    ]);
    expect(merged).toEqual(remote);
  });

  it("takes either side when both made the same change", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const both = doc({ m1: machine("10.0.0.9") });
    const { merged, conflicts } = merge3(
      base,
      structuredClone(both),
      structuredClone(both),
    );
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(both);
  });

  it("escapes pointer segments per RFC 6901", () => {
    const base = { a: { "x/y~z": 1 } };
    const { conflicts } = merge3(
      base,
      { a: { "x/y~z": 2 } },
      { a: { "x/y~z": 3 } },
    );
    expect(conflicts.map((c) => c.pointer)).toEqual(["/a/x~1y~0z"]);
  });

  it("does not mutate its inputs", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.2") });
    const remote = doc({
      m1: machine("10.0.0.1"),
      m2: machine("10.0.0.5"),
      m3: machine("10.0.0.7"),
    });
    const snapshot = JSON.stringify([base, local, remote]);
    const { merged } = merge3(base, local, remote);
    (
      merged as { resources: { machines: Record<string, unknown> } }
    ).resources.machines.m9 = 1;
    expect(JSON.stringify([base, local, remote])).toBe(snapshot);
  });
});

describe("merge3: deletions", () => {
  it("deletes a key deleted on one side and unchanged on the other (local deletes)", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.1") });
    const remote = doc({
      m1: machine("10.0.0.1", { port: 2222 }),
      m2: machine("10.0.0.5"),
    });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({ m1: machine("10.0.0.1", { port: 2222 }) }));
  });

  it("deletes a key deleted on one side and unchanged on the other (remote deletes)", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.2"), m2: machine("10.0.0.5") });
    const remote = doc({ m1: machine("10.0.0.1") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({ m1: machine("10.0.0.2") }));
  });

  it("makes a leaf deleted on one side and changed on the other a conflict", () => {
    const base = doc({ m1: machine("10.0.0.1", { label: "a" }) });
    const local = doc({ m1: machine("10.0.0.1") });
    const remote = doc({ m1: machine("10.0.0.1", { label: "b" }) });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([
      {
        pointer: "/resources/machines/m1/label",
        base: "a",
        local: undefined,
        remote: "b",
      },
    ]);
    expect(merged).toEqual(remote);
  });

  it("makes a leaf changed locally and deleted remotely a conflict whose merged value is absent", () => {
    const base = doc({ m1: machine("10.0.0.1", { label: "a" }) });
    const local = doc({ m1: machine("10.0.0.1", { label: "b" }) });
    const remote = doc({ m1: machine("10.0.0.1") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([
      {
        pointer: "/resources/machines/m1/label",
        base: "a",
        local: "b",
        remote: undefined,
      },
    ]);
    expect(merged).toEqual(remote);
    expect(
      Object.hasOwn(
        (merged as typeof remote).resources.machines.m1 as object,
        "label",
      ),
    ).toBe(false);
  });

  it("makes a subtree deleted on one side with an inner leaf changed on the other ONE conflict at the subtree", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m2: machine("10.0.0.5") });
    const remote = doc({
      m1: machine("10.0.0.1", { port: 2222, label: "x" }),
      m2: machine("10.0.0.5"),
    });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toEqual({
      pointer: "/resources/machines/m1",
      base: machine("10.0.0.1"),
      local: undefined,
      remote: machine("10.0.0.1", { port: 2222, label: "x" }),
    });
    expect(merged).toEqual(remote);
  });

  it("makes a remote subtree deletion against a local inner change ONE conflict, never half a subtree", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.2"), m2: machine("10.0.0.5") });
    const remote = doc({ m2: machine("10.0.0.5") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts.map((c) => c.pointer)).toEqual(["/resources/machines/m1"]);
    expect(conflicts[0]?.remote).toBeUndefined();
    expect(merged).toEqual(remote);
  });

  it("deletes a key deleted on both sides", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.2") });
    const remote = doc({ m1: machine("10.0.0.1", { port: 2222 }) });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({ m1: machine("10.0.0.2", { port: 2222 }) }));
  });

  it("keeps one copy of a key added on both sides with equal values", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const remote = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(remote);
  });

  it("makes a leaf added on both sides with unequal values a conflict", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({ m1: machine("10.0.0.1", { label: "mine" }) });
    const remote = doc({ m1: machine("10.0.0.1", { label: "theirs" }) });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([
      {
        pointer: "/resources/machines/m1/label",
        base: undefined,
        local: "mine",
        remote: "theirs",
      },
    ]);
    expect(merged).toEqual(remote);
  });

  it("merges a record added on both sides leaf by leaf, a conflict only where the leaves differ", () => {
    const base = doc({});
    const local = doc({ m2: machine("10.0.0.5", { label: "mine" }) });
    const remote = doc({ m2: machine("10.0.0.5", { label: "theirs" }) });

    const { conflicts } = merge3(base, local, remote);

    expect(conflicts.map((c) => c.pointer)).toEqual([
      "/resources/machines/m2/label",
    ]);
  });

  it("keeps an emptied section as {} when the deletions came from both sides", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m2: machine("10.0.0.5") });
    const remote = doc({ m1: machine("10.0.0.1") });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({}));
    expect((merged as ReturnType<typeof doc>).resources.machines).toEqual({});
  });

  it("keeps an emptied section as {} when one side emptied it", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({});
    const remote = doc({ m1: machine("10.0.0.1") }, { renetPath: "/x" });

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(doc({}, { renetPath: "/x" }));
  });
});

describe("merge3: arrays", () => {
  const archived = (guid: string, deletedAt: string) => ({
    name: `r-${guid}`,
    tag: "latest",
    repositoryGuid: guid,
    deletedAt,
  });
  const withArchive = (list: unknown[]) => ({
    resources: { deletedRepositories: list },
  });

  it("keeps both appends of the keyed archive list and drops a removal", () => {
    const a = archived("g-a", "2026-01-01");
    const b = archived("g-b", "2026-01-02");
    const c = archived("g-c", "2026-01-03");
    const d = archived("g-d", "2026-01-04");
    const base = withArchive([a, b]);
    const local = withArchive([b, c]); // removed a, appended c
    const remote = withArchive([a, b, d]); // appended d

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(withArchive([b, d, c]));
  });

  it("drops a removal made remotely and keeps one copy of an entry both appended", () => {
    const a = archived("g-a", "2026-01-01");
    const b = archived("g-b", "2026-01-02");
    const c = archived("g-c", "2026-01-03");
    const base = withArchive([a, b]);
    const local = withArchive([a, b, c]);
    const remote = withArchive([b, c]);

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([]);
    expect(merged).toEqual(withArchive([b, c]));
  });

  it("identifies an archive entry by its GUID and deletion time", () => {
    const first = archived("g-a", "2026-01-01");
    const again = archived("g-a", "2026-02-01");
    const { merged } = merge3(
      withArchive([]),
      withArchive([first]),
      withArchive([again]),
    );
    expect(merged).toEqual(withArchive([again, first]));
  });

  it("creates the keyed list when only one side has it", () => {
    const a = archived("g-a", "2026-01-01");
    const { merged, conflicts } = merge3({ resources: {} }, withArchive([a]), {
      resources: {},
    });
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(withArchive([a]));
  });

  it("conflicts when both sides changed the same archive entry differently", () => {
    const a = archived("g-a", "2026-01-01");
    const localA = { ...a, name: "mine" };
    const remoteA = { ...a, name: "theirs" };
    const result = merge3(
      withArchive([a]),
      withArchive([localA]),
      withArchive([remoteA]),
    );
    expect(result.conflicts).toEqual([
      {
        pointer: "/resources/deletedRepositories/0",
        base: a,
        local: localA,
        remote: remoteA,
      },
    ]);
    expect(result.merged).toEqual(withArchive([remoteA]));
    expect(
      resolve(result, { "/resources/deletedRepositories/0": "local" }),
    ).toEqual(withArchive([localA]));
  });

  it("keeps the other side when only one side changed an archive entry (control)", () => {
    const a = archived("g-a", "2026-01-01");
    const edited = { ...a, name: "mine" };
    expect(
      merge3(withArchive([a]), withArchive([edited]), withArchive([a])),
    ).toEqual({
      merged: withArchive([edited]),
      conflicts: [],
    });
    expect(
      merge3(withArchive([a]), withArchive([a]), withArchive([edited]))
        .conflicts,
    ).toEqual([]);
  });

  it("conflicts when local edited an archive entry the remote removed", () => {
    const a = archived("g-a", "2026-01-01");
    const b = archived("g-b", "2026-01-02");
    const editedA = { ...a, name: "mine" };
    const result = merge3(
      withArchive([a, b]),
      withArchive([editedA, b]),
      withArchive([b]),
    );
    expect(result.conflicts).toEqual([
      {
        pointer: "/resources/deletedRepositories/1",
        base: a,
        local: editedA,
        remote: undefined,
      },
    ]);
    expect(result.merged).toEqual(withArchive([b]));
    expect(
      resolve(result, { "/resources/deletedRepositories/1": "local" }),
    ).toEqual(withArchive([b, editedA]));
    expect(resolve(result, {})).toEqual(withArchive([b]));
  });

  it("conflicts when local removed an archive entry the remote edited", () => {
    const a = archived("g-a", "2026-01-01");
    const b = archived("g-b", "2026-01-02");
    const editedA = { ...a, name: "theirs" };
    const result = merge3(
      withArchive([a, b]),
      withArchive([b]),
      withArchive([editedA, b]),
    );
    expect(result.conflicts).toEqual([
      {
        pointer: "/resources/deletedRepositories/0",
        base: a,
        local: undefined,
        remote: editedA,
      },
    ]);
    expect(result.merged).toEqual(withArchive([editedA, b]));
    expect(
      resolve(result, { "/resources/deletedRepositories/0": "local" }),
    ).toEqual(withArchive([b]));
  });

  it("keeps remote for one removed-remotely entry without dropping a local-kept sibling", () => {
    const a = archived("g-a", "2026-01-01");
    const b = archived("g-b", "2026-01-02");
    const c = archived("g-c", "2026-01-03");
    const editedA = { ...a, name: "mine" };
    const editedB = { ...b, name: "mine" };
    const result = merge3(
      withArchive([a, b, c]),
      withArchive([editedA, editedB, c]),
      withArchive([c]),
    );
    expect(result.conflicts).toHaveLength(2);
    const [pa, pb] = result.conflicts.map((x) => x.pointer);
    const keepsA = resolve(result, { [pa]: "remote", [pb]: "local" }) as {
      resources: { deletedRepositories: unknown[] };
    };
    expect(keepsA.resources.deletedRepositories).toHaveLength(2);
    expect(keepsA.resources.deletedRepositories).toContainEqual(c);
    expect(resolve(result, { [pb]: "remote", [pa]: "local" })).toEqual(
      resolve(result, { [pa]: "local", [pb]: "remote" }),
    );
    expect(resolve(result, { [pa]: "remote", [pb]: "remote" })).toEqual(
      withArchive([c]),
    );
  });

  it("removes several conflicting entries without index shifts", () => {
    const [a, b, c] = ["a", "b", "c"].map((g) =>
      archived(`g-${g}`, "2026-01-01"),
    );
    const edit = (e: typeof a) => ({ ...e, name: "theirs" });
    const result = merge3(
      withArchive([a, b, c]),
      withArchive([b]),
      withArchive([edit(a), b, edit(c)]),
    );
    expect(result.conflicts.map((x) => x.pointer)).toEqual([
      "/resources/deletedRepositories/0",
      "/resources/deletedRepositories/2",
    ]);
    expect(
      resolve(result, {
        "/resources/deletedRepositories/0": "local",
        "/resources/deletedRepositories/2": "local",
      }),
    ).toEqual(withArchive([b]));
  });

  it("registers the archive list as the config schema keyed list", () => {
    expect(Object.keys(CONFIG_KEYED_LISTS)).toEqual([
      "/resources/deletedRepositories",
    ]);
  });

  it("treats an array of objects as one atomic leaf", () => {
    const pools = (a: number, b: number) => ({
      resources: {
        clusters: {
          c1: {
            pools: [
              { name: "p1", size: a },
              { name: "p2", size: b },
            ],
          },
        },
      },
    });
    const base = pools(1, 1);
    const local = pools(2, 1);
    const remote = pools(1, 2);

    const { merged, conflicts } = merge3(base, local, remote);

    expect(conflicts).toEqual([
      {
        pointer: "/resources/clusters/c1/pools",
        base: base.resources.clusters.c1.pools,
        local: local.resources.clusters.c1.pools,
        remote: remote.resources.clusters.c1.pools,
      },
    ]);
    expect(merged).toEqual(remote);
  });

  it("takes a changed array from the only side that changed it", () => {
    const ports = (p: number[]) => ({ m: { tcpPorts: p } });
    const { merged, conflicts } = merge3(ports([1]), ports([1]), ports([1, 2]));
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(ports([1, 2]));
  });

  it("uses caller-supplied keyed lists, with * matching any segment", () => {
    const base = { teams: { t1: { members: [{ id: 1 }] } } };
    const local = { teams: { t1: { members: [{ id: 1 }, { id: 2 }] } } };
    const remote = { teams: { t1: { members: [{ id: 1 }, { id: 3 }] } } };
    const { merged, conflicts } = merge3(base, local, remote, {
      keyedLists: {
        "/teams/*/members": (e) => String((e as { id: number }).id),
      },
    });
    expect(conflicts).toEqual([]);
    expect(merged).toEqual({
      teams: { t1: { members: [{ id: 1 }, { id: 3 }, { id: 2 }] } },
    });
  });
});

describe("resolve", () => {
  it("applies keep-local and keep-remote per pointer", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m1: machine("10.0.0.2"), m2: machine("10.0.0.6") });
    const remote = doc({ m1: machine("10.0.0.3"), m2: machine("10.0.0.7") });
    const result = merge3(base, local, remote);
    expect(result.conflicts).toHaveLength(2);

    const resolved = resolve(result, {
      "/resources/machines/m1/ip": "local",
      "/resources/machines/m2/ip": "remote",
    });

    expect(resolved).toEqual(
      doc({ m1: machine("10.0.0.2"), m2: machine("10.0.0.7") }),
    );
  });

  it("applies keep-local where local is absent: the subtree is deleted", () => {
    const base = doc({ m1: machine("10.0.0.1"), m2: machine("10.0.0.5") });
    const local = doc({ m2: machine("10.0.0.5") });
    const remote = doc({
      m1: machine("10.0.0.1", { port: 2222 }),
      m2: machine("10.0.0.5"),
    });
    const result = merge3(base, local, remote);

    const resolved = resolve(result, { "/resources/machines/m1": "local" });

    expect(resolved).toEqual(doc({ m2: machine("10.0.0.5") }));
    expect(
      Object.hasOwn((resolved as typeof local).resources.machines, "m1"),
    ).toBe(false);
  });

  it("applies keep-local where remote is absent: the local leaf comes back", () => {
    const base = doc({ m1: machine("10.0.0.1", { label: "a" }) });
    const local = doc({ m1: machine("10.0.0.1", { label: "b" }) });
    const remote = doc({ m1: machine("10.0.0.1") });
    const result = merge3(base, local, remote);

    expect(
      resolve(result, { "/resources/machines/m1/label": "local" }),
    ).toEqual(local);
  });

  it("applies keep-remote where remote is absent: the leaf stays deleted", () => {
    const base = doc({ m1: machine("10.0.0.1", { label: "a" }) });
    const local = doc({ m1: machine("10.0.0.1", { label: "b" }) });
    const remote = doc({ m1: machine("10.0.0.1") });
    const result = merge3(base, local, remote);

    expect(
      resolve(result, { "/resources/machines/m1/label": "remote" }),
    ).toEqual(remote);
  });

  it("keeps the remote value for a conflict with no choice, and does not mutate the result", () => {
    const base = doc({ m1: machine("10.0.0.1") });
    const local = doc({ m1: machine("10.0.0.2") });
    const remote = doc({ m1: machine("10.0.0.3") });
    const result = merge3(base, local, remote);
    const before = JSON.stringify(result.merged);

    expect(resolve(result, {})).toEqual(remote);
    resolve(result, { "/resources/machines/m1/ip": "local" });
    expect(JSON.stringify(result.merged)).toBe(before);
  });

  it("refuses a choice for a pointer that is not a conflict", () => {
    const result = merge3({ a: 1 }, { a: 2 }, { a: 3 });
    expect(() => resolve(result, { "/b": "local" })).toThrow(/not a conflict/);
  });

  it("resolves a whole-document conflict at the root pointer", () => {
    const result = merge3(1, 2, 3);
    expect(result.conflicts.map((c) => c.pointer)).toEqual([""]);
    expect(resolve(result, { "": "local" })).toBe(2);
  });

  it("keeps a __proto__ key as data and never writes a prototype", () => {
    const base = JSON.parse('{"__proto__":{"x":1}}');
    const local = JSON.parse('{"__proto__":{"x":2}}');
    const remote = JSON.parse('{"__proto__":{"x":3}}');
    const result = merge3(base, local, remote);
    expect(result.conflicts.map((c) => c.pointer)).toEqual(["/__proto__/x"]);
    expect(Object.getPrototypeOf(result.merged)).toBe(Object.prototype);
    const doc = resolve(result, { "/__proto__/x": "local" }) as Record<
      string,
      unknown
    >;
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(Object.hasOwn(doc, "__proto__")).toBe(true);
    expect(JSON.stringify(doc)).toBe('{"__proto__":{"x":2}}');
  });
});

describe("resolve: absent list entries chosen as local (review 026b8e8a.2)", () => {
  const conflict = (pointer: string, local: string) => ({
    pointer,
    base: undefined,
    local,
    remote: undefined,
  });
  const result = {
    merged: { l: ["x"] },
    conflicts: [conflict("/l/1", "A"), conflict("/l/2", "B")],
  };

  it("keeps both entries whatever the key order of the choices", () => {
    expect(resolve(result, { "/l/1": "local", "/l/2": "local" })).toEqual({
      l: ["x", "A", "B"],
    });
    expect(resolve(result, { "/l/2": "local", "/l/1": "local" })).toEqual({
      l: ["x", "A", "B"],
    });
  });

  it("orders list entries with an unrelated conflict between them", () => {
    const withOther = {
      merged: { l: ["x"], o: 0 },
      conflicts: [
        conflict("/l/2", "B"),
        { pointer: "/o", base: 0, local: 1, remote: 2 },
        conflict("/l/1", "A"),
      ],
    };
    expect(
      resolve(withOther, { "/l/2": "local", "/o": "local", "/l/1": "local" }),
    ).toEqual({ l: ["x", "A", "B"], o: 1 });
  });
});
