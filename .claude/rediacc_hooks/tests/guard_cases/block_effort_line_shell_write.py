"""The test tables of `block_effort_line_shell_write`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`. The cases that need a QUEUE.md on disk live in `test-block_effort_line_edit.py`."""

EDGE_CASES = [
    ["sed -i of the effort line", "sed -i 's/^effort: on/effort: off/' agent/plans/QUEUE.md"],
    ["echo appending an off line", "echo 'effort: off' >> agent/plans/QUEUE.md"],
    ["echo into the marker", "echo '{}' > .git/rediacc-stop-off.json"],
    ["sed -i of a Promoted line", "sed -i 's/first plan/the first plan/' agent/plans/QUEUE.md"],
    ["grep of the effort line", "grep -n '^effort:' agent/plans/QUEUE.md"],
    ["cat of the marker", "cat .git/rediacc-stop-off.json"],
]
