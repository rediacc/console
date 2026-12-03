---
title: "rdc repo diff"
description: "Show a git-style, file-level diff between two copy-on-write forked repositories without mounting or walking both trees by hand."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: en
---

# rdc repo diff

`rdc repo diff` lists the files that changed between two related repositories: a fork and its parent, or any two repositories that share a copy-on-write ancestor. The command is read-only. It runs on the machine, and its cost follows the number of changed blocks rather than the repository size, so a 1 GB and a 100 GB repository with the same edits take the same time.

## When to use it

- See which files an AI agent touched in a fork of production before merging the change back.
- After a restore, confirm that the expected file set came back and nothing else drifted.
- Inspect the accumulated divergence of a long-lived fork.

Both sides must share a copy-on-write ancestor, so unrelated repositories cannot be compared.

## Run a diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

The positional ref is the target (new side). `--base` is the old side and defaults to the parent recorded in the local config.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` is added, `M` modified, `D` deleted and `R` renamed.

## Options

| Option | Description |
|---|---|
| `--base <ref>` | Repository to diff against |
| `--name-only` | One path per line, no status letter |
| `--stat` | Byte and block change per file, with a total |
| `--content [path]` | Unified diff of one text file. Binary files report `Binary files differ` |
| `--fast` | Skip the content confirmation. Faster, but a file can be over-reported as modified |
| `-o json` | Structured output for scripts and agents |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON output

The result is in `data` of the standard envelope ([JSON output reference](/en/docs/ai-agents-json-output)): the counts `added`, `modified`, `deleted` and `renamed`, `total_bytes_changed`, and an `entries` array. Progress goes to stderr, so stdout stays clean for `jq`.

| Entry field | Description |
|---|---|
| `status` | `A`, `M`, `D` or `R` |
| `path`, `old_path` | Path on the target side. `old_path` appears on renames |
| `type` | `file`, `dir`, `symlink` or `other` |
| `old_size`, `size` | Size in bytes on each side |
| `bytes_changed`, `blocks_changed` | Amount of changed data, rounded up to whole blocks |
| `content_changed` | Whether content changed, not only metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Metadata changes, with the old and new value alongside when true |
| `old_target`, `new_target` | Symlink targets, for changed symlinks |

## Limitations

- A rename is detected only when the same file keeps its identity. Delete and recreate shows as a deletion plus an addition.
- `--content` handles text files only.
- A heavily fragmented filesystem lengthens the run even when few bytes changed.

## Related

- [Git-like branching](/en/docs/repo-branching)
- [Repositories](/en/docs/repositories)
- [Git diff for encrypted disk images](/en/blog/git-diff-for-encrypted-disk-images)
