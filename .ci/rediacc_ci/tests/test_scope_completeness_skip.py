"""check:ci-scope-completeness: the one absence a job may declare is a restricted submodule it skips by setting."""

from rediacc_ci import gitx
from rediacc_ci.quality import scope_completeness as gate

RESTRICTED = gitx.RESTRICTED_SUBMODULES[0]
OPEN = "private/open"


def _tree(tmp_path, *full):
    for rel in (RESTRICTED, OPEN):
        (tmp_path / rel).mkdir(parents=True)
        if rel in full:
            for name in ("a", "b"):
                (tmp_path / rel / name).write_text("x", encoding="utf-8")
    return tmp_path


def test_a_restricted_submodule_the_job_skips_is_named_not_reported(tmp_path):
    root = _tree(tmp_path, OPEN)
    assert gate.skipped_on_purpose(root, [RESTRICTED, OPEN], lambda _r, _p: "none") == [RESTRICTED]


def test_the_setting_excuses_no_other_submodule_and_its_absence_excuses_none(tmp_path):
    root = _tree(tmp_path)
    assert gate.skipped_on_purpose(root, [RESTRICTED, OPEN], lambda _r, _p: "none") == [RESTRICTED]
    assert gate.skipped_on_purpose(root, [RESTRICTED, OPEN], lambda _r, _p: "") == []
    assert len(gate.verdicts(root, [RESTRICTED, OPEN])) == 2


def test_a_restricted_submodule_that_is_there_is_judged(tmp_path):
    root = _tree(tmp_path, RESTRICTED, OPEN)
    assert gate.skipped_on_purpose(root, [RESTRICTED, OPEN], lambda _r, _p: "none") == []
