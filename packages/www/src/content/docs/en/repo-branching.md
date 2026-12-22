---
title: "Git-like branching"
description: "Treat forks as git commits: freeze a fork into an immutable commit, name branches, check commits out into writable forks and walk history."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: en
---

# Git-like branching

Rediacc turns instant forks into a git-like history. A **commit** is a frozen, byte-stable fork that refuses to mount. A **branch** is a name that points at a commit. `rdc repo checkout` turns a commit back into a writable fork, and `rdc repo merge` combines two lines of history.

The machine holds the commits. The local CLI config holds the branch names, `HEAD` and the reflog, which is the same split git makes between objects and refs.

## When to use it

- Freeze a fork worth keeping, such as the result of an AI agent run in a fork of production, and name it.
- Commit before a risky migration to get a rollback point that cannot change.
- Diff any two commits with [`rdc repo diff`](/en/docs/repo-diff).
- Merge a reviewed line of work back with [`rdc repo merge`](/en/docs/repo-branching-merge).

A plain `rdc repo fork` is enough for a throwaway copy. Commits pay off when a state is worth naming or shipping.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

The fork must be mounted. The commit records message, author, time and parent, and the working fork carries on unchanged. Committing an immutable repository is refused: check it out into a writable fork first.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

This only records a name in the local config. The fork needs at least one commit.

## Check out

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

The first form checks out a commit by its whole GUID, which `rdc repo commit` prints. A shortened GUID is not found. With `--from`, the first argument is a branch name on that working fork. Checkout is near-instant at any repository size.

## Walk the history

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` reads the parent chain recorded at commit time without mounting anything, newest first. The JSON result has `success`, `start` and an `entries` array. Each entry has `guid`, `parent`, `immutable`, and, when set, `message`, `author` and `committed_at`.

## Immutable forks

`rdc repo fork --immutable` creates a frozen fork in one step, without a separate commit. It is useful as a base that must be identical on two machines for [delta transfer](/en/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limitations

- Branch names, `HEAD` and the reflog live in the local config, not on the machine. Pushing a commit ships the commit, not the branch name.
- A commit cannot be mounted. Check it out to run or edit it.
- History is a single parent chain. `log` stops at a commit whose metadata is missing on the queried machine.

## Related

- [Merge and clean up](/en/docs/repo-branching-merge)
- [Delta push and pull](/en/docs/repo-branching-delta)
- [rdc repo diff](/en/docs/repo-diff)
- [Repositories](/en/docs/repositories)
- [Branching tutorial](/en/docs/tutorial-branching)
