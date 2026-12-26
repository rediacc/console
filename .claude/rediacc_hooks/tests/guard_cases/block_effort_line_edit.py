"""The test tables of `block_effort_line_edit`, kept out of the guard so a hook call imports no test data; the guard forwards each name here through `guards.tables`. Every row names a file under `/r`, which does not exist, so the text the call would leave is judged against an empty file; the cases that need a QUEUE.md on disk live in `test-block_effort_line_edit.py`."""

EDGE_CASES = [
    [
        "a Write of QUEUE.md with an off line",
        {
            "tool_name": "Write",
            "tool_input": {"file_path": "/r/agent/plans/QUEUE.md", "content": "effort: off\n"},
        },
    ],
    [
        "a Write of the marker",
        {
            "tool_name": "Write",
            "tool_input": {"file_path": "/r/.git/rediacc-stop-off.json", "content": "{}\n"},
        },
    ],
    [
        "a Write of QUEUE.md with no effort line",
        {
            "tool_name": "Write",
            "tool_input": {"file_path": "/r/agent/plans/QUEUE.md", "content": "# Queue\n"},
        },
    ],
    [
        "a Write of another file naming effort",
        {
            "tool_name": "Write",
            "tool_input": {"file_path": "/r/notes.md", "content": "effort: off\n"},
        },
    ],
    ["no path", {"tool_name": "Write", "tool_input": {"content": "effort: off\n"}}],
]
