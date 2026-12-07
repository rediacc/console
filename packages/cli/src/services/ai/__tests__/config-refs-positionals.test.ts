/**
 * A command's first positional is not always a repository: `repo checkout <commit-or-branch-ref>`
 * names a branch (or a commit) and takes the repository from `--from`. The AI tool path's config
 * check (config-refs.ts `unknownRefProblem`) must read the repository from the field the command
 * declares as its repo, never the branch name.
 */

import { getCommand } from "@rediacc/shared/cli-contract";
import type { RdcConfig } from "@rediacc/shared/config-schema";
import { listProxyTools } from "@rediacc/shared/mcp/registry";
import { describe, expect, it } from "vitest";
import { unknownRefProblem } from "../config-refs.js";
import { checkedCommandOf } from "../tools.js";

const config = {
  schemaVersion: 3,
  id: "00000000-0000-4000-8000-0000000000cd",
  version: 1,
  resources: {
    machines: { m1: { ip: "10.1.1.1", user: "root", port: 22 } },
    repositories: {
      shop: {
        grand: "latest",
        placement: { machine: "m1" },
        tags: {
          latest: { repositoryGuid: "11111111-1111-4111-8111-111111111111" },
          fork1: {
            repositoryGuid: "22222222-2222-4222-8222-222222222222",
            grandGuid: "11111111-1111-4111-8111-111111111111",
          },
        },
      },
    },
  },
  encryption: { mode: "plaintext" },
} as unknown as RdcConfig;

function spec(name: string) {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry)
    throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

describe("repo checkout through the AI tool path", () => {
  it("checks a branch name against --from, not as a repository name", () => {
    const checked = checkedCommandOf(
      spec("repo_checkout"),
      { "commit-or-branch-ref": "main", from: "shop:fork1", tag: "w1" },
      config,
    );
    expect(checked).toHaveProperty("command");
  });

  it("still refuses a --from fork the config does not hold", () => {
    const checked = checkedCommandOf(
      spec("repo_checkout"),
      { "commit-or-branch-ref": "main", from: "shop:nope", tag: "w1" },
      config,
    );
    expect(checked).toMatchObject({
      reason: expect.stringMatching(/"shop:nope"/),
    });
  });
});

describe("every command whose positional is registered as a repository", () => {
  it("names a positional that holds a repository ref, so the config check never reads a branch or a GUID as a name", () => {
    const entry = getCommand("repo checkout");
    expect(entry?.repoPositional).toBeNull();
    expect(entry?.repoOption).toBe("from");
  });

  it("control: repo promote binds its fork-ref positional, and an unknown fork is refused", () => {
    const entry = getCommand("repo promote");
    if (!entry) throw new Error("repo promote missing");
    expect(
      unknownRefProblem(
        entry,
        {},
        { [entry.repoPositional ?? ""]: "shop:fork1" },
        config,
      ),
    ).toBeUndefined();
    expect(
      unknownRefProblem(
        entry,
        {},
        { [entry.repoPositional ?? ""]: "shop:zz" },
        config,
      ),
    ).toMatch(/"shop:zz"/);
  });

  it("admits an orphan image ref, which names no repository of the config", () => {
    const entry = getCommand("repo admin orphan delete");
    if (!entry) throw new Error("orphan delete missing");
    const orphan = "33333333-3333-4333-8333-333333333333@m1";
    expect(
      unknownRefProblem(
        entry,
        {},
        { [entry.repoPositional ?? "ref"]: orphan },
        config,
      ),
    ).toBeUndefined();
  });
});
