"""rediacc_ci.review.successor: which commits `git patch-id` is run over when a rewritten sha is mapped, and the one-process ledger walk beside it."""

import subprocess

import pytest
import wl_planrec
import wl_review

from rediacc_ci.review import successor


def _git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _commit(root, rel, text, message):
    target = root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    _git(root, "add", "--", rel)
    _git(root, "commit", "-q", "-m", message)
    return _git(root, "rev-parse", "HEAD")


@pytest.fixture
def rebased(tmp_path, monkeypatch):
    """A branch of three commits, `code`, `more` and one that touches only agent/reviews/, rewritten once: `old` holds the shas before the rewrite, `new` the ones on the branch."""
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    _git(tmp_path, "init", "-q", "-b", "main")
    base = _commit(tmp_path, "base.txt", "base\n", "base")
    old = [
        _commit(tmp_path, "code.txt", "one\n", "code"),
        _commit(tmp_path, "more.txt", "two\n", "more"),
    ]
    patches = [wl_review.patch_id(str(tmp_path), sha) for sha in old]
    _git(tmp_path, "reset", "-q", "--hard", base)
    base = _commit(tmp_path, "moved.txt", "main moved\n", "main moved")
    for sha in old:
        _git(tmp_path, "cherry-pick", sha)
    new = _git(tmp_path, "rev-list", "--reverse", "%s..HEAD" % base).split()
    _commit(tmp_path, "agent/reviews/b/x.md", "r\n", "chore(reviews): record")
    return {"root": str(tmp_path), "base": base, "old": old, "new": new, "patches": patches}


def _drive(rebased, monkeypatch, records):
    """(successor_of, hashed): `hashed` collects every commit handed to `git patch-id`."""
    hashed: list[str] = []
    real = wl_review.patch_ids

    def counted(repo, rev_range, only=None):
        hashed.extend(only if only is not None else ["<the whole range>"])
        return real(repo, rev_range, only=only)

    monkeypatch.setattr(wl_review, "patch_ids", counted)
    monkeypatch.setattr(successor, "review_records", lambda _root: records)
    return successor.lazy_successor_of(rebased["root"], rebased["base"], wl_planrec), hashed


def _record(sha, patch):
    return {"commit": sha, "parent": "", "patch": patch}


def test_a_rewritten_sha_maps_through_the_records_alone(rebased, monkeypatch):
    records = [
        _record(rebased["old"][0], rebased["patches"][0]),
        _record(rebased["new"][0], rebased["patches"][0]),
    ]
    successor_of, hashed = _drive(rebased, monkeypatch, records)
    assert successor_of(rebased["old"][0]) == rebased["new"][0]
    assert hashed == []


def test_a_successor_without_a_record_is_found_by_hashing_only_the_unrecorded(rebased, monkeypatch):
    records = [
        _record(rebased["old"][1], rebased["patches"][1]),
        _record(rebased["new"][0], rebased["patches"][0]),
    ]
    successor_of, hashed = _drive(rebased, monkeypatch, records)
    assert successor_of(rebased["old"][1]) == rebased["new"][1]
    assert hashed == [rebased["new"][1]], "a recorded or a review-only commit was hashed"


def test_a_reachable_sha_is_its_own_answer_and_hashes_nothing(rebased, monkeypatch):
    successor_of, hashed = _drive(rebased, monkeypatch, [])
    assert successor_of(rebased["new"][1][:9]) == rebased["new"][1]
    assert hashed == []


def test_a_rewritten_sha_nothing_maps_stays_unmapped(rebased, monkeypatch):
    records = [_record(rebased["old"][0], "f" * 40)]
    successor_of, _hashed = _drive(rebased, monkeypatch, records)
    assert successor_of(rebased["old"][0]) is None
    assert successor_of(rebased["old"][1]) is None


def test_the_ledger_walk_reads_every_version_with_one_process(tmp_path, monkeypatch):
    """`ledger_history` returns each parsing version oldest first, skips the one that does not parse and the commit that deleted the file, and starts no `git show`."""
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    _git(tmp_path, "init", "-q", "-b", "main")
    first = _commit(tmp_path, "led.json", '{"plans": {"a": 1}}\n', "one")
    _commit(tmp_path, "led.json", "not json\n", "two")
    _git(tmp_path, "rm", "-q", "led.json")
    _git(tmp_path, "commit", "-q", "-m", "three")
    last = _commit(tmp_path, "led.json", '{"plans": {"b": "\u00e9"}}', "four")
    asked = []
    real = wl_planrec._git_out

    def watched(root, *args):
        asked.append(args[0])
        return real(root, *args)

    monkeypatch.setattr(wl_planrec, "_git_out", watched)
    got = wl_planrec.ledger_history(str(tmp_path), "led.json")
    assert got == [(first, {"plans": {"a": 1}}), (last, {"plans": {"b": "\u00e9"}})]
    assert "show" not in asked
