"""The backup refs at the git layer (Design G of agent/plans/PLAN-local-first-delivery.md): `githooks.backup_push` and its parts, called from `githooks.pre_push` (box G1).

REAL GIT. Each case builds a throwaway console repository on `1104-1` with `origin/main` at the seed, feeds `pre_push` the stdin lines git would, and reads its exit code and stderr. Secret shapes and session trailers are assembled at run time, so this file carries none of them.

BOTH DIRECTIONS, AND A CONTROL PER REFUSAL CLASS. The admitted shapes (a live create or fast-forward, the pre-rewrite pair, a daily create, a past-retention delete) sit beside their refused twins (non-fast-forward, a daily move, an in-retention delete, another remote, a mixed push, a session link, a secret). `refs/backup/x` to `origin` is also run with the backup dispatch switched off, which is today's hook, and must then pass: the refusal is the change, not the fixture. The incremental scan is proven by the same leaky range refused from a zero old oid and admitted from the old live tip.
"""

from __future__ import annotations

import datetime
import hashlib
import importlib.util
import os
import pathlib
import re
import signal
import subprocess
import sys
import threading

import pytest
from rediacc_ci.core import allowlist

from rediacc_hooks.guards import _backup_push

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
HOOKS = REPO_ROOT / ".claude" / "rediacc_hooks" / "git"
ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
    "PATH": "/usr/bin:/bin:/usr/local/bin",
    "HOME": "/nonexistent",
}
ZERO = "0" * 40
LIVE = "refs/backup/1104-1/live"
# Assembled, never literal: this file is itself pushed through the scans it tests.
SECRET = "gh" + "p_" + "Q7" * 18
SESSION_LINE = "Claude" + "-Session: fixture"


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None, path
    assert spec.loader is not None, path
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GH = _load("githooks_backup_ref_under_test", HOOKS / "githooks.py")
# The mirror host is read from the hook layer, not spelled again here.
CONSOLE_URL = "https://%s/rediacc-org/github/console.git" % GH.MIRROR_HOST
RENET_URL = "https://%s/rediacc-org/github/renet.git" % GH.MIRROR_HOST
ORIGIN_URL = _backup_push.OTHER_ORIGIN
SETUP = _load(
    "setup_githooks_backup_ref", REPO_ROOT / ".ci" / "rediacc_ci" / "setup" / "githooks.py"
)


def _git(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True, env=ENV
    ).stdout.strip()


class World:
    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        root.mkdir(parents=True)
        _git(root, "init", "-q", "-b", "main")
        # The console is the repository that lists the pinned submodules (`backup_repo_key`).
        (root / ".gitmodules").write_text("", encoding="utf-8")
        self.seed = self.commit("seed", "README.md", "seed\n")
        _git(root, "update-ref", "refs/remotes/origin/main", self.seed)
        _git(root, "checkout", "-q", "-b", "1104-1")

    def commit(self, msg: str, rel: str = "notes.txt", text: str | None = None) -> str:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text if text is not None else msg + "\n", encoding="utf-8")
        _git(self.root, "add", "-A")
        _git(self.root, "commit", "-q", "-m", msg)
        return _git(self.root, "rev-parse", "HEAD")


def _push(
    monkeypatch,
    capsys,
    cwd: pathlib.Path,
    lines: list[tuple[str, str, str]],
    url=CONSOLE_URL,
    remote="gitlab",
):
    """`lines` are `(new, remote_ref, old)`; the local ref is the commit itself, as `git push gitlab <sha>:<ref>` sends it."""
    monkeypatch.chdir(cwd)
    monkeypatch.delenv("COMMIT_POLICY_OK", raising=False)
    stdin = "".join(
        "%s %s %s %s\n" % (new if new != ZERO else "(delete)", new, ref, old)
        for new, ref, old in lines
    )
    rc = GH.pre_push([remote, url], stdin)
    return rc, capsys.readouterr().err


def _two(tmp_path) -> tuple[World, str, str]:
    w = World(tmp_path / "c")
    return w, w.commit("one"), w.commit("two")


# ------------------------------------------------------------------ live


def test_live_create_and_fast_forward_are_admitted(tmp_path, monkeypatch, capsys):
    w, one, two = _two(tmp_path)
    assert _push(monkeypatch, capsys, w.root, [(one, LIVE, ZERO)])[0] == 0
    rc, err = _push(monkeypatch, capsys, w.root, [(two, LIVE, one)])
    assert rc == 0, err


def test_live_non_fast_forward_is_refused(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    _git(w.root, "reset", "-q", "--hard", w.seed)
    other = w.commit("beside")
    rc, err = _push(monkeypatch, capsys, w.root, [(other, LIVE, one)])
    assert rc == 1
    assert "no fast-forward" in err


def test_pre_rewrite_pair_is_admitted(tmp_path, monkeypatch, capsys):
    w, _, two = _two(tmp_path)
    pre = "refs/backup/1104-1/pre-rewrite-20261111T1200Z"
    rc, err = _push(monkeypatch, capsys, w.root, [(two, pre, ZERO), (ZERO, LIVE, two)])
    assert rc == 0, err


def test_live_delete_without_pre_rewrite_at_the_old_tip_is_refused(tmp_path, monkeypatch, capsys):
    w, one, two = _two(tmp_path)
    rc, err = _push(monkeypatch, capsys, w.root, [(ZERO, LIVE, two)])
    assert rc == 1
    assert "pre-rewrite" in err
    # A pre-rewrite at ANOTHER oid does not license the delete.
    pre = "refs/backup/1104-1/pre-rewrite-20261111T1200Z"
    rc, err = _push(monkeypatch, capsys, w.root, [(one, pre, ZERO), (ZERO, LIVE, two)])
    assert rc == 1


# ------------------------------------------------------------------ snapshots


def test_daily_create_is_admitted_and_a_move_refused(tmp_path, monkeypatch, capsys):
    w, one, two = _two(tmp_path)
    daily = "refs/backup/1104-1/daily-2026-11-11"
    assert _push(monkeypatch, capsys, w.root, [(one, daily, ZERO)])[0] == 0
    rc, err = _push(monkeypatch, capsys, w.root, [(two, daily, one)])
    assert rc == 1
    assert "never moved" in err


def test_snapshot_stamp_reads_the_stamp_and_a_name_without_one_is_a_value_error():
    """Review d226ddbf.2: `_snapshot_stamp` raises ValueError, not AttributeError, for a name with no stamp. Its one caller takes names `gitlab_branch_name` admitted, and that admits a snapshot only with a stamp, so the raise is unreachable from a push."""
    name = GH.GITLAB_SNAPSHOT + "20261216T1200Z"
    assert GH._snapshot_stamp(name) == datetime.datetime(2026, 12, 16, 12, 0, tzinfo=datetime.UTC)
    assert GH.gitlab_branch_name(GH.GITLAB_BRANCH_SPACE + GH.GITLAB_SNAPSHOT + "no-stamp") == ""
    with pytest.raises(ValueError, match="no snapshot stamp"):
        GH._snapshot_stamp(GH.GITLAB_SNAPSHOT + "no-stamp")


def test_snapshot_delete_follows_retention(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    now = datetime.datetime(2026, 11, 11, 12, 0, tzinfo=datetime.UTC)
    monkeypatch.setattr(GH, "_utcnow", lambda: now)

    def day(n: int) -> str:
        return "refs/backup/1104-1/daily-%s" % (now - datetime.timedelta(days=n)).strftime(
            "%Y-%m-%d"
        )

    def pre(n: int) -> str:
        return "refs/backup/1104-1/pre-rewrite-%s" % (now - datetime.timedelta(days=n)).strftime(
            "%Y%m%dT%H%MZ"
        )

    rc, err = _push(monkeypatch, capsys, w.root, [(ZERO, day(89), one)])
    assert rc == 1
    assert "retention" in err
    assert _push(monkeypatch, capsys, w.root, [(ZERO, day(91), one)])[0] == 0
    assert _push(monkeypatch, capsys, w.root, [(ZERO, pre(29), one)])[0] == 1
    assert _push(monkeypatch, capsys, w.root, [(ZERO, pre(31), one)])[0] == 0


def test_unknown_leaf_is_refused(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    assert _push(monkeypatch, capsys, w.root, [(one, "refs/backup/1104-1/other", ZERO)])[0] == 1
    assert _push(monkeypatch, capsys, w.root, [(one, "refs/backup/x", ZERO)])[0] == 1


# ------------------------------------------------------------------ where and with what


def test_backup_ref_to_origin_is_refused(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    rc, err = _push(
        monkeypatch, capsys, w.root, [(one, "refs/backup/x", ZERO)], url=ORIGIN_URL, remote="origin"
    )
    assert rc == 1
    assert "pinned backup project" in err


def test_control_todays_hook_admits_a_backup_ref_to_origin(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    monkeypatch.setattr(GH, "is_backup_push", lambda _lines: False)
    rc, _err = _push(
        monkeypatch, capsys, w.root, [(one, "refs/backup/x", ZERO)], url=ORIGIN_URL, remote="origin"
    )
    assert rc == 0


def test_a_mixed_push_is_refused(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    rc, err = _push(monkeypatch, capsys, w.root, [(one, LIVE, ZERO), (one, "refs/heads/x", ZERO)])
    assert rc == 1
    assert "carries no other ref" in err
    assert "refs/heads/x" in err


def test_a_lookalike_url_is_refused(tmp_path, monkeypatch, capsys):
    w, one, _ = _two(tmp_path)
    rc, _err = _push(monkeypatch, capsys, w.root, [(one, LIVE, ZERO)], url=RENET_URL)
    assert rc == 1
    rc, _err = _push(
        monkeypatch, capsys, w.root, [(one, LIVE, ZERO)], url=str(tmp_path / "bare.git")
    )
    assert rc == 1


# Written out, not read from `BACKUP_PATHS`: a wrong pin there is what this test has to catch.
GROUP_URL = "https://gitlab.rediacc.io/rediacc-org/github/%s.git"
PINNED = ("renet", "account", "elite", "ai-lab")


@pytest.mark.parametrize("name", PINNED)
def test_a_submodule_pushes_only_to_its_own_pin(tmp_path, monkeypatch, capsys, name):
    w = World(tmp_path / "c")
    sub = w.root / "private" / name
    sub.mkdir(parents=True)
    _git(sub, "init", "-q", "-b", "main")
    (sub / "f").write_text("x\n", encoding="utf-8")
    _git(sub, "add", "-A")
    _git(sub, "commit", "-q", "-m", "seed")
    head = _git(sub, "rev-parse", "HEAD")
    _git(w.root, "update-index", "--add", "--cacheinfo", "160000,%s,private/%s" % (head, name))
    _git(w.root, "commit", "-q", "-m", "pin")
    assert GH.backup_repo_key(str(sub)) == "private/" + name
    rc, err = _push(monkeypatch, capsys, sub, [(head, LIVE, ZERO)], url=GROUP_URL % name)
    assert rc == 0, err
    for other in ("console", *PINNED):
        if other != name:
            url = GROUP_URL % other
            assert _push(monkeypatch, capsys, sub, [(head, LIVE, ZERO)], url=url)[0] == 1, other


def test_every_pin_of_the_hook_is_tested():
    assert {rel for rel in GH.BACKUP_PATHS if rel} == {"private/" + name for name in PINNED}


# ------------------------------------------------------------------ the scans


def test_session_link_in_the_new_range_is_refused(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    tip = w.commit("work\n\n" + SESSION_LINE)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "session link" in err


def test_secret_shape_in_the_new_range_is_refused_by_shape_not_value(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    tip = w.commit("add config", "cfg.txt", "token=%s\n" % SECRET)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err
    assert tip[:12] in err
    assert SECRET not in err


def test_a_removed_secret_line_is_not_an_added_one(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    leaked = w.commit("add", "cfg.txt", "token=%s\n" % SECRET)
    _git(w.root, "update-ref", "refs/remotes/origin/main", leaked)
    tip = w.commit("drop", "cfg.txt", "token=\n")
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err


# A KNOWN SYNTHETIC FIXTURE IS NOT A KEY (PR-TASK 29d3123a, measured 2026-12-05): `73a2b777b5` and `93a6433f23` added the boot-matrix SES fixture, an AWS-key-id-shaped literal no AWS account issued, and every backup sync of 1121-1 was refused on it for three days. `BACKUP_SECRET_FIXTURES` admits that one literal (by its sha256) in those two paths only; the controls keep every other AWS-shaped value and every other path refused.
SES_FIXTURE = "AKIA" + "BOOTMATRIX000000"
SES_OTHER = "AKIA" + "BOOTMATRIX000001"
BOOT_MATRIX = "workers/account/src/__tests__/boot-matrix.test.ts"
BOOT_MATRIX_ENTERPRISE = "workers/account/src/__tests__/boot-matrix-enterprise.test.ts"


def _ses_line(value: str) -> str:
    return "const ENV = {\n  AWS_SES_ACCESS_KEY_ID: '%s',\n};\n" % value


def test_the_synthetic_ses_fixture_in_both_boot_matrix_paths_is_admitted_and_named(
    tmp_path, monkeypatch, capsys
):
    w = World(tmp_path / "c")
    one = w.commit("boot matrix", BOOT_MATRIX, _ses_line(SES_FIXTURE))
    tip = w.commit("enterprise boot matrix", BOOT_MATRIX_ENTERPRISE, _ses_line(SES_FIXTURE))
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err
    # Admitted, never silently: each admitted hit is printed with its commit and path, and the value is not.
    assert "synthetic fixture" in err, err
    assert "%s %s" % (one[:12], BOOT_MATRIX) in err, err
    assert "%s %s" % (tip[:12], BOOT_MATRIX_ENTERPRISE) in err, err
    assert SES_FIXTURE not in err


def test_control_another_aws_shaped_value_in_the_fixture_path_is_refused(
    tmp_path, monkeypatch, capsys
):
    w = World(tmp_path / "c")
    tip = w.commit("boot matrix", BOOT_MATRIX, _ses_line(SES_OTHER))
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1, err
    assert "secret shape" in err
    assert SES_OTHER not in err


def test_control_the_fixture_literal_in_another_path_is_refused(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    tip = w.commit("ses config", "workers/account/src/ses.ts", _ses_line(SES_FIXTURE))
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1, err
    assert "secret shape" in err


def test_control_a_real_shape_beside_the_fixture_on_one_line_is_refused(
    tmp_path, monkeypatch, capsys
):
    w = World(tmp_path / "c")
    line = "  KEYS: ['%s', '%s'],\n" % (SES_FIXTURE, SES_OTHER)
    tip = w.commit("boot matrix", BOOT_MATRIX, line)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1, err


def test_control_a_path_prefix_config_does_not_move_the_fixture_out_of_its_path(
    tmp_path, monkeypatch, capsys
):
    """`diff.noprefix` in the user's git config would turn `+++ b/<path>` into `+++ <path>`; the scan pins its own prefixes, so the path it reads is the same either way."""
    w = World(tmp_path / "c")
    _git(w.root, "config", "diff.noprefix", "true")
    tip = w.commit("boot matrix", BOOT_MATRIX, _ses_line(SES_FIXTURE))
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err


def test_each_fixture_entry_is_a_valid_exception():
    """Every entry names exact paths (no glob), a 64-hex sha256, and a `BLOCKER:` reason the shared validator accepts; the SES entry hashes to the boot-matrix literal and nothing else."""
    assert GH.BACKUP_SECRET_FIXTURES, "the fixture allowlist is empty"
    for entry in GH.BACKUP_SECRET_FIXTURES:
        assert re.fullmatch(r"[0-9a-f]{64}", entry["sha256"]), entry
        for path in entry["paths"]:
            assert not any(ch in path for ch in "*?["), path
        reason = entry["reason"]
        assert reason.startswith("BLOCKER: "), reason
        rejection = allowlist.validate_reason(
            entry["sha256"], reason[len("BLOCKER: ") :], "githooks.py"
        )
        assert rejection is None, rejection
    digest = hashlib.sha256(SES_FIXTURE.encode()).hexdigest()
    ses = [e for e in GH.BACKUP_SECRET_FIXTURES if e["sha256"] == digest]
    assert len(ses) == 1
    assert set(ses[0]["paths"]) == {BOOT_MATRIX, BOOT_MATRIX_ENTERPRISE}


def test_a_kept_record_without_an_operator_answer_is_refused():
    """Control: an entry marked kept_in_tree whose reason carries no ASKED: minute fails the gone-from-tree rule's exemption."""
    entry = {"kept_in_tree": "x", "reason": "BLOCKER: no answer named here"}
    assert not re.search(r"ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z", entry["reason"])


def test_the_admitted_fixture_is_gone_from_the_tree():
    """The entry only covers history: the fixture files at HEAD carry a value off the AWS key shape, so nothing new can lean on the exception."""
    for entry in GH.BACKUP_SECRET_FIXTURES:
        if entry.get("kept_in_tree"):
            # A record that stays at HEAD by design (a key ledger), never a fixture: admitted only on an operator answer.
            assert re.search(r"ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z", entry["reason"]), entry[
                "reason"
            ]
            continue
        for path in entry["paths"]:
            text = (REPO_ROOT / entry.get("repo", ".") / path).read_text(encoding="utf-8")
            for shape in GH._secret_scanner()(text):
                for m in re.finditer(shape, text):
                    assert hashlib.sha256(m.group(0).encode()).hexdigest() != entry["sha256"], (
                        "%s still carries an admitted fixture literal; change it to a value off the key shape"
                        % path
                    )


# A PEM HEADER IS NOT A KEY (PR-TASK 79b7e92e, measured 2026-11-19): `0bfa82fdf4dc` added a scrubber test fixture whose PEM block carries the six-character body `MIIabc`, and every backup sync of 1104-1 was refused on it while the Stop hook kept telling agents to run the sync. The shape now counts only with a key body of `PEM_MIN_BODY`+ base64 characters, the smallest real private key (PKCS#8 Ed25519); the controls below keep every key-sized body refused.
PEM_HEAD = "-----BEGIN " + "PRIVATE KEY-----"
PEM_TAIL = "-----END " + "PRIVATE KEY-----"
KEY_LINE = "MIIE" + "vQ7k" * 16


def test_a_placeholder_pem_fixture_on_one_line_is_admitted(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    fixture = "    ['pem', '%s\\nMIIabc\\n%s', 'MIIabc'],\n" % (PEM_HEAD, PEM_TAIL)
    tip = w.commit("add scrub fixtures", "src/__tests__/scrub.test.ts", fixture)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err


def test_a_placeholder_pem_fixture_over_lines_is_admitted(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    fixture = "const KEY = `%s\nABC\n%s`;\nexpect(KEY).toBeTruthy();\n" % (PEM_HEAD, PEM_TAIL)
    tip = w.commit("add key fixture", "src/__tests__/key.test.ts", fixture)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err


def test_control_a_key_sized_pem_body_over_lines_is_refused(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    text = "%s\n%s\n%s\n%s\n" % (PEM_HEAD, KEY_LINE, KEY_LINE, PEM_TAIL)
    tip = w.commit("add key", "id.pem", text)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err
    assert KEY_LINE not in err


def test_a_key_body_added_under_an_earlier_commits_header_is_refused(tmp_path, monkeypatch, capsys):
    """Review ff1355d4.1: the header arrives in one commit and the key body in the next, where the header is only a context line."""
    w = World(tmp_path / "c")
    w.commit("add key header", "id.pem", "%s\n" % PEM_HEAD)
    tip = w.commit(
        "add key body", "id.pem", "%s\n%s\n%s\n%s\n" % (PEM_HEAD, KEY_LINE, KEY_LINE, PEM_TAIL)
    )
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err
    assert tip[:12] in err
    assert KEY_LINE not in err


def test_a_prose_line_added_under_a_context_header_that_already_holds_a_key_body_is_admitted(
    tmp_path, monkeypatch, capsys
):
    """Review 1d21636f.1: the context line holds a header and a key-sized body on one line, an earlier commit's. A prose line this commit adds under it closes the count and is not more body, so the earlier commit's key is not charged to this one. CONTROL: a key-sized body line added under a bare header is still refused (the test above)."""
    w = World(tmp_path / "c")
    first = w.commit("old key line", "id.pem", "%s %s\n" % (PEM_HEAD, KEY_LINE))
    tip = w.commit("add a note", "id.pem", "%s %s\n# a note, not a key.\n" % (PEM_HEAD, KEY_LINE))
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, first)])
    assert rc == 0, err


def test_control_a_placeholder_body_added_under_an_earlier_header_is_admitted(
    tmp_path, monkeypatch, capsys
):
    w = World(tmp_path / "c")
    w.commit("add key header", "src/__tests__/key.test.ts", "const KEY = `%s\n" % PEM_HEAD)
    tip = w.commit(
        "add placeholder body",
        "src/__tests__/key.test.ts",
        "const KEY = `%s\nABC\n%s`;\n" % (PEM_HEAD, PEM_TAIL),
    )
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 0, err


def test_control_a_key_sized_pem_body_on_one_escaped_line_is_refused(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    text = '{"key": "%s\\n%s\\n%s"}\n' % (PEM_HEAD, KEY_LINE, PEM_TAIL)
    tip = w.commit("add key", "cfg.json", text)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err


def test_control_an_armored_key_with_headers_and_a_blank_line_is_refused(
    tmp_path, monkeypatch, capsys
):
    w = World(tmp_path / "c")
    head = "-----BEGIN PGP " + "PRIVATE KEY BLOCK-----"
    text = "%s\nVersion: GnuPG v2\n\n%s\n%s\n" % (head, KEY_LINE, KEY_LINE)
    tip = w.commit("add armor", "key.asc", text)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err


def test_control_the_fixture_does_not_open_any_other_push(tmp_path, monkeypatch, capsys):
    """With the placeholder fixture in the range, every push outside the backup shape is refused as before: `main`, a second branch, a tag beside the backup ref, a tag-like leaf in the backup space, and a forced (non-fast-forward) move of live."""
    w = World(tmp_path / "c")
    fixture = "['pem', '%s\\nMIIabc\\n%s'],\n" % (PEM_HEAD, PEM_TAIL)
    one = w.commit("fixture", "src/__tests__/scrub.test.ts", fixture)
    origin = {"url": ORIGIN_URL, "remote": "origin"}
    rc, err = _push(monkeypatch, capsys, w.root, [(one, "refs/heads/main", w.seed)], **origin)
    assert rc == 1, err
    assert "pushes to `main`" in err, err
    rc, err = _push(monkeypatch, capsys, w.root, [(one, "refs/heads/9999-9", ZERO)], **origin)
    assert rc == 1, err
    assert "creates the remote branch" in err, err
    tag_beside = [(one, LIVE, ZERO), (one, "refs/tags/v9.9.9", ZERO)]
    rc, err = _push(monkeypatch, capsys, w.root, tag_beside)
    assert rc == 1, err
    assert "carries no other ref" in err, err
    rc, err = _push(monkeypatch, capsys, w.root, [(one, "refs/backup/1104-1/v9.9.9", ZERO)])
    assert rc == 1, err
    assert "is not `live`" in err, err
    _git(w.root, "reset", "-q", "--hard", w.seed)
    beside = w.commit("beside")
    rc, err = _push(monkeypatch, capsys, w.root, [(beside, LIVE, one)])
    assert rc == 1, err
    assert "no fast-forward" in err, err
    # And the admitted shape itself goes through.
    rc, err = _push(monkeypatch, capsys, w.root, [(one, LIVE, ZERO)])
    assert rc == 0, err


def test_a_second_sync_scans_only_commits_after_the_remote_old_tip(tmp_path, monkeypatch, capsys):
    w = World(tmp_path / "c")
    leaky = w.commit("work\n\n" + SESSION_LINE, "cfg.txt", "token=%s\n" % SECRET)
    tip = w.commit("clean")
    # Control: from a zero old oid the range holds the leaky commit and is refused.
    assert _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])[0] == 1
    # From the old live tip the leaky commit is history the remote already holds.
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, leaky)])
    assert rc == 0, err


def test_the_scan_excludes_each_old_tip_and_never_a_remote_tracking_backup_ref(tmp_path):
    w, one, two = _two(tmp_path)
    assert GH.backup_exclusions(str(w.root), [[two, two, LIVE, one], ["x", ZERO, LIVE, ZERO]]) == [
        one
    ]
    assert GH.backup_exclusions(str(w.root), [[two, two, LIVE, "f" * 40]]) == []


def test_the_branch_rules_still_judge_a_heads_push(tmp_path, monkeypatch, capsys):
    """A plain branch push to origin never enters the backup path: creating a non-current remote branch is still refused."""
    w, one, _ = _two(tmp_path)
    rc, err = _push(
        monkeypatch,
        capsys,
        w.root,
        [(one, "refs/heads/9999-9", ZERO)],
        url=ORIGIN_URL,
        remote="origin",
    )
    assert rc == 1
    assert "creates the remote branch" in err


# ------------------------------------------------------------------ the trigger (box G3)


class _Recorder:
    """Stands in for `subprocess.Popen` and records each call's argv and keywords; `real=True` also starts the process, so a timing case can kill it afterwards."""

    def __init__(self, real: bool = False) -> None:
        self.calls: list[tuple[list[str], dict]] = []
        self.procs: list[subprocess.Popen] = []
        self.real = real

    def __call__(self, argv, **kwargs):
        self.calls.append((list(argv), kwargs))
        if self.real:
            proc = subprocess.Popen(argv, **kwargs)
            self.procs.append(proc)
            return proc
        return None


def _pinned(tmp_path) -> World:
    w = World(tmp_path / "c")
    _git(w.root, "remote", "add", "gitlab", CONSOLE_URL)
    return w


def _hook(monkeypatch, cwd: pathlib.Path, name: str = "post-commit", argv=None) -> int:
    monkeypatch.chdir(cwd)
    return GH.main(name, argv or [])


def test_post_commit_starts_the_worker_detached(tmp_path, monkeypatch):
    w = _pinned(tmp_path)
    rec = _Recorder()
    monkeypatch.setattr(GH, "_detach", rec)
    assert _hook(monkeypatch, w.root) == 0
    assert len(rec.calls) == 1
    argv, kwargs = rec.calls[0]
    assert argv == [sys.executable, *GH.BACKUP_WORKER]
    assert kwargs["start_new_session"] is True
    assert kwargs["stdin"] is subprocess.DEVNULL
    assert kwargs["cwd"] == str(w.root)
    assert ".ci" in kwargs["env"]["PYTHONPATH"]
    assert not set(kwargs["env"]) & set(GH.cp.REPO_ENV)


def test_post_rewrite_and_post_merge_start_it_too(tmp_path, monkeypatch):
    w = _pinned(tmp_path)
    rec = _Recorder()
    monkeypatch.setattr(GH, "_detach", rec)
    assert _hook(monkeypatch, w.root, "post-rewrite", ["amend"]) == 0
    assert _hook(monkeypatch, w.root, "post-merge", ["0"]) == 0
    assert len(rec.calls) == 2


def test_the_hook_returns_before_a_slow_worker_finishes(tmp_path, monkeypatch):
    w = _pinned(tmp_path)
    rec = _Recorder(real=True)
    monkeypatch.setattr(GH, "_detach", rec)
    monkeypatch.setattr(GH, "BACKUP_WORKER", ("-c", "import time; time.sleep(30)"))
    try:
        # No wall-clock bound (7cb1253a.2): the hook returning while a 30 s worker still runs is the proof, and it holds on a loaded runner.
        assert _hook(monkeypatch, w.root) == 0
        assert len(rec.procs) == 1
        assert rec.procs[0].poll() is None, "the worker should still be sleeping"
    finally:
        for proc in rec.procs:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()


def test_no_pinned_remote_main_or_detached_head_starts_nothing(tmp_path, monkeypatch):
    w = World(tmp_path / "c")
    rec = _Recorder()
    monkeypatch.setattr(GH, "_detach", rec)
    assert _hook(monkeypatch, w.root) == 0  # no gitlab remote at all
    _git(w.root, "remote", "add", "gitlab", ORIGIN_URL)
    assert _hook(monkeypatch, w.root) == 0  # a gitlab remote that is not the pin
    _git(w.root, "remote", "set-url", "gitlab", CONSOLE_URL)
    _git(w.root, "checkout", "-q", "main")
    assert _hook(monkeypatch, w.root) == 0
    _git(w.root, "checkout", "-q", "--detach")
    assert _hook(monkeypatch, w.root) == 0
    assert rec.calls == []
    # Control: the same repository on its branch does start it.
    _git(w.root, "checkout", "-q", "1104-1")
    assert _hook(monkeypatch, w.root) == 0
    assert len(rec.calls) == 1


def test_a_lease_tree_spawns_nothing_and_still_moves_its_pin(tmp_path, monkeypatch):
    w = _pinned(tmp_path)
    rec = _Recorder()
    ran: list[list[str]] = []
    monkeypatch.setattr(GH, "_detach", rec)
    monkeypatch.setattr(GH.cp, "lease_root", lambda _d: str(w.root))

    def fake_run(args, *_rest, **_kw):
        ran.append(list(args))
        return subprocess.CompletedProcess(args, 0, "", "")

    monkeypatch.setattr(GH, "_run", fake_run)
    assert _hook(monkeypatch, w.root) == 0
    assert _hook(monkeypatch, w.root, "post-rewrite", ["amend"]) == 0
    assert _hook(monkeypatch, w.root, "post-merge", ["0"]) == 0
    assert rec.calls == []
    assert ran == [[sys.executable, "-m", "rediacc_ci.dev.worktree_lease", "pin"]]


def test_setup_installs_the_new_hooks_and_they_are_executable():
    assert {"post-commit", "post-rewrite", "post-merge"} <= set(SETUP.HOOK_NAMES)
    assert SETUP.missing_hooks(REPO_ROOT) == []
    for name in ("post-rewrite", "post-merge"):
        assert (HOOKS / name).read_bytes() == (HOOKS / "post-commit").read_bytes()
    for name in ("post-commit", "post-rewrite", "post-merge"):
        assert os.access(HOOKS / name, os.X_OK), name


# ------------------------------------------------------------------ review findings of the landing


def test_an_added_line_starting_with_plus_plus_space_is_still_scanned(
    tmp_path, monkeypatch, capsys
):
    """Its patch line reads `+++ ...`, which looks like a file header; only a line outside a hunk is one (8c0d488b.1)."""
    w = World(tmp_path / "c")
    tip = w.commit("add", "cfg.txt", "++ token=%s\n" % SECRET)
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err


def test_a_secret_added_by_a_merge_resolution_is_scanned(tmp_path, monkeypatch, capsys):
    """`git log -p` prints no patch for a merge; `--cc` shows what no parent had (8c0d488b.2)."""
    w = World(tmp_path / "c")
    base = w.commit("base", "f.txt", "base\n")
    _git(w.root, "checkout", "-q", "-b", "side")
    w.commit("side", "f.txt", "side\n")
    _git(w.root, "checkout", "-q", "1104-1")
    w.commit("main line", "f.txt", "line\n")
    merged = subprocess.run(
        ["git", "-C", str(w.root), "merge", "--no-commit", "side"],
        capture_output=True,
        text=True,
        check=False,
        env=ENV,
    )
    assert merged.returncode == 1, merged.stdout  # the conflict this case needs
    (w.root / "f.txt").write_text("token=%s\n" % SECRET, encoding="utf-8")
    _git(w.root, "add", "-A")
    _git(w.root, "commit", "-q", "-m", "merge")
    tip = _git(w.root, "rev-parse", "HEAD")
    assert base != tip
    rc, err = _push(monkeypatch, capsys, w.root, [(tip, LIVE, ZERO)])
    assert rc == 1
    assert "secret shape" in err


def test_a_git_log_that_stalls_without_output_trips_the_scan_timeout(tmp_path, monkeypatch):
    """The limit is a watchdog on the process, not a check between lines (8c0d488b.4)."""
    w = World(tmp_path / "c")
    tip = w.commit("work")
    fake = tmp_path / "bin"
    fake.mkdir()
    (fake / "git").write_text("#!/bin/sh\nexec sleep 20\n", encoding="utf-8")
    (fake / "git").chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (fake, os.environ.get("PATH", "")))
    monkeypatch.setattr(GH, "BACKUP_SCAN_TIMEOUT", 1)
    offenders, unchecked = GH.outgoing_secret_shapes(str(w.root), [[tip, tip, LIVE, ZERO]], [])
    assert offenders == []
    assert "ran past 1s" in unchecked


def test_the_stall_verdict_does_not_wait_for_the_timer_thread_to_exit(tmp_path, monkeypatch):
    """The kill is read as the watchdog's own, whether or not its Timer thread has finished by then (18716f60.1)."""

    class Lingering(threading.Timer):
        def is_alive(self):
            return True

    w = World(tmp_path / "c")
    tip = w.commit("work")
    fake = tmp_path / "bin"
    fake.mkdir()
    (fake / "git").write_text("#!/bin/sh\nexec sleep 20\n", encoding="utf-8")
    (fake / "git").chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (fake, os.environ.get("PATH", "")))
    monkeypatch.setattr(GH, "BACKUP_SCAN_TIMEOUT", 1)
    monkeypatch.setattr(GH.threading, "Timer", Lingering)
    _, unchecked = GH.outgoing_secret_shapes(str(w.root), [[tip, tip, LIVE, ZERO]], [])
    assert "ran past 1s" in unchecked


def test_a_scan_that_finishes_in_time_reports_no_stall(tmp_path):
    """Control: a real range scan inside the limit names no timeout and reads clean (18716f60.1)."""
    w = World(tmp_path / "c")
    tip = w.commit("work")
    offenders, unchecked = GH.outgoing_secret_shapes(str(w.root), [[tip, tip, LIVE, ZERO]], [])
    assert (offenders, unchecked) == ([], "")


def test_the_mirror_host_is_the_pinned_literal():
    """The tests build their URLs from MIRROR_HOST, so the host is pinned here as a literal the constant cannot move with (7298ce2b.1)."""
    assert GH.MIRROR_HOST == "gitlab.rediacc.io"
    assert CONSOLE_URL == "https://%s/rediacc-org/github/console.git" % GH.MIRROR_HOST


def test_a_standalone_repository_is_not_the_console(tmp_path):
    """The mirror URL pins the console only; a repository with no superproject and no `.gitmodules` is no console (8c0d488b.5)."""
    lone = tmp_path / "lone"
    lone.mkdir()
    _git(lone, "init", "-q", "-b", "main")
    assert GH.backup_repo_key(str(lone)) is None
    assert GH.backup_url_refusal(str(lone), CONSOLE_URL)
    w = World(tmp_path / "c")
    assert GH.backup_repo_key(str(w.root)) == ""
    assert GH.backup_url_refusal(str(w.root), CONSOLE_URL) == ""


def test_a_state_directory_that_cannot_be_made_warns_and_starts_nothing(
    tmp_path, monkeypatch, capsys
):
    w = _pinned(tmp_path)
    rec = _Recorder()
    monkeypatch.setattr(GH, "_detach", rec)
    git_dir = pathlib.Path(_git(w.root, "rev-parse", "--absolute-git-dir"))
    (git_dir / "rediacc-backup").write_text("in the way\n", encoding="utf-8")
    assert GH.spawn_backup(str(w.root)) is False
    assert "backup sync not started" in capsys.readouterr().err
    assert rec.calls == []
