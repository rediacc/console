"""`side_session.py`: `./run.sh side start|finish|status`, the side-session claims and their rules file."""

from __future__ import annotations

import datetime
import json
import pathlib
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.dev import side_session as ss

NOW = datetime.datetime(2026, 12, 13, 12, 0, tzinfo=datetime.UTC)
REPO = pathlib.Path(__file__).resolve().parents[3]


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def _repo(path):
    path.mkdir(parents=True)
    _git(path, "init", "-q", "-b", "1121-1")
    return path


class Fake:
    """Every outside effect of the module, recorded: the lease cutter, tmux, and the commands it runs."""

    def __init__(self, tmp, *, floor_rc=0, dirty="", queue_rc=0, windows=(), leases=None):
        self.tmp = tmp
        self.floor_rc = floor_rc
        self.dirty = dirty
        self.queue_rc = queue_rc
        self.windows = list(windows)
        self.leases = leases or {}
        self.calls: list[tuple] = []
        self.cut = 0

    def cut_lease(self, _root, owner):
        self.cut += 1
        path = _repo(self.tmp / ".claude" / "worktrees" / ("%s-%d" % (owner, 900 + self.cut)))
        self.calls.append(("cut", owner))
        return path

    def run(self, argv, cwd):
        self.calls.append(("run", tuple(argv), str(cwd)))
        if "verify-changed.ts" in " ".join(argv):
            return self.floor_rc, "floor output\n"
        if argv[:2] == ["git", "status"]:
            return 0, self.dirty
        if "--queue" in argv:
            return self.queue_rc, "queued entry 1234 (lease %s)\n" % argv[argv.index("--queue") + 1]
        return 0, ""

    def tmux(self, argv):
        self.calls.append(("tmux", tuple(argv)))
        if argv[:1] == ["new-window"]:
            self.windows.append("@7")
            return 0, "@7\n"
        if argv[:1] == ["list-windows"]:
            return 0, "".join(w + "\n" for w in self.windows)
        if argv[:1] == ["display-message"]:
            return 0, "main\n"
        if argv[:1] == ["capture-pane"]:
            return 0, "  ? for shortcuts\n"
        return 0, ""

    def lease_records(self, _root):
        return self.leases

    def seams(self):
        return ss.Seams(
            cut_lease=self.cut_lease,
            run=self.run,
            tmux=self.tmux,
            lease_records=self.lease_records,
            now=lambda: NOW,
            sleep=lambda _s: None,
            in_tmux=lambda: True,
        )


@pytest.fixture
def root(tmp_path):
    main = _repo(tmp_path / "console")
    (main / ".ci" / "config").mkdir(parents=True)
    for name in ("side-sessions.template.md", "side-areas.json"):
        (main / ".ci" / "config" / name).write_text((REPO / ".ci" / "config" / name).read_text())
    return main


def _start(root, fake, name="cyber", areas=("packages/www/**",), no_tmux=True):
    return ss.start(
        root,
        name,
        list(areas),
        main="drain-promoted-plans-writers",
        me="d778be9d",
        task="a43284ad",
        no_tmux=no_tmux,
        seams=fake.seams(),
    )


def test_start_writes_the_rules_file_into_the_git_dir_not_the_tree(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    claim = ss.load_claims(root)["cyber"]
    lease = pathlib.Path(claim["lease_path"])
    rules = pathlib.Path(claim["rules"])
    assert (
        rules == pathlib.Path(_git(lease, "rev-parse", "--absolute-git-dir")) / "side" / "SIDE.md"
    )
    assert rules.is_file()
    assert _git(lease, "status", "--porcelain") == ""
    text = rules.read_text()
    assert str(lease) in text
    assert "`packages/www/**`" in text
    assert "drain-promoted-plans-writers" in text
    assert "PR-TASK: a43284ad" in text
    assert "{{" not in text
    out = capsys.readouterr().out
    assert str(lease) in out
    assert str(rules) in out


def test_start_records_the_claim_and_finish_keeps_it_queued(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    claim = ss.load_claims(root)["cyber"]
    assert claim["areas"] == ["packages/www/**"]
    assert claim["main"] == "drain-promoted-plans-writers"
    assert claim["me"] == "d778be9d"
    assert claim["started_at"] == "2026-12-13T12:00:00Z"
    assert claim["window"] == ""
    assert claim["state"] == "working"
    assert (pathlib.Path(_git(root, "rev-parse", "--absolute-git-dir")) / ss.STORE_NAME).is_file()
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    assert ss.load_claims(root)["cyber"]["state"] == "queued"
    assert ss.load_claims(root)["cyber"]["lease"] == claim["lease"]
    queue = [c for c in fake.calls if c[0] == "run" and "--queue" in c[1]]
    assert queue
    assert queue[0][1][-2:] == ("--me", "d778be9d")
    assert claim["lease"] in queue[0][1]
    out = capsys.readouterr().out
    assert "FLOOR verify-changed rc=0" in out
    assert "queued entry 1234" in out


def test_start_refuses_a_second_claim_on_the_same_name_or_an_overlapping_area(root, tmp_path):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert _start(root, fake) == 1
    assert _start(root, fake, name="other", areas=("packages/www/src/**",)) == 1
    assert fake.cut == 1


def test_start_opens_the_window_and_types_the_first_prompt(root, tmp_path):
    fake = Fake(tmp_path)
    assert _start(root, fake, no_tmux=False) == 0
    claim = ss.load_claims(root)["cyber"]
    assert claim["window"] == "@7"
    new = next(c[1] for c in fake.calls if c[0] == "tmux" and c[1][0] == "new-window")
    assert "-n" in new
    assert new[new.index("-n") + 1] == "cyber"
    assert new[new.index("-c") + 1] == claim["lease_path"]
    assert new[-6:] == (
        "env",
        "REDIACC_SIDE_SESSION=1",
        "ONBOARD_NOTICE=off",
        "claude",
        "--dangerously-skip-permissions",
        "--chrome",
    )
    sent = [c[1] for c in fake.calls if c[0] == "tmux" and c[1][0] == "send-keys"]
    typed = next(" ".join(s) for s in sent if claim["rules"] in " ".join(s))
    assert "[side session start]" in typed
    assert "\n" not in typed, "a line break sends the prompt before it is whole"
    for word in ("the operator", "lead", "away", "AskUserQuestion", "production", "main session"):
        assert word in typed, word
    assert sent[-1][-1] == "Enter"


def test_claimed_matches_globs():
    claims = {
        "cyber": {"areas": ["packages/www/**"]},
        "acct": {"areas": ["private/account/web/**", "docs/account.md"]},
    }
    assert ss.claimed(["packages/www/src/pages/index.astro"], claims) == "cyber"
    assert ss.claimed(["README.md", "private/account/web/src/a.ts"], claims) == "acct"
    assert ss.claimed(["docs/account.md"], claims) == "acct"
    assert ss.claimed(["packages/cli/src/a.ts", "packages/wwwx/a"], claims) is None
    assert ss.claimed([], claims) is None


def test_overlapping_judges_globs_both_ways():
    claims = {"cyber": {"areas": ["packages/www/**"]}}
    assert ss.overlapping(["packages/www/src/**"], claims) == "cyber"
    assert ss.overlapping(["packages/**"], claims) == "cyber"
    assert ss.overlapping(["packages/cli/**", ".ci/x.py"], claims) is None


def test_claimed_reads_the_store_when_no_claims_are_given(root, tmp_path):
    assert _start(root, Fake(tmp_path)) == 0
    assert ss.claimed(["packages/www/a.ts"], root=root) == "cyber"
    assert ss.claimed(["packages/cli/a.ts"], root=root) is None


def test_finish_refuses_a_red_floor_and_keeps_the_claim(root, tmp_path, capsys):
    fake = Fake(tmp_path, floor_rc=1)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 1
    assert "cyber" in ss.load_claims(root)
    assert not [c for c in fake.calls if c[0] == "run" and "--queue" in c[1]]
    err = capsys.readouterr().err
    assert "verify-changed" in err
    assert "rc=1" in err


def test_finish_runs_the_floor_inside_the_heavy_scope(root, tmp_path):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    lease = ss.load_claims(root)["cyber"]["lease_path"]
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    floor = next(c for c in fake.calls if c[0] == "run" and "verify-changed.ts" in " ".join(c[1]))
    assert floor[1][:4] == ("python3", ".ci/rediacc_ci/dev/lease_weight.py", "--heavy", ".")
    assert floor[1][4:] == ("npx", "tsx", "scripts/ci-runner/verify-changed.ts", "--changed")
    assert floor[2] == lease


def test_the_store_of_a_main_checkout_is_read_without_git(tmp_path):
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / ss.STORE_NAME).write_text(json.dumps({"x": {"areas": ["a/**"]}}))
    assert ss.claimed(["a/b.py"], root=tmp_path) == "x"
    assert ss.overlapping(["a/c/**"], root=tmp_path) == "x"


def test_finish_refuses_a_dirty_tree_and_names_the_paths(root, tmp_path, capsys):
    fake = Fake(tmp_path, dirty=" M packages/www/src/a.ts\n?? packages/www/new.md\n")
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 1
    assert "cyber" in ss.load_claims(root)
    err = capsys.readouterr().err
    assert "packages/www/src/a.ts" in err
    assert "packages/www/new.md" in err


def test_finish_keeps_the_claim_when_the_queue_refuses(root, tmp_path):
    fake = Fake(tmp_path, queue_rc=1)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 1
    assert "cyber" in ss.load_claims(root)


def test_finish_of_an_unknown_name_is_refused(root, tmp_path):
    assert ss.finish(root, "nobody", seams=Fake(tmp_path).seams()) == 1


def test_status_lists_a_dead_window_and_the_unlanded_count(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake, no_tmux=False) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    fake.windows = []
    fake.leases = {lease: {"unlanded": {".": ["a", "b"], "private/account": ["c"]}}}
    capsys.readouterr()
    assert ss.status(root, seams=fake.seams()) == 0
    out = capsys.readouterr().out
    row = next(line for line in out.splitlines() if line.startswith("cyber"))
    assert lease in row
    assert "packages/www/**" in row
    assert "unlanded=3" in row
    assert "window=@7 dead" in row
    assert "age=0m" in row


def test_status_with_no_claims_says_so(root, tmp_path, capsys):
    assert ss.status(root, seams=Fake(tmp_path).seams()) == 0
    assert "no side sessions" in capsys.readouterr().out


def test_an_area_with_an_entry_gets_its_commands():
    areas = json.loads((REPO / ".ci" / "config" / "side-areas.json").read_text())
    block = ss.area_block(areas, "packages/www/**")
    assert "npm run build -w @rediacc/www" in block
    assert "verify-changed.ts --changed" in block
    nested = ss.area_block(areas, "packages/www/src/**")
    assert "npm run build -w @rediacc/www" in nested
    for glob in ("private/account/**", "packages/cli/**"):
        assert glob in areas["areas"]


def test_an_area_with_no_entry_falls_back_to_the_lease_install_and_the_floor():
    areas = json.loads((REPO / ".ci" / "config" / "side-areas.json").read_text())
    block = ss.area_block(areas, "docs/**")
    assert "npm ci && npm run install:natives" in block
    assert "verify-changed.ts --changed" in block
    assert "@rediacc/www" not in block
    assert ss.area_block({}, "docs/**") == block


def test_the_template_names_no_one_area_or_session():
    text = (REPO / ".ci" / "config" / "side-sessions.template.md").read_text()
    for word in ("cyber", "packages/www", "en.json", "a43284ad", "drain-promoted"):
        assert word not in text, word
    for slot in ("{{NAME}}", "{{LEASE_PATH}}", "{{AREAS}}", "{{MAIN_SESSION}}", "{{AREA_BLOCKS}}"):
        assert slot in text, slot


def test_main_parses_start_and_refuses_a_bad_name(root, monkeypatch):
    monkeypatch.setattr(ss.paths, "repo_root", lambda: root)
    assert ss.main(["start", "Bad Name", "packages/www/**", "--no-tmux"]) == 2
    assert ss.main(["start", "cyber"]) == 2
    assert ss.main(["bogus"]) == 2


def test_the_claude_command_comes_from_the_config_with_the_chrome_default(root, tmp_path):
    assert ss.claude_command({}) == [
        "env",
        "REDIACC_SIDE_SESSION=1",
        "ONBOARD_NOTICE=off",
        "claude",
        "--dangerously-skip-permissions",
        "--chrome",
    ]
    assert ss.claude_command({"claude_command": "claude --x 'a b'"}) == ["claude", "--x", "a b"]
    assert ss.claude_command({"claude_command": ["c", "--y"]}) == ["c", "--y"]
    config = root / ".ci" / "config" / "side-areas.json"
    data = json.loads(config.read_text())
    data["claude_command"] = "claude --model opus"
    config.write_text(json.dumps(data))
    fake = Fake(tmp_path)
    assert _start(root, fake, no_tmux=False) == 0
    new = next(c[1] for c in fake.calls if c[0] == "tmux" and c[1][0] == "new-window")
    lease = ss.load_claims(root)["cyber"]["lease_path"]
    assert new[-5:] == ("-c", lease, "claude", "--model", "opus")


def test_a_second_start_of_a_name_is_refused_in_every_state_and_points_at_resume(
    root, tmp_path, capsys
):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    capsys.readouterr()
    assert _start(root, fake, areas=("docs/**",)) == 1
    err = capsys.readouterr().err
    assert lease in err
    assert "side resume cyber" in err
    assert "queued" in err
    assert fake.cut == 1


def test_finish_keeps_the_claim_and_a_queued_claim_frees_its_area(root, tmp_path):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    claims = ss.load_claims(root)
    assert "cyber" in claims
    assert ss.claimed(["packages/www/a.ts"], claims) is None
    assert ss.overlapping(["packages/www/**"], claims) is None


def test_resume_holds_the_lease_marks_working_and_never_cuts_a_lease(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    claim = ss.load_claims(root)["cyber"]
    capsys.readouterr()
    assert ss.resume(root, "cyber", item="abc12345", seams=fake.seams()) == 0
    assert fake.cut == 1
    hold = next(
        c for c in fake.calls if c[0] == "run" and c[1][:3] == ("./run.sh", "worktree", "hold")
    )
    assert hold[1][3] == claim["lease"]
    assert hold[1][4:6] == ("--item", "abc12345")
    assert "--reason" in hold[1]
    after = ss.load_claims(root)["cyber"]
    assert after["state"] == "working"
    assert after["lease"] == claim["lease"]
    assert ss.claimed(["packages/www/a.ts"], ss.load_claims(root)) == "cyber"
    assert claim["lease_path"] in capsys.readouterr().out


def test_resume_of_an_unknown_name_or_a_refused_hold_changes_nothing(root, tmp_path):
    fake = Fake(tmp_path)
    assert ss.resume(root, "nobody", item="abc12345", seams=fake.seams()) == 1
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    refusing = Fake(tmp_path)
    cast("Any", refusing).run = lambda _argv, _cwd: (1, "hold refused\n")
    assert ss.resume(root, "cyber", item="abc12345", seams=refusing.seams()) == 1
    assert ss.load_claims(root)["cyber"]["state"] == "queued"
    assert refusing.cut == 0


def test_end_refuses_while_the_lease_holds_unlanded_commits_and_names_them(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.end(root, "cyber", seams=fake.seams()) == 1
    assert "still working" in capsys.readouterr().err
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    fake.leases = {lease: {"unlanded": {".": ["aaa111", "bbb222"]}}}
    assert ss.end(root, "cyber", seams=fake.seams()) == 1
    assert "cyber" in ss.load_claims(root)
    err = capsys.readouterr().err
    assert "aaa111" in err
    assert "bbb222" in err


def test_end_drops_the_claim_once_nothing_is_unlanded_or_the_lease_is_gone(root, tmp_path):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    fake.leases = {lease: {"unlanded": {}}}
    assert ss.end(root, "cyber", seams=fake.seams()) == 0
    assert "cyber" not in ss.load_claims(root)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    fake.leases = {}
    assert ss.end(root, "cyber", seams=fake.seams()) == 0
    assert ss.end(root, "cyber", seams=fake.seams()) == 1


def test_end_treats_a_lease_held_never_as_retired(root, tmp_path):
    # Sibling of 18f76c14ae: a lease held never will not land, so its unlanded commits do not keep the claim.
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    fake.leases = {lease: {"unlanded": {".": ["aaa111"]}}}
    records = root / ".git" / "rediacc-worktrees"
    records.mkdir(parents=True, exist_ok=True)
    (records / (lease + ".hold")).write_text('{"reason": "superseded design", "never": true}')
    assert ss.end(root, "cyber", seams=fake.seams()) == 0
    assert "cyber" not in ss.load_claims(root)


def test_status_shows_the_claim_state(root, tmp_path, capsys):
    fake = Fake(tmp_path)
    assert _start(root, fake) == 0
    lease = ss.load_claims(root)["cyber"]["lease"]
    capsys.readouterr()
    ss.status(root, seams=fake.seams())
    assert "state=working" in capsys.readouterr().out
    assert ss.finish(root, "cyber", seams=fake.seams()) == 0
    fake.leases = {lease: {"unlanded": {".": ["a"]}}}
    capsys.readouterr()
    ss.status(root, seams=fake.seams())
    assert "state=queued" in capsys.readouterr().out
    fake.leases = {}
    capsys.readouterr()
    ss.status(root, seams=fake.seams())
    assert "state=landed" in capsys.readouterr().out


def test_main_routes_resume_and_end(root, monkeypatch):
    monkeypatch.setattr(ss.paths, "repo_root", lambda: root)
    assert ss.main(["resume", "cyber"]) == 2
    assert ss.main(["end"]) == 2
    assert ss.main(["end", "nobody"]) == 1
    assert ss.main(["resume", "nobody", "--item", "x"]) == 1
