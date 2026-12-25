"""`release/legal_notice.py`: a public deploy never shortens the thirty days' notice of a material legal change. No test reaches the network."""

from __future__ import annotations

import datetime
import http.client
import json
import subprocess
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_account
from rediacc_ci.release import legal_notice, local

if typing.TYPE_CHECKING:
    import pathlib

TODAY = datetime.date(2026, 12, 24)
SERVED = "2026-11-11"
NEW = "2026-12-17"


def _day(days: int) -> str:
    return (TODAY + datetime.timedelta(days=days)).isoformat()


@pytest.fixture(autouse=True)
def _no_override(monkeypatch) -> None:
    monkeypatch.delenv(legal_notice.LATE_REGION_VAR, raising=False)


def _root(
    tmp_path: pathlib.Path, effective: str, *, material: bool = True, dated: bool = True
) -> pathlib.Path:
    config = tmp_path / ".ci" / "config"
    config.mkdir(parents=True)
    versions = [
        {"version": SERVED, "effective": SERVED, "material": True, "releaseDay": SERVED},
        {"version": NEW, "effective": effective, "material": material},
    ]
    if dated:
        versions[1]["releaseDay"] = _day(0)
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


def test_a_draft_is_refused_however_far_its_date_is(tmp_path) -> None:
    root = _root(tmp_path, _day(60), dated=False)
    for said in (
        legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY),
        legal_notice.site_refusal(root, _site(SERVED), TODAY),
    ):
        assert "no release day is set for privacy-policy %s" % NEW in (said or "")
        assert "rediacc_ci.release.legal_dates --release-day <day> --write" in (said or "")
        assert "less than" not in (said or "")
    # Public already, from before the field existed: nothing to say.
    assert legal_notice.region_refusal(root, "eu", _region(SERVED, NEW), TODAY) is None


@pytest.mark.parametrize("day", [None, "", " ", "soon", "2027-02-30", "20270101", 20270101, True])
def test_a_release_day_that_is_no_day_is_none(tmp_path, day) -> None:
    root = _root(tmp_path, _day(60))
    file = root / ".ci/config/legal-documents.json"
    manifest = json.loads(file.read_text(encoding="utf-8"))
    manifest["documents"]["privacy-policy"]["versions"][1]["releaseDay"] = day
    file.write_text(json.dumps(manifest), encoding="utf-8")
    said = legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY)
    assert "no release day is set for privacy-policy %s" % NEW in (said or "")


def test_a_draft_that_is_not_material_is_not_judged(tmp_path) -> None:
    root = _root(tmp_path, _day(60), material=False, dated=False)
    assert legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY) is None


def _tag(effective: str):
    return lambda _root: {("privacy-policy", v, e) for v, e in ((SERVED, SERVED), (NEW, effective))}


def test_a_region_whose_server_is_down_takes_a_fix_when_the_last_release_has_the_texts(
    tmp_path,
) -> None:
    root = _root(tmp_path, _day(3))
    assert legal_notice.region_refusal(root, "eu", _silent, TODAY, _tag(_day(3))) is None
    # The website is asked live all the same: a page that is not there told nobody.
    assert NEW in (legal_notice.site_refusal(root, _site(SERVED), TODAY) or "")


def test_a_release_with_another_date_for_the_version_does_not_count(tmp_path) -> None:
    root = _root(tmp_path, _day(3))
    said = legal_notice.region_refusal(root, "eu", _region(SERVED), TODAY, _tag(_day(40)))
    assert NEW in (said or "")


def _git(cwd: pathlib.Path, *args: str) -> str:
    who = ("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false")
    return subprocess.run(
        ["git", *who, *args], cwd=cwd, check=True, capture_output=True, text=True
    ).stdout


@pytest.fixture
def origin(tmp_path: pathlib.Path) -> pathlib.Path:
    """A repository whose release v4.0.10 declares NEW, with a later pre-release and a later commit that is not released."""
    repo = tmp_path / "origin"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    for tag, effective in (("v4.0.9", _day(50)), ("v4.0.10", _day(3)), ("v4.1.0-rc1", _day(9))):
        manifest = repo.joinpath(*legal_notice.DOCUMENTS_REL)
        if manifest.exists():
            manifest.unlink()
            manifest.parent.rmdir()
            manifest.parent.parent.rmdir()
        _root(repo, effective)
        _git(repo, "add", ".")
        _git(repo, "commit", "-q", "-m", tag)
        _git(repo, "tag", "-a", tag, "-m", tag)
    _git(repo, "commit", "-q", "--allow-empty", "-m", "later")
    return repo


@pytest.mark.parametrize("depth", [(), ("--depth", "1")])
def test_the_last_release_is_read_from_origin_in_a_full_and_in_a_shallow_clone(
    tmp_path, origin, depth
) -> None:
    clone = tmp_path / "clone"
    _git(tmp_path, "clone", "-q", "--no-tags", *depth, origin.as_uri(), str(clone))
    # A tag that never left the clone published nothing.
    _git(clone, "tag", "-a", "v9.0.0", "-m", "local")
    assert legal_notice.released(clone) == {
        ("privacy-policy", SERVED, SERVED),
        ("privacy-policy", NEW, _day(3)),
    }
    assert _git(clone, "rev-parse", "--is-shallow-repository").strip() == str(bool(depth)).lower()


def test_without_an_origin_nothing_counts_as_released(tmp_path) -> None:
    assert legal_notice.released(tmp_path) == set()


def _late(region: str, site) -> typing.Callable[[str], tuple[int, bytes]]:
    """The website answers and the region does not."""
    return lambda url: site(url) if "/legal/archive/" in url else _silent(region)


def test_the_override_lets_one_late_region_through_and_logs_its_reason(
    tmp_path, monkeypatch, capsys
) -> None:
    root = _root(tmp_path, _day(3))
    get = _late("eu", _site(SERVED, NEW))
    assert legal_notice.region_refusal(root, "eu", get, TODAY) is not None
    monkeypatch.setenv(legal_notice.LATE_REGION_VAR, "eu: its database was down for a week")
    assert legal_notice.region_refusal(root, "eu", get, TODAY) is None
    said = capsys.readouterr()
    assert "eu: the override for a late region is used" in said.out + said.err
    assert "its database was down for a week" in said.out + said.err


def test_the_override_ends_where_the_website_has_not_told_anybody(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv(legal_notice.LATE_REGION_VAR, "eu: its database was down for a week")
    said = legal_notice.region_refusal(
        _root(tmp_path, _day(3)), "eu", _late("eu", _site(SERVED)), TODAY
    )
    assert NEW in (said or "")


def test_the_override_covers_no_draft_no_other_region_and_not_the_website(
    tmp_path, monkeypatch
) -> None:
    get = _late("eu", _site(SERVED, NEW))
    monkeypatch.setenv(legal_notice.LATE_REGION_VAR, "us: its database was down for a week")
    root = _root(tmp_path, _day(3), dated=False)
    assert legal_notice.region_refusal(root, "eu", get, TODAY) is not None
    monkeypatch.setenv(legal_notice.LATE_REGION_VAR, "eu: its database was down for a week")
    assert "no release day" in (legal_notice.region_refusal(root, "eu", get, TODAY) or "")
    assert legal_notice.site_refusal(root, _site(SERVED), TODAY) is not None


@pytest.mark.parametrize("value", ["eu", "eu:", "eu: late", "yes, all of them please"])
def test_an_override_without_a_region_or_a_reason_refuses(tmp_path, monkeypatch, value) -> None:
    monkeypatch.setenv(legal_notice.LATE_REGION_VAR, value)
    said = legal_notice.region_refusal(_root(tmp_path, _day(3)), "eu", _region(SERVED, NEW), TODAY)
    assert "`<region>: <reason>`" in (said or "")


@pytest.mark.parametrize(
    "error", [http.client.RemoteDisconnected("gone"), http.client.IncompleteRead(b""), OSError("x")]
)
def test_a_connection_that_breaks_is_an_unreadable_answer(monkeypatch, error) -> None:
    def broken(*_a: object, **_k: object) -> None:
        raise error

    monkeypatch.setattr(legal_notice.urllib.request, "urlopen", broken)
    with pytest.raises(legal_notice.UnreadableError, match="did not answer"):
        legal_notice.fetch("https://eu.example/x")


def test_without_arguments_every_region_and_the_website_are_judged(monkeypatch) -> None:
    """The call a release makes: one target that refuses fails it."""
    asked: list[str] = []
    refusing = {"us"}

    def verdict(target: str) -> str | None:
        asked.append(target)
        return "%s: too early" % target if target in refusing else None

    monkeypatch.setattr(legal_notice, "region_refusal", lambda _root, r, **_k: verdict(r))
    monkeypatch.setattr(legal_notice, "site_refusal", lambda _root, **_k: verdict("website"))
    assert legal_notice.main([]) == 1
    assert asked == ["eu", "us", "asia", "website"]
    refusing.clear()
    assert legal_notice.main([]) == 0
    refusing.add("website")
    assert legal_notice.main([]) == 1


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
    # Whole, so it can be copied as it stands.
    assert (
        "`PYTHONPATH=.ci python3 -m rediacc_ci.release.legal_dates --release-day <day> --write`"
        in (said or "")
    )


def test_a_release_judges_the_notice_before_it_tags_or_builds() -> None:
    """Found only at the deploy, the version would already be tagged and published."""
    ids = [step.id for step in local.STEPS]
    assert ids.index("gates") < ids.index("legal-notice") < ids.index("deps")
    step = next(step for step in local.STEPS if step.id == "legal-notice")
    assert step.workers
    assert step.readonly
    cd = (paths.repo_root() / ".github/workflows/cd-release-edge.yml").read_text(encoding="utf-8")
    assert cd.index("rediacc_ci.release.legal_notice") < cd.index("- name: Create version tag")
