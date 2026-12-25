"""Refuse a public deploy that would give customers less than 30 days' notice of a legal change.

    PYTHONPATH=.ci python3 -m rediacc_ci.release.legal_notice [--region eu ...] [--site] [--today YYYY-MM-DD]

THE PROMISE. The Terms and the Privacy Policy both say that a material change is mailed at least thirty days before it takes effect. The mail goes out by itself, hourly, but only from a server that knows the new version, so the notice starts on the day of the release and not on the day the text was written. On 2026-12-23 the tree declared a Privacy Policy effective 2027-01-16 that no public server had ever served.

THE RULE. A material version of `.ci/config/legal-documents.json` that the target does not serve yet must take effect NOTICE_DAYS after today or later, and it must carry the release day that `legal_dates` writes: a version without one is a draft, which no server mails. A date in the past fails too. A version the target already serves was announced by an earlier release and is not judged again. A version that is not material needs no notice.

WHAT "SERVED" MEANS, per target. For a region: the version is in the newest release tag of origin, or the region's own public answer lists it (`/account/api/v1/legal/terms`). The tag comes first, so a region whose server is down can still take its own fix, and one that failed can be tried again days later. For the website: the archive file of the version, always asked live, since a file that is not there was shown to nobody. An answer that cannot be read is a refusal of its own and never a pass.

THE ONE OVERRIDE, for a region that is late without a tag (a release of the Workers alone): LATE_REGION_VAR as `<region>: <reason>`. It holds for that region only, is logged with its reason on every use, and covers only versions that carry a release day and that the website already publishes. It shortens nobody's thirty days: each account counts from the mail its own server sent, whatever the published date says, and whoever has no account (a machine with a Free license) or a document without a mail (acceptable use, service level, Enterprise License) is told by the website, which has no override.

CALLERS. A release judges every region and the website before it tags or builds anything. Then `deploy_account` for the shared regions and `deploy_www` for production, before their first write, so every path to a public deploy meets it. The bench and a pull request's preview have no customers. A company's own server is out of scope: what its users are told is a matter of its Order Form, and its release rings may trail the shared regions by weeks.
"""

from __future__ import annotations

import argparse
import datetime
import http.client
import json
import os
import re
import subprocess
import sys
import typing
import urllib.error

from rediacc_ci import log, paths
from rediacc_ci.core import https
from rediacc_ci.well_known import SITE_ORIGIN

if typing.TYPE_CHECKING:
    import pathlib

NOTICE_DAYS = 30
DOCUMENTS_REL = (".ci", "config", "legal-documents.json")
REGIONS_REL = "regions.json"
TERMS_PATH = "/account/api/v1/legal/terms"
TIMEOUT_S = 20
GIT_TIMEOUT_S = 120
HEADERS = {"User-Agent": "rediacc-release-check/1.0"}
RELEASE_TAG = re.compile(r"^([0-9a-f]{40,64})\trefs/tags/(v\d+\.\d+\.\d+)$")
LATE_REGION_VAR = "REDIACC_LEGAL_NOTICE_LATE_REGION"
LATE_REGION = re.compile(r"^([a-z0-9-]+): *(\S.{11,})$")


class UnreadableError(Exception):
    """The target did not say which versions it serves."""


class Version(typing.NamedTuple):
    document: str
    version: str
    effective: str
    dated: bool = True


Fetch = typing.Callable[[str], tuple[int, bytes]]


def fetch(url: str) -> tuple[int, bytes]:
    """Status and body of a public GET; raises UnreadableError when nothing answered."""
    try:
        # Origins from regions.json and well-known.env, never a caller's text.
        request = https.build_request(url, headers=HEADERS)
        with https.urlopen(request, timeout=TIMEOUT_S) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as exc:
        return exc.code, b""
    except (OSError, http.client.HTTPException) as exc:
        raise UnreadableError("%s did not answer: %r" % (url, exc)) from None


def is_day(value: object) -> bool:
    """Whether a value of the manifest is a real day, YYYY-MM-DD. A key with null, an empty text or a word in it says nothing about a release."""
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        return False
    return True


def judged(manifest: str, today: datetime.date) -> list[Version]:
    """The declared material versions that would break the promise if the target did not serve them yet: too soon, or without a release day."""
    first = (today + datetime.timedelta(days=NOTICE_DAYS)).isoformat()
    return [
        Version(document, v["version"], v["effective"], is_day(v.get("releaseDay")))
        for document, entry in json.loads(manifest)["documents"].items()
        for v in entry["versions"]
        if v["material"] and (v["effective"] < first or not is_day(v.get("releaseDay")))
    ]


def _git(root: pathlib.Path, *args: str) -> str:
    try:
        done = subprocess.run(
            ["git", *args],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
            timeout=GIT_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return done.stdout if done.returncode == 0 else ""


def released(root: pathlib.Path) -> set[tuple[str, str, str]]:
    """Document, version and effective date of what the newest release tag of origin declares; empty when that cannot be read, and then the target's own answer decides. Origin is asked and not the local tags: a tag that never left this clone published nothing."""
    listed = _git(root, "ls-remote", "--tags", "--refs", "--sort=-version:refname", "origin", "v*")
    found = next(filter(None, map(RELEASE_TAG.match, listed.splitlines())), None)
    if not found:
        return set()
    oid, tag = found.groups()
    path = "%s:%s" % (oid, "/".join(DOCUMENTS_REL))
    text = _git(root, "show", path)
    if not text:
        # A CI checkout has one commit and no tag. A full clone is never made shallow by this.
        shallow = _git(root, "rev-parse", "--is-shallow-repository").strip() == "true"
        depth = ("--depth", "1") if shallow else ()
        _git(root, "fetch", "--no-tags", "--quiet", *depth, "origin", "refs/tags/" + tag)
        text = _git(root, "show", path)
    try:
        return {
            (document, v["version"], v["effective"])
            for document, entry in json.loads(text)["documents"].items()
            for v in entry["versions"]
        }
    except (ValueError, KeyError, TypeError):
        return set()


def late_region(value: str) -> tuple[str, str] | None:
    """Region and reason of the override; None when it is not set. A value that names no region or gives no reason raises UnreadableError."""
    if not value.strip():
        return None
    found = LATE_REGION.match(value.strip())
    if not found:
        raise UnreadableError(
            "%s must read `<region>: <reason>`, with a reason of 12 characters or more"
            % LATE_REGION_VAR
        )
    return found[1], found[2]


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
    serves: typing.Callable[[list[Version]], typing.Callable[[Version], bool]],
    today: datetime.date | None = None,
) -> str | None:
    """None when the deploy to `target` keeps the promise, else the message. Reads nothing when no declared version could break it."""
    today = today or datetime.datetime.now(datetime.UTC).date()
    open_ = judged(root.joinpath(*DOCUMENTS_REL).read_text(encoding="utf-8"), today)
    if not open_:
        return None
    try:
        known = serves(open_)
        new = [v for v in open_ if not known(v)]
    except UnreadableError as exc:
        return (
            "%s: which legal versions are public could not be read, so the notice period is not judged: %s"
            % (target, exc)
        )
    if not new:
        return None
    first = (today + datetime.timedelta(days=NOTICE_DAYS)).isoformat()
    early = ["%s %s (effective %s)" % v[:3] for v in new if v.effective < first]
    drafts = ["%s %s" % v[:2] for v in new if not v.dated]
    said = []
    if early:
        said.append(
            "customers would get less than %d days' notice of %s" % (NOTICE_DAYS, ", ".join(early))
        )
    if drafts:
        said.append("no release day is set for %s, so no server would mail it" % ", ".join(drafts))
    return (
        "%s: %s. Set the dates with `PYTHONPATH=.ci python3 -m rediacc_ci.release.legal_dates --release-day <day> --write` (effective %s or later in %s)"
        % (target, ", and ".join(said), first, "/".join(DOCUMENTS_REL))
    )


def region_refusal(
    root: pathlib.Path,
    region: str,
    get: Fetch = fetch,
    today: datetime.date | None = None,
    tagged: typing.Callable[[pathlib.Path], set[tuple[str, str, str]]] = released,
) -> str | None:
    """The verdict for one shared region of regions.json."""

    def serves(open_: list[Version]) -> typing.Callable[[Version], bool]:
        regions = json.loads((root / REGIONS_REL).read_text(encoding="utf-8"))["regions"]
        domain = next((r["domain"] for r in regions if r["id"] == region), None)
        if domain is None:
            raise UnreadableError("%s names no region %s" % (REGIONS_REL, region))
        late = late_region(os.environ.get(LATE_REGION_VAR, ""))
        public = tagged(root)
        if all(v[:3] in public for v in open_):
            return lambda _v: True
        if late and late[0] == region:
            log.warn(
                "%s: the override for a late region is used, what the website publishes counts as served. Reason: %s"
                % (region, late[1])
            )
            site = site_serves(SITE_ORIGIN, get)
            return lambda v: v[:3] in public or (v.dated and site(v))
        live = region_serves("https://" + domain, get)
        return lambda v: v[:3] in public or live(v)

    return refusal(root, region, serves, today)


def site_refusal(
    root: pathlib.Path, get: Fetch = fetch, today: datetime.date | None = None
) -> str | None:
    """The verdict for the production website."""
    return refusal(root, "website", lambda _open: site_serves(SITE_ORIGIN, get), today)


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
