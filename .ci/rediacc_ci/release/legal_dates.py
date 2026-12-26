"""Give every legal version that is not public yet one common effective date, on the day of the release.

    PYTHONPATH=.ci python3 -m rediacc_ci.release.legal_dates --release-day YYYY-MM-DD [--write]

THE DECISION (operator, 2026-12-24). The notice of a material change starts with the release, so its dates are set when the release day is known and not when the text is written. All unpublished versions of a document become one: its version is the release day, it takes effect COMMON_DAYS later, and it is material when any of the merged ones was. The version also carries the release day itself (`releaseDay`): a server mails its accounts only about a version that has one and whose day has come, so a draft is never mailed, whatever server runs it. A customer then gets one mail per changed document and accepts the Terms once.

WHAT COUNTS AS UNPUBLISHED is read from the targets and never from the tree: a version is public once any region's account server or the website serves it. A document can get its first versions after its page: while no target serves any of them, the version whose date the website shows on that page is public, so the old text keeps its archive. An answer that cannot be read is a refusal. The readers are those of `legal_notice`, which refuses the release when these dates leave less than its thirty days.

WHAT --write CHANGES: the versions in `.ci/config/legal-documents.json`, the effective date at the top of each changed document in every language, DORMANT_NOTICE_FLOOR (the dormancy clauses of the Terms and the Privacy Policy take effect with them), and what the generators make of that. The rest of the text is not touched. Without --write it only prints the plan. A release that slips is run again with the new day.

PAGES WITHOUT A VERSION. VERSIONLESS_PAGES have an effective date and no entry in the manifest. Such a page belongs to the release when the website does not show its date yet. It then moves with the documents, and its date must be that of a merged version: with any other date the program refuses. A page whose date the website shows already is public and stays, also when a merged version has the same date. So does one with the date of the newest public version of a document: it went out with it, and the website follows the regions. All of this is judged also when no document is unpublished. A dated page that neither the manifest nor VERSIONLESS_PAGES names is a refusal.

ARCHIVES. A merged version leaves the manifest, so its archive file is no longer used. The files are listed and never deleted here: that is a separate step after the operator's yes. One file is the tool's own to replace: the archive of the same release day from an earlier run, while git does not know it and no target serves it. A second run after a change of the text removes it, so the generator renders it again.
"""

from __future__ import annotations

import argparse
import datetime
import html
import json
import re
import subprocess
import sys
import typing

from rediacc_ci import log, paths
from rediacc_ci.dev import git_bounded
from rediacc_ci.release import legal_notice
from rediacc_ci.well_known import SITE_ORIGIN

if typing.TYPE_CHECKING:
    import pathlib

COMMON_DAYS = 35
TRANSLATIONS_REL = "packages/www/src/i18n/translations"
ARCHIVE_REL = "packages/www/public/legal/archive"
LEGAL_TEXTS_REL = ".ci/config/legal-texts.json"
DORMANT_REL = "private/account/src/services/account-lifecycle/dormant.service.ts"
FLOOR_RE = re.compile(r"(export const DORMANT_NOTICE_FLOOR = ')[^']+(';)")
# The two texts that carry the dormancy clauses.
FLOOR_DOCUMENTS = ("terms-of-service", "privacy-policy")
# The dated legal pages that the manifest does not name: {key under `pages.`: why it has no version}. The page of the website has the name of the text in LEGAL_TEXTS_REL.
VERSIONLESS_PAGES = {
    "cookiePolicy": "the Privacy Policy names it for the list of cookies; nobody accepts it",
    "telemetryPolicy": "the Terms and the Privacy Policy name it for the details; nobody accepts it alone",
}
DATE_KEYS = ("effectiveDate", "lastUpdated")
ENGLISH_DATE = re.compile(r"\b[A-Z][a-z]+ \d{1,2}, \d{4}\b|\b\d{4}-\d{2}-\d{2}\b")
# The date line as LegalDocument.astro renders it.
SITE_DATE = re.compile(r'<p class="effective-date"[^>]*>([^<]*)</p>')
# The long date of each language, as the heroes write it: {language: {day: text}}.
DATES_JS = """
const [languages, days] = JSON.parse(process.argv[1]);
const text = (l, d) => new Intl.DateTimeFormat(`${l}-u-ca-gregory-nu-latn`, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
console.log(JSON.stringify(Object.fromEntries(languages.map((l) => [l, Object.fromEntries(days.map((d) => [d, text(l, d)]))]))));
"""


class RefusedError(Exception):
    """The dates cannot be set; nothing was written."""


class Merge(typing.NamedTuple):
    document: str
    catalog_key: str
    replaced: list[dict[str, typing.Any]]
    version: dict[str, typing.Any]


class DatedPage(typing.NamedTuple):
    """A page without a version that belongs to the release; both days are the same once it has the new date."""

    text: str
    catalog_key: str
    old: str
    new: str


class Plan(typing.NamedTuple):
    merges: list[Merge]
    pages: list[DatedPage]
    files: dict[str, str]
    unused: list[str]
    # Archives of an earlier run for the same day, removed by a --write and rendered again.
    redone: list[str]


def public_reader(
    root: pathlib.Path, get: legal_notice.Fetch
) -> typing.Callable[[legal_notice.Version], bool]:
    """Whether any region or the website serves a version. A no needs an answer from every target."""
    regions = json.loads((root / legal_notice.REGIONS_REL).read_text(encoding="utf-8"))["regions"]
    if not regions:
        raise RefusedError("%s names no region" % legal_notice.REGIONS_REL)
    targets = [legal_notice.region_serves("https://" + r["domain"], get) for r in regions]
    targets.append(legal_notice.site_serves(SITE_ORIGIN, get))
    return lambda version: any(serves(version) for serves in targets)


def merge_document(
    document: str,
    entry: dict[str, typing.Any],
    is_public: typing.Callable[[legal_notice.Version], bool],
    day: datetime.date,
    shown_day: typing.Callable[[str], str | None],
) -> Merge | None:
    """The one version that replaces the unpublished ones, or None when there is nothing to change."""
    versions = entry["versions"]
    public = [
        is_public(legal_notice.Version(document, v["version"], v["effective"])) for v in versions
    ]
    if not any(public):
        # The page can be older than its versions.
        shown = shown_day(entry["page"])
        public = [v["effective"] == shown for v in versions]
    # A document no target serves and no page shows is a new one: all its versions are unpublished.
    published = len(public) - public[::-1].index(True) if any(public) else 0
    if not all(public[:published]):
        missing = versions[public.index(False)]["version"]
        raise RefusedError(
            "%s %s is served nowhere although the later %s is public: settle that by hand first"
            % (document, missing, versions[published - 1]["version"])
        )
    replaced = versions[published:]
    if not replaced:
        return None
    version = {
        "version": day.isoformat(),
        "effective": (day + datetime.timedelta(days=COMMON_DAYS)).isoformat(),
        "material": any(v["material"] for v in replaced),
        "releaseDay": day.isoformat(),
    }
    # The newest text goes on: the country it is written for, and the languages an order can rest on. The generator archives those again and fills the hashes.
    newest = replaced[-1]
    if "seller" in newest:
        version["seller"] = newest["seller"]
    if newest.get("translations"):
        version["translations"] = dict.fromkeys(newest["translations"], "")
    if published and version["version"] <= versions[published - 1]["version"]:
        raise RefusedError(
            "%s: the release day %s does not follow the public version %s"
            % (document, version["version"], versions[published - 1]["version"])
        )
    return Merge(document, entry["catalogKey"], replaced, version)


def git_knows(root: pathlib.Path, rel: str) -> bool:
    """Whether a file is in the index or in the last commit. Only a plain no from git counts as no."""
    listed = git_bounded.run(
        ["git", "ls-files", "--", rel], cwd=root, capture_output=True, text=True
    )
    committed = git_bounded.run(
        ["git", "ls-tree", "--name-only", "HEAD", "--", rel],
        cwd=root,
        capture_output=True,
        text=True,
    )
    answers = (listed, committed)
    return any(a.returncode != 0 or a.stdout.strip() for a in answers)


def long_dates(languages: list[str], days: list[str]) -> dict[str, dict[str, str]]:
    done = subprocess.run(
        ["node", "-e", DATES_JS, json.dumps([languages, days])],
        capture_output=True,
        text=True,
        check=False,
    )
    if done.returncode != 0:
        raise RefusedError("node could not write the long dates: %s" % done.stderr.strip())
    return json.loads(done.stdout)


def with_hero_date(text: str, catalog_key: str, old: str, new: str, where: str) -> str:
    """The catalog text with the effective date of one document replaced, and nothing else."""
    before = json.loads(text)
    hero = before["pages"][catalog_key]["hero"]
    # The whole date and not the end of another one: "8. Januar 2027" also stands in "28. Januar 2027".
    whole = re.compile(r"(?<!\d)%s(?!\d)" % re.escape(old))
    if len(whole.findall(hero["effectiveDate"])) != 1:
        raise RefusedError(
            "%s: pages.%s.hero.effectiveDate reads '%s' and not the declared '%s'"
            % (where, catalog_key, hero["effectiveDate"], old)
        )
    hero["effectiveDate"] = whole.sub(lambda _: new, hero["effectiveDate"])
    # Edited in place: a catalog written back through a JSON library changes escapes all over the file.
    section = re.search(r'^    "%s": \{$' % re.escape(catalog_key), text, re.MULTILINE)
    line = section and re.compile(r'^ +"effectiveDate": ".*$', re.MULTILINE).search(
        text, section.end()
    )
    if not line:
        raise RefusedError("%s: pages.%s has no effective date line" % (where, catalog_key))
    out = text[: line.start()] + whole.sub(lambda _: new, line.group()) + text[line.end() :]
    if json.loads(out) != before:
        raise RefusedError(
            "%s: the date of pages.%s could not be edited alone" % (where, catalog_key)
        )
    return out


def archive_rel(document: str, version: str, language: str = "en") -> str:
    suffix = "" if language == "en" else ".%s" % language
    return "%s/%s-%s%s.txt" % (ARCHIVE_REL, document, version, suffix)


def archive_rels(document: str, version: dict[str, typing.Any]) -> list[str]:
    """The archived text of a version and those of its translations."""
    languages = ["en", *version.get("translations", {})]
    return [archive_rel(document, version["version"], language) for language in languages]


def listed_texts(root: pathlib.Path) -> list[dict[str, typing.Any]]:
    return json.loads((root / LEGAL_TEXTS_REL).read_text(encoding="utf-8"))["texts"]


def written_languages(root: pathlib.Path) -> dict[str, set[str]]:
    """Which languages have a text of their own, per document. A language that a document does not name shows the English one and has no date line."""
    return {text["id"]: {"en", *text["languages"]} for text in listed_texts(root)}


def dated_heroes(node: typing.Any, path: str = "") -> typing.Iterator[str]:
    """The keys under `pages.` of every English page with a date in its hero."""
    if not isinstance(node, dict):
        return
    hero = node.get("hero")
    if isinstance(hero, dict) and any(
        key in DATE_KEYS or (isinstance(value, str) and ENGLISH_DATE.search(value))
        for key, value in hero.items()
    ):
        yield path
    for key, value in node.items():
        yield from dated_heroes(value, "%s.%s" % (path, key) if path else key)


def undeclared_pages(pages: dict[str, typing.Any], manifest: dict[str, typing.Any]) -> list[str]:
    """The dated pages that have no version and are not in VERSIONLESS_PAGES either."""
    declared = {entry["catalogKey"] for entry in manifest["documents"].values()}
    return [key for key in dated_heroes(pages) if key not in declared | VERSIONLESS_PAGES.keys()]


def site_date_line(page: str, get: legal_notice.Fetch) -> str:
    """The date line the website shows on an English page; empty for a page it does not have."""
    url = "%s/en/%s" % (SITE_ORIGIN, page)
    status, body = get(url)
    if status == 404:
        return ""
    line = SITE_DATE.search(body.decode("utf-8", "replace"))
    if status != 200 or not line or not ENGLISH_DATE.search(line[1]):
        raise legal_notice.UnreadableError("%s answered %d without a date line" % (url, status))
    return html.unescape(line[1])


def site_day(page: str, get: legal_notice.Fetch) -> str | None:
    """The day of that line, YYYY-MM-DD."""
    found = ENGLISH_DATE.search(site_date_line(page, get))
    if not found:
        return None
    try:
        # A day has no zone; the zone is only named so that no reader takes the local one.
        day = datetime.datetime.strptime(found[0] + " +0000", "%B %d, %Y %z")
        return day.date().isoformat()
    except ValueError:
        raise legal_notice.UnreadableError("%s shows the date '%s'" % (page, found[0])) from None


def pages_of_release(
    root: pathlib.Path,
    pages: dict[str, typing.Any],
    new: str,
    merged: list[str],
    public: list[str],
    english: dict[str, str],
    get: legal_notice.Fetch,
) -> list[DatedPage]:
    """The pages without a version that belong to this release. `new`, `merged` and `public` are effective days: of this release, of the merged versions, and of the newest public version of each document. `english` is {day: long date}."""
    texts = {text.get("at"): text["id"] for text in listed_texts(root)}
    found: list[DatedPage] = []
    for key in VERSIONLESS_PAGES:
        text = texts.get("pages/" + key)
        line = pages.get(key, {}).get("hero", {}).get("effectiveDate", "")
        shown = ENGLISH_DATE.search(line)
        if not text or not shown:
            raise RefusedError(
                "VERSIONLESS_PAGES names pages.%s, but %s"
                % (
                    key,
                    "its English text has no effective date"
                    if text
                    else "%s does not list it" % LEGAL_TEXTS_REL,
                )
            )
        # The new day comes first: a page that has it was moved by an earlier run.
        old = next((day for day in (new, *merged) if english[day] == shown[0]), None)
        if old != new and shown[0] in site_date_line(text, get):
            continue
        if old is None:
            if shown[0] in [english[day] for day in public]:
                continue
            raise RefusedError(
                "pages.%s has the date '%s'. The website does not show it yet, so the page belongs to this release, but no unpublished version has this date (%s). Give the page the date of the texts it was changed with, or the one of this release, %s"
                % (
                    key,
                    shown[0],
                    "they have " + ", ".join(english[day] for day in merged)
                    if merged
                    else "every version is public",
                    english[new],
                )
            )
        found.append(DatedPage(text, key, old, new))
    return found


def settle_archives(
    root: pathlib.Path,
    merges: list[Merge],
    is_public: typing.Callable[[legal_notice.Version], bool],
    known: typing.Callable[[pathlib.Path, str], bool],
) -> tuple[list[Merge], list[str]]:
    """The merges with work left, and the archives of an earlier run for this day that are rendered again."""
    left: list[Merge] = []
    redone: list[str] = []
    for m in merges:
        rels = archive_rels(m.document, m.version)
        old = m.replaced[0]
        # The archive shows the version and its date and not the release day, which can be added beside it. The hashes of the translations are the generator's.
        wanted = {k: v for k, v in m.version.items() if k not in ("releaseDay", "translations")}
        dated = len(m.replaced) == 1 and wanted.items() <= old.items()
        public = is_public(
            legal_notice.Version(m.document, m.version["version"], m.version["effective"])
        )
        there = [rel for rel in rels if (root / rel).exists()]
        kept = [rel for rel in rels if public or known(root, rel)]
        lost = [rel for rel in kept if rel not in there]
        if dated and lost:
            raise RefusedError(
                "%s is missing here, and git knows it or a target serves it. An archive is never rewritten: restore the file first"
                % lost[0]
            )
        if there and not kept:
            redone += there
        elif there and not dated:
            raise RefusedError(
                "%s exists already with another text or date, and git knows it or a target serves it. An archive is never rewritten: take another release day"
                % next((rel for rel in there if rel in kept), kept[0])
            )
        elif there:
            if old.get("releaseDay") != m.version["releaseDay"]:
                hashes = {k: old[k] for k in ("translations",) if k in old}
                left.append(m._replace(version={**old, **m.version, **hashes}))
            continue
        left.append(m)
    return left, redone


def plan(
    root: pathlib.Path,
    day: datetime.date,
    today: datetime.date,
    get: legal_notice.Fetch = legal_notice.fetch,
    known: typing.Callable[[pathlib.Path, str], bool] = git_knows,
) -> Plan:
    """Everything a --write would change by itself, computed before the first byte is written."""
    if day < today:
        raise RefusedError("the release day %s is in the past" % day)
    manifest_file = root.joinpath(*legal_notice.DOCUMENTS_REL)
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    try:
        is_public = public_reader(root, get)
        documents = manifest["documents"]
        if not any(
            is_public(legal_notice.Version(document, v["version"], v["effective"]))
            for document, entry in documents.items()
            for v in entry["versions"]
        ):
            raise RefusedError(
                "no target serves any declared version, so what is public cannot be judged"
            )
        found = [
            merge_document(document, entry, is_public, day, lambda page: site_day(page, get))
            for document, entry in documents.items()
        ]
        unpublished = [m for m in found if m]
        merges, redone = settle_archives(root, unpublished, is_public, known)

        catalogs = {
            f.stem: f
            for f in sorted((root / TRANSLATIONS_REL).glob("*.json"))
            if not f.name.startswith(".")
        }
        if "en" not in catalogs:
            raise RefusedError("%s has no en.json" % TRANSLATIONS_REL)
        english = json.loads(catalogs["en"].read_text(encoding="utf-8"))["pages"]
        undeclared = undeclared_pages(english, manifest)
        if undeclared:
            raise RefusedError(
                "pages.%s has a date and no version, so it would keep the date when the release moves. Add it to VERSIONLESS_PAGES in rediacc_ci/release/legal_dates.py or to %s"
                % (", pages.".join(undeclared), "/".join(legal_notice.DOCUMENTS_REL))
            )
        new = (day + datetime.timedelta(days=COMMON_DAYS)).isoformat()
        replaced = [v for m in unpublished for v in m.replaced]
        merged = sorted({v["effective"] for v in replaced})
        kept = [[v for v in e["versions"] if v not in replaced] for e in documents.values()]
        public = sorted({versions[-1]["effective"] for versions in kept if versions})
        dates = long_dates(list(catalogs), sorted({new, *merged, *public}))
        # Judged also when every document has its dates, or when all of them are public: a page left behind is found then as well.
        pages = pages_of_release(root, english, new, merged, public, dates["en"], get)
    except legal_notice.UnreadableError as exc:
        raise RefusedError("which legal texts are public could not be read: %s" % exc) from None

    files: dict[str, str] = {}
    for m in merges:
        entry = manifest["documents"][m.document]
        entry["versions"] = [v for v in entry["versions"] if v not in m.replaced] + [m.version]
    files["/".join(legal_notice.DOCUMENTS_REL)] = (
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    )

    # Text, catalog key, old and new effective day of every date line of this release.
    lines = [
        (m.document, m.catalog_key, m.replaced[-1]["effective"], m.version["effective"])
        for m in merges
    ]
    lines += pages
    written = written_languages(root)
    for language, file in catalogs.items():
        rel = "%s/%s" % (TRANSLATIONS_REL, file.name)
        with file.open(encoding="utf-8", newline="") as handle:
            text = handle.read()
        own = [line for line in lines if language in written[line[0]]]
        for _, key, old, new in own:
            text = with_hero_date(text, key, dates[language][old], dates[language][new], rel)
        if own:
            files[rel] = text
    if not merges:
        # The pages have the new date as well, in every language.
        return Plan([], [], {}, [], [])

    floor = [m for m in merges if m.document in FLOOR_DOCUMENTS]
    if floor:
        source = root / DORMANT_REL
        if not source.is_file():
            raise RefusedError(
                "%s is missing: check out the private/account submodule" % DORMANT_REL
            )
        text, count = FLOOR_RE.subn(
            r"\g<1>%sT00:00:00.000Z\g<2>" % floor[0].version["effective"],
            source.read_text(encoding="utf-8"),
        )
        if count != 1:
            raise RefusedError("%s declares DORMANT_NOTICE_FLOOR %d times" % (DORMANT_REL, count))
        files[DORMANT_REL] = text

    unused = [
        rel
        for m in merges
        for v in m.replaced
        for rel in archive_rels(m.document, v)
        if rel not in archive_rels(m.document, m.version)
        and rel not in redone
        and (root / rel).exists()
    ]
    return Plan(merges, pages, files, unused, redone)


def commands(planned: Plan) -> list[tuple[str, ...]]:
    """The generators and the gates that follow the edit. The record and the stamp say that each language's new date was written with the English one, and only for the documents and date lines this run changed. The record comes first: without it the translations count as out of date, and the generator would leave them out."""
    dated = [(m.document, m.catalog_key) for m in planned.merges]
    dated += [(p.text, p.catalog_key) for p in planned.pages]
    keys = ["pages.%s.hero.effectiveDate" % key for _, key in dated]
    stamp = [part for key in keys for part in ("--prefix", key)]
    record = ("npx", "tsx", "scripts/gen/legal-translations.ts", "record")
    return [
        *(
            (*record, "--text", text, "--reader", "rediacc_ci.release.legal_dates")
            for text, _ in dated
        ),
        ("npx", "tsx", "scripts/gen/gen-legal.ts", "--write"),
        ("npx", "tsx", "scripts/gen/generate-translation-hashes.ts"),
        ("npx", "tsx", "scripts/gen/i18n-stamp-keys.ts", *stamp, "--restamp", "--write"),
        ("npx", "tsx", "scripts/gates/check-terms-version.ts"),
        ("npx", "tsx", "scripts/gates/check-legal-translations.ts"),
    ]


def run_command(root: pathlib.Path, command: tuple[str, ...]) -> int:
    return subprocess.run(command, cwd=root, check=False).returncode


def write(
    root: pathlib.Path,
    planned: Plan,
    run: typing.Callable[[pathlib.Path, tuple[str, ...]], int] = run_command,
) -> str | None:
    """Write the planned files, then run the generators and the gate that holds text, manifest and archives together. None, or what failed."""
    for rel in planned.redone:
        (root / rel).unlink()
    for rel, text in planned.files.items():
        with (root / rel).open("w", encoding="utf-8", newline="") as handle:
            handle.write(text)
    for command in commands(planned):
        rc = run(root, command)
        if rc != 0:
            return "`%s` ended with %d. The dates are written, the step has to pass" % (
                " ".join(command),
                rc,
            )
    return None


def describe(planned: Plan) -> list[str]:
    lines = [
        "%s: %s become %s, effective %s, %s"
        % (
            m.document,
            ", ".join(v["version"] for v in m.replaced),
            m.version["version"],
            m.version["effective"],
            "material" if m.version["material"] else "not material",
        )
        for m in planned.merges
    ]
    lines += [
        "%s: a page without a version, effective %s instead of %s" % (p.text, p.new, p.old)
        for p in planned.pages
        if p.old != p.new
    ]
    lines += ["file to change: %s" % rel for rel in planned.files]
    lines += [
        "archive of an earlier run for this day, rendered again: %s" % rel for rel in planned.redone
    ]
    if planned.unused:
        lines.append("archive files that are no longer used, not deleted here:")
        lines += ["  %s" % rel for rel in planned.unused]
    return lines


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        prog="legal-dates",
        description="Set the common effective date of the unpublished legal versions",
    )
    parser.add_argument("--release-day", type=datetime.date.fromisoformat, required=True)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    root = paths.repo_root()
    try:
        planned = plan(root, args.release_day, datetime.datetime.now(datetime.UTC).date())
    except RefusedError as exc:
        log.error("%s. Nothing was written" % exc)
        return 1
    if not planned.merges:
        log.info("every unpublished legal version already has the dates of %s" % args.release_day)
        return 0
    for line in describe(planned):
        print(line)
    if not args.write:
        log.info("dry run, nothing was written; --write sets the dates")
        return 0
    failed = write(root, planned)
    if failed:
        log.error(failed)
        return 1
    log.info("the dates are set for a release on %s" % args.release_day)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
