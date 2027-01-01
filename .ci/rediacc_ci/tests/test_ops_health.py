"""ops_health against an injected runner and HTTP function: no rdc call, no SSH and no request leaves the process (agent/plans/PLAN-health-checks-local.md L1, L2, L4)."""

from __future__ import annotations

import datetime
import hashlib
import io
import json
import os
import pathlib
import subprocess
import time
from typing import Any

import pytest

from rediacc_ci.ops import ops_health as oh

NOW = datetime.datetime(2026, 11, 6, 12, 0, tzinfo=datetime.UTC)
CFG = oh.load_config(pathlib.Path("/nonexistent"))


def envelope(data) -> str:
    return json.dumps({"success": True, "command": "x", "data": data, "errors": None})


HEALTH_OK = {"healthy": True, "exitCode": 0, "message": "ok", "issues": []}
LISTING_OK = {
    "repositories": [{"name": "app", "guid": "g-app", "autostart": True}],
    "backup_coverage": {"repos": [{"guid": "g-app", "name": "app", "age_days": 0}]},
}


def _verb_args(argv):
    """The rdc arguments after the program and any leading `--config <name>`."""
    args = list(argv[1:])
    return args[2:] if args[:1] == ["--config"] else args


class Fleet:
    """A scripted rdc: answers per (config, verb) and records every call with its environment."""

    def __init__(self, machines=("m1",), health=(0, HEALTH_OK), status=0, listing=LISTING_OK):
        # The default config and ENV's RDC_HEALTH_CONFIGS name ("prod") list `machines`; any other config the scenario did not script lists none, so a test cannot pass on machines it never meant a config to hold.
        self.machines: dict[str | None, list] = {None: list(machines), "prod": list(machines)}
        self.health = health
        self.status = status
        self.listing = listing
        self.calls: list[tuple[list, dict]] = []
        self.timeout_on: str | None = None

    def __call__(self, argv, env, _timeout):
        self.calls.append((list(argv), dict(env)))
        args = list(argv[1:])
        config = None
        if args[:1] == ["--config"]:
            config, args = args[1], args[2:]
        verb = " ".join(args[:2])
        if self.timeout_on and self.timeout_on in " ".join(args):
            return oh.Result(124, "", "", timed_out=True)
        if verb == "machine list":
            names = self.machines.get(config, [])
            return oh.Result(0, envelope([{"name": n} for n in names]))
        if verb == "machine health":
            rc, data = self.health
            return oh.Result(rc, envelope(data) if data is not None else "boom")
        if verb == "machine status":
            if "--health-check" in args or "--stability-check" in args:
                return oh.Result(self.status, "", "unhealthy" if self.status else "")
            return oh.Result(0, envelope(self.listing))
        return oh.Result(99, "", "unexpected %s" % argv)


def machines(fleet, env=None):
    return oh.machines_check(fleet, dict(env or {"PATH": "/usr/bin"}), CFG)


# --------------------------------------------------------------------------- L1


def test_green_machine_is_rc0():
    out = machines(Fleet())
    assert out["rc"] == 0, out["detail"]
    assert out["rows"][0]["state"] == "green"


def test_health_rc1_warning_is_red():
    out = machines(Fleet(health=(1, {**HEALTH_OK, "exitCode": 1, "issues": ["datastore 86%"]})))
    assert out["rc"] == 1
    assert "datastore 86%" in out["detail"]


def test_health_rc2_from_repo_health_error_is_red():
    data = {
        **HEALTH_OK,
        "exitCode": 2,
        "issues": ["repo mail health() error"],
        "findings": [{"code": "repo.health.error", "severity": "error", "subject": "mail"}],
    }
    out = machines(Fleet(health=(2, data)))
    assert out["rc"] == 1
    assert out["rows"][0]["findings"][0]["code"] == "repo.health.error"


def test_status_rc1_is_red():
    out = machines(Fleet(status=1))
    assert out["rc"] == 1
    assert "--containers rc 1" in out["detail"]
    assert "--services rc 1" in out["detail"]


def test_coverage_absent_for_autostart_repo_is_red():
    listing = {"repositories": [{"name": "mail", "guid": "g-m", "autostart": True}]}
    out = machines(Fleet(listing=listing))
    assert out["rc"] == 1
    assert "backup.coverage.absent: mail" in out["detail"]


def test_coverage_present_but_old_is_red_and_non_autostart_is_ignored():
    listing = {
        "repositories": [
            {"name": "a", "guid": "g-a", "autostart": True},
            {"name": "b", "guid": "g-b", "autostart": False},
        ],
        "backup_coverage": {"repos": [{"guid": "g-a", "age_days": 9}]},
    }
    out = machines(Fleet(listing=listing))
    assert out["rc"] == 1
    assert "backup.age.stale: a" in out["detail"]
    assert " b" not in out["detail"].replace("backup.age.stale: a", "")


def test_coverage_read_from_health_json_when_it_carries_repositories():
    data = {**HEALTH_OK, **LISTING_OK}
    fleet = Fleet(health=(0, data), listing={"repositories": [{"name": "x", "autostart": True}]})
    out = machines(fleet)
    assert out["rc"] == 0, out["detail"]
    assert not any(c[0][-2:] == ["-o", "json"] and "status" in c[0] for c in fleet.calls)


def test_repo_at_level_none_is_not_red_and_reported_as_no_check():
    data = {**HEALTH_OK, "repo_health": [{"name": "plain", "level": "none"}]}
    out = machines(Fleet(health=(0, data)))
    assert out["rc"] == 0
    assert out["rows"][0]["no_check"] == ["plain"]
    assert "no check: plain" in out["detail"]


def test_empty_machine_list_is_exit_2():
    out = machines(Fleet(machines=()))
    assert out["rc"] == 2
    assert "names no machine" in out["detail"]


def test_ssh_timeout_is_exit_2():
    fleet = Fleet()
    fleet.timeout_on = "machine health"
    out = machines(fleet)
    assert out["rc"] == 2
    assert out["state"] == "unknown"


def test_red_wins_over_unreadable_in_aggregate():
    fleet = Fleet(machines=("m1", "m2"), status=1)
    out = machines(fleet)
    assert out["rc"] == 1
    assert oh.worst_rc([2, 1, 0]) == 1


def test_no_provision_forced_even_when_caller_unset_it():
    fleet = Fleet()
    machines(fleet, env={"PATH": "/usr/bin"})
    assert fleet.calls
    assert all(env.get("REDIACC_NO_PROVISION") == "1" for _argv, env in fleet.calls)
    fleet2 = Fleet()
    machines(fleet2, env={"PATH": "/usr/bin", "REDIACC_NO_PROVISION": "0"})
    assert all(env.get("REDIACC_NO_PROVISION") == "1" for _argv, env in fleet2.calls)


def test_refresher_machine_health_runs_under_no_provision(tmp_path):
    """The path of the 2026-11-11 incident: the refresher's `machine health` under a named config. The CLI's background
    licence refresh rides every machine-touching command and skips only under REDIACC_NO_PROVISION=1, so each rdc call
    the refresher makes, the health read included, must carry it even when the caller's environment lifts it."""
    runner = Combined()
    run_refresh(tmp_path, runner, Web(status_doc()), env={**ENV, "REDIACC_NO_PROVISION": "0"})
    rdc_calls = [(a, e) for a, e in runner.calls if "rediacc_ci.ops." not in " ".join(a)]
    health = [a for a, _e in rdc_calls if "machine" in a and "health" in a]
    assert health
    assert all(a[1:3] == ["--config", "prod"] for a in health)
    assert all(e.get("REDIACC_NO_PROVISION") == "1" for _a, e in rdc_calls)


def test_configs_from_env_and_the_default_config():
    assert oh.configs_from_env({}) == [None]
    assert oh.configs_from_env({"RDC_HEALTH_CONFIGS": " a, b ,"}) == ["a", "b"]
    fleet = Fleet()
    fleet.machines = {"a": ["x"], "b": ["y"]}
    out = machines(fleet, env={"RDC_HEALTH_CONFIGS": "a,b"})
    assert [(r["config"], r["machine"]) for r in out["rows"]] == [("a", "x"), ("b", "y")]
    assert all(c[0][1:3] in (["--config", "a"], ["--config", "b"]) for c in fleet.calls)


def test_source_names_no_machine_or_config():
    text = pathlib.Path(oh.__file__).read_text(encoding="utf-8")
    for word in ("hostinger", "eu-remote", "eu-bench", '"bench"', "'bench'"):
        assert word not in text


# --------------------------------------------------------------------------- L2: cache, ledger, ingest, offbox


class Web:
    def __init__(self, status_doc=None, status_code=200, ingest_code=200):
        self.status_doc = status_doc
        self.status_code = status_code
        self.ingest_code = ingest_code
        self.calls: list = []

    def __call__(self, method, url, headers, body):
        self.calls.append((method, url, dict(headers), body))
        if url.endswith("/v1/status"):
            if self.status_doc is None:
                return oh.Reply(self.status_code, "", "HTTP %d" % self.status_code)
            return oh.Reply(self.status_code, json.dumps(self.status_doc))
        if url.endswith("/v1/ingest"):
            return oh.Reply(self.ingest_code, "{}", "" if self.ingest_code < 300 else "HTTP 500")
        return oh.Reply(404)


def status_doc(verdict="green", cron_age_min=5, probes=(), sha="abc"):
    return {
        "last_cron_at": oh.iso(NOW - datetime.timedelta(minutes=cron_age_min)),
        "targets_sha": sha,
        "verdict": verdict,
        "probes": list(probes),
        "ingest": [],
    }


ENV = {
    "PATH": "/usr/bin",
    "OPS_HEALTH_URL": "https://ops-health.example.test",
    "OPS_HEALTH_READ_TOKEN": "r",
    "OPS_HEALTH_INGEST_TOKEN": "i",
    "RDC_HEALTH_CONFIGS": "prod",
}


class Combined(Fleet):
    """The fleet plus the three subprocess checks, each with a scripted exit code."""

    def __init__(self, sub_rc=None, sub_out=None, **kw):
        super().__init__(**kw)
        self.sub_out = dict(sub_out or {})
        self.sub_rc = {
            "telemetry_delivery": 0,
            "portal_captcha": 0,
            "cf_usage_report": 0,
            "dmarc_reports": 0,
            "root_grants": 0,
            "ci_run_presence": 0,
        }
        self.sub_rc.update(sub_rc or {})

    def __call__(self, argv, env, timeout):
        joined = " ".join(argv)
        for mod, rc in self.sub_rc.items():
            if "rediacc_ci.ops." + mod in joined:
                self.calls.append((list(argv), dict(env)))
                return oh.Result(rc, self.sub_out.get(mod, "line %s" % mod))
        return super().__call__(argv, env, timeout)


def run_refresh(root, runner, web, now=NOW, env=None, **kw):
    return oh.refresh(
        root, runner=runner, fetch=web, hydrate=None, env=dict(env or ENV), now=now, **kw
    )


def ledger_rows(root):
    path = root / oh.LEDGER_REL
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def test_refresh_writes_cache_posts_ingest_and_runs_under_profiles(tmp_path):
    runner, web = Combined(), Web(status_doc())
    rc, doc = run_refresh(tmp_path, runner, web)
    assert rc == 0, json.dumps(doc, indent=1)
    cached = json.loads((tmp_path / oh.CACHE_DIR_REL / oh.STATE_NAME).read_text())
    assert set(cached["checks"]) == set(oh.ALL_CHECKS)
    posted = sorted(b["source"] for m, u, h, b in web.calls if m == "POST")
    assert posted == [
        "local-cf-usage",
        "local-ci-presence",
        "local-machine-m1",
        "local-portal-captcha",
        "local-root-grants",
        "local-telemetry",
    ]
    assert all(h["Authorization"] == "Bearer i" for m, u, h, b in web.calls if m == "POST")
    argv_by_mod = {
        mod: next(a for a, _e in runner.calls if "rediacc_ci.ops." + mod in " ".join(a))
        for mod in ("telemetry_delivery", "cf_usage_report", "portal_captcha")
    }
    assert "--profile telemetry-probe" in " ".join(argv_by_mod["telemetry_delivery"])
    assert "--profile cf-usage-report" in " ".join(argv_by_mod["cf_usage_report"])
    assert "bws_env" not in " ".join(argv_by_mod["portal_captcha"])


def test_ci_presence_runs_as_source_local_ci_presence_and_a_red_is_posted(tmp_path):
    """PLAN-preprod-simulation M2: a PR head with no Console CI run is red under `local-ci-presence`, which the Worker's emergency class mails; a green twin posts green."""
    for rc, want in ((1, "red"), (0, "green"), (2, "unknown")):
        root = tmp_path / ("rc%d" % rc)
        root.mkdir()
        runner, web = Combined(sub_rc={"ci_run_presence": rc}), Web(status_doc())
        _rc, doc = run_refresh(root, runner, web)
        assert doc["checks"]["ci-presence"]["state"] == want
        assert any("rediacc_ci.ops.ci_run_presence" in " ".join(a) for a, _e in runner.calls)
        assert oh.sources_of("ci-presence", doc["checks"]["ci-presence"]).keys() == {
            "local-ci-presence"
        }
    assert (
        oh.ttl_s(oh.load_config(pathlib.Path(__file__).resolve().parents[3]), "ci-presence")
        == 15 * 60
    )
    emergency = json.loads(
        (pathlib.Path(__file__).resolve().parents[3] / ".ci/config/ops-health.json").read_text()
    )["alert_classes"]["emergency"]
    assert "local-ci-presence" in emergency


def test_dmarc_runs_as_a_local_only_check_its_red_never_posted(tmp_path):
    # The DMARC verdict is cached and ledgered, but never POSTed: the alerter mails on a red and the operator ruled out notifications for it (2026-11-16).
    runner, web = Combined(sub_rc={"dmarc_reports": 1}), Web(status_doc())
    rc, doc = run_refresh(tmp_path, runner, web)
    assert rc == 1
    assert doc["checks"]["dmarc"]["state"] == "red"
    assert (
        oh.ttl_s(oh.load_config(pathlib.Path(__file__).resolve().parents[3]), "dmarc") == 1440 * 60
    )
    argv = next(a for a, _e in runner.calls if "rediacc_ci.ops.dmarc_reports" in " ".join(a))
    assert "bws_env" not in " ".join(argv)
    posted = sorted(b["source"] for m, u, h, b in web.calls if m == "POST")
    assert "local-dmarc" not in posted
    assert posted == [
        "local-cf-usage",
        "local-ci-presence",
        "local-machine-m1",
        "local-portal-captcha",
        "local-root-grants",
        "local-telemetry",
    ]
    assert any(r["source"] == "local-dmarc" and r["to"] == "red" for r in ledger_rows(tmp_path))


AMBER_LINE = "  AMBER operator: config_store.missing edge-us (org 35eb74dc)"


def _root_grants_check(tmp_path, rc, out="edge-us user=35eb74dc actions=0 skipped=0 operator=0"):
    runner = Combined(sub_rc={"root_grants": rc}, sub_out={"root_grants": out})
    _rc, doc = run_refresh(tmp_path, runner, Web(status_doc()))
    return runner, doc["checks"]["root-grants"]


def test_root_grants_is_registered_under_its_profile_with_a_ttl(tmp_path):
    assert oh.SUBPROCESS_CHECKS["root-grants"] == ("root-grants", "rediacc_ci.ops.root_grants")
    assert "root-grants" in oh.ALL_CHECKS
    assert oh.ttl_s(oh.load_config(pathlib.Path(__file__).resolve().parents[3]), "root-grants") == (
        360 * 60
    )
    runner, check = _root_grants_check(tmp_path, 0)
    argv = " ".join(
        next(a for a, _e in runner.calls if "rediacc_ci.ops.root_grants" in " ".join(a))
    )
    assert "--profile root-grants" in argv
    # Control: a check registered with no profile runs bare.
    bare = " ".join(
        next(a for a, _e in runner.calls if "rediacc_ci.ops.dmarc_reports" in " ".join(a))
    )
    assert "bws_env" not in bare
    assert check["state"] == "green"


def test_root_grants_rc1_is_red_and_posts_as_local_root_grants(tmp_path):
    _runner, check = _root_grants_check(
        tmp_path, 1, "edge-eu user=1 actions=3 skipped=0 operator=0"
    )
    assert check["state"] == "red"
    assert check["rc"] == 1
    assert "actions=3" in check["detail"]
    assert any(
        r["source"] == "local-root-grants" and r["to"] == "red" for r in ledger_rows(tmp_path)
    )


def test_root_grants_rc0_with_amber_stays_green_and_keeps_the_amber_text(tmp_path):
    _runner, check = _root_grants_check(
        tmp_path, 0, "edge-us user=35eb74dc actions=0\n" + AMBER_LINE
    )
    assert check["state"] == "green"
    assert check["rc"] == 0
    assert "AMBER operator: config_store.missing edge-us" in check["detail"]
    # Control: a clean run carries no AMBER text.
    _runner2, clean = _root_grants_check(tmp_path / "clean", 0)
    assert "AMBER" not in clean["detail"]


def test_root_grants_amber_survives_a_long_tail_of_action_lines(tmp_path):
    many = "\n".join("  action org.plan_raise org-%d" % i for i in range(40))
    _runner, check = _root_grants_check(tmp_path, 0, AMBER_LINE + "\n" + many)
    assert "AMBER operator: config_store.missing edge-us" in check["detail"]
    # Control: without an AMBER line the detail stays the plain last lines.
    _runner2, plain = _root_grants_check(tmp_path / "plain", 0, many)
    assert "org-39" in plain["detail"]
    assert "AMBER" not in plain["detail"]


def test_root_grants_twelve_amber_lines_keep_the_twelve_line_cap(tmp_path):
    ambers = "\n".join("AMBER s%d" % i for i in range(12))
    tail = "\n".join("act org-%d" % i for i in range(30))
    _runner, check = _root_grants_check(tmp_path, 0, ambers + "\n" + tail)
    assert "AMBER s11" in check["detail"]
    assert "org-29" not in check["detail"]
    # Control: eleven AMBER lines leave room for one trailing action line.
    _runner2, eleven = _root_grants_check(
        tmp_path / "eleven", 0, "\n".join(ambers.splitlines()[:11]) + "\n" + tail
    )
    assert "org-29" in eleven["detail"]
    assert "org-28" not in eleven["detail"]


def test_root_grants_more_than_twelve_amber_lines_name_how_many_are_not_shown(tmp_path):
    """Review 3a3f95fa.1. Control: exactly twelve AMBER lines carry no marker."""
    ambers = ["AMBER s%d" % i for i in range(15)]
    _runner, check = _root_grants_check(tmp_path, 0, "\n".join(ambers))
    assert "AMBER s10" in check["detail"]
    assert "AMBER s11" not in check["detail"]
    assert "(4 more AMBER line(s) not shown)" in check["detail"]
    _runner2, twelve = _root_grants_check(tmp_path / "twelve", 0, "\n".join(ambers[:12]))
    assert "not shown" not in twelve["detail"]


def test_trim_keeps_the_head_when_the_first_line_carries_amber_after_a_prefix():
    text = "WARN AMBER operator: x " + "y" * 600
    assert oh._trim(text).startswith("WARN AMBER operator: x")
    # Control: a long text with no AMBER first line keeps its tail.
    assert oh._trim("z" * 600 + "end").endswith("end")


def test_root_grants_rc2_is_unknown_not_red(tmp_path):
    _runner, check = _root_grants_check(tmp_path, 2, "wrangler d1 execute exited 1")
    assert check["state"] == "unknown"
    assert check["rc"] == 2
    assert not any(
        r["source"] == "local-root-grants" and r["to"] == "red" for r in ledger_rows(tmp_path)
    )


def test_refresh_without_named_configs_posts_no_machine_verdict(tmp_path):
    # RDC_HEALTH_CONFIGS unset: the default config's machines (a dev box's VMs) are checked and cached, never sent to the production alerter.
    web = Web(status_doc())
    env = {k: v for k, v in ENV.items() if k != "RDC_HEALTH_CONFIGS"}
    rc, doc = run_refresh(tmp_path, Combined(), web, env=env)
    assert rc == 0, json.dumps(doc, indent=1)
    posted = sorted(b["source"] for m, u, h, b in web.calls if m == "POST")
    assert posted == [
        "local-cf-usage",
        "local-ci-presence",
        "local-portal-captcha",
        "local-root-grants",
        "local-telemetry",
    ]
    cached = (tmp_path / oh.CACHE_DIR_REL / oh.STATE_NAME).read_text()
    assert "m1" in cached


def test_subprocess_exit_contract_is_kept():
    for rc, state in ((0, "green"), (1, "red"), (2, "unknown"), (127, "unknown")):

        def run(_a, _e, _t, rc=rc):
            return oh.Result(rc)

        out = oh.subprocess_check("portal-captcha", run, {})
        assert out["state"] == state
        assert out["rc"] == (rc if rc in (0, 1) else 2)
    timed = oh.subprocess_check("telemetry", lambda _a, _e, _t: oh.Result(124, timed_out=True), {})
    assert timed["rc"] == 2


def test_unchanged_state_appends_no_ledger_row(tmp_path):
    web = Web(status_doc())
    run_refresh(tmp_path, Combined(), web, force=True)
    first = len(ledger_rows(tmp_path))
    assert first == 7  # first sight of each source
    run_refresh(tmp_path, Combined(), web, force=True, now=NOW + datetime.timedelta(minutes=1))
    assert len(ledger_rows(tmp_path)) == first


def test_one_to_zero_change_appends_one_row(tmp_path):
    web = Web(status_doc())
    run_refresh(tmp_path, Combined(status=1), web, force=True)
    before = ledger_rows(tmp_path)
    run_refresh(
        tmp_path, Combined(status=0), web, force=True, now=NOW + datetime.timedelta(minutes=1)
    )
    added = ledger_rows(tmp_path)[len(before) :]
    assert [(r["source"], r["from"], r["to"]) for r in added] == [
        ("local-machine-m1", "red", "green")
    ]


def test_failed_ingest_is_recorded_and_does_not_fail_refresh(tmp_path):
    web = Web(status_doc(), ingest_code=500)
    rc, doc = run_refresh(tmp_path, Combined(), web)
    assert rc == 0
    assert doc["ingest"]["posted"] == []
    assert len(doc["ingest"]["errors"]) == 6
    assert "500" in doc["ingest"]["errors"][0]


def test_missing_ingest_token_is_recorded_not_raised(tmp_path):
    env = {k: v for k, v in ENV.items() if k != "OPS_HEALTH_INGEST_TOKEN"}
    rc, doc = oh.refresh(
        tmp_path, runner=Combined(), fetch=Web(status_doc()), hydrate=None, env=env, now=NOW
    )
    assert rc == 0
    assert "OPS_HEALTH_INGEST_TOKEN unavailable" in doc["ingest"]["errors"][0]


def test_hydrate_failure_is_recorded(tmp_path):
    def boom(_names):
        raise RuntimeError("no token")

    env = {"PATH": "/usr/bin", "OPS_HEALTH_URL": "https://ops-health.example.test"}
    rc, doc = oh.refresh(
        tmp_path, runner=Combined(), fetch=Web(status_doc()), hydrate=boom, env=env, now=NOW
    )
    assert doc["checks"]["offbox"]["state"] == "unknown"
    assert "no token" in doc["checks"]["offbox"]["detail"]
    assert rc == 2


def test_only_due_checks_run(tmp_path):
    web = Web(status_doc())
    run_refresh(tmp_path, Combined(), web)
    runner = Combined()
    run_refresh(tmp_path, runner, web, now=NOW + datetime.timedelta(minutes=20))
    # machines 30 min, ci-presence 15 min, the rest longer: only the 15-minute presence read is due at 20 minutes.
    assert [a for a, _e in runner.calls if "ci_run_presence" not in " ".join(a)] == []
    runner2 = Combined()
    run_refresh(tmp_path, runner2, web, now=NOW + datetime.timedelta(minutes=31))
    joined = [" ".join(a) for a, _e in runner2.calls]
    assert any("machine health" in j for j in joined)
    assert not any("telemetry_delivery" in j for j in joined)


STALE_HEALTH = {
    "healthy": False,
    "exitCode": 2,
    "message": "stale",
    "issues": ["1 renet process(es) run a replaced binary: rediacc-docker-1.service (pid 99)"],
}


def test_hand_refresh_remeasures_a_red_machine_inside_its_ttl(tmp_path):
    web = Web(status_doc())
    rc, _ = run_refresh(tmp_path, Combined(health=(2, STALE_HEALTH)), web)
    assert rc != 0
    fixed = Combined()
    later = NOW + datetime.timedelta(minutes=10)
    rc, doc = run_refresh(tmp_path, fixed, web, now=later, remeasure_red=True)
    assert any("machine health" in " ".join(a) for a, _e in fixed.calls)
    assert "replaced binary" not in doc["checks"]["machines"]["detail"]
    assert rc == 0, json.dumps(doc, indent=1)


def test_hand_refresh_keeps_a_green_check_inside_its_ttl(tmp_path):
    web = Web(status_doc())
    run_refresh(tmp_path, Combined(), web)
    runner = Combined()
    run_refresh(tmp_path, runner, web, now=NOW + datetime.timedelta(minutes=10), remeasure_red=True)
    assert runner.calls == []


def test_a_still_red_machine_stays_red_after_the_remeasure(tmp_path):
    web = Web(status_doc())
    run_refresh(tmp_path, Combined(health=(2, STALE_HEALTH)), web)
    rc, doc = run_refresh(
        tmp_path,
        Combined(health=(2, STALE_HEALTH)),
        web,
        now=NOW + datetime.timedelta(minutes=10),
        remeasure_red=True,
    )
    assert rc != 0
    assert "pid 99" in doc["checks"]["machines"]["detail"]


def test_printed_verdict_names_how_old_it_is():
    out = io.StringIO()
    entry = {"state": "red", "rc": 1, "detail": "x", "at": oh.iso(NOW)}
    oh._print_entry("machines", entry, out, NOW + datetime.timedelta(minutes=17))
    assert out.getvalue().splitlines()[0] == "machines: red (rc 1, measured 17 min ago)"


def test_target_sha_mismatch_is_red_with_deploy_command():
    body = '{"version":1}'
    good = hashlib.sha256(body.encode()).hexdigest()

    def term(argv, env, _timeout):
        assert env["REDIACC_NO_PROVISION"] == "1"
        assert argv[-5:] == ["repo", "cat", "ops@box", "--remote-file", "targets.json"]
        return oh.Result(0, body)

    env = {**ENV, "OPS_HEALTH_TARGETS_REF": "ops@box", "OPS_HEALTH_TARGETS_PATH": "targets.json"}
    red = oh.offbox_check(CFG, env, Web(status_doc(sha="stale")), term, NOW, with_targets=True)
    assert red["rc"] == 1
    assert "ops.targets.drift" in red["detail"]
    assert "drift:targets" in red["keys"]
    assert "rediacc_ci.ops.deploy_ops_health --targets-ref ops@box" in red["detail"]
    assert "--targets-path targets.json --write" in red["detail"]
    ok = oh.offbox_check(CFG, env, Web(status_doc(sha=good)), term, NOW, with_targets=True)
    assert ok["rc"] == 0, ok["detail"]
    assert "drift:targets" not in ok["keys"]


def test_the_committed_targets_default_resolves_to_eu_bench_and_an_override_wins():
    cfg = oh.load_config(oh.repo_root())
    assert oh.targets_source(cfg, {}) == ("ops@hostinger", "ops-targets.json", "eu-bench")
    env = {
        "OPS_HEALTH_TARGETS_REF": "x@y",
        "OPS_HEALTH_TARGETS_PATH": "p.json",
        "OPS_HEALTH_TARGETS_CONFIG": "other",
    }
    assert oh.targets_source(cfg, env) == ("x@y", "p.json", "other")
    seen = {}

    def term(argv, _env, _timeout):
        seen["argv"] = argv
        return oh.Result(0, "body")

    rc, _why = oh.targets_drift("stale", {}, term, cfg)
    assert rc == 1
    assert "eu-bench" in seen["argv"]
    assert "ops@hostinger" in seen["argv"]


def test_targets_read_goes_through_repo_cat_remote_file_not_term_connect():
    """The agent policy refuses `term connect -c`, so the drift read uses `repo cat <ref> --remote-file <path>` (worklist 93e72921 item 5)."""
    seen = {}

    def runner(argv, env, _timeout):
        seen["argv"] = argv
        seen["env"] = env
        return oh.Result(0, "body")

    env = {
        "OPS_HEALTH_TARGETS_REF": "ops@hostinger",
        "OPS_HEALTH_TARGETS_PATH": "ops-targets.json",
        "OPS_HEALTH_TARGETS_CONFIG": "eu-bench",
        "OPS_HEALTH_RDC": "/x/rdc",
    }
    rc, _why = oh.targets_drift(hashlib.sha256(b"body").hexdigest(), env, runner)
    assert rc == 0
    assert seen["argv"] == [
        "/x/rdc",
        "--config",
        "eu-bench",
        "repo",
        "cat",
        "ops@hostinger",
        "--remote-file",
        "ops-targets.json",
    ]
    assert "term" not in seen["argv"]
    assert "connect" not in seen["argv"]
    assert seen["env"]["REDIACC_NO_PROVISION"] == "1"


def test_a_refused_targets_read_is_a_named_unreadable_error_not_drift():
    """A refusal (non-zero rc with the policy text on stderr) is rc 2 and names the reason, so it is neither green nor a false drift."""

    def refused(_argv, _env, _timeout):
        return oh.Result(1, "", "Error: agent policy refuses this command")

    env = {"OPS_HEALTH_TARGETS_REF": "ops@box", "OPS_HEALTH_TARGETS_PATH": "t.json"}
    rc, why = oh.targets_drift("sha", env, refused)
    assert rc == 2
    assert "reading ops@box:t.json failed (rc 1)" in why
    assert "agent policy refuses this command" in why


def test_a_timed_out_targets_read_is_unreadable():
    def slow(_argv, _env, _timeout):
        return oh.Result(-1, "", "", timed_out=True)

    env = {"OPS_HEALTH_TARGETS_REF": "ops@box", "OPS_HEALTH_TARGETS_PATH": "t.json"}
    rc, why = oh.targets_drift("sha", env, slow)
    assert rc == 2
    assert "failed (rc timeout)" in why


def test_offbox_without_targets_ref_does_not_read_the_repo():
    def never(*_a):
        raise AssertionError("no rdc call expected")

    out = oh.offbox_check(CFG, dict(ENV), Web(status_doc()), never, NOW, with_targets=True)
    assert out["rc"] == 0


def test_offbox_stale_is_flagged():
    def never(*_a):
        raise AssertionError("no rdc call expected")

    out = oh.offbox_check(CFG, dict(ENV), Web(status_doc(cron_age_min=31)), never, NOW, False)
    assert out["rc"] == 1
    assert out["stale"] is True


def test_lock_is_exclusive_and_stale_after_twenty_minutes(tmp_path):
    assert oh.take_lock(tmp_path, now=1000.0)
    assert not oh.take_lock(tmp_path, now=1000.0)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    os.utime(lock, (1000.0, 1000.0))
    assert oh.take_lock(tmp_path, now=1000.0 + oh.LOCK_STALE_S + 1)
    oh.release_lock(tmp_path)
    assert not lock.exists()


def _dead_pid() -> int:
    proc = subprocess.Popen(["true"])
    proc.wait()
    return proc.pid


def test_lock_of_a_dead_pid_is_taken_over_at_once(tmp_path):
    assert oh.take_lock(tmp_path, now=1000.0)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    lock.write_text(json.dumps({"pid": _dead_pid(), "at": 1000.0}), encoding="utf-8")
    os.utime(lock, (1000.0, 1000.0))
    assert oh.take_lock(tmp_path, now=1001.0)
    assert json.loads(lock.read_text(encoding="utf-8"))["pid"] == os.getpid()


def test_lock_of_a_live_pid_holds_until_it_is_stale(tmp_path):
    assert oh.take_lock(tmp_path, now=1000.0)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    os.utime(lock, (1000.0, 1000.0))
    assert not oh.take_lock(tmp_path, now=1001.0)


def test_lock_held_refresher_stamps_only_the_lock_taken_for_it(tmp_path):
    assert oh.take_lock(tmp_path, now=1000.0)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    lock.write_text(json.dumps({"pid": _dead_pid(), "at": 1000.0, "token": "t1"}), encoding="utf-8")
    assert oh.stamp_lock(tmp_path, "t1", now=1002.0)
    held = json.loads(lock.read_text(encoding="utf-8"))
    assert held["pid"] == os.getpid()
    assert held["start"] == oh.process_start(os.getpid())
    assert held["token"] == "t1"


def test_lock_held_never_stamps_over_another_holder(tmp_path):
    """A manual `refresh --lock-held` carries no token, and a lock another hook took carries another one (review 7acdec1f.3)."""
    assert oh.take_lock(tmp_path, now=1000.0)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    other = {"pid": 1, "at": 1000.0, "token": "other"}
    lock.write_text(json.dumps(other), encoding="utf-8")
    assert not oh.stamp_lock(tmp_path, None, now=1002.0)
    assert not oh.stamp_lock(tmp_path, "mine", now=1002.0)
    assert json.loads(lock.read_text(encoding="utf-8")) == other


def test_zombie_and_reused_pid_are_not_live_holders(tmp_path):
    """os.kill(pid, 0) succeeds for both; /proc state and the recorded start time tell them apart (review 7acdec1f.4)."""
    zombie = subprocess.Popen(["true"])
    for _ in range(200):
        stat = oh._proc_stat(zombie.pid)
        if stat and stat[0] == "Z":
            break
        time.sleep(0.01)
    try:
        assert not oh.pid_alive(zombie.pid)
    finally:
        zombie.wait()
    me = os.getpid()
    start = oh.process_start(me)
    assert start is not None
    assert oh.pid_alive(me, start)
    assert not oh.pid_alive(me, start + 1)
    lock = tmp_path / oh.CACHE_DIR_REL / oh.LOCK_NAME
    lock.parent.mkdir(parents=True)
    lock.write_text(json.dumps({"pid": me, "start": start + 1, "at": 1000.0}), encoding="utf-8")
    os.utime(lock, (1000.0, 1000.0))
    assert oh.take_lock(tmp_path, now=1001.0)


# --------------------------------------------------------------------------- L4: the gate


def gate(web, env=None, now=NOW):
    return oh.gate_main(fetch=web, env=dict(env or ENV), now=now)


def test_gate_green_is_0():
    assert gate(Web(status_doc())) == 0


def test_gate_red_probe_exits_1(capsys):
    probe = {"probe": "tls-x", "state": "red", "since": "2026-11-06T10:00:00Z", "detail": "6 days"}
    assert gate(Web(status_doc(verdict="red", probes=[probe]))) == 1
    assert "probe tls-x red" in capsys.readouterr().err


def test_gate_stale_cron_exits_1(capsys):
    assert gate(Web(status_doc(cron_age_min=31))) == 1
    assert "31 min old" in capsys.readouterr().err


def test_gate_unreadable_status_exits_2():
    assert gate(Web(None, status_code=503)) == 2
    assert gate(Web(status_doc(verdict="unknown"))) == 2


def test_gate_prints_one_finding_key_per_red_row(capsys):
    probe = {"probe": "tls-x", "state": "red", "since": "2026-11-06T10:00:00Z", "detail": "6 days"}
    ingest = {"source": "local-machine-l1vm", "state": "red", "at": "2026-11-29T05:23:04Z"}
    doc = status_doc(verdict="red", probes=[probe])
    doc["ingest"] = [ingest, {"source": "ci-drift", "state": "green"}]
    assert gate(Web(doc)) == 1
    keys = [
        line[len("::finding::") :]
        for line in capsys.readouterr().err.splitlines()
        if line.startswith("::finding::")
    ]
    assert keys == ["probe:tls-x", "ingest:local-machine-l1vm"]


def test_gate_stale_cron_and_unreadable_status_print_keys(capsys):
    assert gate(Web(status_doc(cron_age_min=31))) == 1
    assert "::finding::stale:last-cron" in capsys.readouterr().err
    assert gate(Web(status_doc(verdict="unknown"))) == 2
    assert "::finding::verdict:unknown" in capsys.readouterr().err
    assert gate(Web(None, status_code=503)) == 2
    assert "::finding::status:unreadable" in capsys.readouterr().err


def test_gate_green_prints_no_finding(capsys):
    assert gate(Web(status_doc())) == 0
    assert "::finding::" not in capsys.readouterr().err


def test_gate_with_no_env_or_config_origin_reads_the_registered_origin(monkeypatch):
    env = {k: v for k, v in ENV.items() if k != "OPS_HEALTH_URL"}
    monkeypatch.setattr(oh, "load_config", lambda _root: {})
    monkeypatch.setattr(oh.well_known, "OPS_HEALTH_ORIGIN", "https://registered.example.test")
    web = Web(status_doc())
    assert gate(web, env=env) == 0
    assert web.calls[0][1] == "https://registered.example.test/v1/status"


def test_gate_without_any_origin_is_2(monkeypatch):
    env = {k: v for k, v in ENV.items() if k != "OPS_HEALTH_URL"}
    monkeypatch.setattr(oh, "load_config", lambda _root: {})
    monkeypatch.setattr(oh.well_known, "OPS_HEALTH_ORIGIN", "")
    assert gate(Web(status_doc()), env=env) == 2


def test_control_gate_with_a_configured_origin_and_no_env_url_reads_it(monkeypatch):
    env = {k: v for k, v in ENV.items() if k != "OPS_HEALTH_URL"}
    monkeypatch.setattr(oh, "load_config", lambda _root: {"worker_url": "https://w.example.test"})
    assert gate(Web(status_doc()), env=env) == 0


def test_gate_script_runs_the_module_entry():
    script = pathlib.Path(oh.repo_root()) / ".ci/scripts/quality/check_ops_health.py"
    module = pathlib.Path(oh.repo_root()) / ".ci/rediacc_ci/quality/ops_health.py"
    text = module.read_text(encoding="utf-8")
    assert "ops_health" in text
    assert "gate_main" in text
    assert "rediacc_ci.quality.ops_health" in script.read_text(encoding="utf-8")
    proc = subprocess.run(
        [str(script), "--help"], capture_output=True, text=True, check=False, timeout=60
    )
    assert proc.returncode == 0, proc.stderr


@pytest.mark.parametrize(("rcs", "want"), [([0, 0], 0), ([0, 2], 2), ([2, 1], 1), ([], 0)])
def test_worst_rc(rcs, want):
    assert oh.worst_rc(rcs) == want


# --------------------------------------------------------------------------- L7 (D-remedy, local side)


def finding(code, klass="auto-safe", window_only=False, subject="m1"):
    return {
        "code": code,
        "severity": "warning",
        "subject": subject,
        "detail": code,
        "fix": {"action": "act-" + code, "class": klass, "window_only": window_only},
    }


def red_health(*findings):
    return (
        1,
        {
            **HEALTH_OK,
            "exitCode": 1,
            "issues": [f["code"] for f in findings],
            "findings": list(findings),
        },
    )


class RepairFleet(Fleet):
    """A fleet whose `machine repair` answers a scripted rc and actions, and turns `machine health` green once a repair ran with exit 0 or 1."""

    def __init__(self, findings, repair_rc=0, actions=None, heals=True, **kw):
        super().__init__(health=red_health(*findings), **kw)
        self.repair_rc = repair_rc
        self.actions = actions
        self.heals = heals
        self.repaired = False
        self.timeout_stdout = ""

    def repair_calls(self):
        return [a for a, _e in self.calls if _verb_args(a)[:2] == ["machine", "repair"]]

    def __call__(self, argv, env, timeout):
        args = _verb_args(argv)
        if args[:2] == ["machine", "repair"]:
            if self.timeout_on and self.timeout_on in " ".join(args):
                self.calls.append((list(argv), dict(env)))
                return oh.Result(124, self.timeout_stdout, "", timed_out=True)
            self.calls.append((list(argv), dict(env)))
            codes = [args[i + 1] for i, a in enumerate(args) if a == "--code"]
            actions = self.actions
            if actions is None:
                actions = [
                    {
                        "code": c,
                        "action": "act-" + c,
                        "class": "auto-safe",
                        "result": "fixed",
                        "before": "86%",
                        "after": "40%",
                    }
                    for c in codes
                ]
            if self.repair_rc < 2 and self.heals:
                self.repaired = True
            return oh.Result(
                self.repair_rc,
                envelope({"actions": actions}),
                "boom" if self.repair_rc == 2 else "",
            )
        if self.repaired and args[:2] == ["machine", "health"]:
            self.calls.append((list(argv), dict(env)))
            return oh.Result(0, envelope(HEALTH_OK))
        return super().__call__(argv, env, timeout)


def refreshed(tmp_path, fleet, now=NOW, cfg_extra=None):
    if cfg_extra is not None:
        (tmp_path / ".ci" / "config").mkdir(parents=True, exist_ok=True)
        (tmp_path / oh.CONFIG_REL).write_text(json.dumps(cfg_extra))
    web = Web(status_doc())
    out = oh.refresh(
        tmp_path, runner=fleet, fetch=web, hydrate=None, env={**ENV}, now=now, only=["machines"]
    )
    return out, web


def test_repair_auto_safe_finding_rechecks_green_posts_green_and_ledgers_one_action(tmp_path):
    fleet = RepairFleet([finding("datastore.usage.high")])
    (rc, doc), web = refreshed(tmp_path, fleet)
    assert rc == 0, json.dumps(doc, indent=1)
    (call,) = fleet.repair_calls()
    assert _verb_args(call) == [
        "machine",
        "repair",
        "m1",
        "-o",
        "json",
        "--code",
        "datastore.usage.high",
    ]
    posted = [(b["source"], b["state"]) for m, u, h, b in web.calls if m == "POST"]
    assert posted == [("local-machine-m1", "green")]
    repairs = [r for r in ledger_rows(tmp_path) if r["kind"] == "repair"]
    assert len(repairs) == 1
    assert repairs[0]["code"] == "datastore.usage.high"
    assert repairs[0]["result"] == "fixed"
    assert (repairs[0]["before"], repairs[0]["after"]) == ("86%", "40%")


def test_repair_call_carries_no_provision():
    fleet = RepairFleet([finding("a.b")])
    oh.machines_check(fleet, {"PATH": "/usr/bin"}, CFG, attempts={}, now=NOW)
    envs = [e for a, e in fleet.calls if a[1:3] == ["machine", "repair"]]
    assert envs
    assert all(e[oh.NO_PROVISION_ENV] == "1" for e in envs)


def test_repair_operator_only_finding_is_never_passed_and_stays_red(tmp_path):
    fleet = RepairFleet([finding("backup.coverage.absent", klass="operator-only")])
    (rc, _doc), _web = refreshed(tmp_path, fleet)
    assert rc == 1
    assert fleet.repair_calls() == []
    assert [r for r in ledger_rows(tmp_path) if r["kind"] == "repair"] == []


def test_repair_only_the_allowed_class_codes_are_passed(tmp_path):
    fleet = RepairFleet(
        [
            finding("safe.one"),
            finding("ops.only", klass="operator-only"),
            finding("needs.backup", klass="auto-with-backup"),
        ],
        heals=False,
    )
    refreshed(tmp_path, fleet)
    (call,) = fleet.repair_calls()
    assert call[call.index("--code") :] == ["--code", "safe.one"]
    assert "--with-backup" not in call


def test_repair_auto_with_backup_is_not_run_unless_configured_and_then_carries_the_flag(tmp_path):
    fleet = RepairFleet([finding("needs.backup", klass="auto-with-backup")], heals=False)
    refreshed(tmp_path, fleet)
    assert fleet.repair_calls() == []
    fleet2 = RepairFleet([finding("needs.backup", klass="auto-with-backup")], heals=False)
    refreshed(
        tmp_path / "second",
        fleet2,
        cfg_extra={"auto_repair": {"classes": ["auto-safe", "auto-with-backup"]}},
    )
    (call,) = fleet2.repair_calls()
    assert "--with-backup" in call


def test_repair_daily_limit_skips_the_fourth_attempt_with_an_advisory(tmp_path):
    findings = [finding("restart.loop")]
    for n in range(3):
        fleet = RepairFleet(findings, heals=False)
        refreshed(tmp_path, fleet, now=NOW + datetime.timedelta(minutes=40 * n))
        assert len(fleet.repair_calls()) == 1
    fleet = RepairFleet(findings, heals=False)
    (rc, doc), _web = refreshed(tmp_path, fleet, now=NOW + datetime.timedelta(minutes=200))
    assert fleet.repair_calls() == []
    assert rc == 1
    row = doc["checks"]["machines"]["rows"][0]
    assert "restart.loop skipped: 3 attempts today (limit 3)" in " ".join(row["advisories"])
    assert "limit 3" in doc["checks"]["machines"]["detail"]


def test_repair_daily_limit_resets_the_next_day(tmp_path):
    findings = [finding("restart.loop")]
    for n in range(3):
        step = datetime.timedelta(minutes=40 * n)
        refreshed(tmp_path, RepairFleet(findings, heals=False), now=NOW + step)
    fleet = RepairFleet(findings, heals=False)
    refreshed(tmp_path, fleet, now=NOW + datetime.timedelta(days=1))
    assert len(fleet.repair_calls()) == 1


def test_repair_skipped_action_does_not_use_up_an_attempt(tmp_path):
    findings = [finding("renet.binary.replaced", window_only=True)]
    skipped = [
        {
            "code": "renet.binary.replaced",
            "action": "restart",
            "class": "auto-safe",
            "result": "skipped: outside the window",
        }
    ]
    for n in range(5):
        fleet = RepairFleet(findings, actions=skipped, heals=False)
        refreshed(tmp_path, fleet, now=NOW + datetime.timedelta(minutes=40 * n))
        assert len(fleet.repair_calls()) == 1


def test_repair_exit_2_keeps_red_names_the_failed_action_and_is_recorded(tmp_path):
    failed = [
        {
            "code": "a.b",
            "action": "act-a.b",
            "class": "auto-safe",
            "result": "failed: docker said no",
        }
    ]
    fleet = RepairFleet([finding("a.b")], repair_rc=2, actions=failed)
    (rc, doc), web = refreshed(tmp_path, fleet)
    assert rc == 1
    row = doc["checks"]["machines"]["rows"][0]
    assert row["state"] == "red"
    assert any("machine repair rc 2" in p and "docker said no" in p for p in row["problems"])
    posted = [(b["source"], b["state"]) for m, u, h, b in web.calls if m == "POST"]
    assert posted == [("local-machine-m1", "red")]
    results = [r["result"] for r in ledger_rows(tmp_path) if r["kind"] == "repair"]
    assert results == ["failed: docker said no"]


def test_repair_timeout_is_red_not_raised(tmp_path):
    fleet = RepairFleet([finding("a.b")])
    fleet.timeout_on = "machine repair"
    (rc, doc), _web = refreshed(tmp_path, fleet)
    assert rc == 1
    assert any("timed out" in p for p in doc["checks"]["machines"]["rows"][0]["problems"])


def test_machines_verb_alone_never_repairs():
    fleet = RepairFleet([finding("a.b")])
    out = machines(fleet)
    assert out["rc"] == 1
    assert fleet.repair_calls() == []


def test_coverage_with_an_unknown_age_fails_closed():
    for age in (None, "9", True):
        listing = {
            "repositories": [{"name": "a", "guid": "g-a", "autostart": True}],
            "backup_coverage": {"repos": [{"guid": "g-a", "age_days": age}]},
        }
        out = machines(Fleet(listing=listing))
        assert out["rc"] == 1, age
        assert "backup.age.unknown: a" in out["detail"]


def test_health_rc1_with_no_json_is_red_not_unreadable():
    out = machines(Fleet(health=(1, None)))
    assert out["rows"][0]["rc"] == 1
    assert "printed no JSON" in out["detail"]


def test_health_rc0_with_no_json_stays_unreadable():
    out = machines(Fleet(health=(0, None)))
    assert out["rows"][0]["rc"] == 2


def test_unreadable_listing_names_its_cause():
    out = machines(Fleet(listing=None))
    row = out["rows"][0]
    assert row["rc"] == 2
    (why,) = row["unreadable"]
    assert "printed no listing" in why
    assert "rc 0" in why


def test_a_machine_two_configs_share_keeps_both_verdicts_in_the_sources():
    rows = [
        {"config": "a", "machine": "m1", "state": "red", "problems": ["p"], "no_check": []},
        {"config": "b", "machine": "m1", "state": "green", "problems": [], "no_check": []},
        {"config": "a", "machine": "solo", "state": "green", "problems": [], "no_check": []},
    ]
    out = oh.sources_of("machines", {"rows": rows})
    assert out["local-machine-a-m1"][0] == "red"
    assert out["local-machine-b-m1"][0] == "green"
    assert "local-machine-solo" in out


def test_two_pairs_that_spell_one_source_name_keep_both_verdicts():
    """Each machine name is held by two configs, so both are joined to their config and (a, b-c) and (a-b, c) spell `local-machine-a-b-c`."""
    rows = [
        {"config": "a", "machine": "b-c", "state": "red", "problems": ["p"], "no_check": []},
        {"config": "a-b", "machine": "c", "state": "green", "problems": [], "no_check": []},
        {"config": "x", "machine": "b-c", "state": "green", "problems": [], "no_check": []},
        {"config": "x", "machine": "c", "state": "green", "problems": [], "no_check": []},
    ]
    names = oh.machine_sources(rows)
    colliding = [names[("a", "b-c")], names[("a-b", "c")]]
    assert colliding[0] != colliding[1]
    assert all(n.startswith("local-machine-a-b-c-") for n in colliding)
    out = oh.sources_of("machines", {"rows": rows})
    assert len(out) == 4
    assert sorted(out[n][0] for n in colliding) == ["green", "red"]


def test_repair_ledger_rows_use_the_source_of_the_machines_verdict():
    """Two configs share machine m1: each config's repair row names the same source its verdict does."""
    action = {"code": "a.b", "action": "act", "class": "auto-safe", "result": "ok"}
    rows: list[dict[str, Any]] = [
        {
            "config": cfg,
            "machine": "m1",
            "state": "green",
            "problems": [],
            "no_check": [],
            "repair": {"actions": [action], "rc": 0, "codes": ["a.b"]},
        }
        for cfg in ("a", "b")
    ]
    entry = {"rows": rows}
    sources = set(oh.sources_of("machines", entry))
    assert (
        {r["source"] for r in oh.repair_rows(entry, NOW)}
        == sources
        == {
            "local-machine-a-m1",
            "local-machine-b-m1",
        }
    )


def test_a_repair_that_exited_1_with_no_actions_is_ledgered_as_such():
    entry = {
        "rows": [
            {
                "config": "",
                "machine": "m1",
                "repair": {"actions": [], "rc": 1, "codes": ["a.b"]},
            }
        ]
    }
    rows = oh.repair_rows(entry, NOW)
    assert [(r["code"], r["result"]) for r in rows] == [("a.b", "no action reported (rc 1)")]


def test_subprocess_checks_carry_no_provision():
    seen = []

    def runner(_argv, env, _timeout):
        seen.append(env)
        return oh.Result(0, "ok")

    oh.subprocess_check("telemetry", runner, {"PATH": "/usr/bin", oh.NO_PROVISION_ENV: "0"})
    assert seen[0][oh.NO_PROVISION_ENV] == "1"


def test_repair_limit_zero_runs_no_repair_even_on_the_first_attempt():
    fleet = RepairFleet([finding("a.b")])
    out = oh.machines_check(
        fleet,
        {"PATH": "/usr/bin"},
        {**CFG, "auto_repair": {"classes": ["auto-safe"]}},
        attempts={},
        now=NOW,
    )
    assert fleet.repair_calls() == []
    assert "limit 0" in out["detail"]


def test_a_non_numeric_repair_limit_degrades_to_no_repair():
    classes, limit = oh.repair_settings(
        {"auto_repair": {"classes": ["x"], "max_attempts_per_code_per_machine_per_day": "many"}}
    )
    assert (classes, limit) == ({"x"}, 0)


def test_repair_that_reports_only_other_codes_still_counts_an_attempt():
    findings = [finding("a.b"), finding("c.d")]
    only_cd = [{"code": "c.d", "action": "act", "class": "auto-safe", "result": "fixed"}]
    attempts: dict = {}
    fleet = RepairFleet(findings, actions=only_cd, heals=False)
    oh.machines_check(fleet, {"PATH": "/usr/bin"}, CFG, attempts=attempts, now=NOW)
    assert attempts[oh._attempt_key("", "m1", "a.b")]["n"] == 1


def test_a_timed_out_repair_failure_text_carries_no_partial_stdout(tmp_path):
    """A timed-out repair's stdout is progress or a cut-off document, so the failure says `no action reported` rather than that tail (review 6631d6d0.1)."""
    fleet = RepairFleet([finding("a.b")])
    fleet.timeout_on = "machine repair"
    fleet.timeout_stdout = "PROGRESS-50-PERCENT"
    (_rc, doc), _web = refreshed(tmp_path, fleet)
    problems = doc["checks"]["machines"]["rows"][0]["problems"]
    assert any("timed out" in p and "no action reported" in p for p in problems)
    assert not any("PROGRESS-50-PERCENT" in p for p in problems)


def test_a_timed_out_repair_without_actions_is_ledgered(tmp_path):
    fleet = RepairFleet([finding("a.b")])
    fleet.timeout_on = "machine repair"
    refreshed(tmp_path, fleet)
    rows = [r for r in ledger_rows(tmp_path) if r["kind"] == "repair"]
    assert [(r["code"], r["result"]) for r in rows] == [("a.b", "no action reported (rc timeout)")]


def test_a_long_bws_refusal_keeps_its_first_200_characters():
    def hydrate(_names):
        raise RuntimeError("H" * 200 + "T" * 100)

    _env, error = oh.token_env({"PATH": "/usr/bin"}, hydrate)
    assert error.endswith("H" * 200)
    assert "T" not in error


@pytest.mark.parametrize("result", ["gone", "covered", "planned", "cancelled", "operator"])
def test_repair_results_that_ran_no_fix_do_not_use_up_attempts(tmp_path, result):
    # CONTROL: the result names `rdc machine repair` (RepairResult) gives an action it did not run.
    findings = [finding("restart.loop")]
    acts = [{"code": "restart.loop", "action": "restart", "class": "auto-safe", "result": result}]
    for n in range(5):
        fleet = RepairFleet(findings, actions=acts, heals=False)
        refreshed(tmp_path, fleet, now=NOW + datetime.timedelta(minutes=40 * n))
        assert len(fleet.repair_calls()) == 1


def test_config_file_keys_reach_the_readers(tmp_path):
    """The names in .ci/config/ops-health.json are the ones ttl_s and stale_min read, so a value set there is honoured."""
    cfg_dir = tmp_path / ".ci" / "config"
    cfg_dir.mkdir(parents=True)
    (cfg_dir / "ops-health.json").write_text(
        json.dumps(
            {
                "stale": {"last_cron_minutes": 45},
                "local_ttl_minutes": {
                    "portal_captcha": 7,
                    "cf_usage": 8,
                    "offbox_read": 9,
                    "machines": 11,
                },
            }
        ),
        encoding="utf-8",
    )
    cfg = oh.load_config(tmp_path)
    assert oh.stale_min(cfg) == 45.0
    assert oh.ttl_s(cfg, "portal-captcha") == 7 * 60
    assert oh.ttl_s(cfg, "cf-usage") == 8 * 60
    assert oh.ttl_s(cfg, "offbox") == 9 * 60
    assert oh.ttl_s(cfg, "machines") == 11 * 60


def test_the_repo_config_names_every_key_the_readers_use():
    """The key ttl_s derives for every check in ALL_CHECKS is in the shipped file and in DEFAULTS, so no check silently falls back to 30 minutes."""
    doc = json.loads(
        (
            pathlib.Path(__file__).resolve().parents[3] / ".ci" / "config" / "ops-health.json"
        ).read_text(encoding="utf-8")
    )
    derived = {oh.TTL_KEYS.get(check, check.replace("-", "_")) for check in oh.ALL_CHECKS}
    assert derived <= set(doc["local_ttl_minutes"])
    assert derived <= set(oh.DEFAULTS["local_ttl_minutes"])
    assert set(oh.DEFAULTS["local_ttl_minutes"]) <= set(doc["local_ttl_minutes"])
    assert set(oh.DEFAULTS["stale"]) <= set(doc["stale"])


# --------------------------------------------------------------------------- failure text carries the CLI's stdout envelope

PROGRESS = "→ Preparing CLI development environment\n✓ Renet available at /x\n→ Starting CLI (config eu-bench)"
ERR_ENVELOPE = json.dumps(
    {
        "success": False,
        "command": "x",
        "data": None,
        "errors": [{"code": "GENERAL_ERROR", "message": "HTTP 403"}],
    }
)
FAILING_VERBS = [
    "machine list",
    "machine health",
    "machine status m1 --containers",
    "machine status m1 --services",
]


def _failing_fleet(verb_prefix: str, stdout: str):
    """A Fleet whose `verb_prefix` calls fail with rc 1, `stdout` and progress text on stderr."""
    base = Fleet()

    def run(argv, env, timeout):
        args = " ".join(_verb_args(argv))
        if args.startswith(verb_prefix):
            return oh.Result(1, stdout, PROGRESS)
        return base(argv, env, timeout)

    return run


@pytest.mark.parametrize("verb_prefix", FAILING_VERBS)
def test_failed_call_reports_the_stdout_envelope_not_the_progress(verb_prefix):
    out = machines(_failing_fleet(verb_prefix, ERR_ENVELOPE))
    assert "GENERAL_ERROR: HTTP 403" in out["detail"]
    assert "Preparing CLI development environment" not in out["detail"]


@pytest.mark.parametrize("verb_prefix", FAILING_VERBS)
def test_failed_call_without_an_envelope_keeps_the_stderr_tail(verb_prefix):
    out = machines(_failing_fleet(verb_prefix, ""))
    assert "Starting CLI (config eu-bench)" in out["detail"]


def test_envelope_errors_helper():
    assert oh.envelope_errors(ERR_ENVELOPE) == "GENERAL_ERROR: HTTP 403"
    assert oh.envelope_errors("progress\n" + ERR_ENVELOPE) == "GENERAL_ERROR: HTTP 403"
    assert oh.envelope_errors(envelope({"a": 1})) == ""
    assert oh.envelope_errors("not json") == ""


# --------------------------------------------------------------------------- a bench 403 names the allowlist fix, never a rate limit

FOREIGN_FAILURE = json.dumps(
    {"success": False, "data": None, "errors": [{"code": "GENERAL_ERROR", "message": "HTTP 500"}]}
)


def _bench_fleet(verb_prefix: str, config: str | None, stdout: str):
    """`_failing_fleet` with `config` listing m1, so a per-machine verb is reached under that config."""
    base = Fleet()
    base.machines[config] = ["m1"]

    def run(argv, env, timeout):
        if " ".join(_verb_args(argv)).startswith(verb_prefix):
            return oh.Result(1, stdout, PROGRESS)
        return base(argv, env, timeout)

    return run


@pytest.mark.parametrize("verb_prefix", FAILING_VERBS)
def test_a_bench_403_names_the_allowlist_command(verb_prefix):
    config = "eu-bench"
    assert oh.BENCH_CONFIG_NAMES == oh.login_bench.BENCH_CONFIGS
    out = machines(_bench_fleet(verb_prefix, config, ERR_ENVELOPE), {oh.CONFIGS_ENV: config})
    # The envelope's bare "HTTP 403" is ambiguous (review dcd1a513.2): the deciding check, hedged.
    assert oh.bench_access.PREFLIGHT_COMMAND in out["detail"]
    assert "unless the API refused" in out["detail"]
    assert "not a rate limit" in out["detail"]
    # The evidence stays beside the hint.
    assert "GENERAL_ERROR: HTTP 403" in out["detail"]


def test_the_bench_machine_list_hint_survives_the_stop_hooks_first_line_cut():
    fleet = _bench_fleet("machine list", "eu-bench", ERR_ENVELOPE)
    out = machines(fleet, {oh.CONFIGS_ENV: "eu-bench"})
    first = out["detail"].splitlines()[0]
    # wl_opshealth.unknown_rows keeps the first line's first 160 characters.
    assert oh.bench_access.PREFLIGHT_COMMAND in first[:160], first


@pytest.mark.parametrize("config", ["eu-bench", "bench"])
def test_every_bench_config_gets_the_hint(config):
    """Review dcd1a513.4: `--config bench` reaches bench too, and the names come from `login_bench.BENCH_CONFIGS`."""
    assert config in oh.login_bench.BENCH_CONFIGS
    out = machines(_bench_fleet("machine list", config, ERR_ENVELOPE), {oh.CONFIGS_ENV: config})
    assert oh.bench_access.PREFLIGHT_COMMAND in out["detail"], out["detail"]


@pytest.mark.parametrize(
    ("config", "stdout"),
    [
        ("rediacc", ERR_ENVELOPE),  # a 403 from another config is not the bench allowlist
        (None, ERR_ENVELOPE),  # the default config is not bench
        ("eu-bench", FOREIGN_FAILURE),  # a bench failure that is not a 403
        ("eu-bench-old", ERR_ENVELOPE),  # another config whose name merely contains bench
    ],
)
def test_control_no_bench_hint_off_a_bench_403(config, stdout):
    env = {oh.CONFIGS_ENV: config} if config else {"PATH": "/usr/bin"}
    out = machines(_bench_fleet("machine list", config, stdout), env)
    assert "machine list rc 1" in out["detail"], out["detail"]
    assert oh.bench_access.COMMAND not in out["detail"], out["detail"]
    assert oh.bench_access.PREFLIGHT_COMMAND not in out["detail"], out["detail"]


def test_bench_hint_helper_both_directions():
    # Cloudflare's own signals: definite, add-current. A bare 403: hedged, preflight (review dcd1a513.2).
    page = "<title>Attention Required! | Cloudflare</title>"
    assert oh.bench_hint("eu-bench", page) == oh.BENCH_403_HINT
    assert oh.bench_hint("eu-bench", "HTTP/2 403\ncf-mitigated: block") == oh.BENCH_403_HINT
    assert oh.bench_hint("eu-bench", "GENERAL_ERROR: HTTP 403") == oh.BENCH_403_MAYBE_HINT
    assert oh.bench_hint("eu-bench", "HTTP/2 403") == oh.BENCH_403_MAYBE_HINT
    assert oh.bench_hint("bench", "GENERAL_ERROR: HTTP 403") == oh.BENCH_403_MAYBE_HINT
    assert oh.bench_hint("eu-bench", "processed 403 items") == ""
    assert oh.bench_hint("rediacc", "GENERAL_ERROR: HTTP 403") == ""
    assert oh.bench_hint(None, "GENERAL_ERROR: HTTP 403") == ""


# --------------------------------------------------------------------------- review 13ede7fb.1: a failed repair with no error text says so

REPAIR_ROW = {"config": "", "machine": "m1", "findings": []}


def _repair(stdout: str, stderr: str) -> str:
    row = {**REPAIR_ROW, "findings": [finding("a.b")]}
    done = oh.repair_machine(row, lambda _a, _e, _t: oh.Result(2, stdout, stderr), {}, CFG, {}, NOW)
    return done["failed"]


@pytest.mark.parametrize(
    "stdout",
    [
        envelope({"actions": []}),
        "progress line\n" + envelope({"actions": []}),
        json.dumps({"actions": []}),
        json.dumps({"success": False, "data": None, "errors": []}),
        "",
    ],
    ids=["actions-envelope", "progress-then-envelope", "bare-actions", "empty-envelope", "empty"],
)
def test_a_failed_repair_with_no_error_text_reports_no_action(stdout):
    assert _repair(stdout, "") == "machine repair rc 2: no action reported"


@pytest.mark.parametrize(
    "stdout",
    ["not json at all", "Error: ssh: connect to host m1 port 22: Connection refused\n"],
    ids=["raw-text", "ssh-error"],
)
def test_a_failed_repair_reports_a_plain_text_stdout(stdout):
    """Review dcd1a513.3: only a stdout that IS the JSON reply is suppressed; a plain-text error on stdout with an empty stderr is the reason, not "no action reported"."""
    assert _repair(stdout, "") == "machine repair rc 2: %s" % stdout.strip()


def test_a_failed_repair_still_prefers_the_envelope_error_then_stderr():
    err = json.dumps({"success": False, "data": None, "errors": [{"code": "E", "message": "nope"}]})
    assert _repair(err, "stderr text") == "machine repair rc 2: E: nope"
    assert _repair("{}", "stderr text") == "machine repair rc 2: stderr text"


# --- the ledger as the previous state when the cache lost a source (review 05da784c.1-.4) ----------

LEDGER_NOW = datetime.datetime(2026, 11, 14, 8, 0, 0, tzinfo=datetime.UTC)


def test_cache_missing_ledger_green_new_green_appends_no_row():
    assert oh.transitions({}, {"s": ("green", "ok")}, LEDGER_NOW, {"s": "green"}) == []


def test_cache_missing_ledger_green_new_red_names_green_as_the_from():
    rows = oh.transitions({}, {"s": ("red", "down")}, LEDGER_NOW, {"s": "green"})
    assert [(r["from"], r["to"]) for r in rows] == [("green", "red")]


def test_control_the_cache_wins_over_the_ledger():
    old = {"s": ("red", "")}
    rows = oh.transitions(old, {"s": ("green", "up")}, LEDGER_NOW, {"s": "green"})
    assert [(r["from"], r["to"]) for r in rows] == [("red", "green")]
    assert (
        oh.transitions({"s": ("green", "")}, {"s": ("green", "up")}, LEDGER_NOW, {"s": "red"}) == []
    )


def test_no_cache_and_no_ledger_is_first_sight_from_null():
    rows = oh.transitions({}, {"s": ("green", "ok")}, LEDGER_NOW, {})
    assert [(r["from"], r["to"]) for r in rows] == [(None, "green")]
    assert oh.transitions({}, {"s": ("green", "ok")}, LEDGER_NOW) == rows


def test_ledger_states_reads_the_newest_transition_per_source(tmp_path):
    ledger = tmp_path / oh.LEDGER_REL
    ledger.parent.mkdir(parents=True)
    ledger.write_text(
        "\n".join(
            json.dumps(r)
            for r in (
                {"kind": "transition", "source": "a", "from": None, "to": "red"},
                {"kind": "repair", "source": "a", "to": "ignored"},
                {"kind": "transition", "source": "a", "from": "red", "to": "green"},
                {"kind": "transition", "source": "b", "from": None, "to": "unknown"},
            )
        )
        + "\nnot json\n"
    )
    assert oh.ledger_states(tmp_path) == {"a": "green", "b": "unknown"}
    assert oh.ledger_states(tmp_path / "nowhere") == {}


def test_a_long_envelope_error_keeps_its_code_and_cause():
    """An envelope error leads with its cause; the 2026-11-29 l1vm row showed only "...So will a stale" because the tail was kept."""
    message = "Host key mismatch for 192.168.111.11. " + "x" * 400 + " So will a stale pin."
    stdout = json.dumps(
        {"success": False, "errors": [{"code": "LOCAL_EXECUTION_FAILED", "message": message}]}
    )
    text = oh.failure_text(oh.Result(1, stdout, ""), limit=120)
    assert text.startswith("LOCAL_EXECUTION_FAILED: Host key mismatch"), text
    assert text.endswith("...")
    tail = oh.failure_text(oh.Result(1, "", "progress\n" * 50 + "fatal: the real cause"), limit=40)
    assert tail.endswith("fatal: the real cause"), tail
