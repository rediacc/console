"""rediacc_ci.housekeeping.cf_inventory: the owner registry and its create helper (agent/plans/PLAN-cloud-inventory.md, INV1).

Every test points the registry at a scratch tree (`cf_inventory.CODE_ROOT`), so the tracked file is never written.
"""

from __future__ import annotations

import datetime
import json
import os
import re
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.core import wrangler
from rediacc_ci.housekeeping import cf_inventory as inv

if TYPE_CHECKING:
    import pathlib

T0 = datetime.datetime(2026, 11, 28, 12, 0, tzinfo=datetime.UTC)
ROW = {
    "kind": "bucket",
    "name": "drill-bucket",
    "owner": ".ci/rediacc_ci/drills/x.py",
    "purpose": "a drill bucket",
    "created_at": "2026-11-28T12:00:00Z",
    "ttl_hours": 24,
    "class": "drill",
}


@pytest.fixture
def scratch(tmp_path, monkeypatch) -> pathlib.Path:
    """A scratch tree: regions.json with eu and us, and an empty registry under .ci/config."""
    (tmp_path / "regions.json").write_text(
        json.dumps({"regions": [{"id": "eu"}, {"id": "us"}]}), encoding="utf-8"
    )
    path = tmp_path / ".ci" / "config" / "cloud-inventory.json"
    path.parent.mkdir(parents=True)
    path.write_text(inv.dump(inv.empty_doc()), encoding="utf-8")
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    return path


def _rows(path: pathlib.Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["resources"]


def test_create_registers_first_and_a_failing_create_leaves_the_row(scratch):
    seen: list[list[dict]] = []

    def run(argv):
        seen.append(_rows(scratch))
        assert argv == [*wrangler.ARGV, "queues", "create", "drill-q"]
        return subprocess.CompletedProcess(argv, 1, "", "boom")

    claim = inv.Claim(owner="x.py", purpose="a drill queue", ttl_hours=6, cls="drill")
    done = inv.create("queue", "drill-q", claim, run=run, now=T0)
    assert done.returncode == 1
    # The row was on disk before the create ran, and is still there after it failed.
    assert [r["name"] for r in seen[0]] == ["drill-q"]
    assert [r["name"] for r in _rows(scratch)] == ["drill-q"]
    row = inv.covering(inv.load(), "queue", "drill-q")
    assert row is not None
    assert row.expires_at() == T0 + datetime.timedelta(hours=6)


def test_a_create_that_raises_still_leaves_the_row(scratch):
    def run(_argv):
        raise OSError("wrangler vanished")

    with pytest.raises(OSError, match="vanished"):
        inv.create("d1", "drill-db", inv.Claim("x.py", "p", 6, "drill"), run=run, now=T0)
    assert [r["name"] for r in _rows(scratch)] == ["drill-db"]


@pytest.mark.parametrize("missing", ["owner", "ttl_hours", "purpose", "created_at", "class"])
def test_a_hand_shaped_row_without_a_required_field_is_refused(scratch, missing):
    row = dict(ROW)
    del row[missing]
    doc = inv.empty_doc()
    doc["resources"].append(row)
    scratch.write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(inv.InventoryError, match=missing):
        inv.load()


def test_the_well_formed_row_beside_it_loads(scratch):
    doc = inv.empty_doc()
    doc["resources"].append(dict(ROW))
    scratch.write_text(json.dumps(doc), encoding="utf-8")
    assert inv.resources(inv.load())[0].name == "drill-bucket"


@pytest.mark.parametrize(
    ("key", "value", "rule"),
    [
        ("kind", "worker", "kind"),
        ("class", "prod", "class"),
        ("ttl_hours", 0, "ttl_hours"),
        ("ttl_hours", "forever", "ttl_hours"),
        ("created_at", "yesterday", "UTC stamp"),
        ("pattern", "x-<n>", "exactly one"),
        ("extra", 1, "unknown key"),
    ],
)
def test_each_shape_rule_refuses(key, value, rule):
    row = dict(ROW, **{key: value})
    with pytest.raises(inv.InventoryError, match=rule):
        inv.validate_row(row)


def test_an_infra_row_must_be_permanent():
    with pytest.raises(inv.InventoryError, match="permanent"):
        inv.validate_row(dict(ROW, **{"class": "infra"}))
    assert (
        inv.validate_row(dict(ROW, **{"class": "infra", "ttl_hours": "permanent"})).cls == "infra"
    )


def test_a_duplicate_row_is_refused():
    doc = inv.empty_doc()
    doc["resources"] += [dict(ROW), dict(ROW)]
    with pytest.raises(inv.InventoryError, match="twice"):
        inv.parse_doc(doc)


def test_a_config_carried_name_writes_no_row_and_an_uncarried_one_is_refused_before_the_create(
    scratch, tmp_path
):
    cfg = tmp_path / "wrangler.bench-x.toml"
    cfg.write_text('[[r2_buckets]]\nbucket_name = "configs-bench-x"\n', encoding="utf-8")
    calls: list[list[str]] = []
    claim = inv.Claim("bench_preflight.py", "bench bucket", carried_by="config:%s" % cfg)
    inv.create("bucket", "configs-bench-x", claim, run=calls.append)
    assert calls == [[*wrangler.ARGV, "r2", "bucket", "create", "configs-bench-x"]]
    assert _rows(scratch) == []
    with pytest.raises(inv.InventoryError, match="does not name it"):
        inv.create("bucket", "stray-bucket", claim, run=calls.append)
    assert len(calls) == 1


def test_a_config_carries_a_name_only_as_a_binding_of_that_kind(scratch, tmp_path):
    """Review 0d383cfd.2: any string of the config used to pass, so a var or a D1 database of the same name counted as the config carrying a bucket."""
    cfg = tmp_path / "wrangler.bench-y.toml"
    cfg.write_text(
        'name = "account-bench-y"\n'
        '[vars]\nSTRAY = "stray-bucket"\n'
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "shared-name"\n'
        '[[r2_buckets]]\nbinding = "B"\nbucket_name = "configs-bench-y"\n'
        '[env.eu]\nname = "account-bench-y-eu"\n'
        '[[env.eu.r2_buckets]]\nbinding = "B"\nbucket_name = "configs-bench-y-eu"\n',
        encoding="utf-8",
    )
    calls: list[list[str]] = []
    claim = inv.Claim("bench_preflight.py", "bench bucket", carried_by="config:%s" % cfg)
    for name in ("stray-bucket", "shared-name", "account-bench-y"):
        with pytest.raises(inv.InventoryError, match="does not name it"):
            inv.create("bucket", name, claim, run=calls.append)
    assert calls == []
    inv.create("bucket", "configs-bench-y-eu", claim, run=calls.append)
    assert len(calls) == 1
    assert _rows(scratch) == []


def test_a_registry_carried_name_needs_a_covering_row(scratch):
    inv.register(
        "d1",
        pattern="control-<region>",
        owner="control_db.py",
        purpose="control",
        ttl_hours="permanent",
        cls="infra",
        now=T0,
    )
    calls: list[list[str]] = []
    claim = inv.Claim("control_db.py", "control", carried_by=inv.REGISTERED)
    inv.create("d1", "control-eu", claim, run=calls.append, extra=["--location", "weur"])
    assert calls == [[*wrangler.ARGV, "d1", "create", "control-eu", "--location", "weur"]]
    # `<region>` is the regions.json ids, so a company-shaped `control-<c>` is not covered.
    with pytest.raises(inv.InventoryError, match="no row or pattern"):
        inv.create("d1", "control-globex", claim, run=calls.append)
    assert len(calls) == 1
    assert len(_rows(scratch)) == 1


def test_a_company_resource_never_reaches_the_registry_and_a_lab_one_does(scratch):
    real = inv.company_claim("globex", False, "onboarding.py", "company bucket")
    bench_real = inv.company_claim("globex", True, "onboarding.py", "company bucket")
    lab = inv.company_claim("proof-loss-eu", True, "onboarding.py", "lab bucket")
    fake = inv.company_claim("acme", True, "onboarding.py", "lab bucket")
    calls: list[list[str]] = []
    for claim, name in ((real, "configs-globex"), (bench_real, "backups-globex")):
        inv.create("bucket", name, claim, run=calls.append)
    assert "globex" not in scratch.read_text(encoding="utf-8")
    inv.create("bucket", "configs-proof-loss-eu", lab, run=calls.append, now=T0)
    inv.create("bucket", "configs-acme", fake, run=calls.append, now=T0)
    rows = {r["name"]: r for r in _rows(scratch)}
    assert set(rows) == {"configs-proof-loss-eu", "configs-acme"}
    assert rows["configs-acme"]["class"] == "lab"
    assert rows["configs-acme"]["ttl_hours"] == inv.LAB_TTL_HOURS
    assert len(calls) == 4


def test_a_rerun_renews_a_lab_row_instead_of_adding_a_second(scratch):
    lab = inv.company_claim("acme", True, "onboarding.py", "lab bucket")
    inv.create("bucket", "configs-acme", lab, run=lambda a: a, now=T0)
    inv.expire("bucket", "configs-acme", now=T0)
    later = T0 + datetime.timedelta(hours=1)
    inv.create("bucket", "configs-acme", lab, run=lambda a: a, now=later)
    rows = _rows(scratch)
    assert len(rows) == 1
    assert rows[0]["created_at"] == inv.stamp(later)
    assert "expired_at" not in rows[0]


def test_a_name_a_pattern_covers_is_not_registered_again(scratch):
    inv.register(
        "script", pattern="pr-<n>", owner="cv.py", purpose="p", ttl_hours=720, cls="preview", now=T0
    )
    row = inv.register("script", "pr-42", owner="x.py", purpose="p", ttl_hours=1, cls="test")
    assert row.pattern == "pr-<n>"
    assert len(_rows(scratch)) == 1


def test_expire_and_forget(scratch):
    inv.register("queue", "q1", owner="x.py", purpose="p", ttl_hours=48, cls="test", now=T0)
    fresh = inv.covering(inv.load(), "queue", "q1")
    assert fresh is not None
    assert not fresh.expired(T0)
    inv.expire("queue", "q1", now=T0)
    expired = inv.covering(inv.load(), "queue", "q1")
    assert expired is not None
    assert expired.expired(T0)
    inv.forget("queue", "q1")
    assert _rows(scratch) == []
    with pytest.raises(inv.InventoryError, match="no queue row"):
        inv.forget("queue", "q1")


def test_forget_by_row_id_drops_the_row_and_never_prints_its_name(scratch, capsys):
    """Review 42d98193.1: the gate's forget hint masks a company-shaped name, so the hint names the row by its id, and the verb takes that id."""
    inv.register("queue", "account-secretco", owner="x.py", purpose="p", ttl_hours=1, cls="lab")
    inv.register("queue", "q2", owner="x.py", purpose="p", ttl_hours=1, cls="lab")
    rid = inv.row_id("queue", "account-secretco")
    assert len(rid) == 16
    assert "secretco" not in rid
    assert inv.main(["forget", "queue", "--id", inv.row_id("queue", "q9")]) == 1
    assert inv.main(["forget", "bucket", "--id", rid]) == 1
    assert inv.main(["forget", "queue", "--id", rid]) == 0
    assert [r["name"] for r in _rows(scratch)] == ["q2"]
    captured = capsys.readouterr()
    assert "secretco" not in captured.out + captured.err
    assert "queue row %s forgotten" % rid in captured.out
    assert inv.main(["forget", "queue"]) == 2
    assert inv.main(["forget", "queue", "q2", "--id", rid]) == 2


def test_an_unquoted_workflow_cron_is_read(tmp_path):
    """Review d925dc9a.2: `- cron: 0 3 * * *` is valid YAML and was invisible to the coverage check."""
    wf = tmp_path / ".github" / "workflows" / "nightly.yml"
    wf.parent.mkdir(parents=True)
    wf.write_text(
        "on:\n"
        "  schedule:\n"
        "    - cron: 0 3 * * *\n"
        "    - cron: '15 4 * * 1'  # weekly\n"
        '    - cron: "30 5 * * *"\n'
        "    - cron: 45 6 * * *   # trailing comment\n"
        "  workflow_dispatch:\n"
        "jobs: {}\n",
        encoding="utf-8",
    )
    rel = ".github/workflows/nightly.yml"
    assert inv.workflow_crons(tmp_path, rel) == [
        "0 3 * * *",
        "15 4 * * 1",
        "30 5 * * *",
        "45 6 * * *",
    ]
    assert inv.scheduled_workflows(tmp_path) == [rel]


@pytest.mark.usefixtures("scratch")
def test_the_verbs_exit_codes(capsys):
    base = ["--owner", "x.py", "--purpose", "p", "--class", "test", "--ttl-hours"]
    assert inv.main(["register", "queue", "q2", *base, "12"]) == 0
    assert inv.main(["register", "queue", "q3", *base, "never"]) == 2
    assert inv.main(["register", "queue", *base, "12"]) == 2
    assert inv.main(["list", "--json"]) == 0
    listed = json.loads(capsys.readouterr().out.split("\n", 1)[1])
    assert [r["name"] for r in listed] == ["q2"]
    assert inv.main(["expire", "queue", "q2"]) == 0
    assert inv.main(["forget", "queue", "nope"]) == 1
    assert inv.main(["forget", "queue", "q2"]) == 0


def test_the_tracked_registry_loads_and_carries_the_preview_families():
    doc = inv.load(paths.repo_root() / inv.INVENTORY_REL)
    rows = inv.resources(doc)
    patterns = {(r.kind, r.pattern): r for r in rows if r.pattern}
    for key in (
        ("script", "pr-<n>"),
        ("script", "pv-<w>-<w>-<w>"),
        ("script", "pv-<w>-<w>-<w>-signer"),
    ):
        assert patterns[key].owner == ".ci/rediacc_ci/housekeeping/cleanup_versions.py"
        assert patterns[key].cls == "preview"
    for row in rows:
        assert (paths.repo_root() / row.owner).exists(), row.owner
    assert inv.covering(doc, "d1", "migration-test-eu-123-1") is not None
    # a run off CI is named `local` (test_d1_migrations DEFAULT_RUN_ID), and still no other word is a run
    assert inv.covering(doc, "d1", "migration-test-eu-local-1") is not None
    assert inv.covering(doc, "d1", "migration-test-eu-other-1") is None
    assert inv.covering(doc, "d1", "control-bench-asia") is not None


# The two spellings of a create: the prose of a docstring or shell line, and the argv list (`"d1", "create"`) the Python call sites build.
CREATE_PROSE = "d1 create|r2 bucket create|queues create"
_Q = "[\"']"
CREATE_ARGV = "|".join(
    r"\s*,\s*".join(_Q + word + _Q for word in words)
    for words in (("d1", "create"), ("r2", "bucket", "create"), ("queues", "create"))
)
CREATE_ALLOWED = {
    ".ci/rediacc_ci/housekeeping/cf_inventory.py",
    ".ci/rediacc_ci/deploy/deploy_www.py",
    ".ci/rediacc_ci/ops/d1_relocate.py",
}


def _grep_create(pattern: str, *where: str) -> set[str]:
    """The tracked files under WHERE whose WHOLE text matches PATTERN: a list a formatter lays out one word per line is seen, which a line-by-line `git grep` cannot (review 05fb6ea3.1's blind spot)."""
    done = subprocess.run(
        ["git", "ls-files", "-z", "--", *where],
        cwd=paths.repo_root(),
        capture_output=True,
        text=True,
        check=True,
    )
    return _scan(re.compile(pattern), paths.repo_root(), filter(None, done.stdout.split("\0")))


def _scan(rx: re.Pattern[str], root, names) -> set[str]:
    """The NAMES under ROOT whose whole text RX matches. A file that is not valid UTF-8 is still read, its undecodable bytes replaced, as `git grep` matched bytes (review 1000ab39.2); only a tracked path with no file behind it (deleted in the working tree, a submodule directory) is passed over, and any other read error fails the scan."""
    hits = set()
    for name in names:
        try:
            text = (root / name).read_bytes().decode("utf-8", errors="replace")
        except (FileNotFoundError, IsADirectoryError):
            continue
        if rx.search(text):
            hits.add(name)
    return hits


def test_only_the_helper_and_the_production_deploy_files_spell_a_create():
    """The `git grep` of the box: every test, drill and lab create runs through `cf_inventory.create`, in prose or in argv-list form."""
    files = {
        f
        for f in _grep_create("%s|%s" % (CREATE_PROSE, CREATE_ARGV), ".ci/rediacc_ci")
        if not f.startswith(".ci/rediacc_ci/tests/")
    }
    assert files <= CREATE_ALLOWED, sorted(files - CREATE_ALLOWED)
    # Review 0d383cfd.3: the argv half is live on its own, so a list-form create is seen without a docstring beside it.
    argv_hits = _grep_create(
        CREATE_ARGV, ".ci/rediacc_ci/deploy/deploy_www.py", ".ci/rediacc_ci/ops/d1_relocate.py"
    )
    assert argv_hits == {".ci/rediacc_ci/deploy/deploy_www.py", ".ci/rediacc_ci/ops/d1_relocate.py"}


def test_the_create_grep_sees_the_argv_list_form(tmp_path):
    """The control of the grep above: a list-form create that the prose pattern alone misses, on one line and laid out one word per line."""

    def hits(pattern: str, text: str) -> int:
        return len(re.findall(pattern, text))

    one_line = (
        'argv = [*wrangler.ARGV, "d1", "create", name]\n'
        "argv = [*wrangler.ARGV, 'r2', 'bucket', 'create', name]\n"
        'argv = [*wrangler.ARGV, "queues",  "create", name]\n'
    )
    per_line = 'argv = [\n    *wrangler.ARGV,\n    "d1",\n    "create",\n    name,\n]\n'
    assert hits(CREATE_PROSE, one_line) == 0
    assert hits(CREATE_ARGV, one_line) == 3
    assert hits(CREATE_PROSE, per_line) == 0
    assert hits(CREATE_ARGV, per_line) == 1
    # The planted files go through the same scan the gate runs (review 1000ab39.3): one UTF-8, one with a byte that
    # is not (review 1000ab39.2), one clean, and a tracked name with no file behind it.
    (tmp_path / "planted.py").write_text(per_line, encoding="utf-8")
    (tmp_path / "latin1.py").write_bytes(b"# caf\xe9\n" + per_line.encode("utf-8"))
    (tmp_path / "clean.py").write_text("print('no create here')\n", encoding="utf-8")
    found = _scan(
        re.compile("%s|%s" % (CREATE_PROSE, CREATE_ARGV)),
        tmp_path,
        ["planted.py", "latin1.py", "clean.py", "gone.py"],
    )
    assert found == {"planted.py", "latin1.py"}


def test_grep_create_scans_tracked_files_including_non_utf8_and_ignores_the_rest(
    tmp_path, monkeypatch
):
    """42b0c78e.1: `_grep_create` itself, through a real `git ls-files -z` list: a tracked UTF-8 and a tracked non-UTF-8 hit are found, a clean and an untracked file are not, and an empty path (the trailing NUL split) is dropped."""
    env = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null"}
    argv = 'argv = [\n    "d1",\n    "create",\n    name,\n]\n'
    sub = tmp_path / "sub"
    sub.mkdir()
    (sub / "hit.py").write_text(argv, encoding="utf-8")
    (sub / "latin1.py").write_bytes(b"# caf\xe9\n" + argv.encode("utf-8"))
    (sub / "clean.py").write_text("print('x')\n", encoding="utf-8")
    (sub / "untracked.py").write_text(argv, encoding="utf-8")
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True, env=env)
    subprocess.run(
        ["git", "add", "--", "sub/hit.py", "sub/latin1.py", "sub/clean.py"],
        cwd=tmp_path,
        check=True,
        env=env,
    )
    monkeypatch.setattr(paths, "repo_root", lambda: tmp_path)
    assert _grep_create(CREATE_ARGV, "sub") == {"sub/hit.py", "sub/latin1.py"}
    assert _grep_create(CREATE_ARGV, "nowhere") == set()


# --- awaits_release -------------------------------------------------------------------------------

AWAITS = {
    "kind": "do",
    "name": "account-eu_FreeBudget",
    "reason": "the namespace the next release brings",
    "added_at": "2026-12-24T12:00:00Z",
    "expires_at": "2027-02-07T12:00:00Z",
}


def _awaits_doc(*rows) -> dict:
    return {**inv.empty_doc(), "awaits_release": list(rows)}


def test_an_awaits_row_of_exactly_45_days_loads_and_a_save_keeps_it(scratch):
    doc = inv.parse_doc(_awaits_doc(AWAITS))
    assert [(r.kind, r.name, r.expires_at) for r in inv.awaiting(doc)] == [
        ("do", "account-eu_FreeBudget", "2027-02-07T12:00:00Z")
    ]
    scratch.write_text(inv.dump(doc), encoding="utf-8")
    inv.register("queue", "q", owner="x.py", purpose="p", ttl_hours=1, cls="test", now=T0)
    assert json.loads(scratch.read_text(encoding="utf-8"))["awaits_release"] == [AWAITS]


@pytest.mark.parametrize(
    ("changed", "says"),
    [
        ({"expires_at": "2027-02-07T12:00:01Z"}, "at most 45 days"),
        ({"expires_at": "2026-12-24T12:00:00Z"}, "after added_at"),
        ({"expires_at": "2027-02-07"}, "not a UTC stamp"),
        ({"added_at": None}, "'added_at' is missing"),
        ({"reason": "the next release  "}, "at least 20 characters"),
        ({"kind": "worker"}, "is not one of"),
        ({"name": "account-*_FreeBudget"}, "exact name"),
        ({"name": "account-<region>_FreeBudget"}, "exact name"),
        ({"pattern": "account-<region>"}, "unknown key"),
    ],
)
def test_a_loose_awaits_row_is_refused(changed, says):
    with pytest.raises(inv.InventoryError, match=re.escape(says)):
        inv.parse_doc(_awaits_doc({**AWAITS, **changed}))


def test_an_awaits_object_named_twice_or_a_list_of_another_shape_is_refused():
    with pytest.raises(inv.InventoryError, match="twice"):
        inv.parse_doc(_awaits_doc(AWAITS, {**AWAITS, "reason": "a second reason for the same"}))
    with pytest.raises(inv.InventoryError, match="'awaits_release' is not a list"):
        inv.parse_doc({**inv.empty_doc(), "awaits_release": {"do": "account-eu_FreeBudget"}})
