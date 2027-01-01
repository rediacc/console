"""`worklist.py --add <me> --id-only <text>` prints the bare id (agent/plans/PLAN-landing-all.md D6, box WL1).

The similar-item warning names the match without a `#`, so a caller that captures stderr beside the id never reads the match as a second id. Plain `--add` keeps its line.
"""

from __future__ import annotations

import re

from rediacc_hooks.tests import wlfix


def test_id_only_prints_the_bare_id_and_nothing_else(wl):
    got = wl.cli("--add", wlfix.ME, "--id-only", "track the first thing")
    assert got.rc == 0, got.err[:300]
    assert re.fullmatch(r"[0-9a-f]+\n", got.out), repr(got.out)
    listed = wl.cli("--list").out
    assert "track the first thing" in listed
    assert "[#%s " % got.out.strip() in listed


def test_plain_add_is_unchanged(wl):
    got = wl.cli("--add", wlfix.ME, "track the plain thing")
    assert got.rc == 0, got.err[:300]
    assert re.search(r"^added #[0-9a-f]+: track the plain thing$", got.out, re.MULTILINE), got.out


def test_similar_item_warning_carries_no_hash(wl):
    text = "wire the retry budget into the babysit loop for the landing tree"
    first = wl.cli("--add", wlfix.ME, text)
    assert first.rc == 0, first.err[:300]
    first_found = re.search(r"added #([0-9a-f]+)", first.out)
    assert first_found is not None
    first_id = first_found.group(1)
    for argv in (
        ("--add", wlfix.ME, "--id-only", text + " now"),
        ("--add", wlfix.ME, text + " too"),
    ):
        got = wl.cli(*argv)
        assert got.rc == 0, got.err[:300]
        warn = [ln for ln in got.err.splitlines() if "similar open item" in ln]
        assert warn, "no similar-item warning for %r: %s" % (argv, got.err[:300])
        assert "#" not in warn[0], warn[0]
        assert first_id in warn[0], warn[0]


def test_id_only_without_text_is_refused(wl):
    got = wl.cli("--add", wlfix.ME, "--id-only")
    assert got.rc != 0
    assert got.out.strip() == ""
