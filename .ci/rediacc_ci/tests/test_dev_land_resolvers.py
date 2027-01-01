"""`land_resolvers.py` (PLAN-landing-all RS1): each resolver with a positive control and a must-stop control, the table load and `check`, and the merge driver on real cherry-picks in throwaway repositories."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from typing import cast

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import land_resolvers as lr

ROOT = paths.CI_DIR.parent
ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": os.devnull,
    "GIT_CONFIG_NOSYSTEM": "1",
}
LEDGER = "agent/ledgers/effort-outcomes.jsonl"
HASHES = "packages/www/src/i18n/translations/.naturalized-hashes.json"
JOURNAL = "drizzle/meta/_journal.json"


def b(value):
    return json.dumps(value, indent=2).encode() + b"\n"


def git(repo, *args):
    return subprocess.run(
        ["git", *args],
        cwd=repo,
        env={**os.environ, **ENV},
        capture_output=True,
        text=True,
        check=False,
    )


def write(repo, rel, data):
    target = repo / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data if isinstance(data, bytes) else data.encode())


def commit(repo, message):
    assert git(repo, "add", "-A").returncode == 0
    assert git(repo, "commit", "-q", "-m", message).returncode == 0
    return git(repo, "rev-parse", "HEAD").stdout.strip()


# ---------------------------------------------------------------- identical


def test_identical_takes_one_copy_of_equal_sides():
    assert lr.identical(b"a\n", b"same\n", b"same\n", "x.ts") == lr.Resolved(b"same\n")
    table = lr.Table([])
    assert lr.resolve(table, ".", "src/x.ts", b"a\n", b"same\n", b"same\n") == lr.Resolved(
        b"same\n"
    )


def test_identical_unequal_ts_stops():
    assert isinstance(lr.identical(b"a\n", b"b\n", b"c\n", "src/x.ts"), lr.Stop)
    result = lr.resolve(lr.load_table(ROOT), ".", "src/x.ts", b"a\n", b"b\n", b"c\n")
    assert isinstance(result, lr.Stop)
    assert "no resolver rule matches" in result.reason


# ---------------------------------------------------------------- union


def test_union_keeps_both_appended_lines():
    base = b'{"n":1}\n'
    result = lr.union(base, base + b'{"n":2}\n', base + b'{"n":3}\n', LEDGER)
    assert result == lr.Resolved(b'{"n":1}\n{"n":2}\n{"n":3}\n')


def test_union_refuses_code_even_when_called_directly():
    result = lr.union(b"a\n", b"a\nb\n", b"a\nc\n", "src/x.ts")
    assert isinstance(result, lr.Stop)
    assert "append-only ledgers" in result.reason
    # a .jsonl outside the declared ledgers is refused too
    assert isinstance(lr.union(b"a\n", b"a\nb\n", b"a\nc\n", "src/data.jsonl"), lr.Stop)


def test_union_refuses_a_rewritten_line():
    result = lr.union(b"a\n", b"A\nb\n", b"a\nc\n", LEDGER)
    assert isinstance(result, lr.Stop)
    assert "not append-only" in result.reason


def test_code_conflict_never_unions_through_the_table():
    table = lr.Table([lr.Rule(".", ("**",), "union", "a mis-declared catch-all")])
    result = lr.resolve(table, ".", "src/x.ts", b"a\n", b"a\nb\n", b"a\nc\n")
    assert isinstance(result, lr.Stop)


# ---------------------------------------------------------------- json-3way


def test_json_3way_merges_disjoint_keys():
    base = {"$meta": {"n": 1}, "languages": {"de": {"a": "1"}, "tr": {"a": "1"}}}
    ours = json.loads(json.dumps(base))
    ours["languages"]["de"]["b"] = "2"
    theirs = json.loads(json.dumps(base))
    theirs["languages"]["tr"]["c"] = "3"
    result = lr.json_3way(b(base), b(ours), b(theirs), HASHES)
    assert isinstance(result, lr.Resolved)
    assert result.content is not None
    merged = json.loads(result.content)
    assert merged["languages"] == {"de": {"a": "1", "b": "2"}, "tr": {"a": "1", "c": "3"}}
    assert result.content.endswith(b"}\n")


@pytest.mark.parametrize(
    ("base", "ours", "theirs", "needle"),
    [
        ({"k": {"x": "1"}}, {"k": {"x": "2"}}, {"k": {"x": "3"}}, "/k/x set two ways"),
        ({"k": {"x": "1"}}, {"k": {}}, {"k": {"x": "3"}}, "/k/x is deleted on one side"),
        ({"l": [1]}, {"l": [1, 2]}, {"l": [1, 3]}, "the list at /l changed on both sides"),
    ],
)
def test_json_3way_stops_naming_the_pointer(base, ours, theirs, needle):
    result = lr.json_3way(b(base), b(ours), b(theirs), HASHES)
    assert isinstance(result, lr.Stop)
    assert needle in result.reason


def test_json_3way_stops_on_unparsable_input():
    result = lr.json_3way(b({"a": 1}), b"{not json", b({"a": 2}), HASHES)
    assert isinstance(result, lr.Stop)
    assert "not JSON" in result.reason


def test_json_3way_keeps_sorted_layout():
    base = {"a": 1, "c": 1}
    ours_b = json.dumps({"a": 1, "b": 2, "c": 1}, indent=2, sort_keys=True).encode() + b"\n"
    result = lr.json_3way(b(base), ours_b, b({"a": 1, "c": 1, "aa": 5}), HASHES)
    assert list(json.loads(result.content)) == ["a", "aa", "b", "c"]


# ---------------------------------------------------------------- generated


def test_generated_takes_ours_and_names_the_artifact():
    table = lr.load_table(ROOT)
    out = "packages/shared/src/cli-contract/data/x.json"
    result = lr.resolve(table, ".", out, b"base", b"ours", b"theirs")
    assert result == lr.Resolved(b"ours", "cli-contract")
    assert lr.generated(None, b"ours", b"theirs", out) == lr.Resolved(b"ours")


def test_generated_hand_edit_generator_is_refused_at_load():
    registry = json.loads((ROOT / lr.REGISTRY_REL).read_text())
    hand = next(a["id"] for a in registry["artifacts"] if a["generator"].startswith("hand-edited"))
    config = {
        "schema": 1,
        "rules": [{"repo": ".", "from": hand, "resolver": "generated", "why": "control"}],
    }
    with pytest.raises(lr.TableError, match="hand-edited generator"):
        lr.load_table(ROOT, config=config, registry=registry)


def test_unknown_registry_id_is_refused_at_load():
    config = {
        "schema": 1,
        "rules": [{"repo": ".", "from": "no-such-id", "resolver": "generated", "why": "x"}],
    }
    with pytest.raises(lr.TableError, match="unknown registry id"):
        lr.load_table(ROOT, config=config)


# ---------------------------------------------------------------- gen-docs-region


def _region(body):
    return "head\n<!-- >>> gen-docs x -->\n%s\n<!-- <<< gen-docs x -->\ntail\n" % body


def test_gen_docs_region_keeps_head_inside_regions():
    result = lr.gen_docs_region(
        _region("old").encode(), _region("ours").encode(), _region("pick").encode(), "CLAUDE.md"
    )
    assert result == lr.Resolved(_region("ours").encode())


def test_gen_docs_region_stops_outside_regions():
    base, ours, theirs = (s.encode() for s in ("a\nb\n", "a\nB1\n", "a\nB2\n"))
    result = lr.gen_docs_region(base, ours, theirs, "CLAUDE.md")
    assert isinstance(result, lr.Stop)
    assert "outside the gen-docs regions" in result.reason


# ---------------------------------------------------------------- drizzle-journal


def _journal(*tags, start=1000):
    return {
        "version": "7",
        "dialect": "sqlite",
        "entries": [
            {"idx": i, "version": "6", "when": start + i, "tag": t, "breakpoints": True}
            for i, t in enumerate(tags)
        ],
    }


def test_drizzle_journal_appends_and_renumbers():
    base = _journal("0000_a", "0001_b")
    ours = _journal("0000_a", "0001_b", "0002_c", start=1000)
    ours["entries"][2]["when"] = 5000
    theirs = _journal("0000_a", "0001_b", "0003_d")
    result = lr.drizzle_journal(b(base), b(ours), b(theirs), JOURNAL)
    assert isinstance(result, lr.Resolved)
    assert result.content is not None
    entries = json.loads(result.content)["entries"]
    assert [e["tag"] for e in entries] == ["0000_a", "0001_b", "0002_c", "0003_d"]
    assert [e["idx"] for e in entries] == [0, 1, 2, 3]
    whens = [e["when"] for e in entries]
    assert whens == sorted(set(whens))
    assert entries[3]["when"] == 5001


def test_drizzle_journal_same_number_prefix_stops():
    base = _journal("0000_a")
    ours = _journal("0000_a", "0001_mine")
    theirs = _journal("0000_a", "0001_theirs")
    result = lr.drizzle_journal(b(base), b(ours), b(theirs), JOURNAL)
    assert isinstance(result, lr.Stop)
    assert "migration number 0001 is taken" in result.reason


def test_unmatched_path_stops():
    table = lr.load_table(ROOT)
    result = lr.resolve(table, "private/account", "src/x.ts", b"a", b"b", b"c")
    assert isinstance(result, lr.Stop)
    # the journal row belongs to private/account only
    result = lr.resolve(
        table, ".", JOURNAL, b(_journal()), b(_journal("0000_a")), b(_journal("0000_b"))
    )
    assert isinstance(result, lr.Stop)


# ---------------------------------------------------------------- the driver on real picks


def _pick_repo(tmp_path, with_driver):
    repo = tmp_path / "repo"
    repo.mkdir()
    assert git(repo, "init", "-q", "-b", "main").returncode == 0
    write(repo, ".gitattributes", "/conf.json merge=rediacc-json-3way\n")
    write(repo, "conf.json", b({"a": "1", "b": "1"}))
    commit(repo, "base")
    if with_driver:
        cmd = lr.driver_command(ROOT, "json-3way")
        assert git(repo, "config", "merge.rediacc-json-3way.driver", cmd).returncode == 0
    return repo


def _branch_edit(repo, value_a, value_b):
    git(repo, "switch", "-q", "-c", "lease")
    write(repo, "conf.json", b({"a": value_a, "b": "1"}))
    pick = commit(repo, "lease")
    git(repo, "switch", "-q", "main")
    write(repo, "conf.json", b({"a": "1", "b": value_b}))
    commit(repo, "main")
    return pick


def test_driver_resolves_disjoint_keys_on_a_real_pick(tmp_path):
    repo = _pick_repo(tmp_path, with_driver=True)
    # adjacent lines: plain text merge conflicts here, the driver must not
    pick = _branch_edit(repo, "2", "2")
    done = git(repo, "cherry-pick", "-x", pick)
    assert done.returncode == 0, done.stderr
    assert json.loads((repo / "conf.json").read_text()) == {"a": "2", "b": "2"}


def test_the_driver_runs_for_whoever_merges_without_a_python_path(tmp_path, monkeypatch):
    monkeypatch.delenv("PYTHONPATH", raising=False)
    repo = _pick_repo(tmp_path, with_driver=True)
    p = git(repo, "cherry-pick", _branch_edit(repo, "2", "2"))
    assert p.returncode == 0, p.stderr
    assert "ModuleNotFoundError" not in p.stderr


def test_without_the_driver_config_it_merges_as_plain_text(tmp_path):
    repo = _pick_repo(tmp_path, with_driver=False)
    pick = _branch_edit(repo, "2", "2")
    done = git(repo, "cherry-pick", "-x", pick)
    assert done.returncode != 0
    assert "<<<<<<<" in (repo / "conf.json").read_text()


def test_a_failed_driver_leaves_a_plain_marked_conflict(tmp_path):
    repo = _pick_repo(tmp_path, with_driver=True)
    git(repo, "switch", "-q", "-c", "lease")
    write(repo, "conf.json", b({"a": "pick", "b": "1"}))
    pick = commit(repo, "lease")
    git(repo, "switch", "-q", "main")
    write(repo, "conf.json", b({"a": "head", "b": "1"}))
    commit(repo, "main")
    done = git(repo, "cherry-pick", "-x", pick)
    assert done.returncode != 0
    text = (repo / "conf.json").read_text()
    assert "<<<<<<< HEAD" in text
    assert ">>>>>>> pick" in text
    assert "/a set two ways" in done.stderr + done.stdout
    assert "conf.json" in git(repo, "diff", "--name-only", "--diff-filter=U").stdout


def test_a_regenerating_driver_stops_the_pick_instead_of_keeping_stale_bytes(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    assert git(repo, "init", "-q", "-b", "main").returncode == 0
    write(repo, ".gitattributes", "/out.txt merge=rediacc-generated\n")
    write(repo, "out.txt", "base\n")
    commit(repo, "base")
    cmd = lr.driver_command(ROOT, "generated")
    assert git(repo, "config", "merge.rediacc-generated.driver", cmd).returncode == 0
    git(repo, "switch", "-q", "-c", "lease")
    write(repo, "out.txt", "pick\n")
    pick = commit(repo, "lease")
    git(repo, "switch", "-q", "main")
    write(repo, "out.txt", "head\n")
    commit(repo, "main")
    done = git(repo, "cherry-pick", "-x", pick)
    assert done.returncode != 0
    assert "regenerated" in done.stderr + done.stdout
    assert "out.txt" in git(repo, "diff", "--name-only", "--diff-filter=U").stdout


def test_a_non_regenerating_driver_still_resolves_clean_control():
    # the json-3way pick above exits 0; the regenerate stop is limited to REGENERATES names
    assert "json-3way" not in lr.REGENERATES
    assert {"generated", "gen-docs-region"} <= lr.REGENERATES


# ---------------------------------------------------------------- check


def _check_tree(tmp_path, rules, attributes=None):
    root = tmp_path / "tree"
    (root / ".ci/config").mkdir(parents=True)
    shutil.copy(ROOT / lr.REGISTRY_REL, root / lr.REGISTRY_REL)
    (root / lr.CONFIG_REL).write_text(json.dumps({"schema": 1, "rules": rules}))
    assert git(root, "init", "-q").returncode == 0
    write(root, "agent/ledgers/x.jsonl", "{}\n")
    write(root, "src/a.ts", "x\n")
    write(root, "packages/shared/src/cli-contract/data/c.json", "{}\n")
    table = lr.load_table(root)
    write(root, ".gitattributes", attributes if attributes is not None else lr.render_block(table))
    commit(root, "tree")
    return root


LEDGER_RULE = {"repo": ".", "glob": "agent/ledgers/*.jsonl", "resolver": "union", "why": "w"}
CONTRACT_RULE = {"repo": ".", "from": "cli-contract", "resolver": "generated", "why": "w"}


def test_check_passes_a_sound_fixture(tmp_path):
    root = _check_tree(tmp_path, [CONTRACT_RULE, LEDGER_RULE])
    assert lr.check(root) == []


def test_check_refuses_an_unmatched_glob(tmp_path):
    rule = {"repo": ".", "glob": "nowhere/*.json", "resolver": "json-3way", "why": "w"}
    root = _check_tree(tmp_path, [LEDGER_RULE, rule])
    assert any("matches no tracked file" in f for f in lr.check(root))


def test_check_reads_a_console_glob_naming_a_submodule_file_through_that_submodules_index(tmp_path):
    """A registry output such as `private/account/web/...` is tracked in the submodule, and the console index holds only the gitlink; the table check lists the submodule's files too."""
    root = _check_tree(tmp_path, [LEDGER_RULE])
    sub = root / "private/sub"
    sub.mkdir(parents=True)
    assert git(sub, "init", "-q").returncode == 0
    write(sub, "web/h.json", "{}\n")
    commit(sub, "sub")
    assert git(root, "add", "private/sub").returncode == 0
    commit(root, "gitlink")
    hit = {"repo": ".", "glob": "private/sub/web/h.json", "resolver": "json-3way", "why": "w"}
    miss = {
        "repo": ".",
        "glob": "private/sub/web/nowhere.json",
        "resolver": "json-3way",
        "why": "w",
    }
    assert lr.check(_rewrite_rules(root, [LEDGER_RULE, hit])) == []
    findings = lr.check(_rewrite_rules(root, [LEDGER_RULE, miss]))
    assert any(
        "private/sub/web/nowhere.json" in f and "matches no tracked file" in f for f in findings
    )


def test_check_names_the_submodule_whose_file_listing_fails(tmp_path):
    """A submodule git cannot list (a `.git` file pointing at a missing gitdir) must become a finding that names it, never a silent skip of its files."""
    root = _check_tree(tmp_path, [LEDGER_RULE])
    sub = root / "private/sub"
    sub.mkdir(parents=True)
    assert git(sub, "init", "-q").returncode == 0
    write(sub, "web/h.json", "{}\n")
    commit(sub, "sub")
    assert git(root, "add", "private/sub").returncode == 0
    commit(root, "gitlink")
    shutil.rmtree(sub / ".git")
    (sub / ".git").write_text("gitdir: %s\n" % (tmp_path / "no-such-gitdir"))
    findings = lr.check(root)
    assert any(
        f.startswith("%s: cannot list its tracked files: submodule private/sub: " % lr.CONSOLE)
        for f in findings
    ), findings


def _rewrite_rules(root, rules):
    (root / lr.CONFIG_REL).write_text(json.dumps({"schema": 1, "rules": rules}))
    write(root, ".gitattributes", lr.render_block(lr.load_table(root)))
    return root


def test_check_refuses_an_unknown_registry_id(tmp_path):
    root = _check_tree(tmp_path, [LEDGER_RULE])
    bad = {"schema": 1, "rules": [LEDGER_RULE, {**CONTRACT_RULE, "from": "nope"}]}
    (root / lr.CONFIG_REL).write_text(json.dumps(bad))
    assert any("unknown registry id" in f for f in lr.check(root))


def test_check_refuses_a_drifted_block(tmp_path):
    root = _check_tree(tmp_path, [LEDGER_RULE], attributes="* text=auto\n")
    assert any("drifted" in f for f in lr.check(root))


def test_check_refuses_a_union_glob_matching_code(tmp_path):
    rule = {"repo": ".", "glob": "src/*.ts", "resolver": "union", "why": "w"}
    root = _check_tree(tmp_path, [LEDGER_RULE, rule])
    assert any("a union glob may name only" in f for f in lr.check(root))


def test_attributes_block_is_reverse_table_order_and_idempotent():
    table = lr.Table(
        [
            lr.Rule(".", ("a/*.json",), "json-3way", "first"),
            lr.Rule(".", ("a/**",), "generated", "second", "x"),
        ]
    )
    block = lr.render_block(table)
    lines = block.splitlines()
    assert lines[1] == "/a/** merge=rediacc-generated"
    assert lines[2] == "/a/*.json merge=rediacc-json-3way"
    text = lr.with_block("* text=auto\n", block)
    assert lr.with_block(text, block) == text
    assert lr.current_block(text) == block


def test_the_real_table_check_is_clean():
    assert lr.check(ROOT) == []


def test_driver_command_refuses_a_name_with_shell_text(tmp_path):
    assert "driver union" in lr.driver_command(tmp_path, "union")
    with pytest.raises(ValueError, match="not a lowercase slug"):
        lr.driver_command(tmp_path, "union$(id)")


def test_driver_command_refuses_a_name_with_a_trailing_newline(tmp_path):
    with pytest.raises(ValueError, match="not a lowercase slug"):
        lr.driver_command(tmp_path, "union\n")


def _driver_files(tmp_path):
    paths_ = []
    for name, text in (("base", "a\n"), ("ours", "b\n"), ("theirs", "c\n")):
        target = tmp_path / name
        target.write_text(text)
        paths_.append(str(target))
    return paths_


def test_a_resolver_that_raises_is_a_named_stop_with_conflict_markers(
    tmp_path, monkeypatch, capsys
):
    def boom(_base, _ours, _theirs, _path):
        message = "invalid literal for int()"
        raise ValueError(message)

    monkeypatch.setitem(lr.RESOLVERS, "boom", boom)
    base_p, ours_p, theirs_p = _driver_files(tmp_path)
    assert lr.driver("boom", base_p, ours_p, theirs_p, "drizzle/meta/_journal.json") == 1
    err = capsys.readouterr().err
    assert "resolver boom failed on its input (ValueError: invalid literal for int())" in err
    assert "<<<<<<<" in (tmp_path / "ours").read_text()


def test_control_a_resolver_that_returns_is_written_and_exits_0(tmp_path, monkeypatch, capsys):
    monkeypatch.setitem(lr.RESOLVERS, "fine", lambda _b, _o, _t, _p: lr.Resolved(b"merged\n"))
    base_p, ours_p, theirs_p = _driver_files(tmp_path)
    assert lr.driver("fine", base_p, ours_p, theirs_p, "x") == 0
    assert (tmp_path / "ours").read_text() == "merged\n"
    assert capsys.readouterr().err == ""


# ---------------------------------------------------------------- the locale rows of the real table

CLI_LOCALE = "packages/cli/src/i18n/locales/en/cli.json"
WEB_LOCALE = "web/src/i18n/locales/tr/billing.json"
WEB_HASHES = "web/src/i18n/locales/.translation-hashes.json"
SERVER_LOCALE = "src/i18n/locales/fr/emails.json"
SERVER_HASHES = "src/i18n/locales/.translation-hashes.json"
ACCOUNT = "private/account"


def _both_add(key_ours, key_theirs):
    base = {"vault": {"offline": "alt"}, "session": {"expired": "abgelaufen"}}
    ours = json.loads(json.dumps(base))
    ours["vault"][key_ours] = "HEAD"
    theirs = json.loads(json.dumps(base))
    theirs["session"][key_theirs] = "pick"
    return base, ours, theirs


@pytest.mark.parametrize(
    ("repo", "path"),
    [
        (".", CLI_LOCALE),
        (ACCOUNT, WEB_LOCALE),
        (ACCOUNT, SERVER_LOCALE),
    ],
)
def test_a_locale_key_added_on_both_sides_merges_clean(repo, path):
    base, ours, theirs = _both_add("stale", "revoked")
    result = lr.resolve(lr.load_table(ROOT), repo, path, b(base), b(ours), b(theirs))
    assert isinstance(result, lr.Resolved), result
    assert result.regenerate == ""
    assert json.loads(cast("bytes", result.content)) == {
        "vault": {"offline": "alt", "stale": "HEAD"},
        "session": {"expired": "abgelaufen", "revoked": "pick"},
    }


@pytest.mark.parametrize(("repo", "path"), [(".", CLI_LOCALE), (ACCOUNT, WEB_LOCALE)])
def test_a_locale_key_set_two_ways_still_stops(repo, path):
    base = {"vault": {"offline": "alt"}}
    ours = {"vault": {"offline": "HEAD"}}
    theirs = {"vault": {"offline": "pick"}}
    result = lr.resolve(lr.load_table(ROOT), repo, path, b(base), b(ours), b(theirs))
    assert isinstance(result, lr.Stop)
    assert "/vault/offline set two ways" in result.reason
    # the same new key with two values is the same stop
    added = lr.resolve(lr.load_table(ROOT), repo, path, b({}), b({"k": "HEAD"}), b({"k": "pick"}))
    assert isinstance(added, lr.Stop)
    assert "/k set two ways" in added.reason


def test_a_locale_file_keeps_its_non_ascii_layout():
    base = {"a": "Prüfe {{id}}"}
    ours_b = json.dumps({"a": "Prüfe {{id}}", "b": "größer"}, indent=2, ensure_ascii=False)
    theirs = {"a": "Prüfe {{id}}", "c": "über"}
    result = lr.resolve(
        lr.load_table(ROOT),
        ".",
        CLI_LOCALE,
        json.dumps(base, indent=2, ensure_ascii=False).encode() + b"\n",
        ours_b.encode() + b"\n",
        json.dumps(theirs, indent=2, ensure_ascii=False).encode() + b"\n",
    )
    assert isinstance(result, lr.Resolved)
    assert "größer".encode() in cast("bytes", result.content)
    assert "über".encode() in cast("bytes", result.content)
    assert list(json.loads(cast("bytes", result.content))) == ["a", "b", "c"]


def _manifest(hashes, commit="c0"):
    return b(
        {
            "$meta": {"algorithm": "crc32", "keyCount": len(hashes), "sourceCommit": commit},
            "hashes": hashes,
        }
    )


@pytest.mark.parametrize("path", [WEB_HASHES, SERVER_HASHES])
def test_two_sides_adding_disjoint_hash_keys_merge_with_the_right_key_count(path):
    base = _manifest({"a": "1", "b": "2"})
    ours = _manifest({"a": "1", "b": "2", "c": "3"}, "c1")
    theirs = _manifest({"a": "1", "b": "2", "d": "4", "e": "5"}, "c2")
    result = lr.resolve(lr.load_table(ROOT), ACCOUNT, path, base, ours, theirs)
    assert isinstance(result, lr.Resolved), result
    merged = json.loads(cast("bytes", result.content))
    assert merged["hashes"] == {"a": "1", "b": "2", "c": "3", "d": "4", "e": "5"}
    assert merged["$meta"]["keyCount"] == 5
    # the pick moved the source commit off the base, so it is the newer one
    assert merged["$meta"]["sourceCommit"] == "c2"
    assert merged["$meta"]["algorithm"] == "crc32"


def test_a_hash_manifest_keeps_heads_source_commit_when_the_pick_left_it():
    base = _manifest({"a": "1"}, "c0")
    ours = _manifest({"a": "1", "b": "2"}, "c1")
    theirs = _manifest({"a": "1", "c": "3"}, "c0")
    result = lr.resolve(lr.load_table(ROOT), ACCOUNT, WEB_HASHES, base, ours, theirs)
    merged = json.loads(result.content)
    assert merged["$meta"] == {"algorithm": "crc32", "keyCount": 3, "sourceCommit": "c1"}


def test_one_hash_key_set_two_ways_stops():
    base = _manifest({"a": "1"})
    result = lr.resolve(
        lr.load_table(ROOT), ACCOUNT, WEB_HASHES, base, _manifest({"a": "2"}), _manifest({"a": "3"})
    )
    assert isinstance(result, lr.Stop)
    assert "hashes/a set two ways" in result.reason


def test_a_hash_manifest_without_a_hashes_table_stops():
    result = lr.resolve(lr.load_table(ROOT), ACCOUNT, WEB_HASHES, b({}), b({"x": 1}), b({"y": 1}))
    assert isinstance(result, lr.Stop)
    assert "no `hashes` table" in result.reason


def test_the_www_hash_table_stays_generated():
    # the earlier `i18n-hashes` row wins over any locale glob
    path = "packages/www/src/i18n/translations/.translation-hashes.json"
    result = lr.resolve(lr.load_table(ROOT), ".", path, b"base", b"ours", b"theirs")
    assert result == lr.Resolved(b"ours", "i18n-hashes")


# ---------------------------------------------------------------- docs-proofs

DOC = "packages/www/src/content/docs/en/on-premise.md"
# The three sides of on-premise.md when lease 284's 293a33ff was picked onto bddcf213c7 (2026-12-03), trimmed to the lines that met: both sides added the `proofs:` list and the binding line under one heading, one side quoting its hashes.
DOC_BASE = """---
title: On-Premise Installation
order: 5
language: en
---

# On-Premise Installation

## Remote MCP endpoint

The server also hosts the remote MCP endpoint under `/mcp`.
"""
DOC_OURS = """---
title: On-Premise Installation
order: 5
language: en
proofs:
  - id: onprem-mcp-mount
    ref: private/account/src/routes/on-premise-index.ts#createOnPremiseRoutes
    hash: 53bbe6479d79
  - id: mcp-rate-calls
    ref: packages/shared/src/mcp-host/rate.ts#RATE_CALLS_PER_MINUTE
    hash: e5e6dafa2aa4
  - id: org-executor-resolver
    ref: private/account/src/services/org-executor-resolver.service.ts#OrgExecutorResolver
    hash: da619a02fa35
---

# On-Premise Installation

## Remote MCP endpoint

<!-- proof: onprem-mcp-mount, mcp-rate-calls, org-executor-resolver -->

The server also hosts the remote MCP endpoint under `/mcp`.
"""
DOC_THEIRS = """---
title: On-Premise Installation
order: 5
language: en
proofs:
  - id: org-executor-resolver
    ref: private/account/src/services/org-executor-resolver.service.ts#OrgExecutorResolver
    hash: 'da619a02fa35'
  - id: loopback-host
    ref: private/account/src/services/org-executor-resolver.service.ts#isLoopbackHost
    hash: 'eea4048eed87'
---

# On-Premise Installation

## Remote MCP endpoint

<!-- proof: org-executor-resolver, loopback-host -->

The server also hosts the remote MCP endpoint under `/mcp`.
"""
DOC_MERGED = """---
title: On-Premise Installation
order: 5
language: en
proofs:
  - id: onprem-mcp-mount
    ref: private/account/src/routes/on-premise-index.ts#createOnPremiseRoutes
    hash: 53bbe6479d79
  - id: mcp-rate-calls
    ref: packages/shared/src/mcp-host/rate.ts#RATE_CALLS_PER_MINUTE
    hash: e5e6dafa2aa4
  - id: org-executor-resolver
    ref: private/account/src/services/org-executor-resolver.service.ts#OrgExecutorResolver
    hash: da619a02fa35
  - id: loopback-host
    ref: private/account/src/services/org-executor-resolver.service.ts#isLoopbackHost
    hash: 'eea4048eed87'
---

# On-Premise Installation

## Remote MCP endpoint

<!-- proof: onprem-mcp-mount, mcp-rate-calls, org-executor-resolver, loopback-host -->

The server also hosts the remote MCP endpoint under `/mcp`.
"""


def _doc(base, ours, theirs, path=DOC):
    return lr.resolve(lr.load_table(ROOT), ".", path, base.encode(), ours.encode(), theirs.encode())


def test_docs_proofs_unions_the_lists_both_sides_added():
    result = _doc(DOC_BASE, DOC_OURS, DOC_THEIRS)
    assert isinstance(result, lr.Resolved), result
    assert cast("bytes", result.content).decode() == DOC_MERGED
    assert result.regenerate == ""


def test_docs_proofs_unions_entries_appended_to_one_existing_list():
    ours = DOC_MERGED.replace(
        "---\n\n# On-Premise",
        "  - id: head-only\n    ref: a.ts#head\n    hash: 000000000001\n---\n\n# On-Premise",
    ).replace("loopback-host -->", "loopback-host, head-only -->")
    theirs = DOC_MERGED.replace(
        "---\n\n# On-Premise",
        "  - id: pick-only\n    ref: a.ts#pick\n    hash: 000000000002\n---\n\n# On-Premise",
    ).replace("loopback-host -->", "loopback-host, pick-only -->")
    result = _doc(DOC_MERGED, ours, theirs)
    assert isinstance(result, lr.Resolved), result
    text = cast("bytes", result.content).decode()
    assert text.index("- id: head-only") < text.index("- id: pick-only")
    assert "loopback-host, head-only, pick-only -->" in text
    assert text.count("proofs:") == 1


@pytest.mark.parametrize(
    ("old", "new", "needle"),
    [
        ("hash: 'da619a02fa35'", "hash: 'ffffffffffff'", "org-executor-resolver"),
        (
            "org-executor-resolver.service.ts#OrgExecutorResolver\n    hash: 'da",
            "org-executor-resolver.service.ts#Other\n    hash: 'da",
            "org-executor-resolver",
        ),
    ],
)
def test_docs_proofs_same_id_with_another_ref_or_hash_stops(old, new, needle):
    assert old in DOC_THEIRS
    result = _doc(DOC_BASE, DOC_OURS, DOC_THEIRS.replace(old, new))
    assert isinstance(result, lr.Stop)
    assert "proof id %s is declared two ways" % needle in result.reason


def test_docs_proofs_a_deletion_against_a_change_stops():
    ours = DOC_MERGED.replace(
        "  - id: loopback-host\n    ref: private/account/src/services/org-executor-resolver.service.ts#isLoopbackHost\n    hash: 'eea4048eed87'\n",
        "",
    )
    assert ours != DOC_MERGED
    theirs = DOC_MERGED.replace("'eea4048eed87'", "'aaaaaaaaaaaa'")
    result = _doc(DOC_MERGED, ours, theirs)
    assert isinstance(result, lr.Stop)
    assert "loopback-host" in result.reason


def test_docs_proofs_folds_a_list_with_a_blank_line_between_entries():
    """YAML allows a blank line inside the list; the fold used to stop at it, leaving the later entries as raw front matter beside a second list."""
    gap = "  - id: loopback-host\n"
    assert gap in DOC_THEIRS
    theirs = DOC_THEIRS.replace(gap, "\n" + gap, 1)
    result = _doc(DOC_BASE, DOC_OURS, theirs)
    assert isinstance(result, lr.Resolved), result
    text = cast("bytes", result.content).decode()
    assert text.count("proofs:") == 1, text
    assert text == DOC_MERGED


def test_docs_proofs_a_blank_line_cannot_hide_a_duplicate_id():
    gap = "  - id: org-executor-resolver\n"
    ours = DOC_OURS.replace(gap, "\n" + gap, 1)
    ours = ours.replace(
        "---\n\n# On-Premise",
        "  - id: mcp-rate-calls\n    ref: a.ts#x\n    hash: 1\n---\n\n# On-Premise",
        1,
    )
    result = _doc(DOC_BASE, ours, DOC_THEIRS)
    assert isinstance(result, lr.Stop), result


def test_docs_proofs_a_page_only_the_pick_adds_is_named_as_an_add():
    result = lr.resolve(lr.load_table(ROOT), ".", DOC, None, None, DOC_THEIRS.encode())
    assert isinstance(result, lr.Stop)
    assert "deleted on one side" not in result.reason, result.reason
    assert "added by the pick" in result.reason, result.reason


def test_docs_proofs_honours_a_one_sided_removal():
    ours = DOC_MERGED.replace(
        "  - id: mcp-rate-calls\n    ref: packages/shared/src/mcp-host/rate.ts#RATE_CALLS_PER_MINUTE\n    hash: e5e6dafa2aa4\n",
        "",
    ).replace("onprem-mcp-mount, mcp-rate-calls, ", "onprem-mcp-mount, ")
    theirs = DOC_MERGED.replace(
        "---\n\n# On-Premise",
        "  - id: pick-only\n    ref: a.ts#pick\n    hash: 000000000002\n---\n\n# On-Premise",
    ).replace("loopback-host -->", "loopback-host, pick-only -->")
    result = _doc(DOC_MERGED, ours, theirs)
    assert isinstance(result, lr.Resolved), result
    text = cast("bytes", result.content).decode()
    assert "mcp-rate-calls" not in text
    assert (
        "<!-- proof: onprem-mcp-mount, org-executor-resolver, loopback-host, pick-only -->" in text
    )


def test_docs_proofs_prose_conflict_still_stops():
    ours = DOC_OURS.replace("under `/mcp`.", "under `/mcp`, HEAD wording.")
    theirs = DOC_THEIRS.replace("under `/mcp`.", "under `/mcp`, pick wording.")
    result = _doc(DOC_BASE, ours, theirs)
    assert isinstance(result, lr.Stop)
    assert "outside the proofs list" in result.reason
    # a front-matter key set two ways is prose to this resolver too
    result = _doc(
        DOC_BASE,
        DOC_OURS.replace("order: 5", "order: 6"),
        DOC_THEIRS.replace("order: 5", "order: 7"),
    )
    assert isinstance(result, lr.Stop)


def test_docs_proofs_unreadable_list_stops():
    theirs = DOC_THEIRS.replace("    hash: 'eea4048eed87'\n", "    hash:\n      - nested\n")
    result = _doc(DOC_BASE, DOC_OURS, theirs)
    assert isinstance(result, lr.Stop)
    assert "proofs" in result.reason


def test_docs_proofs_merges_a_page_without_proofs_as_text():
    base = "---\ntitle: T\n---\n\none\n\ntwo\n\nthree\n"
    result = _doc(base, base.replace("one", "ONE"), base.replace("three", "THREE"))
    assert result == lr.Resolved(b"---\ntitle: T\n---\n\nONE\n\ntwo\n\nTHREE\n")


def test_docs_proofs_is_not_reached_outside_the_docs_tree():
    result = _doc(DOC_BASE, DOC_OURS, DOC_THEIRS, path="docs/notes/on-premise.md")
    assert isinstance(result, lr.Stop)
    assert "no resolver rule matches" in result.reason


def test_docs_proofs_driver_lands_the_real_conflict_on_a_pick(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    assert git(repo, "init", "-q", "-b", "main").returncode == 0
    write(repo, ".gitattributes", "/docs/**/*.md merge=rediacc-docs-proofs\n")
    write(repo, "docs/en/on-premise.md", DOC_BASE)
    commit(repo, "base")
    cmd = lr.driver_command(ROOT, "docs-proofs")
    assert git(repo, "config", "merge.rediacc-docs-proofs.driver", cmd).returncode == 0
    git(repo, "switch", "-q", "-c", "lease")
    write(repo, "docs/en/on-premise.md", DOC_THEIRS)
    pick = commit(repo, "lease")
    git(repo, "switch", "-q", "main")
    write(repo, "docs/en/on-premise.md", DOC_OURS)
    commit(repo, "main")
    done = git(repo, "cherry-pick", "-x", pick)
    assert done.returncode == 0, done.stderr
    assert (repo / "docs/en/on-premise.md").read_text() == DOC_MERGED


def test_the_real_conflict_is_a_plain_text_conflict_without_the_driver(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    assert git(repo, "init", "-q", "-b", "main").returncode == 0
    write(repo, "docs/en/on-premise.md", DOC_BASE)
    commit(repo, "base")
    git(repo, "switch", "-q", "-c", "lease")
    write(repo, "docs/en/on-premise.md", DOC_THEIRS)
    pick = commit(repo, "lease")
    git(repo, "switch", "-q", "main")
    write(repo, "docs/en/on-premise.md", DOC_OURS)
    commit(repo, "main")
    assert git(repo, "cherry-pick", "-x", pick).returncode != 0
    assert "<<<<<<<" in (repo / "docs/en/on-premise.md").read_text()


def test_the_translation_hashes_texts_say_only_key_count_is_recomputed() -> None:
    """`translation_hashes` recomputes `keyCount` and keeps HEAD's `sourceCommit` unless the pick moved it off the base; no rule text may say both are recomputed."""
    text = (ROOT / lr.CONFIG_REL).read_text()
    config = json.loads(text)
    whys = [rule["why"] for rule in config["rules"] if rule["resolver"] == "translation-hashes"]
    assert whys
    assert "recomputes `$meta.keyCount` and `sourceCommit`" not in text
    assert len(whys) == 2, whys
    assert (
        "recomputes `$meta.keyCount`, taking the pick's `sourceCommit` only when the pick moved it off the base"
        in text
    )
    for why in whys[:1]:
        assert (
            "`sourceCommit` is the pick's when the pick moved it off the base and HEAD's otherwise"
            in why
        ), why
    for why in whys:
        assert "`$meta.keyCount` recomputed" in why or "`$meta.keyCount` is recomputed" in why, why
        assert "only when it moved" in why or "moved it off the base" in why, why
        assert "`sourceCommit`" in why, why
    for why in whys:
        assert "`sourceCommit` are recomputed" not in why, why
        assert "`$meta` recomputed" not in why, why


def test_a_merged_hash_table_stays_sorted_when_the_picks_key_sorts_first():
    base = _manifest({"a.x": "1", "b.y": "2"})
    ours = _manifest({"a.x": "1", "b.y": "2", "c.z": "3"})
    # The key theirs adds sorts first, so a merge that appends it after ours' keys leaves the table unsorted.
    theirs = _manifest({"a.x": "1", "b.y": "2", "a.w": "4"})
    result = lr.resolve(lr.load_table(ROOT), ACCOUNT, WEB_HASHES, base, ours, theirs)
    assert isinstance(result, lr.Resolved), result
    merged = json.loads(cast("bytes", result.content))
    assert merged["hashes"] == {"a.x": "1", "b.y": "2", "c.z": "3", "a.w": "4"}
    # `==` on dicts ignores key order, and the rule keeps the table sorted (review ff4c42de.1).
    assert list(merged["hashes"]) == ["a.w", "a.x", "b.y", "c.z"], list(merged["hashes"])
    assert merged["$meta"]["keyCount"] == 4


def test_no_rule_claims_a_translation_of_rdc_or_renet():
    """rdc and renet are English only: a pick that still carries one of their translations stops as a plain conflict, and the deletion is kept by hand."""
    table = lr.load_table(ROOT)
    assert table.match("private/renet", "pkg/i18n/locales/hashes.json") is None
    assert table.match(".", "packages/cli/src/i18n/locales/de/cli.json") is None
    assert table.match(".", "packages/cli/src/i18n/locales/.translation-hashes.json") is None
    # Control: the English texts of rdc still merge key by key.
    assert table.match(".", CLI_LOCALE) is not None


# ---------------------------------------------------------------- landing speed: generated and registry files (item #98a26e6f)

MANIFEST = "scripts/ci-runner/manifest.ts"
LEDGER_TS = "scripts/ci-runner/trace-ledger.ts"
HOOK_BASELINE = ".ci/policy/hook-exec-baseline.json"
GATE_COSTS = ".ci/config/gate-costs.json"
SHARDS = ".ci/config/shards/quality-pytest.json"


def _real(path, base, ours, theirs):
    return lr.resolve(lr.load_table(ROOT), ".", path, base, ours, theirs)


def _ts(*rows):
    return (
        "export const GATES = [\n  { id: 'a' },\n" + "".join(rows) + "  { id: 'z' },\n];\n"
    ).encode()


@pytest.mark.parametrize("path", [MANIFEST, LEDGER_TS])
def test_ts_registry_both_sides_inserting_at_one_spot_keep_both_rows(path):
    result = _real(path, _ts(), _ts("  { id: 'b' },\n"), _ts("  { id: 'c' },\n"))
    assert isinstance(result, lr.Resolved)
    assert result.content == _ts("  { id: 'b' },\n", "  { id: 'c' },\n")


def test_ts_registry_the_same_row_added_twice_stops():
    result = _real(MANIFEST, _ts(), _ts("  { id: 'b', x: 1 },\n"), _ts("  { id: 'b', x: 2 },\n"))
    assert isinstance(result, lr.Stop)


def test_ts_registry_an_entry_edited_on_both_sides_stops():
    result = _real(MANIFEST, _ts(), _ts().replace(b"'a'", b"'a1'"), _ts().replace(b"'a'", b"'a2'"))
    assert isinstance(result, lr.Stop)


def _baseline(why, ceiling, measured=2):
    return b(
        {
            "$why": why,
            "budgets": {"guardLines": {"slack": 0.1, "max": {"guard_a": ceiling}}},
            "measured": {"processes": measured},
        }
    )


def test_hook_baseline_keeps_both_reason_lines_and_the_larger_ceiling():
    base = _baseline(["r0"], 10)
    result = _real(HOOK_BASELINE, base, _baseline(["r0", "r1"], 12), _baseline(["r0", "r2"], 15))
    assert isinstance(result, lr.Resolved)
    assert result.content == _baseline(["r0", "r1", "r2"], 15)


def test_hook_baseline_a_measured_count_set_two_ways_stops():
    base = _baseline(["r0"], 10)
    result = _real(
        HOOK_BASELINE, base, _baseline(["r0"], 10, measured=3), _baseline(["r0"], 10, measured=4)
    )
    assert isinstance(result, lr.Stop)
    assert "/measured/processes" in result.reason


def test_hook_baseline_a_reason_rewritten_on_both_sides_stops():
    base = _baseline(["r0"], 10)
    result = _real(HOOK_BASELINE, base, _baseline(["r1"], 10), _baseline(["r2"], 10))
    assert isinstance(result, lr.Stop)


def test_gate_costs_a_figure_both_sides_re_took_keeps_head():
    def costs(a, b_):
        return b({"gates": {"g1": {"cpu_s": a}, "g2": {"cpu_s": b_}}})

    result = _real(GATE_COSTS, costs(1, 1), costs(2, 1), costs(3, 1))
    assert result == lr.Resolved(costs(2, 1))


def test_shard_manifest_keeps_heads_plan_with_both_sides_placements_and_regenerates_nothing():
    ours = b({"lane": "quality-pytest", "legs": [{"index": 1, "ids": ["pytest:a", "pytest:b"]}]})
    theirs = b({"lane": "quality-pytest", "legs": [{"index": 1, "ids": ["pytest:a", "pytest:c"]}]})
    base = b({"lane": "quality-pytest", "legs": [{"index": 1, "ids": ["pytest:a"]}]})
    merged = b(
        {
            "lane": "quality-pytest",
            "legs": [{"index": 1, "ids": ["pytest:a", "pytest:b", "pytest:c"]}],
        }
    )
    result = _real(SHARDS, base, ours, theirs)
    assert result == lr.Resolved(merged, "")


def test_shard_manifest_a_pick_that_changes_nothing_of_heads_plan_keeps_heads_bytes():
    ours = b({"lane": "quality-pytest", "legs": [{"index": 1, "ids": ["pytest:a", "pytest:b"]}]})
    theirs = b(
        {"lane": "quality-pytest", "generatedAt": "t1", "legs": [{"index": 1, "ids": ["pytest:a"]}]}
    )
    base = b(
        {"lane": "quality-pytest", "generatedAt": "t0", "legs": [{"index": 1, "ids": ["pytest:a"]}]}
    )
    assert _real(SHARDS, base, ours, theirs) == lr.Resolved(ours, "")


def test_shard_manifest_deleted_on_head_stops():
    assert isinstance(_real(SHARDS, b"x", None, b"y"), lr.Stop)


def _shards(of, *legs):
    return b(
        {
            "lane": "quality-pytest",
            "of": of,
            "generatedAt": "t%d" % of,
            "legs": [{"index": i, "ids": list(ids)} for i, ids in enumerate(legs, 1)],
        }
    )


def test_shard_manifest_a_pick_that_re_plans_the_lane_keeps_its_plan_and_heads_placements():
    """The eight-leg quality-pytest lease: its re-plan to one more leg met a tip that had placed a new test and dropped a deleted one, and keeping HEAD's manifest discarded the re-plan."""
    base = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:d"])
    ours = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:n"])
    theirs = _shards(3, ["pytest:a"], ["pytest:c"], ["pytest:b", "pytest:d"])
    result = _real(SHARDS, base, ours, theirs)
    assert result == lr.Resolved(
        _shards(3, ["pytest:a"], ["pytest:c", "pytest:n"], ["pytest:b"]), ""
    )


def test_shard_manifest_a_pick_that_moves_a_placed_unit_is_a_re_plan_too():
    base = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c"])
    ours = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:n"])
    theirs = _shards(2, ["pytest:a"], ["pytest:b", "pytest:c"])
    result = _real(SHARDS, base, ours, theirs)
    assert result == lr.Resolved(_shards(2, ["pytest:a"], ["pytest:b", "pytest:c", "pytest:n"]), "")


def test_shard_manifest_a_re_plan_on_both_sides_stops():
    base = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c"])
    ours = _shards(2, ["pytest:a"], ["pytest:b", "pytest:c"])
    theirs = _shards(3, ["pytest:a"], ["pytest:c"], ["pytest:b"])
    result = _real(SHARDS, base, ours, theirs)
    assert isinstance(result, lr.Stop)
    assert "both re-planned" in result.reason


def test_shard_manifest_a_head_placement_on_a_leg_the_re_plan_removed_is_left_to_placement():
    base = _shards(2, ["pytest:a"], ["pytest:c"])
    ours = _shards(2, ["pytest:a"], ["pytest:c", "pytest:n"])
    theirs = _shards(1, ["pytest:a", "pytest:c"])
    assert _real(SHARDS, base, ours, theirs) == lr.Resolved(theirs, "")


def test_shard_manifest_a_refresh_onto_a_re_planned_tip_keeps_the_leases_own_placement():
    """A lease that placed its new test on leg 2 of seven, refreshed onto a tip re-planned to eight legs: HEAD is the tip and the pick is the lease's commit, and the placement used to be dropped, so the lease's floor read its test on no leg."""
    base = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:d"])
    ours = _shards(3, ["pytest:a"], ["pytest:c"], ["pytest:b", "pytest:d"])
    theirs = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:d", "pytest:t"])
    result = _real(SHARDS, base, ours, theirs)
    assert result == lr.Resolved(
        _shards(3, ["pytest:a"], ["pytest:c", "pytest:t"], ["pytest:b", "pytest:d"]), ""
    )


def test_shard_manifest_an_id_the_pick_deleted_leaves_heads_plan():
    base = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c"])
    ours = _shards(2, ["pytest:a", "pytest:b"], ["pytest:c", "pytest:n"])
    theirs = _shards(2, ["pytest:a"], ["pytest:c"])
    result = _real(SHARDS, base, ours, theirs)
    assert result == lr.Resolved(_shards(2, ["pytest:a"], ["pytest:c", "pytest:n"]), "")


def test_doc_registry_and_claude_md_regions_already_resolve_through_the_table():
    ours, theirs, base = (_region(x).encode() for x in ("ours", "pick", "old"))
    for path in ("scripts/data/doc-registry.md", "CLAUDE.md"):
        result = _real(path, base, ours, theirs)
        assert isinstance(result, lr.Resolved), path
        assert result.regenerate == "doc-regions"


def test_control_an_ordinary_code_file_still_stops_for_hand_resolution():
    for path in (".claude/hooks/stop/wl_checks.py", "scripts/gates/check-source-rules.ts"):
        result = _real(path, b"a\n", b"b\n", b"c\n")
        assert isinstance(result, lr.Stop), path
        assert "resolved by hand" in result.reason
