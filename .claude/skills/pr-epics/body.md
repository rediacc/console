# body: the managed block in the PR description

    PYTHONPATH=.ci python3 -m rediacc_ci.pr.sync_epic_block <pr> <branch>

Reads `agent/pr/<branch>.md` and rebuilds the block between

    <!-- worklist-epics:begin -->
    <!-- worklist-epics:end -->

`scripts/gates/check-pr-epic-block.ts` fails when the block is missing or does not match the snapshot, so a stale publish is a red gate by design.

## Rebuilt, never appended

The idiom is the one from `.claude/hooks/post-bash/refresh_pr_body.py`, exact-line equality with the markers alone on their own lines:

    $0 == b { skip = 1; next }
    $0 == e { skip = 0; next }
    !skip   { print }

Strip then append. Appending grows a duplicate block on every push instead of updating one.

## The marker pair must stay distinct

Two writers already append blocks at the end of a body: `refresh_pr_body.py`'s `pushed-head`, and humans. Sharing markers with `refresh_pr_body.py` is fatal, because that hook rewrites the **whole** body on every push. So the epic block must tolerate being relocated to the end, and
must never reuse another writer's markers. Human prose between blocks survives both; that is part of what the test asserts.

## Item text can break the block

An item whose own text contains `-->` would close the block early and truncate everything after it in the PR body. This is not hypothetical: the worklist item for this very feature contains both delimiters, because it describes them.
`wl_epic.neutralize()` inserts a zero-width space into `<!--` and `-->` before
rendering. Do not bypass it, and do not "clean up" the odd-looking replacement.

## Do not hand-edit the block

`.claude/rediacc_hooks/guards/block_raw_pr_body_edit.py` refuses a `gh pr edit --body` or a `gh api .../pulls/<n> -X PATCH -F body=@<file>` whose body does not carry every generated marker (the PATCH form is the one to use for prose edits, since `block_adhoc_sanctioned.py` refuses `gh pr edit --body` outright; give the file by its literal path, because a path behind a shell variable is
unreadable to the guard and refused). Regenerate from the snapshot instead: a hand-written block is one the gate will diff against the store and reject, and the round trip is slower than republishing.
