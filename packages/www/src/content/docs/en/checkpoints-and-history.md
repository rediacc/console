---
title: "Checkpoints and history"
description: "What a checkpoint saves, how to read history and changes, how to go back on a new copy, and what each checkpoint costs on your plan."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: en
proofs:
  - id: commit-handler
    ref: packages/cli/src/commands/repo-branching.ts#handleCommit
    hash: cf619efe68c6
  - id: checkpoint-record
    ref: agent:repository_commit.go#runRepositoryCommit
    hash: f97e529aeb9a
  - id: log-handler
    ref: packages/cli/src/commands/repo-branching.ts#handleLog
    hash: 607b0cc7e0b5
  - id: diff-command
    ref: packages/cli/src/commands/repo-diff.ts#runDiff
    hash: 552b919d0669
  - id: changed-files
    ref: agent:repository_diff.go#repositoryDiffCmd
    hash: 7fdab1f4b699
  - id: checkout-handler
    ref: packages/cli/src/commands/repo-branching.ts#handleCheckout
    hash: cabfdde2fa56
  - id: promote-handler
    ref: packages/cli/src/commands/repo-promote.ts#handleRepoPromote
    hash: 401a54315f0a
  - id: merge-handler
    ref: packages/cli/src/commands/repo-branching.ts#handleMerge
    hash: 34680ac35e76
  - id: gc-handler
    ref: packages/cli/src/commands/repo-maintenance.ts#handleGc
    hash: a20aa800c3ae
  - id: branch-handler
    ref: packages/cli/src/commands/repo-branching.ts#handleBranch
    hash: aa0891a904e4
  - id: checkpoint-mcp-tools
    ref: packages/cli/src/config/command-metadata.ts#region:checkpoint-mcp-tools
    hash: 6df18c2613a5
  - id: issuance-slot
    ref: private/account/src/services/subscription.service.ts#SubscriptionService.claimRepoLicenseIssuanceSlot
    hash: b738bfd6eba8
  - id: original-repository
    ref: private/account/src/services/repository-count.service.ts#isOriginalRepository
    hash: 3a9c8d98e059
  - id: free-license-limits
    ref: packages/shared/src/subscription/onprem-free-tier.ts#ONPREM_FREE_TIER_LIMITS
    hash: '276629825595'
---

# Checkpoints and history

A **checkpoint** is a saved state of a whole repository: the application, its database and its files, together. `rdc repo commit` takes one in a moment at any repository size, because a checkpoint shares all unchanged data with the working copy. Checkpoints give an operator, or an AI agent working for one, a history to read, a way to see what changed, and a safe way to go back.

## What a checkpoint is

<!-- proof: commit-handler, checkpoint-record -->

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

The working copy must be mounted, and it can be running. The checkpoint records a message, an author, the time and its parent checkpoint, so checkpoints form a history. The working copy carries on unchanged. The command prints the checkpoint's GUID and records in the local config where the checkpoint lives.

A checkpoint is read-only. It cannot be mounted or started, and nothing can change it later, which is what makes it a reliable point to return to. To run or edit one, check it out into a new copy (see [Go back](#go-back)).

## Crash-consistent

<!-- proof: checkpoint-record -->

A checkpoint of a running application is crash-consistent: it holds what a sudden power cut would leave on disk. Databases with a journal or write-ahead log (PostgreSQL, MySQL, SQLite and most others) recover from that state on their next start, as they would after a power cut. Writes still in the application's memory are not in the checkpoint. For a fully quiet state, stop the application with `rdc repo down` before committing.

## Read the history

<!-- proof: log-handler -->

```bash
rdc repo log my-app:work
```

`log` lists the checkpoints behind a working copy, newest first, with each message, author and time. It reads only the history records, so it unlocks nothing and stays fast however many checkpoints there are.

## See what changed

<!-- proof: diff-command, changed-files -->

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` lists the files that were added, modified, deleted or renamed between two related states, such as a checkpoint and the working copy, or two checkpoints. It works without reading the repository's data, so its cost follows the size of the change rather than the size of the repository. `--content <path>` shows a line diff of one text file. See [rdc repo diff](/en/docs/repo-diff) for every option.

## Go back

<!-- proof: checkout-handler, promote-handler -->

Going back never overwrites anything. `checkout` copies a checkpoint into a **new** writable copy, and the working copy and every checkpoint stay as they were:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

The first argument is a branch name on the working copy (see [Branch names](#branch-names)) or, without `--from`, the whole GUID of a checkpoint, as `rdc repo commit` and `rdc repo log` print it. Written as `<guid>@<machine>`, it also names the machine that holds the checkpoint. Start the new copy, check it, and keep or delete it. When it should replace production, `rdc repo promote my-app:rollback-test` makes it the production repository. Promote is destructive, since it replaces what production holds, so it changes a grand repository and always asks for approval, a passkey tap when the config is in [Config Storage](/en/docs/config-storage).

## Merge

<!-- proof: merge-handler -->

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Merging is coarse by design. Without `--resolve`, the target takes the whole source state. With `--resolve ours` or `--resolve theirs`, files changed on one side come from that side, and files changed on both sides are taken whole from the side the flag names. There are no line-level merges and no conflict markers. See [Merge and clean up](/en/docs/repo-branching-merge).

## Clean up

<!-- proof: gc-handler -->

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nothing is removed automatically: there is no retention policy. A checkpoint takes disk only for the data that changed after it, but that adds up, so storage grows with every checkpoint until `gc` runs. `gc` deletes the checkpoints that no branch name and no `HEAD` reach, and only with `--apply`. It leaves alone what a promote has replaced, the entries tagged `pre-promote-`.

## Branch names

<!-- proof: branch-handler -->

```bash
rdc repo branch my-app:work --branch before-migration
```

A branch name points at the latest checkpoint of a working copy, so `checkout` can name it instead of a GUID. Branch names, `HEAD` and the record of past positions live in the local CLI config, not on the machine, the same split git makes between objects and refs. Pushing a checkpoint to another machine ships the checkpoint, not its branch names.

## For AI agents

<!-- proof: checkpoint-mcp-tools -->

The [MCP server](/en/docs/ai-agents-mcp) offers the same operations as tools: `repo_commit`, `repo_log`, `repo_diff` and `repo_checkout`. An agent can take a checkpoint before a risky step, read what its work changed, and start again from a checkpoint on a new copy, without touching production. Changing a production repository stays refused unless a human opts in; see [AI agent safety](/en/docs/ai-agents-safety).

## What a checkpoint costs

<!-- proof: issuance-slot, original-repository, free-license-limits -->

Each checkpoint is a new repository with its own license, and so is each checkout.

- **With an account** (Free account or a paid plan), each checkpoint and each checkout uses one server setup from the plan's monthly allowance. The [plan limits](/en/docs/subscription-licensing) list the setups per month. One checkpoint uses exactly one setup, and renewing its license later uses none.
- **Checkpoints do not count toward the repository limit.** The limit counts original repositories only, so a long history never pushes a plan over it.
- **Without an account** (the Free license), each checkpoint and each checkout uses one of the 3 free licenses a machine may hold at a time, each valid for 48 hours.

More checkpoints are one reason to move to a paid plan: the larger setup allowance covers frequent checkpoints, for example one before every agent run.

**Related:** [Git-like branching](/en/docs/repo-branching), [rdc repo diff](/en/docs/repo-diff), [Branching tutorial](/en/docs/tutorial-branching), [AI agent safety](/en/docs/ai-agents-safety).
