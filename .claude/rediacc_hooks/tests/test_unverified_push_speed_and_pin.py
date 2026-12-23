"""`block_unverified_push` on a large tree and after a pinned run (2026-12-23).

Two faults met at one push. The guard tried every glob of every carried gate on every tracked path, 45 s for 358 gates and about 16,000 paths, and was cut off at its 20 s budget. And a pinned run (`ci:quick --commit`) files its whole receipt in the per-tree archive alone, so the push was judged on an EARLIER run at the very same tree. The guard's own suite, guards/test-block_unverified_push.py, pins everything else about both readers, the refusal of a latest file for ANOTHER tree above all.
"""

from __future__ import annotations

import json
import pathlib

import pytest

from rediacc_hooks import commit_policy, hookio
from rediacc_hooks.guards import block_unverified_push as guard

ROOT = pathlib.Path(__file__).resolve().parents[3]
PUSH = "git push origin main"
EARLY, LATE = "2026-12-23T18:32:27.382Z", "2026-12-23T21:07:49.366Z"

NAMES = [
    "a.b",
    "a/b",
    "a-b/c",
    "a/b.ts",
    "a/b/c.ts",
    "ab",
    "é/x",
    "\U0001f600/y",
    "\udcff/z",
    "a(b).ts",
    "z*",
    "p/q",
]
ODD = [("100644", "blob", "%040x" % n, name) for n, name in enumerate(NAMES)] + [
    ("160000", "commit", "f" * 40, "private/x"),
    ("160000", "commit", "e" * 40, "private/xy"),
]
GLOBS = [
    "**",
    "*",
    "a",
    "a/b",
    "a/*",
    "a/**",
    "a*",
    "**/*.ts",
    "**.ts",
    "a(b).ts",
    "private/x",
    "private/x/**",
    "private/*",
    "é/**",
    "",
    "z*",
    "p/q",
]


def walked(entries, globs, files):
    """The input lines as the contract states them, entry by entry: the oracle of the indexed form."""
    named = set(files)
    picked = [e for e in entries if e[3] in named or guard._entry_matches(globs, e)]
    picked.sort(key=lambda e: e[3].encode("utf-8", "surrogateescape"))
    return ["%s %s\t%s" % (e[0], e[2], e[3]) for e in picked]


@pytest.mark.parametrize("glob", GLOBS)
def test_every_glob_form_picks_what_the_walk_picks(glob):
    assert guard.v2_input_lines(ODD, [glob], []) == walked(ODD, [glob], [])


def test_globs_and_named_files_together():
    args = (["a/*", "**.ts", "private/x"], ["p/q", "ab", "nowhere"])
    assert guard.v2_input_lines(ODD, *args) == walked(ODD, *args)
    assert len(walked(ODD, *args)) == 7


def test_another_list_of_the_same_length_gets_its_own_answer():
    guard.v2_input_lines(ODD, ["a*"], [])
    other = [(e[0], e[1], e[2], "q/" + e[3]) for e in ODD]
    assert guard.v2_input_lines(other, ["q/a*"], []) == walked(other, ["q/a*"], [])


def test_list_and_name_lines_keep_their_order():
    assert guard.v2_list_lines(ODD, ["a", ""])[:3] == [
        "list\ta\tb\t100644",
        "list\ta\tb.ts\t100644",
        "list\t\ta.b\t100644",
    ]
    assert guard.v2_name_lines(ODD, ["a/*", "ab"]) == [
        "name\t100644\ta/b",
        "name\t100644\ta/b.ts",
        "name\t100644\tab",
    ]


def test_the_gates_of_this_repository_pick_the_same_files():
    tree = guard.v2_ls_tree(str(ROOT), "HEAD")
    lock = json.loads((ROOT / "scripts/ci-runner/gates.lock.json").read_text(encoding="utf-8"))
    rows = [x for x in (lock if isinstance(lock, list) else lock["gates"]) if x.get("paths")][::40]
    sample = tree[::7] + [e for e in tree if e[0] == "160000"]
    assert len(rows) > 5
    assert len(sample) > 1000
    off = [
        x["id"]
        for x in rows
        if guard.v2_input_lines(sample, x["paths"], []) != walked(sample, x["paths"], [])
    ]
    assert off == []


def test_a_glob_is_tried_only_below_its_literal_head(monkeypatch):
    tree = guard.v2_ls_tree(str(ROOT), "HEAD")
    tried = []
    real = guard.v2_match_glob

    def counting(glob, path):
        tried.append(path)
        return real(glob, path)

    monkeypatch.setattr(guard, "v2_match_glob", counting)
    guard.v2_input_lines(tree, ["scripts/ci-runner/*.ts", "package.json", "docs/**"], [])
    assert 0 < len(tried) < len(tree) // 10


def verdict(tmp_path, latest, copy, **copy_over):
    """The guard's answer to a push whose latest file and archive copy are each (red, finishedAt) at the pushed tree."""
    root = tmp_path / "repo"
    guard.FIXTURES["push-green"](root)
    guard.FIXTURES["push-red-unnamed"](tmp_path / "red")
    good = json.loads((root / guard.RECEIPT_REL).read_text(encoding="utf-8"))
    red = json.loads((tmp_path / "red" / guard.RECEIPT_REL).read_text(encoding="utf-8"))
    tree = hookio.git_out(["rev-parse", "HEAD^{tree}"], cwd=str(root))

    def receipt(run):
        return dict(red if run[0] else good, headTree=tree, finishedAt=run[1])

    (root / guard.RECEIPT_REL).write_text(json.dumps(receipt(latest)), encoding="utf-8")
    filed = root / guard.RECEIPT_ARCHIVE_REL / ("%s.json" % tree)
    filed.parent.mkdir(parents=True, exist_ok=True)
    filed.write_text(json.dumps(dict(receipt(copy), **copy_over)), encoding="utf-8")
    payload = json.dumps({"tool_input": {"command": PUSH}, "cwd": str(root)})
    return guard.run(hookio.Event(payload, cwd=str(root), env={"CLAUDE_PROJECT_DIR": str(root)}))


GREEN, RED = False, True


@pytest.mark.parametrize(
    ("want", "latest", "copy", "over"),
    [
        pytest.param(hookio.ALLOW, (RED, EARLY), (GREEN, LATE), {}, id="later-green-speaks"),
        pytest.param(hookio.DENY, (GREEN, EARLY), (RED, LATE), {}, id="later-red-speaks-too"),
        pytest.param(hookio.DENY, (RED, LATE), (GREEN, EARLY), {}, id="earlier-green-never-clears"),
        pytest.param(hookio.DENY, (RED, EARLY), (GREEN, EARLY), {}, id="same-instant"),
        pytest.param(hookio.DENY, (RED, EARLY), (GREEN, LATE), {"whole": False}, id="not-whole"),
        pytest.param(
            hookio.DENY, (RED, EARLY), (GREEN, LATE), {"headTree": "0" * 40}, id="another-tree"
        ),
        pytest.param(hookio.DENY, (RED, EARLY), (GREEN, "now"), {}, id="copy-without-a-time"),
        pytest.param(hookio.DENY, (RED, ""), (GREEN, LATE), {}, id="latest-without-a-time"),
        pytest.param(hookio.ALLOW, (GREEN, LATE), (GREEN, EARLY), {}, id="control-green"),
    ],
)
def test_the_later_run_at_one_tree_speaks_for_it(tmp_path, want, latest, copy, over):
    assert verdict(tmp_path, latest, copy, **over) == want


def test_a_recorded_head_is_the_commit_that_is_pushed(tmp_path):
    """A gate that records the ref HEAD was judged at the pinned commit; the checkout has moved on by the time of the push."""
    root = tmp_path / "repo"
    guard.FIXTURES["push-green"](root)

    def at(ref):
        return hookio.git_out(["rev-parse", ref], cwd=str(root))

    pinned = at("HEAD")
    hookio.git_out(
        [
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            "later",
        ],
        cwd=str(root),
    )
    assert at("HEAD") != pinned
    tree = at("%s^{tree}" % pinned)
    entries = guard.v2_ls_tree(str(root), tree)
    extras, _ = guard.v2_extra_lines(entries, refs=["HEAD"], resolve=lambda _ref: pinned)
    entry = {
        "inputs": {"globs": ["**"], "files": [], "scripts": [], "refs": ["HEAD"]},
        "defHash": guard.v2_def_hash({"id": "g"}, {}),
        "filesHash": guard.v2_files_hash(guard.v2_input_lines(entries, ["**"], []), extras),
        "carriedFrom": {"headTree": tree},
    }

    def why(commit):
        return guard._carried_refusal(
            str(root), tree, "g", entry, {"id": "g"}, entries, set(), None, commit
        )

    assert "filesHash differs" not in why(pinned)
    assert "filesHash differs" in why(at("HEAD"))
    assert "filesHash differs" in why(None)

    def pushed(cmd):
        return guard.pushed_commit(str(root), commit_policy.push_texts(cmd).split("\n"))

    assert pushed("git push origin %s:main" % pinned) == pinned
    assert pushed("git push origin main") == at("HEAD")
