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


def test_refresh_labels_each_entry_by_the_project_it_was_listed_from() -> None:
    by_label = {
        "release": [
            {"id": "aaaaaaaa-0000-4000-8000-000000000001", "key": "A", "projectId": RELEASE}
        ],
        "pr-safe": [
            {"id": "aaaaaaaa-0000-4000-8000-000000000002", "key": "B", "projectId": PR_SAFE}
        ],
    }
    secrets, problems = REFRESH.merge_projects(by_label)
    assert problems == []
    assert secrets == {
        "A": {"id": "aaaaaaaa-0000-4000-8000-000000000001", "project": "release"},
        "B": {"id": "aaaaaaaa-0000-4000-8000-000000000002", "project": "pr-safe"},
    }
    by_label["pr-safe"].append(
        {"id": "aaaaaaaa-0000-4000-8000-000000000003", "key": "A", "projectId": PR_SAFE}
    )
    _secrets, problems = REFRESH.merge_projects(by_label)
    assert any("A" in p and "more than one project" in p for p in problems)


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
    assert ("BWS_RELEASE_TOKEN", "release") in ROTATE.ACCOUNTS["release"].gh_secrets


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
