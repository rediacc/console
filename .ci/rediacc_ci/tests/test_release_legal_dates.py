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
# The dated pages without a version: the first was changed for this release, the website shows the date of the other.
LONG_AGO = {"en": "February 1, 2026", "de": "1. Februar 2026", "ja": "2026年2月1日"}
PAGES = {
    "cookiePolicy": "cookie-policy",
    "telemetryPolicy": "telemetry-policy",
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
        for key in PAGES:
            day = days[0] if key == "cookiePolicy" else LONG_AGO[language]
            pages[key] = {"hero": {"title": key, "effectiveDate": label % day}}
        # An escape a JSON library would rewrite.
        text = json.dumps({"pages": pages}, indent=2, ensure_ascii=False).replace(
            "\u200b", "\\u200b"
        )
        put("%s/%s.json" % (legal_dates.TRANSLATIONS_REL, language), text + "\n")
    # A language without legal texts of its own: its readers get the English ones.
    put(legal_dates.TRANSLATIONS_REL + "/pl.json", '{\n  "pages": {}\n}\n')
    put(
        legal_dates.LEGAL_TEXTS_REL,
        json.dumps(
            {
                "texts": [
                    {"id": d, "at": "pages/" + key, "languages": ["de", "ja"]}
                    for d, key in (
                        *((d, key) for d, (key, _) in DOCUMENTS.items()),
                        *((page, key) for key, page in PAGES.items()),
                    )
                ]
            }
        ),
    )
    put(legal_dates.TRANSLATIONS_REL + "/.translation-hashes.json", "{}")
    put(legal_dates.DORMANT_REL, "// before\n" + FLOOR + "// after\n")
    for document, (_, versions) in DOCUMENTS.items():
        for v in versions:
            put("%s/%s-%s.txt" % (legal_dates.ARCHIVE_REL, document, v["version"]), "text")
    return tmp_path


def _site_page(url: str, dates: dict[str, str]) -> tuple[int, bytes] | None:
    """The English page of a text without a version, or None for another address. `dates` is {page: date}."""
    page = url.split("//")[1].partition("/en/")[2]
    if not page:
        return None
    date = dates.get(page, LONG_AGO["en"])
    line = '<p class="effective-date">Effective Date: %s</p>' % date
    return (200, ("<h1>x</h1>" + line).encode()) if date else (404, b"")


class Targets:
    """The public answers: what each region and the website serve, with an override per host."""

    # {page: the date the website shows}; an empty one for a page it does not have.
    dates: typing.ClassVar[dict[str, str]] = {}

    def __init__(self, **served: list[str]) -> None:
        self.served = {"eu": [PUBLIC], "us": [PUBLIC], "www": [PUBLIC], **served}
        self.broken: dict[str, tuple[int, bytes]] = {}

    def __call__(self, url: str) -> tuple[int, bytes]:
        host = "www" if "/legal/archive/" in url else url.split("//")[1].split(".", maxsplit=1)[0]
        if host in self.broken:
            return self.broken[host]
        page = _site_page(url, self.dates)
        if page:
            return page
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
    page = _site_page(url, {"cookie-policy": HEROES["en"][1][0]})
    if page:
        return page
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
    if url.endswith(legal_notice.TERMS_PATH):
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


def test_the_text_that_was_public_before_the_document_had_versions_keeps_its_version(root) -> None:
    """The Refund Policy: its page is years old, and no target has ever heard of its versions."""

    def get(url: str) -> tuple[int, bytes]:
        page = _site_page(url, {"acceptable-use-policy": "November 11, 2026"})
        return page or _without_aup(url)

    planned = _plan(root, get)
    manifest = planned.files[".ci/config/legal-documents.json"]
    assert _versions(manifest, "acceptable-use-policy") == [
        DOCUMENTS["acceptable-use-policy"][1][0],
        {
            "version": "2027-01-05",
            "effective": COMMON,
            "material": False,
            "releaseDay": "2027-01-05",
        },
    ]
    assert legal_dates.archive_rel("acceptable-use-policy", PUBLIC) not in planned.unused


@pytest.mark.parametrize("answer", [(503, b""), (200, b"<html>")])
def test_a_new_document_whose_page_cannot_be_read_refuses(root, answer) -> None:
    def get(url: str) -> tuple[int, bytes]:
        return answer if url.endswith("/en/acceptable-use-policy") else _without_aup(url)

    with pytest.raises(legal_dates.RefusedError, match="could not be read"):
        _plan(root, get)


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


def test_only_a_whole_date_is_replaced() -> None:
    """Every language of the website: the 8th does not stand in the 18th or the 28th, whatever comes before the day."""
    root = paths.repo_root()
    languages = [f.stem for f in (root / legal_dates.TRANSLATIONS_REL).glob("[a-z]*.json")]
    days = ["2027-01-08", "2027-01-18", "2027-01-28", COMMON]
    dates = legal_dates.long_dates(languages, days)

    def catalog(line: str) -> str:
        pages = {"pages": {"termsOfService": {"hero": {"effectiveDate": line}}}}
        return json.dumps(pages, indent=2, ensure_ascii=False)

    ends_alike = set()
    for language in languages:
        eighth, *others, new = dates[language].values()
        # With a space, without one, and between the marks of a text from right to left.
        for frame in ("X: %s", "X：%s", "\u200f%s\u200f"):
            done = legal_dates.with_hero_date(
                catalog(frame % eighth), "termsOfService", eighth, new, language
            )
            assert done == catalog(frame % new)
            for other in others:
                if eighth in other:
                    ends_alike.add(language)
                with pytest.raises(legal_dates.RefusedError, match="and not the declared"):
                    legal_dates.with_hero_date(
                        catalog(frame % other), "termsOfService", eighth, new, language
                    )
    assert {"de", "ar", "th"} <= ends_alike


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
    assert [c[c.index("--text") + 1] for c in records] == [
        *(m.document for m in planned.merges),
        "cookie-policy",
    ]
    assert ran[: len(records)] == records
    stamp = next(c for c in ran if "scripts/gen/i18n-stamp-keys.ts" in c)
    # The three changed date lines and nothing else: a wider prefix would hide other stale translations.
    assert [c for c in stamp if c.startswith("pages.")] == [
        "pages.termsOfService.hero.effectiveDate",
        "pages.acceptableUsePolicy.hero.effectiveDate",
        "pages.cookiePolicy.hero.effectiveDate",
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
    catalog = json.loads((root / legal_dates.TRANSLATIONS_REL / "en.json").read_text("utf-8"))
    used = {v["effective"] for e in manifest["documents"].values() for v in e["versions"]}
    versions = legal_dates.long_dates(["en"], sorted(used))["en"].values()
    lines = {
        page: catalog["pages"][key]["hero"]["effectiveDate"].removeprefix("Effective Date: ")
        for key, page in PAGES.items()
    }
    # A page that changed on a day of its own shows that day on the website already.
    alone = {page: line for page, line in lines.items() if line not in versions}

    def only_the_first(url: str) -> tuple[int, bytes]:
        page = _site_page(url, alone)
        if page:
            return page
        if "/legal/archive/" in url:
            return (200 if any(url.endswith("%s-%s.txt" % i) for i in oldest.items()) else 404), b""
        body = [{"id": d, "versions": [{"version": v}]} for d, v in oldest.items()]
        return 200, json.dumps({"documents": body}).encode()

    day = datetime.date(2099, 1, 1)
    planned = legal_dates.plan(root, day, day, only_the_first)
    assert {m.document for m in planned.merges} == set(manifest["documents"])
    assert {p.text for p in planned.pages} == set(PAGES.values()) - set(alone)
    for file in planned.files:
        if file.startswith(legal_dates.TRANSLATIONS_REL):
            heroes = json.loads(planned.files[file])["pages"]
            for p in planned.pages:
                line = heroes[p.catalog_key]["hero"]["effectiveDate"]
                assert "2099" in line, (file, line)
    assert len([f for f in planned.files if f.startswith(legal_dates.TRANSLATIONS_REL)]) == len(
        set().union(*legal_dates.written_languages(root).values())
    )
    assert "'2099-02-05T00:00:00.000Z'" in planned.files[legal_dates.DORMANT_REL]


def test_every_dated_page_of_the_tree_is_declared() -> None:
    root = paths.repo_root()
    manifest = json.loads(root.joinpath(*legal_notice.DOCUMENTS_REL).read_text(encoding="utf-8"))
    catalog = json.loads((root / legal_dates.TRANSLATIONS_REL / "en.json").read_text("utf-8"))
    dated = set(legal_dates.dated_heroes(catalog["pages"]))
    keys = {e["catalogKey"] for e in manifest["documents"].values()}
    assert legal_dates.undeclared_pages(catalog["pages"], manifest) == []
    # Every declared page is found, so the search sees the form the pages have.
    assert dated == keys | set(PAGES)
    assert set(PAGES) == set(legal_dates.VERSIONLESS_PAGES)
    # The line the website is read by.
    component = root / "packages/www/src/components/LegalDocument.astro"
    assert '<p class="effective-date">{text(' in component.read_text(encoding="utf-8")


def _set_date(root: pathlib.Path, key: str, dates: dict[str, str]) -> None:
    for language, date in dates.items():
        file = root / legal_dates.TRANSLATIONS_REL / (language + ".json")
        text = file.read_text(encoding="utf-8")
        old = json.loads(text)["pages"][key]["hero"]["effectiveDate"]
        line = '"title": "%s",\n        "effectiveDate": "%%s"' % key
        assert text.count(line % old) == 1
        file.write_text(text.replace(line % old, line % (HEROES[language][0] % date)), "utf-8")


def _dates_of(files: dict[str, str], key: str) -> list[str]:
    return [
        json.loads(files["%s/%s.json" % (legal_dates.TRANSLATIONS_REL, language)])["pages"][key][
            "hero"
        ]["effectiveDate"]
        for language in HEROES
    ]


NEW_LINES = [
    "Effective Date: February 9, 2027",
    "Gültig ab: 9. Februar 2027",
    "発効日：2027年2月9日",
]


def test_a_page_without_a_version_moves_with_the_documents(root) -> None:
    planned = _plan(root, Targets())
    assert planned.pages == [("cookie-policy", "cookiePolicy", "2027-01-17", COMMON)]
    assert _dates_of(planned.files, "cookiePolicy") == NEW_LINES
    said = [line for line in legal_dates.describe(planned) if "cookie-policy" in line]
    assert said == [
        "cookie-policy: a page without a version, effective 2027-02-09 instead of 2027-01-17"
    ]


def test_a_page_with_the_date_of_an_older_merged_version_moves_as_well(root) -> None:
    """The Terms got a further version after the page was changed."""
    _set_date(root, "cookiePolicy", {"en": "January 16, 2027"})
    with pytest.raises(legal_dates.RefusedError, match=r"de\.json: pages\.cookiePolicy"):
        _plan(root, Targets())
    _set_date(root, "cookiePolicy", {"de": "16. Januar 2027", "ja": "2027年1月16日"})
    assert _dates_of(_plan(root, Targets()).files, "cookiePolicy") == NEW_LINES


def test_a_page_whose_date_is_public_stays(root) -> None:
    old = [label % LONG_AGO[language] for language, (label, _) in HEROES.items()]
    planned = _plan(root, Targets())
    assert _dates_of(planned.files, "telemetryPolicy") == old
    assert "telemetry-policy" not in str(legal_dates.commands(planned))
    # Also with the date of a merged version: a small correction can take effect on the day of a public text.
    get = Targets()
    get.dates = {"cookie-policy": "January 17, 2027"}
    planned = _plan(root, get)
    assert planned.pages == []
    assert _dates_of(planned.files, "cookiePolicy") == [
        label % days[0] for label, days in HEROES.values()
    ]


@pytest.mark.parametrize("public", ["February 1, 2026", ""])
def test_an_unpublished_page_with_a_date_of_no_version_refuses(root, public) -> None:
    _set_date(root, "cookiePolicy", {"en": "January 20, 2027"})
    get = Targets()
    get.dates = {"cookie-policy": public}
    with pytest.raises(
        legal_dates.RefusedError,
        match=r"pages\.cookiePolicy has the date 'January 20, 2027'.*December 16, 2026, January 16, 2027, January 17, 2027",
    ):
        _plan(root, get)


def test_a_page_left_behind_is_refused_when_every_document_has_its_date(root) -> None:
    _dated_and_committed(root)
    assert _plan(root, Targets()).merges == []
    _set_date(root, "cookiePolicy", {"en": "January 17, 2027"})
    with pytest.raises(legal_dates.RefusedError, match=r"pages\.cookiePolicy has the date"):
        _plan(root, Targets())
    _set_date(root, "cookiePolicy", {"en": "February 9, 2027", "de": "17. Januar 2027"})
    with pytest.raises(legal_dates.RefusedError, match=r"de\.json: pages\.cookiePolicy"):
        _plan(root, Targets())


def test_a_second_run_leaves_the_page_and_a_later_day_moves_it_again(root) -> None:
    legal_dates.write(root, _plan(root, Targets(), committed=False), _generate(root))
    before = _snapshot(root)
    # Not committed yet: the archives are rendered again, and the record of the page is written again with them.
    again = _plan(root, Targets(), committed=False)
    assert again.pages == [("cookie-policy", "cookiePolicy", COMMON, COMMON)]
    assert not [line for line in legal_dates.describe(again) if "cookie-policy" in line]
    legal_dates.write(root, again, _generate(root))
    assert _snapshot(root) == before
    # Committed: nothing is left to do.
    assert _plan(root, Targets()) == ([], [], {}, [], [])
    later = _plan(root, Targets(), datetime.date(2027, 1, 12))
    assert later.pages == [("cookie-policy", "cookiePolicy", COMMON, "2027-02-16")]
    assert _dates_of(later.files, "cookiePolicy")[0] == "Effective Date: February 16, 2027"


ALL_PUBLIC = [PUBLIC, "2026-12-16", "2026-12-17", "2026-12-18"]


def test_a_page_left_behind_is_refused_when_every_document_is_public(root) -> None:
    """Nothing is merged, so no document would say it."""
    _set_date(root, "cookiePolicy", {"en": "January 20, 2027"})
    with pytest.raises(
        legal_dates.RefusedError, match=r"pages\.cookiePolicy has .* February 9, 2027"
    ):
        _plan(root, Targets(eu=ALL_PUBLIC))
    # The date of an old version is no date of the texts that went out last.
    _set_date(root, "cookiePolicy", {"en": "January 16, 2027"})
    with pytest.raises(legal_dates.RefusedError, match=r"pages\.cookiePolicy has the date"):
        _plan(root, Targets(eu=ALL_PUBLIC))
    # The page on its own release, once the website shows it, and with the date of this one.
    get = Targets(eu=ALL_PUBLIC)
    get.dates = {"cookie-policy": "January 16, 2027"}
    assert _plan(root, get) == ([], [], {}, [], [])
    _set_date(
        root,
        "cookiePolicy",
        {"en": "February 9, 2027", "de": "9. Februar 2027", "ja": "2027年2月9日"},
    )
    assert _plan(root, Targets(eu=ALL_PUBLIC)) == ([], [], {}, [], [])


def test_a_release_that_is_public_moves_no_page(root) -> None:
    """Also while the website is still behind the regions and shows the old date of the page."""
    assert _plan(root, Targets(eu=ALL_PUBLIC)) == (
        [],
        [],
        {},
        [],
        [],
    )


@pytest.mark.parametrize("public", [[PUBLIC], ALL_PUBLIC])
@pytest.mark.parametrize("hero", [{"effectiveDate": "soon"}, {"note": "As of March 3, 2027"}])
def test_a_dated_page_that_no_list_names_refuses(root, hero, public) -> None:
    file = root / legal_dates.TRANSLATIONS_REL / "en.json"
    catalog = json.loads(file.read_text(encoding="utf-8"))
    catalog["pages"]["group"] = {"newPolicy": {"hero": hero}}
    file.write_text(json.dumps(catalog, indent=2, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(legal_dates.RefusedError, match=r"pages\.group\.newPolicy has a date"):
        _plan(root, Targets(eu=public))


def test_a_declared_page_that_is_gone_refuses(root, monkeypatch) -> None:
    monkeypatch.setitem(legal_dates.VERSIONLESS_PAGES, "gonePolicy", "a page of the past")
    with pytest.raises(legal_dates.RefusedError, match=r"names pages\.gonePolicy"):
        _plan(root, Targets())


@pytest.mark.parametrize("answer", [(503, b""), (200, b"<html>")])
def test_a_page_the_website_does_not_answer_for_refuses(root, answer) -> None:
    def get(url: str) -> tuple[int, bytes]:
        return answer if url.endswith("/en/cookie-policy") else Targets()(url)

    with pytest.raises(legal_dates.RefusedError, match="could not be read"):
        _plan(root, get)


def test_a_page_that_got_the_new_date_by_hand_is_right_as_it_is(root) -> None:
    _set_date(
        root,
        "cookiePolicy",
        {"en": "February 9, 2027", "de": "9. Februar 2027", "ja": "2027年2月9日"},
    )
    planned = _plan(root, Targets())
    assert planned.pages == [("cookie-policy", "cookiePolicy", COMMON, COMMON)]
    assert _dates_of(planned.files, "cookiePolicy") == NEW_LINES
