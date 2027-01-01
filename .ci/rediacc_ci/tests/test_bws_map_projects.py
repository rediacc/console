"""The name map records which Bitwarden project each name lives in (operator ruling 2026-12-08).

`.ci/config/bws-secret-map.json` carries `projects` (label -> project id, for the two projects CI reads: `release` and `pr-safe`) and a `project` label on every entry, instead of one top-level `project`. Every reader that needs a project id resolves it through the entry's label and refuses while a label still holds the named placeholder, so nothing writes to or lists a project whose id has not been filled in. `admin` is never mapped: it holds the enterprise company store and the rotation admin set, which are fetched by name and must never appear in a public file.
"""

import importlib.util
import json
import pathlib

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bws_env

ROOT = pathlib.Path(paths.repo_root())
RELEASE = "2b5e33f9-b5ae-4ecc-972d-b36f00b0f86a"
PR_SAFE = "11111111-2222-4333-8444-555555555555"


def _load(rel: str, name: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


REFRESH = _load("scripts/ops/bws-map-refresh.py", "_bws_map_refresh_projects")
ROTATE = _load("scripts/dev/bws-rotate.py", "_bws_rotate_projects")


def _doc(pr_safe: str = PR_SAFE) -> dict:
    return {
        "projects": {"release": RELEASE, "pr-safe": pr_safe},
        "secrets": {
            "A_RELEASE": {"id": "aaaaaaaa-0000-4000-8000-000000000001", "project": "release"},
            "B_PR": {"id": "aaaaaaaa-0000-4000-8000-000000000002", "project": "pr-safe"},
        },
    }


def test_the_committed_map_is_per_project() -> None:
    doc = json.loads((ROOT / ".ci/config/bws-secret-map.json").read_text(encoding="utf-8"))
    assert "project" not in doc, "the single top-level project is gone"
    assert doc["projects"]["release"] == RELEASE
    assert set(doc["projects"]) == {"release", "pr-safe"}
    labels = {v.get("project") for v in doc["secrets"].values()}
    assert labels <= set(doc["projects"]), labels
    assert all(v.get("project") for v in doc["secrets"].values())


def test_the_placeholder_is_one_named_constant() -> None:
    assert bws_env.MAP_PROJECT_PLACEHOLDER == REFRESH.PROJECT_PLACEHOLDER
    assert bws_env.MAP_PROJECT_PLACEHOLDER == ROTATE.PROJECT_PLACEHOLDER


def test_bws_env_resolves_the_entrys_project() -> None:
    doc = _doc()
    assert bws_env.map_project_id(doc, "A_RELEASE") == RELEASE
    assert bws_env.map_project_id(doc, "B_PR") == PR_SAFE
    assert bws_env.map_project_id(doc, "NEW_NAME") == RELEASE, "a new name defaults to release"


@pytest.mark.parametrize("name", ["A_RELEASE", "B_PR", "NEW_NAME"])
def test_bws_env_refuses_while_a_placeholder_stands(name) -> None:
    doc = _doc(bws_env.MAP_PROJECT_PLACEHOLDER)
    with pytest.raises(bws_env.RefusalError) as refused:
        bws_env.map_project_id(doc, name)
    assert "pr-safe" in "\n".join(refused.value.lines)


def test_refresh_refuses_while_a_placeholder_stands() -> None:
    assert REFRESH.map_projects(_doc()) == {"release": RELEASE, "pr-safe": PR_SAFE}
    with pytest.raises(REFRESH.MapError, match="pr-safe"):
        REFRESH.map_projects(_doc(REFRESH.PROJECT_PLACEHOLDER))
    with pytest.raises(REFRESH.MapError):
        REFRESH.map_projects({"project": RELEASE, "secrets": {}})


def _row(n: int, key: str, project: str) -> dict[str, str]:
    return {"id": "aaaaaaaa-0000-4000-8000-%012d" % n, "key": key, "projectId": project}


def test_refresh_labels_each_entry_by_the_project_it_was_listed_from() -> None:
    projects = {"release": RELEASE, "pr-safe": PR_SAFE}
    by_project = {RELEASE: [_row(1, "A", RELEASE)], PR_SAFE: [_row(2, "B", PR_SAFE)]}
    secrets, problems = REFRESH.merge_projects(by_project, projects)
    assert problems == []
    assert secrets == {
        "A": {"id": "aaaaaaaa-0000-4000-8000-000000000001", "project": "release"},
        "B": {"id": "aaaaaaaa-0000-4000-8000-000000000002", "project": "pr-safe"},
    }


def test_one_name_in_two_different_projects_is_still_a_problem() -> None:
    """CONTROL: two labels with DIFFERENT ids and the same name live in both: one copy would silently win."""
    projects = {"release": RELEASE, "pr-safe": PR_SAFE}
    by_project = {
        RELEASE: [_row(1, "A", RELEASE)],
        PR_SAFE: [_row(2, "B", PR_SAFE), _row(3, "A", PR_SAFE)],
    }
    _secrets, problems = REFRESH.merge_projects(by_project, projects, {"A": "release"})
    assert len(problems) == 1
    assert "A" in problems[0]
    assert "more than one project" in problems[0]
    assert "pr-safe" in problems[0]
    assert "release" in problems[0]


def test_two_labels_sharing_a_project_list_it_once_and_keep_each_entrys_label() -> None:
    """Operator ruling ASKED:2026-12-08T15:29Z: `pr-safe` points at the release project. A secret there is home under either label, and the map's label is kept."""
    projects = {"release": RELEASE, "pr-safe": RELEASE}
    assert REFRESH.project_labels(projects) == {RELEASE: ["release", "pr-safe"]}
    by_project = {RELEASE: [_row(1, "A", RELEASE), _row(2, "B", RELEASE), _row(3, "NEW", RELEASE)]}
    current = {"A": "release", "B": "pr-safe"}
    secrets, problems = REFRESH.merge_projects(by_project, projects, current)
    assert problems == []
    assert {k: v["project"] for k, v in secrets.items()} == {
        "A": "release",
        "B": "pr-safe",
        "NEW": "release",
    }, "each entry keeps its map label; a new name takes the first label of its project"
    assert secrets["B"]["id"] == "aaaaaaaa-0000-4000-8000-000000000002"


def test_a_label_naming_another_project_is_relabelled_to_its_live_home() -> None:
    """A map label whose id is NOT the project the name is live in is not kept: the entry moves to the live project's first label."""
    projects = {"release": RELEASE, "pr-safe": PR_SAFE}
    secrets, problems = REFRESH.merge_projects(
        {RELEASE: [_row(1, "A", RELEASE)], PR_SAFE: [_row(2, "B", PR_SAFE)]},
        projects,
        {"A": "pr-safe", "B": "release"},
    )
    assert problems == []
    assert {k: v["project"] for k, v in secrets.items()} == {"A": "release", "B": "pr-safe"}


def test_an_aliased_project_takes_the_highest_floor_of_its_labels() -> None:
    assert REFRESH.project_floor(["pr-safe"]) == REFRESH.PROJECT_FLOORS["pr-safe"]
    assert REFRESH.project_floor(["release", "pr-safe"]) == REFRESH.PROJECT_FLOORS["release"]


def test_an_aliased_map_with_a_placeholder_label_still_refuses() -> None:
    """CONTROL: a label holding the placeholder raises MapError whatever the other label holds."""
    doc = _doc(RELEASE)
    assert REFRESH.map_projects(doc) == {"release": RELEASE, "pr-safe": RELEASE}
    doc["projects"]["release"] = REFRESH.PROJECT_PLACEHOLDER
    with pytest.raises(REFRESH.MapError, match="release"):
        REFRESH.map_projects(doc)


def test_the_rotation_floor_is_per_account() -> None:
    assert ROTATE.ACCOUNTS["release"].floor == 40
    assert ROTATE.ACCOUNTS["ci-pr"].floor <= 17
    assert ROTATE.ACCOUNTS["ci-pr"].floor > 0
    assert ROTATE.ACCOUNTS["admin"].floor > 0
    assert ROTATE.ACCOUNTS["release"].token_file == "bws-release-token"
    assert ROTATE.ACCOUNTS["ci-pr"].token_file == "bws-ci-pr-token"
    assert ROTATE.ACCOUNTS["admin"].token_file == "bws-admin-token"
    assert ROTATE.ACCOUNTS["admin"].gh_secrets == ()
    assert ("BWS_CI_PR_TOKEN", "") in ROTATE.ACCOUNTS["ci-pr"].gh_secrets
    release_secrets = ROTATE.ACCOUNTS["release"].gh_secrets
    assert ("BWS_RELEASE_ACCESS_TOKEN", "release") in release_secrets
    assert ("BWS_RELEASE_ACCESS_TOKEN", "release-stable") in release_secrets


def test_rotation_refuses_a_token_reading_outside_its_projects() -> None:
    rows = [{"projectId": RELEASE}, {"projectId": PR_SAFE}]
    doc = _doc()
    assert ROTATE.foreign_projects("release", rows, doc) == []
    assert ROTATE.foreign_projects("ci-pr", rows, doc) == [RELEASE]
    assert ROTATE.foreign_projects("ci-pr", [{"projectId": PR_SAFE}], doc) == []
    admin_rows = [*rows, {"projectId": "99999999-0000-4000-8000-000000000000"}]
    assert ROTATE.foreign_projects("release", admin_rows, doc) == [
        "99999999-0000-4000-8000-000000000000"
    ]
    assert ROTATE.foreign_projects("admin", admin_rows, doc) == []
    with pytest.raises(ROTATE.MapError):
        ROTATE.foreign_projects("ci-pr", rows, _doc(ROTATE.PROJECT_PLACEHOLDER))
