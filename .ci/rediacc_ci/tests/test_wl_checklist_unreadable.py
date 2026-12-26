"""`wl_checklist.checklists_block` names why a checklist could not be read, not only that it could not."""

import importlib
import pathlib
import sys

HOOKS = pathlib.Path(__file__).resolve().parents[3] / ".claude" / "hooks" / "stop"


def test_unreadable_checklist_line_carries_the_failure(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(HOOKS))
    sys.modules.pop("wl_checklist", None)
    wl_checklist = importlib.import_module("wl_checklist")
    slug = tmp_path / "agent" / "programs" / "demo"
    slug.mkdir(parents=True)
    (slug / "CHECKLIST.md").write_text("x", encoding="utf-8")

    def boom(*_args):
        raise ValueError("bad header sentinel")

    monkeypatch.setattr(wl_checklist, "parse_checklist", boom)
    listing, n = wl_checklist.checklists_block(tmp_path)
    assert n >= 1
    assert "UNREADABLE" in listing
    assert "ValueError: bad header sentinel" in listing
