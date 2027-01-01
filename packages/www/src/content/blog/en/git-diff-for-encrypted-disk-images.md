---
title: "See What an AI Agent or a Teammate Changed in a Running App, Before Accepting It"
description: "rdc repo diff lists every file a fork changed, in git status grammar, so a change to a running app gets a review before it reaches production."
author: Rediacc
publishedDate: 2026-05-28
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: en
audience: "Teams that let AI agents or teammates change copies of production and need to review the result before it goes live"
readerProblem: "After an agent or a colleague works on a copy of a running app, nobody can say exactly which files, settings or data changed."
benefit: "A git-style file list of everything a fork changed, at a cost that follows the size of the change, not the size of the app."
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
---

> **TL;DR.** Teams that let an AI agent or a colleague work on a copy of production face the same question at the end: what exactly changed? `rdc repo diff` answers it with the file list git users already read (A, M, D, R), and its cost follows the change, so a 1 GB and a 100 GB app with the same edits take the same time.

## The problem

A fork of a running app is the safe place for a risky change: an AI agent tries a fix, a teammate tests an upgrade, a restore lands for a check. The hard part comes after. Before anything goes back to production, someone has to know what the work touched.

Without a diff, the options are poor. Mount both copies and compare every file by hand, which takes longer as the app grows. Trust the agent's own summary, which is a claim, not evidence. Or skip the review and promote, which is how a "small fix" ships a changed config nobody saw.

## What changes

- **A review step for running infrastructure.** Fork is the branch; diff is the review. The change set is visible before it is accepted.
- **Familiar output.** Added, modified, deleted and renamed files in the `git status --short` grammar, plus per-file sizes and text diffs on request.
- **Cost follows the change.** The command compares what the two copies do not share, so a small change on a large app stays fast.
- **Safe to run anywhere.** The diff is read-only and runs on the machine that holds both copies.

The [repo diff reference](/en/docs/repo-diff) has every option.

## What it looks like

An agent forked the `orders` app, applied a fix in the fork and stopped. The review starts with one command:

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

For the agent itself, the same result as JSON, so it can report its own change set before asking for approval:

```bash
rdc repo diff orders:fix-checkout -o json
```

Other views serve the same review:

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### Agent review

An agent that shows its diff before it promotes is one a team can let near production. The blast radius is inspectable, not asserted. A reviewer reads the list, opens the text diffs that matter, and approves or deletes the fork.

### Recovery rehearsal

The same command checks a restore without touching production. Restore a backup into a separate copy, then diff it against the live app. The list shows whether the restore brought back the expected file set and what has drifted since the backup. For a scheduled check that a backup restores at all, `rdc backup verify orders --restore-test` does the round trip and deletes the copy ([verify backups](/en/docs/backup-restore-verify)).

## Proof

- **Size does not set the time.** The cost follows the number of changed blocks, so a 1 GB and a 100 GB repository with the same edits take the same time ([repo diff reference](/en/docs/repo-diff)).
- **One file in a 1 GB repository.** The output above comes from a real run on a 1 GB test repository (renamed `orders` here) with one edited file. The diff reported exactly that file.
- **Accurate by default.** Each file flagged as changed is confirmed by comparing its content on both sides. `--fast` skips the confirmation when speed matters more than a rare false positive.

## Limits

- **Related copies only.** Both sides must share an ancestor, such as a fork and its parent. Two unrelated repositories cannot be compared, the same way `git diff` between unrelated histories means little.
- **Text diffs only.** `--content` shows a unified diff for text files. Binary files report `Binary files differ`.
- **Renames follow file identity.** A file that is deleted and recreated under a new name shows as one deletion and one addition, not a rename.
- **Heavy churn slows it down.** A filesystem that has seen heavy random writes takes longer to scan, seconds instead of milliseconds, even when few bytes changed. It is still independent of the app's size.

## Next step

Fork an app, change one file and run the diff, following the [repo diff reference](/en/docs/repo-diff).
