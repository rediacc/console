"""Refuse a public deploy that would give customers less than 30 days' notice of a legal change.

    PYTHONPATH=.ci python3 -m rediacc_ci.release.legal_notice [--region eu ...] [--site] [--today YYYY-MM-DD]

THE PROMISE. The Terms and the Privacy Policy both say that a material change is mailed at least thirty days before it takes effect. The mail goes out by itself, hourly, but only from a server that knows the new version, so the notice starts on the day of the release and not on the day the text was written. On 2026-12-23 the tree declared a Privacy Policy effective 2027-01-16 that no public server had ever served.

THE RULE. A material version of `.ci/config/legal-documents.json` that the target does not serve yet must take effect NOTICE_DAYS after today or later. A date in the past fails too. A version the target already serves was announced by an earlier release and is not judged again. A version that is not material needs no notice.

WHAT "SERVED" MEANS, per target: a region's own public answer (`/account/api/v1/legal/terms`), since that server sends the mails to its accounts; for the website the archive file of the version. An answer that cannot be read is a refusal of its own and never a pass.

CALLERS. A release judges every region and the website before it tags or builds anything. Then `deploy_account` for the shared regions and `deploy_www` for production, before their first write, so every path to a public deploy meets it. The bench and a pull request's preview have no customers. A company's own server is out of scope: what its users are told is a matter of its Order Form, and its release rings may trail the shared regions by weeks.
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
import typing
import urllib.error
import urllib.request

from rediacc_ci import log, paths
from rediacc_ci.well_known import SITE_ORIGIN

if typing.TYPE_CHECKING:
    import pathlib

NOTICE_DAYS = 30
DOCUMENTS_REL = (".ci", "config", "legal-documents.json")
REGIONS_REL = "regions.json"
TERMS_PATH = "/account/api/v1/legal/terms"
TIMEOUT_S = 20
HEADERS = {"User-Agent": "rediacc-release-check/1.0"}


class UnreadableError(Exception):
    """The target did not say which versions it serves."""


class Version(typing.NamedTuple):
    document: str
    version: str
    effective: str


Fetch = typing.Callable[[str], tuple[int, bytes]]


def fetch(url: str) -> tuple[int, bytes]:
    """Status and body of a public GET; raises UnreadableError when nothing answered."""
    # Https origins from regions.json and well-known.env, never a caller's text.
    request = urllib.request.Request(url, headers=HEADERS)  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_S) as res:  # noqa: S310
            return res.status, res.read()
    except urllib.error.HTTPError as exc:
        return exc.code, b""
    except OSError as exc:
        raise UnreadableError("%s did not answer: %s" % (url, exc)) from None


def too_early(root: pathlib.Path, today: datetime.date) -> list[Version]:
    """The declared material versions that take effect sooner than the promised notice, served or not."""
    declared = json.loads(root.joinpath(*DOCUMENTS_REL).read_text(encoding="utf-8"))["documents"]
    first = (today + datetime.timedelta(days=NOTICE_DAYS)).isoformat()
    return [
        Version(document, v["version"], v["effective"])
        for document, entry in declared.items()
        for v in entry["versions"]
        if v["material"] and v["effective"] < first
    ]


def region_serves(origin: str, get: Fetch) -> typing.Callable[[Version], bool]:
    """Whether a region's account server already serves a version, from one read of its public list."""
    url = origin + TERMS_PATH
    status, body = get(url)
    try:
        served = {
            (doc["id"], v["version"])
            for doc in json.loads(body)["documents"]
            for v in doc["versions"]
        }
    except (ValueError, KeyError, TypeError):
        served = set()
    if status != 200 or not served:
        raise UnreadableError("%s answered %d without a list of versions" % (url, status))
    return lambda v: (v.document, v.version) in served


def site_serves(origin: str, get: Fetch) -> typing.Callable[[Version], bool]:
    """Whether the website already publishes a version: 200 is yes, 404 is no, anything else is unreadable."""

    def serves(v: Version) -> bool:
        url = "%s/legal/archive/%s-%s.txt" % (origin, v.document, v.version)
        status, _body = get(url)
        if status not in (200, 404):
            raise UnreadableError("%s answered %d" % (url, status))
        return status == 200

    return serves


def refusal(
    root: pathlib.Path,
    target: str,
    serves: typing.Callable[[], typing.Callable[[Version], bool]],
    today: datetime.date | None = None,
) -> str | None:
    """None when the deploy to `target` keeps the promise, else the message. Reads nothing when no declared version could break it."""
    today = today or datetime.datetime.now(datetime.UTC).date()
    early = too_early(root, today)
    if not early:
        return None
    try:
        known = serves()
        new = [v for v in early if not known(v)]
    except UnreadableError as exc:
        return (
            "%s: which legal versions are public could not be read, so the notice period is not judged: %s"
            % (target, exc)
        )
    if not new:
        return None
    return (
        "%s: customers would get less than %d days' notice of %s. Set the dates with `python3 -m rediacc_ci.release.legal_dates --release-day <day> --write` (%s or later in %s)"
        % (
            target,
            NOTICE_DAYS,
            ", ".join("%s %s (effective %s)" % v for v in new),
            (today + datetime.timedelta(days=NOTICE_DAYS)).isoformat(),
            "/".join(DOCUMENTS_REL),
        )
    )


def region_refusal(
    root: pathlib.Path, region: str, get: Fetch = fetch, today: datetime.date | None = None
) -> str | None:
    """The verdict for one shared region of regions.json."""

    def serves() -> typing.Callable[[Version], bool]:
        regions = json.loads((root / REGIONS_REL).read_text(encoding="utf-8"))["regions"]
        domain = next((r["domain"] for r in regions if r["id"] == region), None)
        if domain is None:
            raise UnreadableError("%s names no region %s" % (REGIONS_REL, region))
        return region_serves("https://" + domain, get)

    return refusal(root, region, serves, today)


def site_refusal(
    root: pathlib.Path, get: Fetch = fetch, today: datetime.date | None = None
) -> str | None:
    """The verdict for the production website."""
    return refusal(root, "website", lambda: site_serves(SITE_ORIGIN, get), today)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        prog="legal-notice", description="Judge the notice period of the declared legal versions"
    )
    parser.add_argument("--region", action="append", default=[])
    parser.add_argument("--site", action="store_true")
    parser.add_argument("--today", type=datetime.date.fromisoformat)
    args = parser.parse_args(argv)
    root = paths.repo_root()
    if not args.region and not args.site:
        args.site = True
        args.region = [
            r["id"] for r in json.loads((root / REGIONS_REL).read_text(encoding="utf-8"))["regions"]
        ]
    verdicts = [region_refusal(root, r, today=args.today) for r in args.region]
    if args.site:
        verdicts.append(site_refusal(root, today=args.today))
    for line in filter(None, verdicts):
        log.error(line)
    if any(verdicts):
        return 1
    log.info("every target keeps the %d days' notice" % NOTICE_DAYS)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
