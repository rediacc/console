"""`--plan-boxes` ages its notes' item waits against the store of the tree the notes come from, and a store that does not read is named on stderr (review 127fe2cf.3)."""

from __future__ import annotations

from rediacc_hooks.tests import wlfix


class _Fold:
    def __init__(self, items):
        self.items = items


def _bound_cli(monkeypatch, load):
    cli = wlfix.import_wl("wl_cli")
    core = wlfix.import_wl("wl_core")

    class S:
        pass

    S.load = staticmethod(load)
    monkeypatch.setattr(cli, "C", core)
    monkeypatch.setattr(cli, "S", S)
    return cli, core


def test_items_come_from_the_store_of_the_notes_root(monkeypatch, tmp_path):
    notes_root = tmp_path / "notes"
    elsewhere = tmp_path / "elsewhere"
    for d in (notes_root, elsewhere):
        (d / ".git").mkdir(parents=True)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(elsewhere))
    seen = []

    def load(path, sync):
        seen.append((path, sync))
        return _Fold([{"id": "abcd1234"}])

    cli, core = _bound_cli(monkeypatch, load)
    assert cli._plan_boxes_items(notes_root) == [{"id": "abcd1234"}]
    assert seen == [(core.worklist_for(notes_root), False)]
    assert seen[0][0] != core.worklist_for(elsewhere)


def test_an_unreadable_store_is_named_on_stderr(monkeypatch, tmp_path, capsys):
    (tmp_path / ".git").mkdir()

    def load(*_args, **_kwargs):
        raise ValueError("torn line 7")

    cli, core = _bound_cli(monkeypatch, load)
    assert cli._plan_boxes_items(tmp_path) == []
    err = capsys.readouterr().err
    assert str(core.worklist_for(tmp_path)) in err
    assert "ValueError: torn line 7" in err
