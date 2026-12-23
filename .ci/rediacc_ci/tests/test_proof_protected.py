"""rediacc_ci.proof.protected: the do-not-touch list of a live target (PLAN-proof-auto.md PA12)."""

import datetime
import json

import pytest

from rediacc_ci import paths
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import protected as P
from rediacc_ci.well_known import BENCH_ORIGIN, DATASTORE_PATH

NOON = datetime.datetime(2026, 12, 22, 11, 0, tzinfo=datetime.UTC)
NIGHT = datetime.datetime(2026, 12, 22, 2, 0, tzinfo=datetime.UTC)  # 03:00 in Berlin
RDC = ["./rdc.sh", "--config", "eu-bench"]
RESTART = [*RDC, "machine", "restart-services", "hostinger", "--include-docker"]
ONE = "rdc machine restart-services hostinger --repo gitlab"


@pytest.mark.parametrize("now", [NOON, NIGHT])
@pytest.mark.parametrize("repo", ["mail", "cloud", "nextcloud"])
@pytest.mark.parametrize(
    "shape",
    [
        ["repo", "fork", "%s@hostinger", "--tag", "t"],
        ["repo", "exec", "%s:pre-cve@hostinger", "--", "id"],
        ["repo", "backup", "%s", "-m", "hostinger"],
        ["machine", "restart-services", "hostinger", "--repo", "%s"],
        ["term", "connect", "hostinger", "-c", "ls " + DATASTORE_PATH + "/mounts/%s"],
    ],
)
def test_a_protected_repository_is_refused_at_any_hour(shape, repo, now):
    argv = [*RDC, *(w.replace("%s", repo) for w in shape)]
    assert P.refusal(argv, now).startswith("%s on hostinger is on the do-not-touch list" % repo)


@pytest.mark.parametrize(
    "argv",
    [
        RESTART,
        [*RDC, "machine", "setup", "hostinger", "--yes", "--no-converge"],
        [*RDC, "term", "connect", "hostinger", "-c", "sudo systemctl restart docker"],
        # Review 7596468a.2: a single-repository restart beside it does not open the day for the full one.
        [
            *RDC,
            "term",
            "connect",
            "hostinger",
            "-c",
            "systemctl restart docker; rdc machine restart-services hostinger --repo gitlab",
        ],
        [
            *RDC,
            "term",
            "connect",
            "hostinger",
            "-c",
            "rdc machine restart-services hostinger && rdc repo up x --repo gitlab",
        ],
        # Review f328165c.1: a command inside the single-repository one.
        [*RDC, "term", "connect", "hostinger", "-c", ONE + " $(systemctl restart docker)"],
        [*RDC, "term", "connect", "hostinger", "-c", ONE + " `reboot`"],
        [*RDC, "machine", "restart-services", "hostinger", "--repo", "x$(reboot)"],
        [*RDC, "machine", "restart-services", "hostinger", "--repo", ""],
        [*RDC, "machine", "restart-services", "hostinger", "--repo"],
    ],
)
def test_a_restart_of_everything_waits_for_the_night(argv):
    assert "only between 02:00 and 06:00 Europe/Berlin" in P.refusal(argv, NOON)
    assert P.refusal(argv, NIGHT) == ""


def test_control_what_touches_neither_runs_at_noon():
    for argv in (
        [*RDC, "machine", "status", "hostinger", "-o", "json"],
        [*RDC, "repo", "fork", "gr11@hostinger", "--tag", "t"],
        [*RDC, "machine", "restart-services", "hostinger", "--repo", "gitlab"],
        ["curl", BENCH_ORIGIN + "/health", "--config", "eu-bench"],
        ["./rdc.sh", "--config", "dev", "machine", "restart-services", "hd12", "--include-docker"],
        ["./rdc.sh", "--config", "dev", "repo", "fork", "mail@hd12"],
    ):
        assert P.refusal(argv, NOON) == "", argv


@pytest.mark.parametrize(
    ("hour", "minute", "allowed"),
    [(0, 59, False), (1, 0, True), (4, 15, True), (4, 16, False), (5, 0, False)],
)
def test_the_window_is_local_and_leaves_time_for_a_full_round(hour, minute, allowed):
    now = datetime.datetime(2026, 12, 22, hour, minute, tzinfo=datetime.UTC)
    assert (P.refusal(RESTART, now) == "") is allowed
    summer = datetime.datetime(2026, 7, 1, 0, 30, tzinfo=datetime.UTC)  # 02:30 in Berlin
    assert P.refusal(RESTART, summer) == ""


@pytest.mark.parametrize(
    "rule",
    [
        {},
        {"repos": [], "restart_window": ["02:00", "06:00"], "time_zone": "Europe/Berlin"},
        {"repos": ["mail"], "restart_window": ["2am", "06:00"], "time_zone": "Europe/Berlin"},
        {"repos": ["mail"], "restart_window": ["02:00", "06:00"], "time_zone": "Mars/Base"},
        {"repos": ["mail"], "restart_window": ["05:30", "06:00"], "time_zone": "Europe/Berlin"},
    ],
)
def test_a_broken_list_refuses(tmp_path, rule):
    target = {"config": "eu-bench", "machines": ["hostinger"], "protected": rule}
    (tmp_path / ".ci" / "config").mkdir(parents=True)
    (tmp_path / P.MAP_REL).write_text(
        json.dumps({"tiers": {"live": {"targets": {"hostinger": target}}}})
    )
    assert "cannot be read" in P.refusal(RESTART, NIGHT, tmp_path)


def test_a_target_that_lost_its_list_refuses(tmp_path):
    """Dropping the whole entry must not open the machine."""
    target = {"config": "eu-bench", "machines": ["hostinger"]}
    (tmp_path / ".ci" / "config").mkdir(parents=True)
    (tmp_path / P.MAP_REL).write_text(
        json.dumps({"tiers": {"live": {"targets": {"hostinger": target}}}})
    )
    assert "cannot be read" in P.refusal(RESTART, NIGHT, tmp_path)


def test_a_missing_map_refuses(tmp_path):
    assert "cannot be read" in P.refusal(RESTART, NIGHT, tmp_path)


def test_the_committed_list_names_every_protected_repository():
    """CONTROL on the real map: dropping one, or the whole entry, is a red test and never a quiet restart."""
    entry = json.loads((paths.repo_root() / P.MAP_REL).read_text())["tiers"]["live"]["targets"][
        "hostinger"
    ]
    # The cloud of the operator is the repository `nextcloud`, served at cloud.rediacc.io.
    assert set(entry["protected"]["repos"]) >= {"mail", "cloud", "nextcloud"}
    assert entry["protected"]["restart_window"] == ["02:00", "06:00"]


def test_control_every_registered_check_still_runs_at_noon():
    """The list blocks no check the registry holds today: they read, and none names a protected repository."""
    seen = 0
    for check in LT.registry().values():
        for target in check.targets:
            for run in LT.expand(check, target):
                seen += 1
                assert P.refusal(run.argv, NOON) == "", run.argv
    assert seen > 10
