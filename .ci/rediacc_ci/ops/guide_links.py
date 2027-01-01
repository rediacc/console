"""Do the official links of the public guide "How to start as a small business" still work, and is every page fresh.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.guide_links

THE GUIDE. One data file for each EU country, packages/www/src/data/business-guide/countries/<slug>.json, each with links to government pages and the day somebody last read them (`checked`). The links belong to offices that move their pages without telling anybody, so they are asked once a week (.github/workflows/ops-guide-links.yml) and not in the pull request lane: a ministry that is down must not stop a merge.

IT REPORTS AND NEVER CHANGES A PAGE. A link that answers does not say that the fact on the page is still right, so `checked` moves only when somebody has read the official page again. Nothing here writes a file.

THE FINDINGS:

  BROKEN      404 or 410. Red.
  OLD         the page was last read more than six months ago. Red.
  NETWORK     more than a tenth of all sites gave no answer. One site may be down, so many at once are most likely our own network, and the run says nothing about the links. Red.
  MOVED       a deep link that now ends on the start page of a site. A warning.
  NO ANSWER   a network error, a timeout or a 5xx, twice. Nobody could check it. A warning: one slow or dead site is not our fault and must not hide the rest.
  REFUSED     the site does not answer a program (401, 403, 405, 429 or a similar code). For a person with a browser; a warning, because it would be there every week.

POLITE TO THE SITES. Each address is asked once, one request at a time for each site with a pause between two, by GET with a named agent, and the body of the answer is not read. After a 429, or after two addresses in a row without an answer, the site is left alone for the rest of the run. When too many sites are silent, no further site is asked: the run is red already, and 30 seconds for each address would use up the time of the job before it could say why.

Exit 0 with no red finding, 1 with one. The table goes to GITHUB_STEP_SUMMARY too when it is set.
"""

from __future__ import annotations

import datetime as dt
import http.cookiejar
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from rediacc_ci.core import https

ROOT = pathlib.Path(__file__).resolve().parents[3]
COUNTRIES = ROOT / "packages/www/src/data/business-guide/countries"

USER_AGENT = "Mozilla/5.0 (compatible; weekly-link-check/1.0)"
TIMEOUT_S = 30.0
PAUSE_S = 3.0
RETRY_AFTER_S = 20.0
SITES_AT_ONCE = 4
MAX_AGE_DAYS = 183

SILENT_IN_A_ROW = 2
SILENT_SITES_PER_CENT = 10

BROKEN, MOVED, NO_ANSWER, OLD, REFUSED = "BROKEN", "MOVED", "NO ANSWER", "OLD", "REFUSED"
NETWORK = "NETWORK"
RED = frozenset({BROKEN, OLD, NETWORK})
# Sites that hang up on every program that names itself, seen by hand: a person opens their links when the page is read again.
BY_HAND = {
    "www.autoentrepreneur.urssaf.fr": "resets the connection of a program (2026-12-23)",
}
GONE = frozenset({404, 410})
TOO_MANY = 429


@dataclass(frozen=True)
class Reply:
    """`status` is 0 when no HTTP answer arrived; `error` then names the reason. `url` is where the redirects ended."""

    status: int
    url: str = ""
    error: str = ""


@dataclass(frozen=True)
class Finding:
    state: str
    where: str
    url: str
    why: str


Fetch = Callable[[str], Reply]
Wait = Callable[[float], None]


def ascii_url(url: str) -> str:
    """`url` with every letter outside ASCII percent-encoded; what is encoded already stays as it is."""
    return urllib.parse.quote(url, safe="%/:?#[]@!$&'()*+,;=~")


def fetch(url: str) -> Reply:
    # Some offices set a cookie and send the visitor to the same page again.
    opener = https.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    headers = {"User-Agent": USER_AGENT, "Accept": "text/html,application/pdf,*/*;q=0.8"}
    try:
        with opener.open(
            https.build_request(ascii_url(url), headers=headers), timeout=TIMEOUT_S
        ) as resp:
            return Reply(resp.status, resp.url)
    except urllib.error.HTTPError as exc:
        exc.close()
        return Reply(exc.code, url)
    except (OSError, ValueError) as exc:
        return Reply(0, url, str(getattr(exc, "reason", "")) or type(exc).__name__)


def load(root: pathlib.Path) -> tuple[dict[str, list[str]], dict[str, dt.date]]:
    """({address without its fragment: [country]}, {country: day of the last check})."""
    links: dict[str, list[str]] = {}
    checked: dict[str, dt.date] = {}
    for path in sorted(root.glob("*.json")):
        page = json.loads(path.read_text(encoding="utf-8"))
        checked[path.stem] = dt.date.fromisoformat(page["checked"])
        named = [*page["offices"], *(ln for p in page["points"].values() for ln in p["links"])]
        for link in named:
            where = links.setdefault(urllib.parse.urldefrag(link["url"]).url, [])
            if path.stem not in where:
                where.append(path.stem)
    if not checked:
        raise SystemExit(f"no country file in {root}: the folder moved, or the guide is gone")
    return links, checked


def is_start_page(url: str) -> bool:
    """`/`, or one short part that is a language: `/en/`. A query names a page of its own."""
    split = urllib.parse.urlsplit(url)
    parts = [p for p in split.path.split("/") if p]
    return not split.query and (not parts or (len(parts) == 1 and len(parts[0]) == 2))


def verdict(url: str, reply: Reply) -> tuple[str, str] | None:
    if reply.status in GONE:
        return BROKEN, f"the site answers {reply.status}"
    if reply.status == 0 or reply.status >= 500:
        return NO_ANSWER, reply.error or f"the site answers {reply.status}"
    if reply.status >= 400:
        return REFUSED, f"the site answers a program with {reply.status}: open it in a browser"
    if not is_start_page(url) and is_start_page(reply.url or url):
        return MOVED, f"it ends on {reply.url}"
    return None


def check_site(urls: list[str], ask: Fetch, wait: Wait) -> list[tuple[str, str, str]]:
    """[(state, url, why)] for the addresses of one site, one after the other."""
    by_hand = BY_HAND.get(urllib.parse.urlsplit(urls[0]).hostname or "")
    if by_hand:
        return [(REFUSED, url, by_hand) for url in urls]
    out = []
    silent = 0
    for i, url in enumerate(urls):
        if i:
            wait(PAUSE_S)
        reply = ask(url)
        found = verdict(url, reply)
        if found and found[0] == NO_ANSWER:
            wait(RETRY_AFTER_S)
            reply = ask(url)
            found = verdict(url, reply)
        if found:
            out.append((found[0], url, found[1]))
        if reply.status == TOO_MANY:
            out += [(REFUSED, u, "not asked: the site had enough requests") for u in urls[i + 1 :]]
            break
        silent = silent + 1 if found and found[0] == NO_ANSWER else 0
        if silent == SILENT_IN_A_ROW:
            out += [(NO_ANSWER, u, "not asked: the site is silent") for u in urls[i + 1 :]]
            break
    return out


def is_silent(urls: list[str], answers: list[tuple[str, str, str]]) -> bool:
    """No address of the site answered."""
    return sum(state == NO_ANSWER for state, _, _ in answers) == len(urls)


def too_many(silent: int, sites: int) -> bool:
    return silent * 100 > sites * SILENT_SITES_PER_CENT


def ask_sites(
    sites: list[list[str]], ask: Fetch, wait: Wait
) -> tuple[list[tuple[str, str, str]], int]:
    """(the findings of all sites, how many sites were silent). It stops asking once too many are."""
    silent: list[str] = []

    def one(urls: list[str]) -> list[tuple[str, str, str]]:
        if too_many(len(silent), len(sites)):
            return []
        answers = check_site(urls, ask, wait)
        if is_silent(urls, answers):
            silent.append(urls[0])
        return answers

    with ThreadPoolExecutor(SITES_AT_ONCE) as pool:
        found = [f for answers in pool.map(one, sites) for f in answers]
    return found, len(silent)


def report(
    root: pathlib.Path, today: dt.date, ask: Fetch = fetch, wait: Wait = time.sleep
) -> list[Finding]:
    links, checked = load(root)
    sites: dict[str, list[str]] = {}
    for url in links:
        sites.setdefault(urllib.parse.urlsplit(url).hostname or "", []).append(url)
    answers, silent = ask_sites(list(sites.values()), ask, wait)
    found = [Finding(state, ", ".join(links[url]), url, why) for state, url, why in answers]
    if too_many(silent, len(sites)):
        why = (
            f"{silent} of {len(sites)} sites gave no answer, too many for faults of their own: "
            "most likely our own network; run it again"
        )
        found.append(Finding(NETWORK, "all countries", "", why))
    for slug, day in checked.items():
        age = (today - day).days
        if age > MAX_AGE_DAYS:
            found.append(
                Finding(OLD, slug, "", f"last read on {day}, {age} days ago: read it again")
            )
    return sorted(found, key=lambda f: (f.state not in RED, f.state, f.where, f.url))


def exit_code(found: list[Finding]) -> int:
    return int(any(f.state in RED for f in found))


def main() -> int:
    links, checked = load(COUNTRIES)
    found = report(COUNTRIES, dt.datetime.now(dt.UTC).date())
    red = sum(f.state in RED for f in found)
    head = f"{len(links)} links of {len(checked)} countries: {red} red, {len(found) - red} warnings"
    print(head)
    for f in found:
        level = "red" if f.state in RED else "warning"
        print(f"{level:<8} {f.state:<10} {f.where}: {f.url or 'the page'} ({f.why})")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        rows = "".join(
            f"| {'red' if f.state in RED else 'warning'} | {f.state} | {f.where} | {f.url} | {f.why} |\n"
            for f in found
        )
        table = (
            f"| | Finding | Country | Link | Why |\n|---|---|---|---|---|\n{rows}" if rows else ""
        )
        with open(summary, "a", encoding="utf-8") as out:
            out.write(f"## Guide links\n\n{head}\n\n{table}")
    return exit_code(found)


if __name__ == "__main__":
    sys.exit(main())
