"""`release/legal_notice.py`: a public deploy never shortens the thirty days' notice of a material legal change. No test reaches the network."""

from __future__ import annotations

import datetime
import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_account
from rediacc_ci.release import legal_notice, local

if TYPE_CHECKING:
    import pathlib

TODAY = datetime.date(2026, 12, 24)
SERVED = "2026-11-11"
NEW = "2026-12-17"


def _day(days: int) -> str:
    return (TODAY + datetime.timedelta(days=days)).isoformat()


def _root(tmp_path: pathlib.Path, effective: str, *, material: bool = True) -> pathlib.Path:
    config = tmp_path / ".ci" / "config"
    config.mkdir(parents=True)
    versions = [
        {"version": SERVED, "effective": SERVED, "material": True},
        {"version": NEW, "effective": effective, "material": material},
    ]
    (config / "legal-documents.json").write_text(
        json.dumps({"documents": {"privacy-policy": {"versions": versions}}}), encoding="utf-8"
    )
    (tmp_path / "regions.json").write_text(
        json.dumps({"regions": [{"id": "eu", "domain": "eu.example"}]}), encoding="utf-8"
    )
    return tmp_path


def _region(*versions: str):
    body = {"documents": [{"id": "privacy-policy", "versions": [{"version": v} for v in versions]}]}
    return lambda _url: (200, json.dumps(body).encode())


def _site(*versions: str):
    return lambda url: (200 if any(url.endswith("-%s.txt" % v) for v in versions) else 404, b"")


@pytest.mark.parametrize(
    ("days", "refused"), [(-5, True), (0, True), (29, True), (30, False), (31, False)]
)
def test_a_version_nobody_has_seen_needs_thirty_days(tmp_path, days, refused) -> None:
    root = _root(tmp_path, _day(days))
    region = legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY)
    site = legal_notice.site_refusal(root, _site(SERVED), TODAY)
    assert (region is not None, site is not None) == (refused, refused)
    if region is not None:
        assert NEW in region
        assert _day(30) in region
        assert SERVED not in region


def test_a_version_the_target_already_serves_is_not_judged_again(tmp_path) -> None:
    root = _root(tmp_path, _day(3))
    assert legal_notice.region_refusal(root, "eu", _region(SERVED, NEW), TODAY) is None
    assert legal_notice.site_refusal(root, _site(SERVED, NEW), TODAY) is None


def test_a_change_that_is_not_material_needs_no_notice(tmp_path) -> None:
    root = _root(tmp_path, _day(0), material=False)
    assert legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY) is None


def _silent(_url: str) -> tuple[int, bytes]:
    raise legal_notice.UnreadableError("no answer")


@pytest.mark.parametrize(
    "get",
    [
        _silent,
        lambda _u: (522, b""),
        lambda _u: (200, b"<html>"),
        lambda _u: (200, b'{"documents": []}'),
    ],
)
def test_an_answer_that_cannot_be_read_refuses(tmp_path, get) -> None:
    root = _root(tmp_path, _day(3))
    assert "could not be read" in (legal_notice.region_refusal(root, "eu", get, TODAY) or "")


def test_a_site_answer_other_than_200_and_404_refuses(tmp_path) -> None:
    root = _root(tmp_path, _day(3))
    said = legal_notice.site_refusal(root, lambda _u: (503, b""), TODAY)
    assert "could not be read" in (said or "")


def test_an_unknown_region_refuses(tmp_path) -> None:
    root = _root(tmp_path, _day(3))
    assert "no region mars" in (
        legal_notice.region_refusal(root, "mars", _region(SERVED), TODAY) or ""
    )


def test_only_the_shared_regions_are_judged(monkeypatch) -> None:
    asked: list[str] = []

    def refusal(_root: object, region: str) -> str:
        asked.append(region)
        return "too early"

    monkeypatch.setattr(legal_notice, "region_refusal", refusal)
    assert deploy_account.notice_refused("eu", None) is True
    assert deploy_account.notice_refused("bench-eu", None) is False
    assert deploy_account.notice_refused("eu", object()) is False
    assert asked == ["eu"]


def test_a_dry_run_of_the_deploy_names_the_refusal_and_goes_on(monkeypatch, capsys) -> None:
    monkeypatch.setattr(legal_notice, "region_refusal", lambda _root, _region: "eu: too early")
    assert deploy_account.notice_refused("eu", None, dry_run=True) is False
    said = capsys.readouterr()
    assert "the real deploy is refused: eu: too early" in said.out + said.err


def test_the_refusal_names_the_command_that_sets_the_dates(tmp_path) -> None:
    said = legal_notice.region_refusal(_root(tmp_path, _day(3)), "eu", _region(SERVED), TODAY)
    assert "rediacc_ci.release.legal_dates --release-day <day> --write" in (said or "")


def test_a_release_judges_the_notice_before_it_tags_or_builds() -> None:
    """Found only at the deploy, the version would already be tagged and published."""
    ids = [step.id for step in local.STEPS]
    assert ids.index("gates") < ids.index("legal-notice") < ids.index("deps")
    step = next(step for step in local.STEPS if step.id == "legal-notice")
    assert step.workers
    assert step.readonly
    cd = (paths.repo_root() / ".github/workflows/cd-release-edge.yml").read_text(encoding="utf-8")
    assert cd.index("rediacc_ci.release.legal_notice") < cd.index("- name: Create version tag")
