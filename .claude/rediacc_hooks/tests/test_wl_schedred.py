"""wl_schedred: a red scheduled workflow on main reaches an agent session, one session owns it, and reading it costs a bounded number of calls (agent/plans/PLAN-scheduled-red-detector.md, Part A).

The unit cases drive `wl_schedred` directly with a ROUTING `gh` shim on PATH: each call is logged, so a network call is COUNTED rather than assumed absent, and each answer is chosen by a substring of the call so the runs page, the per-workflow fallback and the jobs read can disagree on purpose. The Stop cases drive the real hook to prove the wiring in `wl_checks`: the claimant is blocked with the exact `--add` line, a peer gets one advisory, and the block goes quiet once
the item exists. Every positive case sits beside a control that differs in the one thing under test.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time

import pytest

from rediacc_hooks.tests import wlfix

SR = wlfix.import_wl("wl_schedred")
GH = wlfix.import_wl("wl_gh")
M = wlfix.import_wl("worklist_messages")
S = wlfix.import_wl("wl_store")

RED_RUN = 37101760904
GREEN_RUN = 37201760904
CI_YML = """name: Console CI
on:
  push:
    branches: [main]
  schedule:
    # declared 01:00, dispatched later
    - cron: '0 1 * * *'
  workflow_dispatch:
jobs: {}
"""
HK_YML = """name: Housekeeping
on:
  schedule:
    - cron: '0 3 * * *' # daily
jobs: {}
"""
COMMENTED_YML = """name: Was Nightly
on:
  push:
#  schedule:
#    - cron: '0 2 * * *'
jobs: {}
"""
PLAIN_YML = """name: Plain
on:
  pull_request:
jobs: {}
"""


@pytest.fixture(autouse=True)
def _no_retry_pause(monkeypatch):
    """wl_gh.call retries a transient (5xx) read once (PLAN-gh-retry G13); the pause is zeroed so a planted 502 does not sleep 2 s."""
    monkeypatch.setattr(GH, "GH_READ_PAUSE_S", 0)


def hours_ago(hours, now=None):
    """An ISO `created_at` stamp `hours` before `now` (default: the real clock), so a fixture run is fresh for the staleness judge whatever day the suite runs."""
    when = (time.time() if now is None else now) - hours * 3600
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(when))


def run(rid, file="ci.yml", conclusion="failure", attempt=1, created=None, **kw):
    created = created or hours_ago(2)
    doc = {
        "id": rid,
        "name": "Console CI",
        "path": ".github/workflows/%s" % file,
        "event": "schedule",
        "status": "completed",
        "conclusion": conclusion,
        "run_attempt": attempt,
        "created_at": created,
        "html_url": "https://github.com/fake/repo/actions/runs/%d" % rid,
    }
    doc.update(kw)
    return doc


SHIM = r"""#!%(py)s
import json, sys
args = " ".join(sys.argv[1:])
with open(%(log)r, "a") as fh:
    fh.write(args + "\n")
routes = json.load(open(%(routes)r))
for needle, answer in routes:
    if needle in args:
        sys.stdout.write(json.dumps(answer.get("out", {})))
        sys.stderr.write(answer.get("err", ""))
        sys.exit(answer.get("rc", 0))
sys.stderr.write("no route")
sys.exit(1)
"""


class Gh:
    """A routing `gh` shim: `route(needle, out)` answers every call containing `needle`, first match wins."""

    def __init__(self, base):
        self.bindir = base / "ghbin"
        self.bindir.mkdir(parents=True, exist_ok=True)
        self.log = base / "gh.log"
        self.routes_file = base / "routes.json"
        self.routes = []
        self.save()
        gh = self.bindir / "gh"
        gh.write_text(
            SHIM % {"py": sys.executable, "log": str(self.log), "routes": str(self.routes_file)},
            encoding="utf-8",
        )
        gh.chmod(0o755)

    def save(self):
        self.routes_file.write_text(json.dumps(self.routes), encoding="utf-8")

    def route(self, needle, out=None, rc=0, err=""):
        self.routes.append([needle, {"out": out or {}, "rc": rc, "err": err}])
        self.save()

    def reset(self):
        self.routes = []
        self.save()

    def calls(self, needle=""):
        lines = self.log.read_text(encoding="utf-8").splitlines() if self.log.exists() else []
        return [ln for ln in lines if needle in ln]


def git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def make_repo(root, origin=True, workflows=None):
    """A git repo with `.github/workflows` and, when `origin`, a github origin and an origin/main ref at HEAD."""
    root.mkdir(parents=True, exist_ok=True)
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "t@t")
    git(root, "config", "user.name", "t")
    wdir = root / ".github" / "workflows"
    wdir.mkdir(parents=True, exist_ok=True)
    for name, body in (workflows or {"ci.yml": CI_YML, "housekeeping.yml": HK_YML}).items():
        (wdir / name).write_text(body, encoding="utf-8")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "base")
    if origin:
        git(root, "remote", "add", "origin", wlfix.FAKE_ORIGIN)
        git(root, "update-ref", "refs/remotes/origin/main", git(root, "rev-parse", "HEAD"))
    return root


@pytest.fixture
def gh(tmp_path, monkeypatch):
    shim = Gh(tmp_path)
    monkeypatch.setenv("PATH", str(shim.bindir), prepend=os.pathsep)
    return shim


@pytest.fixture
def repo(tmp_path):
    return make_repo(tmp_path / "repo")


def serve(gh, runs, jobs=None, fallback=None, push=None):
    """Routes for one refresh: Console CI's push runs on main, the jobs read, the per-workflow fallback, then the runs page (most specific first)."""
    gh.reset()
    gh.route("runs?event=push&branch=main", {"workflow_runs": push or []})
    gh.route("/jobs", {"jobs": jobs if jobs is not None else []})
    gh.route("/actions/workflows/", {"workflow_runs": fallback or []})
    gh.route("actions/runs?event=schedule", {"workflow_runs": runs})


def row_of(doc, stem):
    return next(w for w in doc["workflows"] if w["stem"] == stem)


# --------------------------------------------------------------------------- discovery


def test_discovery_reads_uncommented_schedules_only(tmp_path):
    root = make_repo(
        tmp_path / "r",
        origin=False,
        workflows={
            "ci.yml": CI_YML,
            "housekeeping.yml": HK_YML,
            "was-nightly.yml": COMMENTED_YML,
            "plain.yaml": PLAIN_YML,
        },
    )
    got = SR.scheduled_workflows(root)
    assert [(w["stem"], w["name"], w["crons"]) for w in got] == [
        ("ci", "Console CI", ["0 1 * * *"]),
        ("housekeeping", "Housekeeping", ["0 3 * * *"]),
    ]
    # Control: uncomment the schedule and the same file is discovered, so the exclusion above is the comment and not the parser missing the shape.
    (root / ".github" / "workflows" / "was-nightly.yml").write_text(
        COMMENTED_YML.replace("#  schedule:", "  schedule:").replace("#    - cron", "    - cron"),
        encoding="utf-8",
    )
    assert "was-nightly" in [w["stem"] for w in SR.scheduled_workflows(root)]


KEPT_SCHEDULED_STEMS = {
    "ci",
    "ops-housekeeping",
    "ci-obs-mirror",
    "ci-vm-bake",
    "ct-backup-perf",
    "ops-pins-soaked",
    "ops-cf-usage-report",
    "ops-telemetry-probe",
    "ops-enterprise-probe",
    "ops-d1-size-report",
    # The weekly advisory check that every licensing-rule translation says the same rule as its English (Mondays 04:23 UTC).
    "ops-rule-registry-semantic",
    "ops-guide-links",
    "tofu-provider-refresh",
}


def test_discovery_pins_this_repos_scheduled_workflows():
    """The list is discovered, never hardcoded; this pin says which workflows that discovery finds today, so a schedule silently dropping out of the watch fails here."""
    root = wlfix.STOP_DIR.parents[2]
    stems = {w["stem"] for w in SR.scheduled_workflows(root)}
    # Exact, no subtraction (review d9f8a401.1): box S1 of PLAN-retire-nightlies-and-mentions deleted ci-drift.yml and cd-release-stable.yml's schedule, so either one coming back is a new scheduled workflow this pin must name.
    assert stems == KEPT_SCHEDULED_STEMS
    assert len(KEPT_SCHEDULED_STEMS) == 13


# --------------------------------------------------------------------------- the verdict


def test_newest_scheduled_run_and_its_latest_attempt_decide(repo, tmp_path, gh):
    runs = [
        run(RED_RUN, conclusion="failure", created="2026-10-02T06:00:00Z"),
        run(GREEN_RUN, conclusion="success", attempt=2, created="2026-10-03T06:00:00Z"),
        run(1, file="housekeeping.yml", conclusion="success"),
    ]
    serve(gh, runs)
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    ci = row_of(doc, "ci")
    assert (ci["run_id"], ci["attempt"], ci["red"]) == (GREEN_RUN, 2, False)
    # Control: the newest run is the red one, so the verdict turns red.
    serve(gh, [run(RED_RUN, created="2026-10-04T06:00:00Z"), *runs[1:]])
    assert row_of(SR.refresh(repo, tmp_path / "wl.md", force=True), "ci")["red"] is True


GONE_RUN = 70000001


def test_a_scheduled_run_of_a_workflow_with_no_schedule_in_the_tree_is_an_undeclared_row(
    repo, tmp_path, gh
):
    """A schedule deleted from the tree leaves its runs on main; the verdict names the absence as one `undeclared` row, never a red."""
    gone = run(
        GONE_RUN,
        file="retired.yml",
        conclusion="failure",
        created="2026-10-04T06:00:00Z",
        name="Retired",
    )
    older = run(
        GONE_RUN - 1, file="retired.yml", conclusion="success", created="2026-10-02T06:00:00Z"
    )
    hk = run(1, file="housekeeping.yml", conclusion="success")
    serve(gh, [run(RED_RUN, conclusion="success"), gone, older, hk])
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "ok", doc
    assert [(r["stem"], r["run_id"], r["undeclared"], r["red"]) for r in doc["undeclared"]] == [
        ("retired", GONE_RUN, True, False)
    ]
    # Control, the other direction: the declared workflows are never undeclared rows, and the retired one is not a declared row.
    assert {r["stem"] for r in doc["undeclared"]}.isdisjoint({w["stem"] for w in doc["workflows"]})
    # A red undeclared run blocks nobody: assess() reads only the declared rows.
    assert SR.assess(tmp_path / "wl.md", [], "s" * 8, doc)["block"] == []
    # Control: with no stray run on the page there is no undeclared row.
    serve(gh, [run(RED_RUN, conclusion="success"), hk])
    assert SR.refresh(repo, tmp_path / "wl2.md", force=True)["undeclared"] == []


def test_a_green_dispatch_run_never_clears_a_scheduled_red(repo, tmp_path, gh):
    red = run(RED_RUN, created="2026-10-03T06:00:00Z")
    hk = run(1, file="housekeeping.yml", conclusion="success")
    dispatch = run(
        GREEN_RUN, conclusion="success", created="2026-10-03T09:00:00Z", event="workflow_dispatch"
    )
    serve(gh, [dispatch, red, hk])
    assert row_of(SR.refresh(repo, tmp_path / "wl.md", force=True), "ci")["red"] is True
    # Control: the same green as a SCHEDULED run does clear it.
    serve(gh, [dict(dispatch, event="schedule"), red, hk])
    assert row_of(SR.refresh(repo, tmp_path / "wl.md", force=True), "ci")["red"] is False


@pytest.mark.parametrize(
    ("conclusion", "red"),
    [
        ("success", False),
        ("failure", True),
        ("cancelled", True),
        ("timed_out", True),
        ("startup_failure", True),
        (None, False),
    ],
)
def test_the_red_predicate(conclusion, red):
    assert SR.is_red(conclusion) is red


def test_a_red_names_its_failed_jobs_and_the_jobs_read_is_cached_per_attempt(repo, tmp_path, gh):
    runs = [run(RED_RUN), run(1, file="housekeeping.yml", conclusion="success")]
    jobs = [
        {"name": "Quality / Pytest (3/3)", "conclusion": "failure"},
        {"name": "Skipped one", "conclusion": "skipped"},
        {"name": "Fine", "conclusion": "success"},
        {"name": "Cut", "conclusion": "cancelled"},
    ]
    serve(gh, runs, jobs=jobs)
    wlp = tmp_path / "wl.md"
    ci = row_of(SR.refresh(repo, wlp, force=True), "ci")
    assert ci["failed_jobs"] == ["Quality / Pytest (3/3)", "Cut"]
    assert len(gh.calls("/jobs")) == 1
    SR.refresh(repo, wlp, force=True)
    assert len(gh.calls("/jobs")) == 1, "the same (run, attempt) reuses its cached jobs"
    # Control: a new attempt of the same run is a new key, so its jobs are read again.
    serve(gh, [run(RED_RUN, attempt=2), runs[1]], jobs=jobs)
    SR.refresh(repo, wlp, force=True)
    assert len(gh.calls("/jobs")) == 2


def test_a_workflow_missing_from_the_page_gets_one_fallback_call(repo, tmp_path, gh):
    serve(
        gh,
        [run(RED_RUN)],
        fallback=[run(5, file="housekeeping.yml", conclusion="cancelled")],
    )
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert row_of(doc, "housekeeping")["run_id"] == 5
    assert row_of(doc, "housekeeping")["red"] is True, "cancelled is red"
    fb = gh.calls("runs?event=schedule&status=completed")
    assert len(fb) == 1
    assert "housekeeping.yml/runs?event=schedule&status=completed&per_page=1" in fb[0]
    # Control: with both workflows on the page, no fallback call is made.
    gh.log.unlink()
    serve(gh, [run(RED_RUN), run(5, file="housekeeping.yml")])
    SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert gh.calls("runs?event=schedule&status=completed") == []


REGISTERED = [
    {
        "workflows": [
            {"path": ".github/workflows/ci.yml"},
            {"path": ".github/workflows/housekeeping.yml"},
        ]
    }
]


def test_a_workflow_not_yet_on_main_is_a_row_without_a_run_not_an_unreadable_verdict(
    repo, tmp_path, gh
):
    # A scheduled workflow added on the live branch is not registered on main, so its per-workflow fallback answers HTTP 404. On 2026-10-24 that 404 (ops-cf-usage-report.yml) made the whole `ci-trace.py --scheduled` read unreadable, hiding five red Console CI nightlies.
    (repo / ".github" / "workflows" / "branchonly.yml").write_text(
        HK_YML.replace("Housekeeping", "Branch Only"), encoding="utf-8"
    )
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "branch-only workflow")

    def routes(err):
        gh.reset()
        gh.route("runs?event=push&branch=main", {"workflow_runs": []})
        gh.route("/jobs", {"jobs": []})
        gh.route("/actions/workflows/branchonly.yml/", rc=1, err=err)
        gh.route("/actions/workflows/", {"workflow_runs": []})
        gh.route("actions/workflows?per_page", REGISTERED)
        gh.route("actions/runs?event=schedule", {"workflow_runs": [run(RED_RUN)]})

    routes("gh: Not Found (HTTP 404)")
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "ok", doc
    bo = row_of(doc, "branchonly")
    assert bo["run_id"] is None
    assert bo["red"] is False
    assert bo["not_on_main"] is True
    assert row_of(doc, "ci")["run_id"] == RED_RUN
    assert row_of(doc, "ci")["red"] is True
    # Control: any other fallback error still makes the read unreadable, never a silent pass.
    routes("gh: Bad credentials (HTTP 401)")
    doc = SR.refresh(repo, tmp_path / "wl2.md", force=True)
    assert doc["state"] == "unreadable", doc
    assert "HTTP 401" in doc["error"], doc


def test_a_404_for_a_registered_workflow_stays_unreadable(repo, tmp_path, gh):
    # GitHub lists housekeeping.yml as registered, so a 404 runs read for it is a wrong owner or a deleted workflow, not a branch-only file (reviews e9054dfa.1, bebb89ad.1).
    gh.reset()
    gh.route("runs?event=push&branch=main", {"workflow_runs": []})
    gh.route("/jobs", {"jobs": []})
    gh.route("/actions/workflows/", rc=1, err="gh: Not Found (HTTP 404)")
    gh.route("actions/workflows?per_page", REGISTERED)
    gh.route("actions/runs?event=schedule", {"workflow_runs": [run(RED_RUN)]})
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unreadable", doc
    assert "HTTP 404" in doc["error"], doc


def test_an_unreadable_workflow_list_keeps_the_404_unreadable(repo, tmp_path, gh):
    # Only a readable registered-workflow list that lacks the file proves absence; a failed list read keeps the scheduled read unreadable.
    gh.reset()
    gh.route("runs?event=push&branch=main", {"workflow_runs": []})
    gh.route("/jobs", {"jobs": []})
    gh.route("/actions/workflows/", rc=1, err="gh: Not Found (HTTP 404)")
    gh.route("actions/workflows?per_page", rc=1, err="gh: Bad credentials (HTTP 401)")
    gh.route("actions/runs?event=schedule", {"workflow_runs": [run(RED_RUN)]})
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unreadable", doc
    assert "HTTP 404" in doc["error"], doc


def test_the_workflow_list_is_read_once_per_refresh(repo, tmp_path, gh):
    # Two branch-only workflows cost one list read, not one call each (review bebb89ad.2).
    for stem in ("bo1", "bo2"):
        (repo / ".github" / "workflows" / ("%s.yml" % stem)).write_text(
            HK_YML.replace("Housekeeping", stem), encoding="utf-8"
        )
    gh.reset()
    gh.route("runs?event=push&branch=main", {"workflow_runs": []})
    gh.route("/jobs", {"jobs": []})
    gh.route("/actions/workflows/bo", rc=1, err="gh: Not Found (HTTP 404)")
    gh.route("/actions/workflows/", {"workflow_runs": []})
    gh.route("actions/workflows?per_page", REGISTERED)
    gh.route("actions/runs?event=schedule", {"workflow_runs": [run(RED_RUN)]})
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "ok", doc
    assert row_of(doc, "bo1")["not_on_main"] is True
    assert row_of(doc, "bo2")["not_on_main"] is True
    assert len(gh.calls("actions/workflows?per_page")) == 1


def test_an_in_flight_rerun_is_reported_without_becoming_the_verdict(repo, tmp_path, gh):
    serve(
        gh,
        [
            run(RED_RUN + 1, status="in_progress", conclusion=None, created=hours_ago(1)),
            run(RED_RUN),
            run(5, file="housekeeping.yml", conclusion="success"),
        ],
    )
    ci = row_of(SR.refresh(repo, tmp_path / "wl.md", force=True), "ci")
    assert (ci["run_id"], ci["red"], ci["in_flight"]) == (RED_RUN, True, True)
    assert row_of(SR.read_cache(tmp_path / "wl.md"), "housekeeping")["in_flight"] is False


# --------------------------------------------------------------------------- cache, TTL, failure


def test_the_ttl_serves_the_shared_cache_then_expires(repo, tmp_path, gh):
    serve(gh, [run(RED_RUN), run(5, file="housekeeping.yml")])
    wlp = tmp_path / "wl.md"
    now = time.time()
    SR.refresh(repo, wlp, now=now)
    page = "actions/runs?event=schedule"
    assert len(gh.calls(page)) == 1
    SR.refresh(repo, wlp, now=now + SR.TTL_S - 5)
    assert len(gh.calls(page)) == 1, "inside the TTL every session reads the cache"
    # Control: past the TTL the page is read again.
    SR.refresh(repo, wlp, now=now + SR.TTL_S + 5)
    assert len(gh.calls(page)) == 2
    # force bypasses the TTL, and writes the shared cache for everyone.
    SR.refresh(repo, wlp, force=True, now=now + SR.TTL_S + 6)
    assert len(gh.calls(page)) == 3
    assert SR.read_cache(wlp)["at"] == now + SR.TTL_S + 6


def test_an_unreadable_answer_is_cached_for_the_error_ttl(repo, tmp_path, gh):
    gh.route("actions/runs", rc=1, err="HTTP 502: Bad Gateway")
    wlp = tmp_path / "wl.md"
    now = time.time()
    doc = SR.refresh(repo, wlp, now=now)
    assert doc["state"] == "unreadable"
    assert "502" in doc["error"]
    # A persistent 502 costs one bounded retry (wl_gh.GH_READ_ATTEMPTS), then the unreadable answer is cached.
    assert len(gh.calls("actions/runs")) == GH.GH_READ_ATTEMPTS == 2
    SR.refresh(repo, wlp, now=now + SR.ERROR_TTL_S - 5)
    assert len(gh.calls("actions/runs")) == GH.GH_READ_ATTEMPTS
    # Control: past the error TTL (still well inside the ok TTL) it asks again.
    SR.refresh(repo, wlp, now=now + SR.ERROR_TTL_S + 5)
    assert len(gh.calls("actions/runs")) == 2 * GH.GH_READ_ATTEMPTS


def test_a_corrupt_cache_is_refetched(repo, tmp_path, gh):
    serve(gh, [run(RED_RUN), run(5, file="housekeeping.yml")])
    wlp = tmp_path / "wl.md"
    SR.cache_path(wlp).write_text("{not json", encoding="utf-8")
    assert SR.read_cache(wlp) is None
    assert SR.refresh(repo, wlp)["state"] == "ok"
    assert len(gh.calls("actions/runs?event=schedule")) == 1


def test_a_missing_gh_fails_open(repo, tmp_path, monkeypatch):
    # git stays reachable (the origin slug comes from it); gh does not exist at all.
    gitonly = tmp_path / "gitonly"
    gitonly.mkdir()
    (gitonly / "git").symlink_to(
        subprocess.run(["which", "git"], capture_output=True, text=True, check=True).stdout.strip()
    )
    monkeypatch.setenv("PATH", str(gitonly))
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unreadable"
    assert SR.reds(doc) == []
    assert SR.assess(tmp_path / "wl.md", [], wlfix.SID, doc)["block"] == []


def test_no_origin_means_unset_and_zero_calls(tmp_path, gh):
    root = make_repo(tmp_path / "r", origin=False)
    doc = SR.refresh(root, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unset"
    assert gh.calls() == []
    assert SR.recent_runs(root, "ci") == ([], "no origin remote")
    # Control: with an origin the same call does reach gh.
    git(root, "remote", "add", "origin", wlfix.FAKE_ORIGIN)
    serve(gh, [])
    SR.refresh(root, tmp_path / "wl.md", force=True)
    assert gh.calls() != []


def test_recent_runs_resolves_a_stem_or_file_and_rejects_an_unknown_one(repo, gh):
    gh.route(
        "actions/workflows/ci.yml/runs",
        {"workflow_runs": [run(9, status="queued", conclusion=None), run(RED_RUN)]},
    )
    rows, err = SR.recent_runs(repo, "ci", limit=5)
    assert err == ""
    assert [(r["run_id"], r["red"], r["in_flight"]) for r in rows] == [
        (9, False, True),
        (RED_RUN, True, False),
    ]
    assert "per_page=5" in gh.calls()[0]
    assert SR.recent_runs(repo, "ci.yml")[1] == ""
    rows, err = SR.recent_runs(repo, "nope")
    assert rows == []
    assert "unknown scheduled workflow" in err


# --------------------------------------------------------------------------- tracking


CI_ROW = {"stem": "ci", "name": "Console CI", "file": "ci.yml", "run_id": RED_RUN}


@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("sched:ci run:%d -- Console CI red" % RED_RUN, True),
        ("sched:ci", True),
        ("look at run:%d" % RED_RUN, True),
        ("bare %d id" % RED_RUN, True),
        ("Console CI nightly is red", True),
        ("console ci SCHEDULED failure", True),
        ("fix Console CI lint", False),
        ("sched:ci-obs-mirror red", False),
        ("sched:cix", False),
        ("run %d0" % RED_RUN, False),
        ("nightly housekeeping", False),
    ],
)
def test_tracking_match(text, want):
    assert SR.tracks(text, CI_ROW) is want


def test_only_open_states_track():
    items = [
        {"id": "a", "state": " ", "text": "sched:ci"},
        {"id": "b", "state": ">", "text": "sched:ci"},
        {"id": "c", "state": "?", "text": "sched:ci"},
        {"id": "d", "state": "x", "text": "sched:ci"},
    ]
    assert [r["id"] for r in SR.tracking_items(items, CI_ROW)] == ["a", "b", "c"]


# --------------------------------------------------------------------------- claims and ownership


def stamp(minutes_ago=0.0):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - minutes_ago * 60))


def red_doc(run_id=RED_RUN, conclusion="failure", created="2026-10-03T06:02:45Z", stem="ci"):
    row = dict(
        CI_ROW if stem == "ci" else {"stem": stem, "name": stem, "file": stem + ".yml"},
        run_id=run_id,
        attempt=1,
        conclusion=conclusion,
        created_at=created,
        url="u",
        failed_jobs=["Quality / Pytest (3/3)"],
        red=SR.is_red(conclusion),
        in_flight=False,
        crons=["0 1 * * *"],
    )
    return {"state": "ok", "error": "", "at": time.time(), "workflows": [row]}


def test_one_session_claims_and_the_other_gets_an_advisory(tmp_path):
    wlp = tmp_path / "wl.md"
    S.briefs_path(wlp).write_text(
        "aaaaaaaa %s a\nbbbbbbbb %s b\n" % (stamp(), stamp()), encoding="utf-8"
    )
    doc = red_doc()
    a = SR.assess(wlp, [], "aaaaaaaa-1", doc)
    b = SR.assess(wlp, [], "bbbbbbbb-2", doc)
    assert [r["run_id"] for r in a["block"]] == [RED_RUN]
    assert b["block"] == []
    assert b["peer"][0][1] == "aaaaaaaa"
    # A newer red run id starts the cycle again: the old claim is stale, so whoever stops first claims.
    b2 = SR.assess(wlp, [], "bbbbbbbb-2", red_doc(run_id=RED_RUN + 7))
    assert [r["run_id"] for r in b2["block"]] == [RED_RUN + 7]


def test_a_stale_claimant_hands_the_red_on(tmp_path):
    wlp = tmp_path / "wl.md"
    old = stamp(S.SESSION_BRIEF_STALE_MIN + 5)
    fresh = stamp()
    S.briefs_path(wlp).write_text("aaaaaaaa %s a\n" % fresh, encoding="utf-8")
    assert SR.claim(wlp, "ci", RED_RUN, "aaaaaaaa") == "aaaaaaaa"
    assert SR.claim(wlp, "ci", RED_RUN, "bbbbbbbb") == "aaaaaaaa", "a live claimant keeps it"
    # Control: the same claim with the claimant's brief gone stale moves to the next session.
    S.briefs_path(wlp).write_text("aaaaaaaa %s a\n" % old, encoding="utf-8")
    assert SR.claim(wlp, "ci", RED_RUN, "bbbbbbbb") == "bbbbbbbb"


def test_a_tracking_item_moves_ownership_to_its_owner(tmp_path):
    wlp = tmp_path / "wl.md"
    doc = red_doc()
    item = {
        "id": "c0ffee01",
        "state": " ",
        "owner": "aaaaaaaa",
        "text": "sched:ci run:%d" % RED_RUN,
    }
    mine = SR.assess(wlp, [item], "aaaaaaaa-1", doc)
    theirs = SR.assess(wlp, [item], "bbbbbbbb-2", doc)
    assert {k: v for k, v in mine.items() if v} == {}, "open-items holds the owner"
    assert set(mine) >= {"block", "tick", "peer", "green"}
    assert theirs["block"] == []
    assert theirs["peer"][0][1] == "aaaaaaaa"
    assert not SR.claim_path(wlp, "ci").exists(), "a tracked red never takes a claim"
    # Control: an item about a PR lint red does not track the nightly, so the red is claimed.
    lint = dict(item, text="fix Console CI lint")
    assert SR.assess(wlp, [lint], "bbbbbbbb-2", doc)["block"]


def test_green_owes_the_owner_the_tick_command(tmp_path):
    wlp = tmp_path / "wl.md"
    green = red_doc(run_id=GREEN_RUN, conclusion="success")
    item = {
        "id": "c0ffee01",
        "state": " ",
        "owner": "aaaaaaaa",
        "text": "sched:ci run:%d" % RED_RUN,
    }
    got = SR.assess(wlp, [item], "aaaaaaaa-1", green)
    assert [(r["run_id"], it["id"]) for r, it in got["green"]] == [(GREEN_RUN, "c0ffee01")]
    text = M.N_SCHEDULED_GREEN % dict(SR.fields(got["green"][0][0], "aaaaaaaa"), item="c0ffee01")
    assert "worklist.py --tick aaaaaaaa c0ffee01 'green scheduled run %d" % GREEN_RUN in text
    assert got["block"] == []
    # Control: a peer's item is the peer's tick to make.
    assert SR.assess(wlp, [item], "bbbbbbbb-2", green)["green"] == []


def test_a_green_older_than_the_items_red_is_never_offered(tmp_path):
    """2026-10-06 13:48Z: GitHub answered housekeeping.yml's newest completed scheduled run with 29228880755, a green of 2026-07-13, and the hook offered it as the tick evidence for #5f43e8c8 (run:37111522524). Only a NEWER green ends a red."""
    wlp = tmp_path / "wl.md"
    stale = red_doc(run_id=RED_RUN - 7872880149, conclusion="success")
    item = {
        "id": "c0ffee01",
        "state": " ",
        "owner": "aaaaaaaa",
        "text": "sched:ci run:%d" % RED_RUN,
    }
    assert SR.assess(wlp, [item], "aaaaaaaa-1", stale)["green"] == []
    # Control: the same item with no run named still hears about a green.
    bare = dict(item, text="sched:ci nightly red")
    assert [it["id"] for _r, it in SR.assess(wlp, [bare], "aaaaaaaa-1", stale)["green"]] == [
        "c0ffee01"
    ]


# --------------------------------------------------------------------------- tick evidence


def test_tick_evidence_needs_a_newer_green_scheduled_run(repo, tmp_path):
    wlp = tmp_path / "wl.md"
    doc = red_doc()
    on_main = git(repo, "rev-parse", "HEAD")
    (repo / "side").write_text("x\n", encoding="utf-8")
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "not on main")
    off_main = git(repo, "rev-parse", "HEAD")
    now = stamp()

    def tick(note):
        return {
            "id": "c0ffee02",
            "state": "x",
            "owner": "aaaaaaaa",
            "text": "sched:ci run:%d -- red  %s" % (RED_RUN, note),
            "lastnote": note,
            "upd": now,
        }

    # Operator ruling 2026-10-04 ("Require a green run"): a fix commit, even one already on origin/main, is not evidence; only a newer green scheduled run is.
    on = SR.assess(wlp, [tick("fixed in %s" % on_main[:10])], "aaaaaaaa-1", doc)
    assert [it["id"] for _r, it in on["tick"]] == ["c0ffee02"], "a fix on main does not end a red"
    bad = SR.assess(wlp, [tick("done, should be fine")], "aaaaaaaa-1", doc)
    assert [it["id"] for _r, it in bad["tick"]] == ["c0ffee02"]
    off = SR.assess(wlp, [tick("fixed in %s" % off_main[:10])], "aaaaaaaa-1", doc)
    assert off["tick"], "an unmerged fix does not end a red"
    # A newer green scheduled run named in the evidence ends it.
    # Even naming a green run id does not end a red whose newest scheduled run is still red: only that newer green run itself, which turns the row green, does.
    named = SR.assess(wlp, [tick("green run %d" % GREEN_RUN)], "aaaaaaaa-1", doc)
    assert named["tick"], "a still-red workflow is not closed by a tick"


def test_an_older_cycles_tick_does_not_cover_a_newer_red(tmp_path):
    wlp = tmp_path / "wl.md"
    old_tick = {
        "id": "c0ffee03",
        "state": "x",
        "owner": "aaaaaaaa",
        "text": "sched:ci run:111111111 -- old red",
        "lastnote": "fixed",
        "upd": "2026-09-01T00:00:00Z",
    }
    got = SR.assess(wlp, [old_tick], "aaaaaaaa-1", red_doc())
    assert got["tick"] == []
    assert [r["run_id"] for r in got["block"]] == [RED_RUN], "untracked again, so claimed"


# --------------------------------------------------------------------------- SessionStart


def test_session_start_line_reads_the_cache_only(tmp_path, gh, monkeypatch):
    # The item store is pointed at the sandbox: unset, the tracked-by lookup would read the operator's real worklist.
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    wlp = tmp_path / "wl.md"
    wlp.write_text("", encoding="utf-8")
    assert SR.session_start_line(wlp) == ""
    GH.cache_write(SR.cache_path(wlp), dict(red_doc(), jobs={}))
    line = SR.session_start_line(wlp)
    assert line.startswith("Scheduled red on main: Console CI run %d (failure," % RED_RUN), line
    assert "untracked" in line
    assert "stale" not in line
    assert gh.calls() == [], "SessionStart makes zero gh calls"
    # Control: once an open item tracks the red, the line names it.
    S.add_item(wlp, "aaaaaaaa", "sched:ci run:%d -- tracking" % RED_RUN, owner="aaaaaaaa")
    assert "tracked by #" in SR.session_start_line(wlp)
    assert gh.calls() == []
    # Control: a cache older than six hours is marked stale.
    GH.cache_write(SR.cache_path(wlp), dict(red_doc(), at=time.time() - 7 * 3600))
    assert "stale" in SR.session_start_line(wlp)
    # Control: an all-green cache says nothing.
    GH.cache_write(SR.cache_path(wlp), red_doc(conclusion="success"))
    assert SR.session_start_line(wlp) == ""


@pytest.mark.usefixtures("gh")
def test_session_start_line_says_tracking_unknown_when_the_worklist_is_unreadable(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    wlp = tmp_path / "wl.md"
    wlp.write_text("", encoding="utf-8")
    GH.cache_write(SR.cache_path(wlp), dict(red_doc(), jobs={}))

    def boom(*_args, **_kwargs):
        raise OSError("store locked")

    monkeypatch.setattr(S, "load", boom)
    line = SR.session_start_line(wlp)
    assert "tracking unknown (worklist unreadable: OSError: store locked)" in line, line
    assert "untracked" not in line, line


@pytest.mark.usefixtures("gh")
def test_session_start_line_control_a_readable_empty_worklist_is_untracked(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    wlp = tmp_path / "wl.md"
    wlp.write_text("", encoding="utf-8")
    GH.cache_write(SR.cache_path(wlp), dict(red_doc(), jobs={}))
    line = SR.session_start_line(wlp)
    assert "untracked" in line, line
    assert "tracking unknown" not in line, line


# --------------------------------------------------------------------------- the Stop hook wiring


def fresh_routes(gh):
    """The two reads the Stop hook's freshness check adds beside a refresh (wl_checks SCHEDULED-RUN FRESHNESS): the repo's Actions switch and the workflow registry. Appended after `serve`, whose needles match neither."""
    gh.route("actions/permissions", {"enabled": True})
    gh.route(
        "actions/workflows?per_page=100", {"total_count": len(REGISTRY), "workflows": REGISTRY}
    )


def _stop_world(fix):
    """The fixture project as a real repo with a github origin, a scheduled ci.yml and a gh shim answering one red."""
    fix.setup()
    fix.brief_now()
    make_repo(fix.proj, workflows={"ci.yml": CI_YML})
    shim = Gh(fix.base)
    serve(shim, [run(RED_RUN)], jobs=[{"name": "Quality / Pytest (3/3)", "conclusion": "failure"}])
    fresh_routes(shim)
    env = {"PATH": "%s%s%s" % (shim.bindir, os.pathsep, fix.env.get("PATH", ""))}
    return shim, env


def test_the_stop_blocks_the_claimant_then_goes_quiet_after_add(wl):
    shim, env = _stop_world(wl)
    first = wl.run(env)
    assert "SCHEDULED RED ON MAIN, UNTRACKED" in first.out, first.out[:2000]
    add = "sched:ci run:%d -- Console CI red on main since %s; failed: Quality / Pytest (3/3)" % (
        RED_RUN,
        hours_ago(2)[:10],
    )
    assert "worklist.py --add deadbeef '%s'" % add in first.out
    assert "ci-trace.py --run %d --why" % RED_RUN in first.out
    assert first.decision == "block"
    # A peer stopping now is not blocked: the Stop hook drives only the master (operator ruling R61), so the peer's stop runs no check at all and names the master instead.
    peer = wl.run_as("cafe1234", env)
    assert "SCHEDULED RED ON MAIN, UNTRACKED" not in peer.out
    assert peer.decision == "allow", peer.out[:1500]
    assert "is a peer, no check ran" in peer.out, peer.out[:1500]
    # Once the item exists the red is tracked; the scheduled-red block is gone (open-items holds the owner instead).
    assert wl.cli("--add", "deadbeef", add).rc == 0
    second = wl.run(env)
    assert "SCHEDULED RED ON MAIN" not in second.out, second.out[:1500]
    assert shim.calls("actions/runs?event=schedule"), "the read really ran"


def test_the_stop_is_silent_on_a_green_main(wl):
    shim, env = _stop_world(wl)
    serve(shim, [run(GREEN_RUN, conclusion="success")])
    got = wl.check_quiet("SCHEDULED RED", result=wl.run(env))
    assert "owned by session" not in got.out


def test_the_stop_fixture_without_origin_makes_no_call(wl):
    wl.setup()
    wl.brief_now()
    shim = Gh(wl.base)
    env = {"PATH": "%s%s%s" % (shim.bindir, os.pathsep, wl.env.get("PATH", ""))}
    wl.run(env)
    assert shim.calls("actions/runs") == []


def test_the_session_start_hook_prints_the_cached_red_with_no_call(wl):
    wl.setup()
    shim = Gh(wl.base)
    env = dict(wl.env, PATH="%s%s%s" % (shim.bindir, os.pathsep, wl.env.get("PATH", "")))
    payload = json.dumps({"session_id": wl.sid, "cwd": str(wl.proj)})
    quiet = wl.cli("--session-start", stdin=payload, env=env)
    assert "Scheduled red on main" not in quiet.out
    GH.cache_write(SR.cache_path(wl.wl), dict(red_doc(), jobs={}))
    got = wl.cli("--session-start", stdin=payload, env=env)
    assert "Scheduled red on main: Console CI run %d" % RED_RUN in got.out, got.out[:1500]
    assert "a scheduled red on main" in got.out
    assert shim.calls() == [], "SessionStart reads the cache only"


def test_no_scheduled_workflow_means_zero_calls(tmp_path, gh):
    root = make_repo(tmp_path / "r", workflows={"plain.yml": PLAIN_YML})
    doc = SR.refresh(root, tmp_path / "wl.md", force=True)
    assert (doc["state"], doc["workflows"]) == ("ok", [])
    assert gh.calls() == []
    # Control: one scheduled workflow is enough to make the read.
    (root / ".github" / "workflows" / "ci.yml").write_text(CI_YML, encoding="utf-8")
    serve(gh, [])
    SR.refresh(root, tmp_path / "wl.md", force=True)
    assert gh.calls("actions/runs?event=schedule")


# --------------------------------------------------------------------------- Console CI's push run on main
#
# Run 37394654719 (PR #595's merge, 185fde683, 2026-10-06) went red twice on main and no stop said so: every CI read in the hook was scoped to a PR head or a scheduled run. The push read is served here from that run's own recorded answers (the ci_diagnose fixtures), so the root cause the block names is computed by the real diagnosis, not asserted into a stub.

DIAG_FIX = wlfix.STOP_DIR.parents[2] / ".ci" / "rediacc_ci" / "tests" / "fixtures" / "ci_diagnose"
MAIN_RUN = 37394654719


def _fx(name):
    return json.loads((DIAG_FIX / name).read_text(encoding="utf-8"))


def push_run(rid=MAIN_RUN, conclusion="cancelled", attempt=2, created="2026-10-06T00:33:44Z", **kw):
    return run(
        rid,
        conclusion=conclusion,
        attempt=attempt,
        created=created,
        event="push",
        head_sha="e6fc817f6696f56511d73223d4be30b3c64d0ab1",
        **kw,
    )


def serve_main_red(gh, push=None):
    """The scheduled reads all green, and Console CI's newest push run on main is run 37394654719 attempt 2, with every read its diagnosis makes answered from the recording (most specific needle first)."""
    gh.reset()
    gh.route("runs?event=push&branch=main", {"workflow_runs": push or [push_run()]})
    r = "actions/runs/%d" % MAIN_RUN
    gh.route(r + "/attempts/1/jobs", _fx("jobs_37394654719_attempt1.json"))
    gh.route(r + "/attempts/2/jobs", _fx("jobs_37394654719_attempt2.json"))
    gh.route(r + "/attempts/1", _fx("run_37394654719_attempt1.json"))
    gh.route(r + "/attempts/2", _fx("run_37394654719_attempt2.json"))
    gh.route(r + "/jobs", _fx("jobs_37394654719_attempt2.json"))
    gh.route("actions/runs?head_sha=", _fx("runs_head_e6fc817f.json"))
    gh.route("actions/runs/37398501382/jobs", _fx("watchdog_jobs_37398501382.json"))
    for jid in (112060087586, 112056552771, 112061625885):
        gh.route("check-runs/%d/annotations" % jid, _fx("annotations_%d.json" % jid))
    gh.route("/logs", {}, rc=1, err="no log in the recording")
    gh.route(r, _fx("run_37394654719_attempt2.json"))
    gh.route("/jobs", {"jobs": []})
    gh.route("/actions/workflows/", {"workflow_runs": []})
    gh.route(
        "actions/runs?event=schedule",
        {
            "workflow_runs": [
                run(GREEN_RUN, conclusion="success"),
                run(1, file="housekeeping.yml", conclusion="success"),
            ]
        },
    )


@pytest.fixture
def no_log_cache(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path / "xdg"))


@pytest.mark.usefixtures("no_log_cache")
def test_the_main_push_red_names_its_root_cause_not_the_sentinel(repo, tmp_path, gh):
    serve_main_red(gh)
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    push = doc["push"]
    assert (push["run_id"], push["attempt"], push["red"], push["sha"]) == (
        MAIN_RUN,
        2,
        True,
        "e6fc817f",
    )
    assert push["root"] == "Validate Promotion"
    assert push["root_conclusion"] == "cancelled"
    assert push["category"] == "timeout-cancel"
    assert push["cause"].startswith("timeout-kill: 'Validate Promotion' hit its timeout-minutes"), (
        push["cause"]
    )
    assert push["failed_jobs"] == ["Validate Promotion", "CI Complete", "Pipeline Sentinel"], (
        "aggregators after the root"
    )
    assert [w["red"] for w in doc["workflows"]] == [False, False], (
        "the scheduled reads are untouched"
    )
    # The diagnosis is cached per (run, attempt): a second refresh makes no diagnosis read.
    before = len(gh.calls("actions/runs?head_sha="))
    SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert len(gh.calls("actions/runs?head_sha=")) == before


def test_a_green_or_in_flight_push_run_is_not_red(repo, tmp_path, gh):
    serve(
        gh, [run(GREEN_RUN, conclusion="success")], push=[push_run(conclusion="success", attempt=1)]
    )
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["push"]["red"] is False
    assert gh.calls("actions/runs/%d/jobs" % MAIN_RUN) == [], "a green run costs no jobs read"
    # An in-flight newer push run is reported, and the newest COMPLETED one stays the verdict.
    newer = push_run(
        rid=MAIN_RUN + 1, conclusion=None, status="in_progress", created="2026-10-06T05:00:00Z"
    )
    serve(
        gh,
        [run(GREEN_RUN, conclusion="success")],
        push=[newer, push_run(conclusion="success", attempt=1)],
    )
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert (doc["push"]["run_id"], doc["push"]["in_flight"]) == (MAIN_RUN, True)


def test_an_unreadable_push_read_blocks_nothing_and_keeps_the_scheduled_verdict(repo, tmp_path, gh):
    serve(gh, [run(RED_RUN), run(1, file="housekeeping.yml", conclusion="success")])
    gh.routes.insert(0, ["runs?event=push", {"out": {}, "rc": 1, "err": "HTTP 502"}])
    gh.save()
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "ok"
    assert "502" in doc["push_error"]
    got = SR.assess(tmp_path / "wl.md", [], "aaaaaaaa-1", doc)
    assert [r["stem"] for r in got["block"]] == ["ci"], (
        "only the scheduled red; the unreadable push read is no verdict"
    )


def push_doc(conclusion="cancelled"):
    row = dict(
        SR.push_workflow(wlfix.STOP_DIR.parents[2]),
        run_id=MAIN_RUN,
        attempt=2,
        conclusion=conclusion,
        created_at="2026-10-06T00:33:44Z",
        url="u",
        sha="e6fc817f",
        failed_jobs=["Validate Promotion", "CI Complete", "Pipeline Sentinel"],
        root="Validate Promotion",
        root_conclusion="cancelled",
        category="timeout-cancel",
        cause="timeout-kill: 'Validate Promotion' hit its timeout-minutes (15m0s)",
        red=SR.is_red(conclusion),
        in_flight=False,
    )
    return {
        "state": "ok",
        "error": "",
        "at": time.time(),
        "workflows": [],
        "push": row,
        "push_error": "",
    }


@pytest.mark.parametrize(
    ("text", "want"),
    [
        ("push:ci run:%d -- main red" % MAIN_RUN, True),
        ("push:ci", True),
        ("see run:%d" % MAIN_RUN, True),
        # THE INCIDENT'S OWN ITEM (#17109e43): a release item that names the run in passing does not own its red.
        (
            "Release of PR #595 (bump-minor): Console CI on main run %d for 185fde683, then Release to Edge"
            % MAIN_RUN,
            False,
        ),
        ("Console CI nightly is red", False),
        ("sched:ci", False),
        ("push:cix", False),
        ("run:%d0" % MAIN_RUN, False),
    ],
)
def test_push_tracking_needs_the_explicit_token(text, want):
    assert SR.tracks(text, push_doc()["push"]) is want


def test_the_push_red_blocks_the_claimant_and_a_bare_mention_does_not_silence_it(tmp_path):
    wlp = tmp_path / "wl.md"
    S.briefs_path(wlp).write_text(
        "aaaaaaaa %s a\nbbbbbbbb %s b\n" % (stamp(), stamp()), encoding="utf-8"
    )
    release = {
        "id": "17109e43",
        "state": ">",
        "owner": "aaaaaaaa",
        "text": "Release of PR #595: Console CI on main run %d for 185fde683, then Release to Edge"
        % MAIN_RUN,
    }
    got = SR.assess(wlp, [release], "aaaaaaaa-1", push_doc())
    assert [r["run_id"] for r in got["block"]] == [MAIN_RUN]
    text = M.V_MAIN_PUSH_RED % SR.fields(got["block"][0], "aaaaaaaa")
    assert "root cause: Validate Promotion (cancelled, timeout-cancel)" in text
    assert "hit its timeout-minutes (15m0s)" in text
    assert "ci-trace.py --run %d --why" % MAIN_RUN in text
    add = SR.add_text(got["block"][0])
    assert add.startswith("push:ci run:%d -- Console CI red on main @ e6fc817f" % MAIN_RUN), add
    assert "worklist.py --add aaaaaaaa '%s'" % add in text
    # A peer is told, once, and not blocked.
    peer = SR.assess(wlp, [], "bbbbbbbb-2", push_doc())
    assert peer["block"] == []
    assert peer["peer"][0][1] == "aaaaaaaa"
    # The suggested item ends the block: open-items holds its owner from here.
    tracked = dict(release, id="c0ffee09", state=" ", text=add)
    assert SR.assess(wlp, [tracked], "aaaaaaaa-1", push_doc())["block"] == []


def test_a_push_tick_on_a_still_red_main_fires_and_a_green_main_owes_the_tick(tmp_path):
    wlp = tmp_path / "wl.md"
    tick = {
        "id": "c0ffee0a",
        "state": "x",
        "owner": "aaaaaaaa",
        "text": "push:ci run:%d -- main red" % MAIN_RUN,
        "upd": stamp(),
    }
    got = SR.assess(wlp, [tick], "aaaaaaaa-1", push_doc())
    assert [it["id"] for _r, it in got["tick"]] == ["c0ffee0a"]
    assert "MAIN RED TICKED WITHOUT EVIDENCE" in M.V_MAIN_PUSH_RED_TICK % dict(
        SR.fields(got["tick"][0][0], "aaaaaaaa"), item="c0ffee0a"
    )
    item = dict(tick, state=" ")
    green = SR.assess(wlp, [item], "aaaaaaaa-1", push_doc(conclusion="success"))
    assert [it["id"] for _r, it in green["green"]] == ["c0ffee0a"]
    # Control: a scheduled-style name mention does not owe a push tick.
    named = dict(item, text="Console CI nightly is red")
    assert SR.assess(wlp, [named], "aaaaaaaa-1", push_doc(conclusion="success"))["green"] == []


def test_session_start_names_a_cached_main_red(tmp_path, gh, monkeypatch):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    wlp = tmp_path / "wl.md"
    wlp.write_text("", encoding="utf-8")
    GH.cache_write(SR.cache_path(wlp), push_doc())
    line = SR.session_start_line(wlp)
    assert line.startswith(
        "Main is red: Console CI push run %d @ e6fc817f (cancelled," % MAIN_RUN
    ), line
    assert "root cause Validate Promotion (cancelled, timeout-cancel)" in line
    assert gh.calls() == []
    GH.cache_write(SR.cache_path(wlp), push_doc(conclusion="success"))
    assert SR.session_start_line(wlp) == ""


def _stop_world_main_red(fix):
    fix.setup()
    fix.brief_now()
    make_repo(fix.proj, workflows={"ci.yml": CI_YML})
    shim = Gh(fix.base)
    serve_main_red(shim)
    fresh_routes(shim)
    env = {
        "PATH": "%s%s%s" % (shim.bindir, os.pathsep, fix.env.get("PATH", "")),
        "XDG_CACHE_HOME": str(fix.base / "xdg"),
    }
    return shim, env


def test_the_stop_blocks_on_a_red_main_push_run_with_its_root_cause(wl):
    _shim, env = _stop_world_main_red(wl)
    first = wl.run(env)
    assert first.decision == "block"
    assert "MAIN IS RED, UNTRACKED" in first.out, first.out[:2500]
    assert "root cause: Validate Promotion (cancelled, timeout-cancel)" in first.out
    assert "root cause: Pipeline Sentinel" not in first.out
    assert "root cause: CI Complete" not in first.out
    # The incident's own release item does not silence it.
    assert (
        wl.cli(
            "--add",
            "deadbeef",
            "Release of PR #595: Console CI on main run %d, then Release to Edge" % MAIN_RUN,
        ).rc
        == 0
    )
    assert "MAIN IS RED, UNTRACKED" in wl.run(env).out
    # The item the block suggests does.
    add = next(ln for ln in first.out.splitlines() if "worklist.py --add deadbeef 'push:ci" in ln)
    text = add.split("'", 1)[1].rsplit("'", 1)[0]
    assert wl.cli("--add", "deadbeef", text).rc == 0
    assert "MAIN IS RED" not in wl.run(env).out


@pytest.mark.usefixtures("no_log_cache")
def test_planted_unit_without_the_push_read_nothing_blocks(repo, tmp_path, gh, monkeypatch):
    """PLANTED RED for the gap, at the unit: the pre-fix refresh read no push run, so assess had nothing to block on."""
    serve_main_red(gh)
    monkeypatch.setattr(SR, "push_workflow", lambda _root: None)
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["push"] is None
    assert SR.assess(tmp_path / "wl.md", [], "aaaaaaaa-1", doc)["block"] == []
    assert gh.calls("runs?event=push") == []


@pytest.mark.usefixtures("no_log_cache")
def test_a_green_noop_duplicate_never_masks_the_original_on_the_same_sha(repo, tmp_path, gh):
    """2026-10-06: one push to main can start two Console CI runs on one SHA, and the later one is a no-op that ends green in about a minute. The original's red must stay the verdict, and while the original still runs, the no-op's green must not be read as main's verdict."""
    noop = push_run(
        rid=MAIN_RUN + 1, conclusion="success", attempt=1, created="2026-10-06T00:33:45Z"
    )
    serve_main_red(gh, push=[noop, push_run()])
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert (doc["push"]["run_id"], doc["push"]["red"]) == (MAIN_RUN, True), (
        "the failed original wins"
    )

    running = push_run(conclusion=None, status="in_progress", attempt=1)
    serve(gh, [run(GREEN_RUN, conclusion="success")], push=[noop, running])
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True)
    assert doc["push"]["in_flight"] is True
    assert doc["push"]["run_id"] != MAIN_RUN + 1, "the no-op's green is not main's verdict"


def _paged_gh(total, failed_ids, *, error_on_page=None):
    """A wl_gh.call stand-in serving `total` jobs PAGE at a time; ids in `failed_ids` concluded failure."""
    calls = []

    def call(argv, **_kw):
        calls.append(argv[1])
        page = int(argv[1].rsplit("page=", 1)[1])
        if page == error_on_page:
            return None, "HTTP 502"
        lo, hi = (page - 1) * SR.PAGE, min(page * SR.PAGE, total)
        jobs = [
            {"name": "job-%d" % i, "conclusion": "failure" if i in failed_ids else "success"}
            for i in range(lo, hi)
        ]
        return {"total_count": total, "jobs": jobs}, ""

    return call, calls


def test_failed_jobs_walks_every_page_of_a_large_scheduled_run(monkeypatch):
    """A 141-job run: a failure past the hundredth job is named, over three pages of PAGE (50), the size GitHub can build."""
    assert SR.PAGE == 50
    call, calls = _paged_gh(141, {3, 120})
    monkeypatch.setattr(SR.wl_gh, "call", call)
    assert SR._failed_jobs(".", "o", "r", 7) == (["job-3", "job-120"], "")
    assert len(calls) == 3


def test_failed_jobs_refuses_a_partial_walk(monkeypatch):
    """A page that fails mid-walk discards what was read, and a run larger than the page cap is an error, never a short verdict."""
    call, _calls = _paged_gh(141, {120}, error_on_page=2)
    monkeypatch.setattr(SR.wl_gh, "call", call)
    assert SR._failed_jobs(".", "o", "r", 7) == ([], "HTTP 502")
    monkeypatch.setattr(SR, "MAX_PAGES", 2)
    call, _calls = _paged_gh(141, {120})
    monkeypatch.setattr(SR.wl_gh, "call", call)
    names, err = SR._failed_jobs(".", "o", "r", 7)
    assert names == []
    assert "more than 100 jobs" in err


def test_failed_jobs_refuses_a_short_page_below_the_total(monkeypatch):
    """A short page while total_count names more jobs is an error, never a green verdict over a partial list (review 4cfc4023.1)."""
    monkeypatch.setattr(
        SR.wl_gh,
        "call",
        lambda _argv, **_kw: (
            {"total_count": 141, "jobs": [{"name": "a", "conclusion": "success"}]},
            "",
        ),
    )
    names, err = SR._failed_jobs(".", "o", "r", 7)
    assert names == []
    assert "short at 1 of 141" in err


# --------------------------------------------------------------------------- freshness (operator ruling 2026-11-21, worklist #5eb28959)


def iso_ago(seconds):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - seconds))


REGISTRY = [
    {
        "id": 100,
        "path": ".github/workflows/ci.yml",
        "state": "active",
        "created_at": "2025-01-01T00:00:00Z",
    },
    {
        "id": 101,
        "path": ".github/workflows/housekeeping.yml",
        "state": "active",
        "created_at": "2025-01-01T00:00:00Z",
    },
]


def serve_fresh(gh, runs, enabled=True):
    """Routes for one freshness read: the permissions read, the per-workflow fallback, the scheduled runs page, then the registry (most specific first)."""
    gh.reset()
    gh.route("actions/permissions", {"enabled": enabled})
    gh.route("/runs?event=schedule&per_page=1", {"workflow_runs": []})
    gh.route("actions/runs?event=schedule", {"workflow_runs": runs})
    gh.route(
        "actions/workflows?per_page=100", {"total_count": len(REGISTRY), "workflows": REGISTRY}
    )


def test_freshness_discovery_reads_main_not_the_working_tree(tmp_path):
    root = make_repo(tmp_path / "r")
    # The branch moves housekeeping to weekly and adds a scheduled workflow main does not have.
    wdir = root / ".github" / "workflows"
    (wdir / "housekeeping.yml").write_text(
        HK_YML.replace("0 3 * * *", "0 3 * * 0"), encoding="utf-8"
    )
    (wdir / "branch-only.yml").write_text(
        HK_YML.replace("Housekeeping", "Branch Only"), encoding="utf-8"
    )
    got, source = SR.main_scheduled_workflows(root)
    assert source == "origin/main"
    assert [(w["file"], w["crons"], w["dispatchable"]) for w in got] == [
        ("ci.yml", ["0 1 * * *"], True),
        ("housekeeping.yml", ["0 3 * * *"], False),
    ]
    # Control: with no origin/main ref the working tree stands in, and the source says so.
    bare = make_repo(tmp_path / "b", origin=False)
    (bare / ".github" / "workflows" / "housekeeping.yml").write_text(
        HK_YML.replace("0 3 * * *", "0 3 * * 0"), encoding="utf-8"
    )
    got, source = SR.main_scheduled_workflows(bare)
    assert source.startswith("working tree")
    assert {w["file"]: w["crons"] for w in got}["housekeeping.yml"] == ["0 3 * * 0"]


def test_freshness_with_no_origin_or_no_schedule_makes_zero_calls(tmp_path, gh):
    bare = make_repo(tmp_path / "b", origin=False)
    assert SR.refresh_freshness(bare, tmp_path / "wl.md", force=True)["state"] == "unset"
    plain = make_repo(tmp_path / "p", workflows={"plain.yml": PLAIN_YML})
    doc = SR.refresh_freshness(plain, tmp_path / "wl.md", force=True)
    assert (doc["state"], doc["rows"]) == ("ok", [])
    assert gh.calls() == []
    # Control: a scheduled workflow on main makes the read.
    serve_fresh(gh, [])
    SR.refresh_freshness(make_repo(tmp_path / "r"), tmp_path / "wl.md", force=True)
    assert gh.calls("actions/workflows?per_page=100")


def test_freshness_fresh_is_silent_and_cached(repo, tmp_path, gh):
    wlp = tmp_path / "wl.md"
    serve_fresh(
        gh,
        [
            run(1, created=iso_ago(5 * 3600)),
            run(2, file="housekeeping.yml", created=iso_ago(20 * 3600)),
        ],
    )
    doc = SR.refresh_freshness(repo, wlp)
    assert doc["state"] == "ok"
    assert doc["discovered"] == 2
    assert {r["file"]: r["verdict"] for r in doc["rows"]} == {
        "ci.yml": "fresh",
        "housekeeping.yml": "fresh",
    }
    assert SR.freshness_advisory(doc) == ""
    page = "actions/runs?event=schedule"
    assert len(gh.calls(page)) == 1
    SR.refresh_freshness(repo, wlp)
    assert len(gh.calls(page)) == 1, "inside the TTL every session reads the cache"
    SR.refresh_freshness(repo, wlp, force=True)
    assert len(gh.calls(page)) == 2


def test_freshness_49h_stale_names_the_workflow_and_the_fix(repo, tmp_path, gh):
    serve_fresh(
        gh,
        [
            run(1, created=iso_ago(5 * 3600)),
            run(2, file="housekeeping.yml", created=iso_ago(49 * 3600)),
        ],
    )
    doc = SR.refresh_freshness(repo, tmp_path / "wl.md", force=True)
    text = SR.freshness_advisory(doc, "deadbeef")
    assert "STALE: Housekeeping (housekeeping.yml), cron 0 3 * * *" in text, text
    assert "gh workflow enable housekeeping.yml --repo fake/repo" in text
    # HK_YML declares no workflow_dispatch, so no dispatch line; ci.yml is fresh and unnamed.
    assert "gh workflow run" not in text
    assert "Console CI" not in text
    assert "worklist.py --add deadbeef 'sched-stale:housekeeping" in text
    assert gh.calls("actions/permissions"), "an actionable row reads the repo's Actions switch"
    # Control: 47 h is inside the window, so the same read is silent.
    serve_fresh(
        gh,
        [
            run(1, created=iso_ago(5 * 3600)),
            run(2, file="housekeeping.yml", created=iso_ago(47 * 3600)),
        ],
    )
    assert SR.freshness_advisory(SR.refresh_freshness(repo, tmp_path / "wl.md", force=True)) == ""


def test_freshness_unreadable_is_named_not_fresh(repo, tmp_path, gh):
    gh.reset()
    gh.route("actions/workflows?per_page=100", rc=1, err="gh: Not Found (HTTP 404)")
    doc = SR.refresh_freshness(repo, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unreadable"
    assert "UNCHECKED, not fine" in SR.freshness_advisory(doc)


def test_session_start_shows_the_cached_freshness_with_zero_calls(tmp_path, gh, monkeypatch):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    wlp = tmp_path / "wl.md"
    wlp.write_text("", encoding="utf-8")
    stale_row = {
        "file": "housekeeping.yml",
        "stem": "housekeeping",
        "name": "Housekeeping",
        "crons": ["0 3 * * *"],
        "dispatchable": True,
        "state": "active",
        "verdict": "stale",
        "last_run_at": iso_ago(3 * 86400),
        "last_run_id": 7,
        "age_s": 3 * 86400,
        "window_s": 48 * 3600,
        "why": "",
    }
    doc = {
        "state": "ok",
        "error": "",
        "at": time.time(),
        "slug": "fake/repo",
        "rows": [stale_row],
        "actions_enabled": True,
    }
    GH.cache_write(SR.freshness_path(wlp), doc)
    line = SR.session_start_line(wlp)
    assert "STALE: Housekeeping (housekeeping.yml)" in line, line
    assert gh.calls() == [], "SessionStart makes zero gh calls"
    # Control: the same row fresh says nothing.
    GH.cache_write(SR.freshness_path(wlp), dict(doc, rows=[dict(stale_row, verdict="fresh")]))
    assert SR.session_start_line(wlp) == ""


def _stop_world_fresh(fix, hk_age_s):
    """A Stop world whose scheduled runs on main are all green, Console CI 5 h ago and Housekeeping `hk_age_s` ago, so only the freshness check can speak."""
    fix.setup()
    fix.brief_now()
    make_repo(fix.proj)
    shim = Gh(fix.base)
    serve(
        shim,
        [
            run(GREEN_RUN, conclusion="success", created=iso_ago(5 * 3600)),
            run(2, file="housekeeping.yml", conclusion="success", created=iso_ago(hk_age_s)),
        ],
    )
    fresh_routes(shim)
    env = {"PATH": "%s%s%s" % (shim.bindir, os.pathsep, fix.env.get("PATH", ""))}
    return shim, env


def test_the_stop_names_a_scheduled_workflow_github_stopped_firing(wl):
    """Review 10b4ed2b.1: refresh_freshness ran only from the manual --freshness path, so a cron GitHub stopped firing reached no session. The Stop hook now reads it and queues the advisory."""
    shim, env = _stop_world_fresh(wl, int(48.5 * 3600))
    got = wl.run(env)
    # 48.5 h: past the freshness advisory's 48 h window, inside the owed-stale window (2 x 24 h + 1 h, DI9), so only the advisory speaks here.
    assert "SCHEDULED WORKFLOWS NOT FIRING" in got.out, got.out[:2500]
    assert "STALE: Housekeeping (housekeeping.yml), cron 0 3 * * *" in got.out
    assert "worklist.py --add deadbeef 'sched-stale:housekeeping" in got.out
    assert "SCHEDULED RED" not in got.out, "both runs are green; only freshness speaks"
    assert shim.calls("actions/workflows?per_page=100"), "the freshness read really ran"
    assert SR.read_freshness(wl.wl) is not None, "the stop caches the document for SessionStart"


def test_the_stop_is_silent_when_every_scheduled_workflow_fired(wl):
    shim, env = _stop_world_fresh(wl, 20 * 3600)
    got = wl.check_quiet("SCHEDULED WORKFLOWS NOT FIRING", result=wl.run(env))
    assert "SCHEDULED-RUN FRESHNESS" not in got.out
    assert "scheduled-freshness check failed" not in got.out
    assert shim.calls("actions/workflows?per_page=100"), "the read ran and judged both fresh"


# --------------------------------------------------------------------------- DI9: a schedule that stops firing is stale (PLAN-cloud-inventory)

WEEKLY_YML = """name: Weekly
on:
  schedule:
    - cron: '0 4 * * 1'
jobs: {}
"""


def stale_of(repo, tmp_path, gh, hours, runs=None, now=None):
    """The `stale` verdict of the one scheduled workflow after a refresh whose newest run is `hours` old (no run at all when `hours` is None)."""
    now = time.time() if now is None else now
    wf_runs = (
        runs
        if runs is not None
        else (
            [] if hours is None else [run(7, conclusion="success", created=hours_ago(hours, now))]
        )
    )
    serve(gh, wf_runs)
    doc = SR.refresh(repo, tmp_path / "wl.md", force=True, now=now)
    return doc, row_of(doc, "ci")


def test_a_daily_schedule_three_days_silent_is_stale_and_two_hours_is_not(tmp_path, gh):
    repo = make_repo(tmp_path / "r", workflows={"ci.yml": CI_YML})
    _doc, old = stale_of(repo, tmp_path, gh, 72)
    assert (old["stale"], old["red"]) == (True, False)
    assert "72 h old" in old["stale_why"]
    # Controls: the same workflow two hours after its newest run, and 20 h (inside 2 x 24 h + 1 h), are fresh; 50 h is not.
    assert stale_of(repo, tmp_path, gh, 2)[1]["stale"] is False
    assert stale_of(repo, tmp_path, gh, 20)[1]["stale"] is False
    assert stale_of(repo, tmp_path, gh, 50)[1]["stale"] is True


def test_a_weekly_schedule_five_days_old_is_fresh(tmp_path, gh):
    repo = make_repo(
        tmp_path / "r", workflows={"ci.yml": WEEKLY_YML.replace("Weekly", "Console CI")}
    )
    assert stale_of(repo, tmp_path, gh, 5 * 24)[1]["stale"] is False
    # Control: past twice the weekly period plus an hour it is stale.
    assert stale_of(repo, tmp_path, gh, 14 * 24 + 2)[1]["stale"] is True


def test_a_scheduled_workflow_with_no_run_is_stale_once_it_is_older_than_its_window(tmp_path, gh):
    repo = make_repo(tmp_path / "r", workflows={"ci.yml": CI_YML})
    # The file landed just now: its first firing is not overdue, so no verdict yet.
    assert stale_of(repo, tmp_path, gh, None)[1]["stale"] is False
    # A month later with still no run, it is stale.
    _doc, row = stale_of(repo, tmp_path, gh, None, now=time.time() + 30 * 86400)
    assert row["stale"] is True
    assert "no scheduled run on record" in row["stale_why"]
    assert row["run_id"] is None


def test_a_stale_row_is_owed_like_a_red_and_a_fresh_one_is_not(tmp_path, gh):
    repo = make_repo(tmp_path / "r", workflows={"ci.yml": CI_YML})
    wlp = tmp_path / "wl.md"
    doc, _row = stale_of(repo, tmp_path, gh, 72)
    got = SR.assess(wlp, [], "aaaaaaaa-1", doc)
    assert [r["stem"] for r in got["block"]] == ["ci"]
    f = SR.fields(got["block"][0], "aaaaaaaa")
    assert f["add"].startswith("sched:ci -- Console CI schedule stale on main")
    assert "stale" in f["conclusion"]
    # Control: the same workflow 2 h after its run owes nothing, and a tracking item takes the claim's place.
    fresh_doc, _r = stale_of(repo, tmp_path, gh, 2)
    assert SR.assess(tmp_path / "wl2.md", [], "aaaaaaaa-1", fresh_doc)["block"] == []
    item = {"state": " ", "owner": "bbbbbbbb", "text": f["add"], "id": "x1"}
    peer = SR.assess(tmp_path / "wl3.md", [item], "aaaaaaaa-1", doc)
    assert peer["block"] == []
    assert [r["stem"] for r, _o in peer["peer"]] == ["ci"]


# judge_stale's two unknowns (review 4433a559): a run stamp that does not parse is a run whose age is unknown, never "no scheduled run on record"; and a workflow git cannot date reads as long on main, so a never-run one is stale, deliberately, and says why.
DAILY = ["0 3 * * *"]
NOW = 1_800_000_000.0


def test_judge_stale_unparseable_stamp_names_the_stamp_not_a_missing_run():
    stale, why = SR.judge_stale(DAILY, "not-a-date", NOW, first_seen=NOW - 10)
    assert stale
    assert "not-a-date" in why
    assert "no scheduled run on record" not in why


def test_judge_stale_never_run_with_unknown_first_seen_is_stale_and_says_so():
    stale, why = SR.judge_stale(DAILY, None, NOW, first_seen=None)
    assert stale
    assert "git cannot say when" in why


def test_judge_stale_never_run_inside_its_window_is_not_stale():
    # Control for the case above: the same never-run workflow, dated by git as landed an hour ago, is not stale.
    assert SR.judge_stale(DAILY, None, NOW, first_seen=NOW - 3600) == (False, "")


def test_the_stop_words_a_stale_schedule_as_stale_and_names_no_run(wl):
    """DI9 wiring: a stale-only row takes V_SCHEDULED_STALE, which prints no `ci-trace.py --run` line for a run that may not exist; a red row keeps V_SCHEDULED_RED."""
    shim, env = _stop_world_fresh(wl, 72 * 3600)
    got = wl.run(env)
    assert "SCHEDULED WORKFLOW STALE ON MAIN, UNTRACKED" in got.out, got.out[:2500]
    assert "Housekeeping (housekeeping.yml) has not fired on schedule" in got.out
    assert (
        "worklist.py --add deadbeef 'sched:housekeeping -- Housekeeping schedule stale on main"
        in got.out
    )
    assert "gh workflow view housekeeping.yml" in got.out
    assert "ci-trace.py --run" not in got.out, "a stale schedule names no run id"
    assert "SCHEDULED RED ON MAIN" not in got.out
    assert got.decision == "block"
    assert shim.calls("actions/runs?event=schedule"), "the read really ran"


def test_the_stop_words_a_ticked_stale_schedule_as_a_stale_tick(wl):
    """Review 11611275.1: the tick branch picks V_SCHEDULED_STALE_TICK for a stale-only row through `_sr_text`; the whole hook is driven to it, so swapping the tick arguments or dropping the stale one turns this red."""
    _shim, env = _stop_world_fresh(wl, 72 * 3600)
    add = "sched:housekeeping -- Housekeeping schedule stale on main"
    made = wl.cli("--add", "deadbeef", add)
    assert made.rc == 0, made.err
    found = re.search(r"#([0-9a-f]{8})", made.out)
    assert found, made.out
    item = found.group(1)
    ticked = wl.cli("--tick", "deadbeef", item, "checked the workflow, exit 0 nocommit:research")
    assert ticked.rc == 0, ticked.out + ticked.err
    got = wl.run(env)
    assert "STALE SCHEDULE TICKED WITHOUT EVIDENCE" in got.out, got.out[:2500]
    assert "ci-trace.py --scheduled" in got.out
    assert "SCHEDULED RED TICKED" not in got.out, "a stale row never takes the red-tick wording"
    assert "ci-trace.py --run" not in got.out, "a stale schedule names no run id"


def test_the_stale_texts_render_from_a_stale_row_without_a_run():
    """The catalogue strings take the keys `fields` gives a stale-only row whose run is None, and print no run line."""
    row = {
        "stem": "housekeeping",
        "file": "housekeeping.yml",
        "name": "Housekeeping",
        "stale": True,
        "red": False,
        "run_id": None,
        "stale_why": "no scheduled run on record",
    }
    assert SR._is_stale_only(row)
    f = SR.fields(row, "deadbeef")
    block = M.V_SCHEDULED_STALE % f
    tick = M.V_SCHEDULED_STALE_TICK % dict(f, item="ab12")
    for text in (block, tick):
        assert "no scheduled run on record" in text
        assert "--run" not in text
        assert (
            "worklist.py --add deadbeef 'sched:housekeeping -- Housekeeping schedule stale" in text
        )
    # Control: the red wording does print the run line, which is what the stale wording must not.
    assert "--run ? --why" in M.V_SCHEDULED_RED % f


# --------------------------------------------------------------------------- the deploy inventory's cron rows (PLAN-cloud-inventory DI9)
STAMP = ".ci/cache/pins-soaked/last-run.json"
WRITER = ".claude/hooks/stop/wl_soakedpins.py"


def inventory_root(tmp_path, rows, workflows=None):
    root = tmp_path / "inv"
    (root / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (root / ".ci" / "config" / "cloud-inventory.json").write_text(
        json.dumps({"schema": 1, "targets": rows}), encoding="utf-8"
    )
    for name, text in (workflows or {}).items():
        wdir = root / ".github" / "workflows"
        wdir.mkdir(parents=True, exist_ok=True)
        (wdir / name).write_text(text, encoding="utf-8")
    return root


def duty_row(**caps):
    row = {
        "id": "cron:%s#daily" % STAMP,
        "kind": "cron",
        "ref": {"stamp": STAMP, "writer": WRITER},
        "owner": WRITER,
        "purpose": "the daily pins duty",
    }
    if caps:
        row["capabilities"] = {"stale-alarm": caps}
    return row


def stamp_day(root, days_ago, now=NOW):
    path = root / STAMP
    path.parent.mkdir(parents=True, exist_ok=True)
    day = time.strftime("%Y-%m-%d", time.gmtime(now - days_ago * 86400))
    path.write_text(json.dumps({"day": day, "state": "done", "rc": 0}), encoding="utf-8")


def test_a_duty_stamp_two_days_old_is_stale_and_one_day_old_is_not(tmp_path):
    root = inventory_root(tmp_path, [duty_row()])
    stamp_day(root, 2)
    [row] = SR.duty_rows(root, NOW)
    assert (row["stale"], row["duty"], row["file"]) == (True, True, STAMP)
    assert "2 UTC day(s) ago" in row["stale_why"]
    # Control: yesterday's stamp (no stop yet today) is fresh.
    stamp_day(root, 1)
    assert SR.duty_rows(root, NOW)[0]["stale"] is False


def test_a_duty_row_reads_its_declared_max_age(tmp_path):
    root = inventory_root(tmp_path, [duty_row(stale_by="wl_schedred", max_age="96h")])
    stamp_day(root, 3)
    assert SR.duty_rows(root, NOW)[0]["stale"] is False
    stamp_day(root, 4)
    assert SR.duty_rows(root, NOW)[0]["stale"] is True


def test_a_duty_stamp_with_no_readable_day_is_stale_and_an_absent_one_is_no_verdict(tmp_path):
    root = inventory_root(tmp_path, [duty_row()])
    assert SR.duty_rows(root, NOW) == [], "a duty that never ran in this tree owes nothing"
    (root / STAMP).parent.mkdir(parents=True)
    (root / STAMP).write_text("{not json", encoding="utf-8")
    [row] = SR.duty_rows(root, NOW)
    assert row["stale"] is True
    assert "no readable day" in row["stale_why"]


def test_a_stale_duty_is_owed_in_its_own_list_and_a_fresh_one_is_not(tmp_path):
    root = inventory_root(tmp_path, [duty_row()])
    stamp_day(root, 3, now=time.time())
    doc = {"state": "ok", "workflows": [], "duties": SR.duty_rows(root), "inventory_orphans": []}
    got = SR.assess(tmp_path / "wl.md", [], "aaaaaaaa-1", doc)
    assert [r["stem"] for r in got["duty"]] == ["duty-wl_soakedpins"]
    assert got["block"] == []
    assert got["peer"] == []
    text = SR.duty_text(got["duty"][0], "aaaaaaaa")
    assert STAMP in text
    assert WRITER in text
    assert "worklist.py --add aaaaaaaa 'sched:duty-wl_soakedpins" in text
    # Control: a fresh stamp owes nothing.
    stamp_day(root, 0, now=time.time())
    doc["duties"] = SR.duty_rows(root)
    assert SR.assess(tmp_path / "wl2.md", [], "aaaaaaaa-1", doc)["duty"] == []


def test_a_cron_row_the_workflow_no_longer_declares_is_reported(tmp_path):
    rows = [
        {
            "id": "cron:.github/workflows/hk.yml#0 3 * * *",
            "kind": "cron",
            "ref": {"workflow": ".github/workflows/hk.yml", "cron": "0 3 * * *"},
        },
        {
            "id": "cron:.github/workflows/hk.yml#0 9 * * *",
            "kind": "cron",
            "ref": {"workflow": ".github/workflows/hk.yml", "cron": "0 9 * * *"},
        },
        {
            "id": "cron:.github/workflows/gone.yml#0 2 * * *",
            "kind": "cron",
            "ref": {"workflow": ".github/workflows/gone.yml", "cron": "0 2 * * *"},
        },
    ]
    root = inventory_root(tmp_path, rows, {"hk.yml": HK_YML})
    orphans = SR.orphan_rows(root)
    assert sorted(o["inventory_id"] for o in orphans) == [
        "cron:.github/workflows/gone.yml#0 2 * * *",
        "cron:.github/workflows/hk.yml#0 9 * * *",
    ], "the declared cron is not reported; the dropped cron and the deleted workflow are"
    got = SR.assess(
        tmp_path / "wl.md",
        [],
        "aaaaaaaa-1",
        {"state": "ok", "workflows": [], "inventory_orphans": orphans},
    )
    assert len(got["orphan"]) == 2
    advisory = SR.orphan_advisory(got["orphan"])
    assert "no longer declares" in advisory
    assert "gone.yml" in advisory
    assert SR.orphan_advisory([]) is None


def test_refresh_carries_the_inventory_rows_with_no_origin(tmp_path):
    rows = [
        duty_row(),
        {
            "id": "cron:.github/workflows/hk.yml#0 9 * * *",
            "kind": "cron",
            "ref": {"workflow": ".github/workflows/hk.yml", "cron": "0 9 * * *"},
        },
    ]
    root = inventory_root(tmp_path, rows, {"hk.yml": HK_YML})
    stamp_day(root, 5, now=time.time())
    doc = SR.refresh(root, tmp_path / "wl.md", force=True)
    assert doc["state"] == "unset"
    assert [r["stale"] for r in doc["duties"]] == [True]
    assert [o["cron"] for o in doc["inventory_orphans"]] == ["0 9 * * *"]


def test_a_duty_declared_under_a_day_takes_the_default_window(tmp_path):
    """Review dcfa498c.3: the stamp is a UTC day, so `12h` cannot be judged; it must not make yesterday's stamp stale."""
    root = inventory_root(tmp_path, [duty_row(stale_by="wl_schedred", max_age="12h")])
    stamp_day(root, 1)
    assert SR.duty_rows(root, NOW)[0]["stale"] is False, "yesterday's day stamp is not stale at 12h"
    stamp_day(root, 2)
    assert SR.duty_rows(root, NOW)[0]["stale"] is True, "two days behind is stale at the default"
    # Control: a declared whole-day window still applies as written.
    assert SR._max_age_days(duty_row(stale_by="wl_schedred", max_age="3d")) == 3
    assert SR._max_age_days(duty_row(stale_by="wl_schedred", max_age="48h")) == 2


def test_an_unreadable_inventory_is_an_error_not_an_empty_list(tmp_path):
    """Review dcfa498c.2: an inventory file that is there but corrupt is named in `inventory_error`; an absent one is no verdict."""
    root = inventory_root(tmp_path, [duty_row()])
    stamp_day(root, 5, now=time.time())
    (root / ".ci" / "config" / "cloud-inventory.json").write_text("{not json", encoding="utf-8")
    doc = SR.refresh(root, tmp_path / "wl.md", force=True)
    assert "unreadable" in doc.get("inventory_error", ""), doc
    assert doc["duties"] == []
    assert doc["inventory_orphans"] == []
    # Control: no inventory file at all is silent.
    bare = tmp_path / "bare"
    bare.mkdir()
    assert "inventory_error" not in SR.refresh(bare, tmp_path / "wl2.md", force=True)


def test_every_inventory_reader_raises_on_an_unreadable_file_and_the_error_carries_no_foreign_text(
    tmp_path, monkeypatch
):
    """Review 26418122.2 and .1: `duty_rows`, `orphan_rows` and `inventory_cron_rows` each raise the file's own error, and `refresh` prints exception text only for that error, never a foreign exception's."""
    root = inventory_root(tmp_path, [duty_row()])
    (root / ".ci" / "config" / "cloud-inventory.json").write_text("{not json", encoding="utf-8")
    for reader in (SR.inventory_cron_rows, SR.duty_rows, SR.orphan_rows):
        with pytest.raises(SR.InventoryUnreadableError) as caught:
            reader(root)
        assert "line 1 column 2" in str(caught.value), str(caught.value)

    # Control: a foreign exception's text (a label) is not recorded, only its type.
    def boom(_root, _now=None):
        raise KeyError("acme-secret-label")

    monkeypatch.setattr(SR, "duty_rows", boom)
    doc = SR.refresh(root, tmp_path / "wl.md", force=True)
    assert doc["inventory_error"] == "KeyError", doc


# The Stop hook runs the pins duty itself and re-stamps `STAMP` every stop, so the stale duty driven through the hook is a second, unrun one.
OTHER_STAMP = ".ci/cache/other-duty/last-run.json"


def _other_duty_row():
    row = duty_row()
    row["id"] = "cron:%s#daily" % OTHER_STAMP
    row["ref"] = {"stamp": OTHER_STAMP, "writer": WRITER}
    return row


def _inventory_stop_world(fix, rows, stamp_days=None):
    """A Stop world whose tree is the deploy-inventory gate's own fixture (so its report stays quiet) plus `rows`."""
    gate = wlfix.import_wl("wl_deployinv").wl_gh.import_ci("rediacc_ci.quality.deploy_inventory")
    fix.setup()
    fix.brief_now()
    root = make_repo(fix.proj, origin=False, workflows={"hk.yml": HK_YML})
    gate._fixture(root)
    gate.write_baseline(root / ".ci/policy" / gate.BASELINE_NAME, {})
    (root / WRITER).parent.mkdir(parents=True, exist_ok=True)
    (root / WRITER).write_text("# writes %s and %s\n" % (STAMP, OTHER_STAMP), encoding="utf-8")
    owned = [
        {**r, "owner": r.get("owner") or WRITER, "purpose": r.get("purpose") or "p"} for r in rows
    ]
    # The schedule the workflow really declares gets its own row, so the gate's report stays quiet and only the duty and the orphan under test speak.
    owned.append(
        {
            "id": "cron:.github/workflows/hk.yml#0 3 * * *",
            "kind": "cron",
            "ref": {"workflow": ".github/workflows/hk.yml", "cron": "0 3 * * *"},
            "owner": ".github/workflows/hk.yml",
            "purpose": "daily",
        }
    )
    gate._edit_inventory(root, lambda d: d["targets"].extend(owned))
    if stamp_days is not None:
        _stamp(root, OTHER_STAMP, stamp_days)
    return root


def _stamp(root, rel, days_ago):
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    day = time.strftime("%Y-%m-%d", time.gmtime(time.time() - days_ago * 86400))
    path.write_text(json.dumps({"day": day, "state": "done", "rc": 0}), encoding="utf-8")


def test_the_stop_owes_a_stale_duty(wl):
    """Review 63610d40.3: the stale-duty block is reached through the real hook, not through grep of wl_checks; a fresh stamp owes nothing."""
    root = _inventory_stop_world(wl, [_other_duty_row()], stamp_days=5)
    got = wl.run()
    assert "DUTY STALE, UNTRACKED" in got.out, got.out[:3500]
    assert OTHER_STAMP in got.out
    assert got.decision == "block"
    # Control: the same tree with a fresh stamp owes nothing.
    _stamp(root, OTHER_STAMP, 0)
    assert "DUTY STALE" not in wl.run().out


def test_the_stop_reports_an_orphan_cron_row(wl, tmp_path):
    """Review 63610d40.3: the orphan advisory is reached through the real hook; a tree with no orphan row prints none."""
    orphan = {
        "id": "cron:.github/workflows/hk.yml#0 9 * * *",
        "kind": "cron",
        "ref": {"workflow": ".github/workflows/hk.yml", "cron": "0 9 * * *"},
    }
    _inventory_stop_world(wl, [orphan])
    assert "INVENTORY CRON ROW WITHOUT ITS SCHEDULE" in wl.run().out
    other = wlfix.Fixture(tmp_path / "ctl")
    _inventory_stop_world(other, [])
    assert "INVENTORY CRON ROW WITHOUT ITS SCHEDULE" not in other.run().out


def test_the_stop_names_an_unreadable_inventory(wl):
    """Review dcfa498c.2: the stop prints the unreadable-inventory advisory."""
    root = _inventory_stop_world(wl, [duty_row()], stamp_days=5)
    (root / ".ci" / "config" / "cloud-inventory.json").write_text("{not json", encoding="utf-8")
    got = wl.run()
    assert "The deploy inventory could not be read" in got.out, got.out[:2500]


class _SeenError(Exception):
    pass


def test_the_by_hand_freshness_read_resolves_the_store_from_project_start_not_from_its_own_file(
    tmp_path, monkeypatch
):
    """`wl_schedred.py --freshness` run from another checkout (CLAUDE_PROJECT_DIR set) must read THAT checkout's store: `_main` derived its root from `__file__`, the wake-timer bug's shape (class sweep of lease d778be9d-422)."""
    proj = tmp_path / "other-checkout"
    (proj / ".git").mkdir(parents=True)
    tmp = tmp_path / "tmp"
    tmp.mkdir()
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(proj))
    monkeypatch.setenv("TMPDIR", str(tmp))
    seen = {}

    def spy(root, worklist, **_kw):
        seen["root"], seen["worklist"] = root, worklist
        raise _SeenError

    monkeypatch.setattr(SR, "refresh_freshness", spy)
    with pytest.raises(_SeenError):
        SR._main(["--freshness"])
    assert str(seen["root"]) == str(proj.resolve())
    assert seen["worklist"] == SR.C.worklist_for(str(proj))
    # CONTROL: with no override the same call names this file's own repo, so the assertion above can only pass through the environment.
    monkeypatch.delenv("CLAUDE_PROJECT_DIR")
    with pytest.raises(_SeenError):
        SR._main(["--freshness"])
    assert str(seen["root"]) != str(proj.resolve())
