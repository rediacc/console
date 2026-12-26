---
title: "Merge and clean up commits"
description: "Merge one fork or commit into another without mutating a live repository, then collect unreachable commits and check refs."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: en
---

# Merge and clean up commits

`rdc repo merge` brings a source commit or fork into a target working fork. The result is built in a copy and swapped in, so an interrupted merge leaves the original target intact. `rdc repo gc` and `rdc repo admin fsck` keep the commit store tidy. For the model behind commits and branches, see [Git-like branching](/en/docs/repo-branching).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Option | Description |
|---|---|
| `--from <source>` | Source commit or fork. Required |
| `--force` | Shut down a mounted or running target first, then merge. Without it, such a target is refused |
| `--resolve <ours\|theirs>` | Per-file three-way merge. Files changed on both sides keep the target's version (`ours`) or take the source's (`theirs`) |
| `--base <guid>` | Common ancestor for the three-way merge. Defaults to the source commit's parent, or the target's current commit |

Without `--resolve`, the merge takes the whole source image, so the target becomes the source. With `--resolve`, files changed on one side only are taken from that side, and files changed on both sides follow the flag. Conflicting paths are reported:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Resolution works on whole files. It produces no line-level hunks or conflict markers.

## Collect unreachable commits

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

A commit is reachable when a branch tip or `HEAD` leads to it through the parent chain. `gc` lists the commits on the machine that no ref reaches and deletes them only with `--apply`. A mounted commit or a working fork is never collected. Neither is the data that a promote has replaced: `gc` lists these `pre-promote-` entries separately, and `rdc repo delete <name>:pre-promote-<date>` deletes one that is not needed any more. Always write the part after the colon: without it, the name means the app itself. The command is then refused while the config holds a fork of the app, and otherwise it deletes the app.

## Check refs

```bash
rdc repo admin fsck -m server-1
```

`fsck` is read-only. It reports dangling refs (a branch or `HEAD` pointing at a commit that is not on the machine) and orphan commits (commits no ref reaches). To delete orphan commits, look at the preview of `rdc repo gc -m server-1` first, then add `--apply`.

## Related

- [Git-like branching](/en/docs/repo-branching)
- [rdc repo diff](/en/docs/repo-diff)
