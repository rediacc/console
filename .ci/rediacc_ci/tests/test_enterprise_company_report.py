"""`company_report`: what ops-health is told of a company, and the comparison of its list with the registry. No request leaves the test: the transport is a function."""

from __future__ import annotations

import json
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import company_report as cr
from rediacc_ci.housekeeping import cf_inventory

ID = "c0123456789abcdef"
KEY = cf_inventory.company_id_key(ID)
NOW = "2026-12-24T10:00:00Z"
ROW = {"id": ID, "region": "eu", "state": "active", "updated_at": NOW}


def teller(answers, sent=None, env=None):
    """Answers in turn, the last one for good; an exception is raised."""

    def send(method, url, token, body):
        if sent is not None:
            sent.append((method, url, token, body))
        answer = answers.pop(0) if len(answers) > 1 else answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer

    env = {cr.INGEST_ENV: "ingest", cr.READ_ENV: "read"} if env is None else env
    return cr.Teller(env, send, lambda _seconds: None)


def tell(way, rows=None, wrote=None):
    def query(_database, sql, params):
        if sql.startswith("INSERT"):
            if wrote is None:
                raise RuntimeError("control database down")
            wrote.append(params)
            return []
        return [ROW] if rows is None else rows

    return cr.tell(query, "control-eu", ID, teller=way, now=NOW, actor="op")


OK = (200, {"ok": True, "kept": False})


def test_a_told_state_is_recorded_and_tried_again_after_an_outage():
    sent: list = []
    wrote: list = []
    assert tell(teller([OSError("x"), (502, {}), OK], sent), wrote=wrote) == "active"
    assert len(sent) == 3
    assert sent[0][3] == {"key": KEY, "region": "eu", "state": "active", "since": NOW}
    assert wrote[0][:3] == [NOW, ID, "op"]
    assert json.loads(wrote[0][3]) == {"state": "active", "since": NOW}


def test_a_later_state_that_the_registry_does_not_know_is_replaced_as_of_now():
    """The way out of a clock that ran ahead: without it every repeat fails the same way."""
    sent: list = []
    wrote: list = []
    old = "2020-01-01T00:00:00Z"
    way = teller([(200, {"ok": True, "kept": True}), OK], sent)
    assert tell(way, rows=[{**ROW, "updated_at": old}], wrote=wrote) == "active"
    assert [body["since"] for *_, body in sent] == [old, NOW]
    assert json.loads(wrote[0][3]) == {"state": "active", "since": NOW}


@pytest.mark.parametrize(
    ("way", "rows", "said", "tries"),
    [
        (teller([(503, {})]), None, "HTTP 503", 3),
        (teller([OSError("host name")]), None, "no answer (OSError)", 3),
        (teller([(401, {"error": "unauthorized"})]), None, "HTTP 401 unauthorized", 1),
        (teller([(200, {})]), None, "HTTP 200", 3),
        (teller([(200, {"ok": True, "kept": True})]), None, "a later state", 1),
        (teller([OK], env={}), None, "OPS_HEALTH_INGEST_TOKEN is not set", 0),
        (teller([OK]), [], "holds 0 rows", 0),
        (teller([OK]), [{**ROW, "state": "onboarding"}], "still onboarding", 0),
    ],
)
def test_a_state_that_is_not_taken_is_an_error_that_names_the_repeat(way, rows, said, tries):
    sent: list = []
    inner = way.send

    def send(*args):
        sent.append(args)
        return inner(*args)

    way = way._replace(send=send)
    with pytest.raises(cr.ReportError, match=re.escape(said)) as caught:
        tell(way, rows, wrote=[])
    assert "./run.sh enterprise report %s" % ID in str(caught.value)
    assert "ingest" not in str(caught.value).replace("INGEST", "")
    assert len(sent) == tries


def test_a_report_that_cannot_be_recorded_is_an_error_too():
    with pytest.raises(cr.ReportError, match="could not be recorded"):
        tell(teller([OK]))


def listed(key=KEY, region="eu", state="active"):
    return {"key": key, "region": region, "state": state, "since": NOW}


OTHER = "c1123456789abcdef"
OTHER_KEY = cf_inventory.company_id_key(OTHER)


@pytest.mark.parametrize(
    ("rows", "have", "said"),
    [
        ([ROW], [listed()], []),
        ([], [], []),
        ([ROW], [], ["%s: the registry says active in eu, ops-health nothing" % KEY]),
        ([], [listed()], ["%s: the registry says nothing, ops-health active in eu" % KEY]),
        ([ROW], [listed(state="removed")], ["%s: the registry says active" % KEY]),
        ([ROW], [listed(state="suspended")], ["ops-health suspended in eu"]),
        ([ROW], [listed(region="us")], ["ops-health active in us"]),
        ([{**ROW, "state": "removed"}], [], []),
        ([{**ROW, "state": "removed"}], [listed()], ["registry says nothing"]),
        ([{**ROW, "state": "onboarding"}], [], []),
        ([ROW, {**ROW, "id": OTHER}], [listed()], ["company %s" % OTHER_KEY]),
    ],
)
def test_every_difference_is_named_by_masked_key_in_either_direction(rows, have, said):
    found = cr.differences(rows, have, [])
    assert len(found) == len(said)
    for text, line in zip(said, found, strict=True):
        assert text in line
        assert ID not in line
        assert OTHER not in line


def test_a_region_that_was_not_read_is_not_taken_for_empty():
    assert cr.differences([], [listed()], ["eu"]) == []
    assert cr.differences([], [listed()], ["us"]) != []


@pytest.mark.parametrize(
    "answer", [(200, {}), (401, {"companies": []}), (200, {"companies": None}), OSError("x")]
)
def test_a_list_that_cannot_be_read_is_never_an_empty_one(answer):
    with pytest.raises(cr.ReportError):
        cr.held(teller([answer]))
    with pytest.raises(cr.ReportError, match="OPS_HEALTH_READ_TOKEN is not set"):
        cr.held(teller([OK], env={}))
    sent: list = []
    assert cr.held(teller([(200, {"companies": [listed()]})], sent)) == [listed()]
    assert sent[0][2] == "read"


def test_the_only_writers_of_a_companys_state_are_the_two_that_tell_it():
    """A third writer would change a state unseen. `control_db` rebuilds the table with the rows it had."""
    writes = re.compile(r"(INSERT INTO|UPDATE|DELETE FROM|REPLACE INTO) companies\b")
    root = paths.repo_root() / ".ci" / "rediacc_ci"
    found = {
        str(path.relative_to(root)): len(writes.findall(path.read_text(encoding="utf-8")))
        for path in root.rglob("*.py")
        if "tests" not in path.parts and writes.search(path.read_text(encoding="utf-8"))
    }
    assert found == {
        "enterprise/control_db.py": 1,
        "enterprise/lifecycle.py": 1,
        "enterprise/onboarding.py": 2,
    }
