"""The test tables of `block_idle_with_ready_work`; the guard forwards each name here through `guards.tables`."""

import json
import pathlib

ORDER_TEXT = (
    "READY WORK UNSTAFFED (blocks at every effort level).\n"
    "STAFF READY WORK: 1 cluster(s) and 0 live target(s) of round feedf00d's survey s.md have ready work."
)


def _world(doc):
    def build(path):
        pathlib.Path(path).mkdir(parents=True, exist_ok=True)
        (pathlib.Path(path) / "staffing.json").write_text(json.dumps(doc))
        return path

    return build


FIXTURES = {
    "staffing-owed": _world({"order": ORDER_TEXT}),
    "staffing-none": _world({"order": ""}),
    "staffing-paused": _world({"order": ORDER_TEXT, "paused": True}),
}


# Every world pins WL_STAFFING_STATE: an unpinned one would read the live queue, the survey and the roster, and its answer would be this machine's.
ENVS: list[tuple[str, dict[str, str], dict[str, str]]] = [
    ("default", {"WL_STAFFING_STATE": "{FIXTURE:staffing-none}"}, {}),
    ("owed", {"WL_STAFFING_STATE": "{FIXTURE:staffing-owed}"}, {}),
    ("paused", {"WL_STAFFING_STATE": "{FIXTURE:staffing-paused}"}, {}),
]


def _yield(session):
    return {"tool_name": "Yield", "tool_input": {}, "session_id": session}


EDGE_CASES = [
    ("a wait of a session", _yield("0000cafe-1111-2222-3333-444455556666")),
    ("a payload with no session", {"tool_name": "Yield", "tool_input": {}}),
]
