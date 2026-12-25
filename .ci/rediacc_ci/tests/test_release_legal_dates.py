"""`release/legal_dates.py`: the unpublished versions of each legal document become one with the common date. No test reaches the network, and none writes into the tree."""

from __future__ import annotations

import datetime
import json
import subprocess
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.release import legal_dates, legal_notice

if typing.TYPE_CHECKING:
    import pathlib

TODAY = datetime.date(2026, 12, 24)
DAY = datetime.date(2027, 1, 5)
COMMON = "2027-02-09"
PUBLIC = "2026-11-11"
FLOOR = "export const DORMANT_NOTICE_FLOOR = '2027-01-16T00:00:00.000Z';\n"


def _v(version: str, effective: str, *, material: bool) -> dict[str, typing.Any]:
    return {"version": version, "effective": effective, "material": material, "sha256": "x"}


DOCUMENTS = {
    "terms-of-service": (
        "termsOfService",
        [
            _v(PUBLIC, PUBLIC, material=True),
            _v("2026-12-17", "2027-01-16", material=True),
            _v("2026-12-18", "2027-01-17", material=False),
        ],
    ),
    "acceptable-use-policy": (
        "acceptableUsePolicy",
        [_v(PUBLIC, PUBLIC, material=True), _v("2026-12-16", "2026-12-16", material=False)],
    ),
    "service-level-agreement": ("serviceLevelAgreement", [_v(PUBLIC, PUBLIC, material=True)]),
}
HEROES = {
    "en": ("Effective Date: %s", ["January 17, 2027", "December 16, 2026", "November 11, 2026"]),
    "de": ("Gültig ab: %s", ["17. Januar 2027", "16. Dezember 2026", "11. November 2026"]),
    "ja": ("発効日：%s", ["2027年1月17日", "2026年12月16日", "2026年11月11日"]),
}


@pytest.fixture
def root(tmp_path: pathlib.Path) -> pathlib.Path:
    def put(rel: str, text: str) -> None:
        file = tmp_path / rel
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")

    manifest = {
        "$comment": ["Größe"],
        "documents": {
            d: {"page": d, "catalogKey": key, "versions": versions}
            for d, (key, versions) in DOCUMENTS.items()
        },
    }
    put(
        ".ci/config/legal-documents.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    )
    put(
        "regions.json",
        json.dumps({"regions": [{"id": r, "domain": r + ".example"} for r in ("eu", "us")]}),
    )
    for language, (label, days) in HEROES.items():
        pages = {
            key: {"hero": {"title": key, "effectiveDate": label % day}, "note": "ZERO\u200bWIDTH"}
            for (key, _), day in zip(DOCUMENTS.values(), days, strict=True)
        }
        # An escape a JSON library would rewrite.
        text = json.dumps({"pages": pages}, indent=2, ensure_ascii=False).replace(
            "\u200b", "\\u200b"
        )
        put("%s/%s.json" % (legal_dates.TRANSLATIONS_REL, language), text + "\n")
    # A language without legal texts of its own: its readers get the English ones.
    put(legal_dates.TRANSLATIONS_REL + "/pl.json", '{\n  "pages": {}\n}\n')
    put(
        legal_dates.LEGAL_TEXTS_REL,
        json.dumps({"texts": [{"id": d, "languages": ["de", "ja"]} for d in DOCUMENTS]}),
    )
    put(legal_dates.TRANSLATIONS_REL + "/.translation-hashes.json", "{}")
    put(legal_dates.DORMANT_REL, "// before\n" + FLOOR + "// after\n")
    for document, (_, versions) in DOCUMENTS.items():
        for v in versions:
            put("%s/%s-%s.txt" % (legal_dates.ARCHIVE_REL, document, v["version"]), "text")
    return tmp_path


class Targets:
    """The public answers: what each region and the website serve, with an override per host."""

    def __init__(self, **served: list[str]) -> None:
        self.served = {"eu": [PUBLIC], "us": [PUBLIC], "www": [PUBLIC], **served}
        self.broken: dict[str, tuple[int, bytes]] = {}

    def __call__(self, url: str) -> tuple[int, bytes]:
        host = "www" if "/legal/archive/" in url else url.split("//")[1].split(".", maxsplit=1)[0]
        if host in self.broken:
            return self.broken[host]
        if host == "www":
            return (200 if any(url.endswith(v + ".txt") for v in self.served["www"]) else 404, b"")
        body = [
            {"id": d, "versions": [{"version": v} for v in self.served[host]]} for d in DOCUMENTS
        ]
        return 200, json.dumps({"documents": body}).encode()


def _plan(
    root: pathlib.Path,
    get: legal_notice.Fetch,
    day: datetime.date = DAY,
    *,
    committed: bool = True,
) -> legal_dates.Plan:
    return legal_dates.plan(root, day, TODAY, get, lambda _root, _rel: committed)


def _generate(root: pathlib.Path, text: str = "rendered") -> typing.Callable[..., int]:
    """The generators, reduced to the one effect that matters here: an archive is written when it is missing."""

    def run(_root: pathlib.Path, _command: tuple[str, ...]) -> int:
        manifest = json.loads((root / ".ci/config/legal-documents.json").read_text("utf-8"))
        for document, entry in manifest["documents"].items():
            newest = entry["versions"][-1]["version"]
            file = root / legal_dates.archive_rel(document, newest)
            if not file.exists():
                file.write_text(text, encoding="utf-8")
        return 0

    return run


def _snapshot(root: pathlib.Path) -> dict[str, bytes]:
    return {str(f.relative_to(root)): f.read_bytes() for f in root.rglob("*") if f.is_file()}


def _versions(text: str, document: str) -> list[dict[str, typing.Any]]:
    return json.loads(text)["documents"][document]["versions"]


def test_the_unpublished_versions_become_one(root) -> None:
    manifest = _plan(root, Targets()).files[".ci/config/legal-documents.json"]
    # Material because one of the merged versions was, although the newest one is not.
    assert _versions(manifest, "terms-of-service") == [
        DOCUMENTS["terms-of-service"][1][0],
        {
            "version": "2027-01-05",
            "effective": COMMON,
            "material": True,
            "releaseDay": "2027-01-05",
        },
    ]
    assert _versions(manifest, "acceptable-use-policy")[1] == {
        "version": "2027-01-05",
        "effective": COMMON,
        "material": False,
        "releaseDay": "2027-01-05",
    }
    # Nothing unpublished: unchanged.
    assert _versions(manifest, "service-level-agreement") == DOCUMENTS["service-level-agreement"][1]
    assert "Größe" in manifest


def test_only_the_date_changes_in_each_language(root) -> None:
    files = _plan(root, Targets()).files
    new = {"en": "February 9, 2027", "de": "9. Februar 2027", "ja": "2027年2月9日"}
    for language, (label, days) in HEROES.items():
        rel = "%s/%s.json" % (legal_dates.TRANSLATIONS_REL, language)
        want = (root / rel).read_text(encoding="utf-8")
        for old in days[:2]:
            want = want.replace(label % old, label % new[language])
        assert files[rel] == want
        assert "\\u200b" in want
    # No text of its own, so no date and no edit.
    assert legal_dates.TRANSLATIONS_REL + "/pl.json" not in files


def test_the_country_and_the_languages_of_the_newest_version_go_on(root) -> None:
    file = root / ".ci/config/legal-documents.json"
    manifest = json.loads(file.read_text(encoding="utf-8"))
    newest = manifest["documents"]["terms-of-service"]["versions"][-1]
    newest |= {"seller": "XX", "translations": {"de": "x"}}
    file.write_text(json.dumps(manifest), encoding="utf-8")
    german = legal_dates.archive_rel("terms-of-service", "2026-12-18", "de")
    (root / german).write_text("text")
    planned = _plan(root, Targets())
    terms = next(m for m in planned.merges if m.document == "terms-of-service")
    assert terms.version["seller"] == "XX"
    assert terms.version["translations"] == {"de": ""}
    assert german in planned.unused
    # A German archive of the release day that git knows is as fixed as the English one.
    (root / legal_dates.archive_rel("terms-of-service", "2027-01-05", "de")).write_text("other")
    with pytest.raises(legal_dates.RefusedError, match=r"2027-01-05\.de\.txt exists already"):
        _plan(root, Targets())


def test_the_dormancy_floor_moves_along(root) -> None:
    text = _plan(root, Targets()).files[legal_dates.DORMANT_REL]
    assert text == "// before\n" + FLOOR.replace("2027-01-16", COMMON) + "// after\n"


def test_the_floor_stays_when_neither_text_with_the_clause_changes(root) -> None:
    planned = _plan(root, _terms_all_public)
    assert [m.document for m in planned.merges] == ["acceptable-use-policy"]
    assert legal_dates.DORMANT_REL not in planned.files


def _terms_all_public(url: str) -> tuple[int, bytes]:
    if "/legal/archive/" in url:
        public = "terms-of-service" in url or url.endswith(PUBLIC + ".txt")
        return (200 if public else 404), b""
    served = {d: [v["version"] for v in vs] for d, (_, vs) in DOCUMENTS.items()}
    served["acceptable-use-policy"] = [PUBLIC]
    body = [{"id": d, "versions": [{"version": v} for v in vs]} for d, vs in served.items()]
    return 200, json.dumps({"documents": body}).encode()


@pytest.mark.parametrize("target", ["eu", "us", "www"])
def test_a_version_one_target_serves_is_public(root, target) -> None:
    planned = _plan(root, Targets(**{target: [PUBLIC, "2026-12-17"]}))
    terms = next(m for m in planned.merges if m.document == "terms-of-service")
    assert [v["version"] for v in terms.replaced] == ["2026-12-18"]
    # The material one is public, so its own notice runs already.
    assert terms.version["material"] is False


UNREADABLE = [(503, b""), (200, b"<html>"), (200, b'{"documents": []}')]


@pytest.mark.parametrize(
    ("target", "answer"),
    [
        *((region, answer) for region in ("eu", "us") for answer in UNREADABLE),
        # The website answers by status alone.
        ("www", (503, b"")),
    ],
)
def test_an_unreadable_target_refuses(root, target, answer) -> None:
    get = Targets()
    get.broken[target] = answer
    with pytest.raises(legal_dates.RefusedError, match="could not be read"):
        _plan(root, get)


def test_a_target_that_serves_nothing_known_refuses(root) -> None:
    with pytest.raises(legal_dates.RefusedError, match="cannot be judged"):
        _plan(root, Targets(eu=["1999-01-01"], us=["1999-01-01"], www=[]))


def _without_aup(url: str) -> tuple[int, bytes]:
    """Every target serves the public texts, and none has ever heard of the Acceptable Use Policy."""
    if "acceptable-use-policy" in url:
        return 404, b""
    status, body = Targets()(url)
    if body:
        documents = json.loads(body)["documents"]
        kept = [d for d in documents if d["id"] != "acceptable-use-policy"]
        body = json.dumps({"documents": kept}).encode()
    return status, body


def test_a_document_no_target_serves_is_new_and_gets_one_version(root) -> None:
    planned = _plan(root, _without_aup)
    manifest = planned.files[".ci/config/legal-documents.json"]
    # Material, since its first version is: customers have never seen the text.
    assert _versions(manifest, "acceptable-use-policy") == [
        {"version": "2027-01-05", "effective": COMMON, "material": True, "releaseDay": "2027-01-05"}
    ]
    assert _versions(manifest, "terms-of-service")[0]["version"] == PUBLIC


def test_text_changes_after_the_first_unpublished_one_are_merged_as_well(root) -> None:
    """Another session adds its own versions on top before the release day."""
    file = root / ".ci/config/legal-documents.json"
    manifest = json.loads(file.read_text(encoding="utf-8"))
    policy = manifest["documents"]["acceptable-use-policy"]["versions"]
    policy.append(_v("2026-12-28", "2027-01-28", material=True))
    file.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for catalog in (root / legal_dates.TRANSLATIONS_REL).glob("[a-z]*.json"):
        text = catalog.read_text(encoding="utf-8")
        for old, new in (
            ("December 16, 2026", "January 28, 2027"),
            ("16. Dezember 2026", "28. Januar 2027"),
            ("2026年12月16日", "2027年1月28日"),
        ):
            text = text.replace(old, new)
        catalog.write_text(text, encoding="utf-8")
    merged = next(m for m in _plan(root, Targets()).merges if m.document == "acceptable-use-policy")
    assert [v["version"] for v in merged.replaced] == ["2026-12-16", "2026-12-28"]
    assert merged.version["material"] is True


def test_an_unpublished_version_below_a_public_one_refuses(root) -> None:
    with pytest.raises(legal_dates.RefusedError, match="2026-12-17 is served nowhere"):
        _plan(root, Targets(eu=[PUBLIC, "2026-12-18"]))


def test_a_release_day_in_the_past_or_at_the_public_version_refuses(root) -> None:
    with pytest.raises(legal_dates.RefusedError, match="in the past"):
        _plan(root, Targets(), datetime.date(2026, 12, 23))
    with pytest.raises(legal_dates.RefusedError, match="does not follow"):
        legal_dates.plan(root, datetime.date(2026, 11, 11), datetime.date(2026, 11, 1), Targets())


def test_a_text_whose_date_is_not_the_declared_one_refuses(root) -> None:
    file = root / legal_dates.TRANSLATIONS_REL / "de.json"
    file.write_text(file.read_text(encoding="utf-8").replace("17. Januar", "18. Januar"), "utf-8")
    with pytest.raises(legal_dates.RefusedError, match=r"de\.json: pages\.termsOfService"):
        _plan(root, Targets())


def test_a_committed_or_public_archive_of_the_release_day_is_never_reused(root) -> None:
    (root / legal_dates.ARCHIVE_REL / "terms-of-service-2027-01-05.txt").write_text("other")
    with pytest.raises(legal_dates.RefusedError, match="never rewritten"):
        _plan(root, Targets())
    with pytest.raises(legal_dates.RefusedError, match="never rewritten"):
        _plan(root, Targets(www=[PUBLIC, "2027-01-05"]), committed=False)


def test_a_second_run_for_the_day_renders_its_own_archives_again(root) -> None:
    terms = root / legal_dates.archive_rel("terms-of-service", "2027-01-05")
    first = _plan(root, Targets(), committed=False)
    assert first.redone == []
    legal_dates.write(root, first, _generate(root, "first text"))
    again = _plan(root, Targets(), committed=False)
    assert set(again.redone) == {
        legal_dates.archive_rel(d, "2027-01-05")
        for d in ("terms-of-service", "acceptable-use-policy")
    }
    # Planning removes nothing, its own archive is not offered for deletion, and the dates stay.
    assert terms.read_text() == "first text"
    assert again.unused == []
    others = {rel for rel in _snapshot(root) if rel not in again.redone}
    legal_dates.write(root, again, _generate(root, "second text"))
    assert terms.read_text() == "second text"
    assert others <= set(_snapshot(root))
    manifest = (root / ".ci/config/legal-documents.json").read_text(encoding="utf-8")
    assert _versions(manifest, "terms-of-service")[1:] == [
        {"version": "2027-01-05", "effective": COMMON, "material": True, "releaseDay": "2027-01-05"}
    ]


def _dated_and_committed(root: pathlib.Path) -> pathlib.Path:
    """The state after a run for DAY that is committed; the manifest."""
    legal_dates.write(root, _plan(root, Targets()), _generate(root))
    return root / ".ci/config/legal-documents.json"


def test_a_draft_that_has_the_dates_already_gets_the_release_day_and_keeps_its_archive(
    root,
) -> None:
    """The author of a text chose the day of the release by chance: the field is still missing."""
    file = _dated_and_committed(root)
    manifest = json.loads(file.read_text(encoding="utf-8"))
    terms = manifest["documents"]["terms-of-service"]["versions"][1]
    del terms["releaseDay"]
    terms["sha256"] = "of the archive"
    file.write_text(json.dumps(manifest), encoding="utf-8")
    planned = _plan(root, Targets())
    assert (planned.redone, planned.unused) == ([], [])
    assert [(m.document, m.version) for m in planned.merges] == [
        ("terms-of-service", {**terms, "releaseDay": "2027-01-05"})
    ]


def test_the_archived_translations_are_held_as_the_english_archive_is(root) -> None:
    """The release day is added beside them: their hashes stay. One that is missing is restored first."""
    file = root / ".ci/config/legal-documents.json"
    manifest = json.loads(file.read_text(encoding="utf-8"))
    terms = manifest["documents"]["terms-of-service"]["versions"]
    terms[1:] = [_v("2027-01-05", COMMON, material=True) | {"translations": {"de": "of the file"}}]
    file.write_text(json.dumps(manifest), encoding="utf-8")
    for language in ("en", "de"):
        rel = legal_dates.archive_rel("terms-of-service", "2027-01-05", language)
        (root / rel).write_text("text")
    for heroes in ("en", "de", "ja"):
        catalog = root / legal_dates.TRANSLATIONS_REL / (heroes + ".json")
        dates = legal_dates.long_dates([heroes], ["2027-01-17", COMMON])[heroes]
        text = catalog.read_text(encoding="utf-8")
        catalog.write_text(text.replace(dates["2027-01-17"], dates[COMMON]), encoding="utf-8")
    planned = _plan(root, Targets())
    dated = next(m for m in planned.merges if m.document == "terms-of-service")
    assert dated.version == {**terms[1], "releaseDay": "2027-01-05"}
    assert planned.redone == []
    assert not [rel for rel in planned.unused if "terms-of-service" in rel and "2027" in rel]
    (root / rel).unlink()
    with pytest.raises(legal_dates.RefusedError, match=r"05\.de\.txt is missing here"):
        _plan(root, Targets())


def test_a_known_archive_that_is_missing_on_disk_is_restored_and_not_rendered_again(root) -> None:
    _dated_and_committed(root)
    (root / legal_dates.archive_rel("terms-of-service", "2027-01-05")).unlink()
    with pytest.raises(legal_dates.RefusedError, match="restore the file first"):
        _plan(root, Targets())
    # One git never knew was the tool's own, and the generator renders it.
    planned = _plan(root, Targets(), committed=False)
    assert "terms-of-service" in {m.document for m in planned.merges}


def test_git_knows_a_staged_and_a_committed_file_and_never_guesses(tmp_path) -> None:
    def git(*args: str) -> None:
        subprocess.run(["git", *args], cwd=tmp_path, check=True, capture_output=True)

    (tmp_path / "a").write_text("a")
    # No repository: git gives no plain answer, so the file counts as known.
    assert legal_dates.git_knows(tmp_path, "a")
    git("init", "-q")
    git("add", "a")
    git("-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "a", "--no-verify")
    (tmp_path / "new").write_text("n")
    assert not legal_dates.git_knows(tmp_path, "new")
    git("add", "new")
    assert legal_dates.git_knows(tmp_path, "new")
    git("rm", "-q", "--cached", "a")
    assert legal_dates.git_knows(tmp_path, "a")


def test_the_plan_writes_nothing_and_the_write_deletes_nothing(root) -> None:
    before = _snapshot(root)
    planned = _plan(root, Targets())
    assert _snapshot(root) == before
    ran: list[tuple[str, ...]] = []

    def run(_root: pathlib.Path, command: tuple[str, ...]) -> int:
        ran.append(command)
        return 0

    assert legal_dates.write(root, planned, run) is None
    assert ran == legal_dates.commands(planned)
    records = [c for c in ran if "scripts/gen/legal-translations.ts" in c]
    assert [c[c.index("--text") + 1] for c in records] == [m.document for m in planned.merges]
    assert ran[: len(records)] == records
    stamp = next(c for c in ran if "scripts/gen/i18n-stamp-keys.ts" in c)
    # The two changed date lines and nothing else: a wider prefix would hide other stale translations.
    assert [c for c in stamp if c.startswith("pages.")] == [
        "pages.termsOfService.hero.effectiveDate",
        "pages.acceptableUsePolicy.hero.effectiveDate",
    ]
    after = _snapshot(root)
    assert set(after) == set(before)
    assert {rel for rel in after if after[rel] != before[rel]} == set(planned.files)
    assert planned.unused == [
        "%s/%s.txt" % (legal_dates.ARCHIVE_REL, name)
        for name in (
            "terms-of-service-2026-12-17",
            "terms-of-service-2026-12-18",
            "acceptable-use-policy-2026-12-16",
        )
    ]
    # Once committed, the same day has nothing left to do; a release that slips moves the dates again.
    _generate(root)(root, ())
    assert _plan(root, Targets()).merges == []
    slipped = _plan(root, Targets(), datetime.date(2027, 1, 12))
    assert {m.version["effective"] for m in slipped.merges} == {"2027-02-16"}
    assert {m.version["releaseDay"] for m in slipped.merges} == {"2027-01-12"}
    assert slipped.merges[0].version["material"] is True


def test_a_failed_generator_is_reported(root) -> None:
    said = legal_dates.write(root, _plan(root, Targets()), lambda _r, _c: 1)
    assert "legal-translations.ts record --text terms-of-service" in (said or "")
    assert "ended with 1" in (said or "")


def test_the_common_date_keeps_the_promised_notice(root) -> None:
    assert legal_dates.COMMON_DAYS >= legal_notice.NOTICE_DAYS
    legal_dates.write(root, _plan(root, Targets()), lambda _r, _c: 0)
    assert legal_notice.region_refusal(root, "eu", Targets(), DAY) is None
    last = DAY + datetime.timedelta(days=legal_dates.COMMON_DAYS - legal_notice.NOTICE_DAYS)
    assert legal_notice.region_refusal(root, "eu", Targets(), last) is None
    assert legal_notice.region_refusal(root, "eu", Targets(), last + datetime.timedelta(1))


def test_the_real_texts_and_the_real_floor_can_be_dated() -> None:
    """The formats the tool edits are those of the tree: every language, every document, the constant."""
    root = paths.repo_root()
    manifest = json.loads(root.joinpath(*legal_notice.DOCUMENTS_REL).read_text(encoding="utf-8"))
    oldest = {d: e["versions"][0]["version"] for d, e in manifest["documents"].items()}

    def only_the_first(url: str) -> tuple[int, bytes]:
        if "/legal/archive/" in url:
            return (200 if any(url.endswith("%s-%s.txt" % i) for i in oldest.items()) else 404), b""
        body = [{"id": d, "versions": [{"version": v}]} for d, v in oldest.items()]
        return 200, json.dumps({"documents": body}).encode()

    day = datetime.date(2099, 1, 1)
    planned = legal_dates.plan(root, day, day, only_the_first)
    assert {m.document for m in planned.merges} == set(manifest["documents"])
    assert len([f for f in planned.files if f.startswith(legal_dates.TRANSLATIONS_REL)]) == len(
        set().union(*legal_dates.written_languages(root).values())
    )
    assert "'2099-02-05T00:00:00.000Z'" in planned.files[legal_dates.DORMANT_REL]
