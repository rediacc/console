"""A redirect onto a word the walk cannot expand may open any file (#a43284ad).

`echo x > $F; bash ./run.sh` was admitted by block_worktree_add's rewrite reading: the redirect target stayed the literal text `$F`, a path no script has, while `tee $F` and `sed -i "$F"` were already "unknown" records matching every path. Each case below names the record `write_records` must now list and the path `may_open` must accept, with controls that keep a known target known and the literal pieces of a partly known one binding.
"""

import re

import pytest

from rediacc_hooks import shellscan

U = shellscan._UNRESOLVED


def _unknown(cmd, cwd):
    return [
        (w.word, w.word_index, w.append)
        for w in shellscan.write_records(cmd, str(cwd))
        if w.how == "unknown"
    ]


UNKNOWN = [
    ("a bare variable", "echo x > $F", (U, None, False)),
    ("a quoted variable appended", 'printf y >> "$OUT"', (U, None, True)),
    ("a clobber", "echo x >| $F", (U, None, False)),
    ("both streams", "echo x &> $F", (U, None, False)),
    ("a heredoc into a variable", "cat > $F <<EOF\nx\nEOF", (U, None, False)),
    ("a group's redirect", "{ echo x; } > $F", (U, None, False)),
    ("a loop's redirect", "for i in 1; do echo; done > $F", (U, None, False)),
    (
        "a known directory, an unknown name",
        "echo x > $D/other.txt",
        (U + "/other.txt", None, False),
    ),
    ("a substitution", "echo x > $(mktemp)", (U, None, False)),
]


@pytest.mark.parametrize(("label", "cmd", "want"), UNKNOWN, ids=[c[0] for c in UNKNOWN])
def test_an_unexpanded_redirect_target_is_an_unknown_record(tmp_path, label, cmd, want):
    assert want in _unknown(cmd, tmp_path), (label, _unknown(cmd, tmp_path))


CONTROLS = [
    ("a literal target", "echo x > /tmp/log.txt"),
    ("an assigned target", "F=y.md; echo x > $F"),
    ("a descriptor duplication", "echo x 2>&1"),
    ("an input redirect", "cat < $F"),
]


@pytest.mark.parametrize(("label", "cmd"), CONTROLS, ids=[c[0] for c in CONTROLS])
def test_control_a_known_target_adds_no_unknown_record(tmp_path, label, cmd):
    assert _unknown(cmd, tmp_path) == [], label


def test_the_typed_redirect_record_stays_beside_the_unknown_one(tmp_path):
    """Readers comparing targets as text keep the typed `$F` record they always read."""
    hows = [(w.word, w.how) for w in shellscan.write_records("echo x > $F", str(tmp_path))]
    assert ("$F", "redirect") in hows, hows


def _first_run(cmd):
    return next(iter(shellscan.every_run(cmd)))


def test_redirect_targets_keep_the_marked_form():
    (target,) = shellscan.redirect_targets(_first_run("echo x > $F"))
    assert target == "$F"
    assert shellscan.may_open(target, "/repo/msg")


@pytest.mark.parametrize(
    ("cmd", "path", "want"),
    [
        ("echo x > $F", "/repo/run.sh", True),
        ("echo x > $D/run.sh", "/repo/run.sh", True),
        ("echo x > $D/other.txt", "/repo/run.sh", False),
        ("echo x > sub/$F", "/repo/sub/x.sh", True),
        ("echo x > sub/$F", "/repo/elsewhere/x.sh", False),
        ("echo x > /tmp/log.txt", "/tmp/log.txt", False),
        ("F=y.md; echo x > $F", "/repo/y.md", False),
    ],
)
def test_may_open_reads_only_an_unknown_target(cmd, path, want):
    """A known target is the caller's text comparison, never `may_open`'s; an unknown one matches by its literal pieces."""
    targets = shellscan.redirect_targets(list(shellscan.every_run(cmd))[-1])
    assert any(shellscan.may_open(t, path) for t in targets) is want, (cmd, path, targets)


def test_unknown_pattern_keeps_the_literal_pieces_between_markers():
    """The old reading took every second piece as a marker, so `<U>/other.txt` became `.*` and `a<U>b` lost its `b`."""
    assert re.fullmatch(shellscan.unknown_pattern("a" + U + "b"), "axxb")
    assert not re.fullmatch(shellscan.unknown_pattern("a" + U + "b"), "axx")
    assert not re.fullmatch(shellscan.unknown_pattern(U + "/other.txt"), "/r/run.sh")
    assert re.fullmatch(shellscan.unknown_pattern(U), "/anything/at/all")
