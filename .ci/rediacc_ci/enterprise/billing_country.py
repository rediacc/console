"""The country of an Enterprise company's billing address, kept in the billing profile on the company's own server.

    ./run.sh enterprise country <company> --set <XX> --by <who> --bao-path enterprise/<company>

WHY. Rediacc AI runs on Anthropic's models, which are not offered everywhere, so the company's server refuses it by this country (packages/shared/src/ai-credits/supported-countries.ts) and refuses it too while there is none. `enterprise add` asks for the country (`--country`) and sends it with the bootstrap; this verb is for a company added before that, and for a correction. Any country may be set: a company where Rediacc AI is not offered uses everything else, and the printed line says so.

THE SERVER keeps the rest of the profile as it is and refuses a country that does not fit a VAT number the owner has entered. This module knows the codes; the call and its record are `ai_credits.set_country`. The record of who set what is the `audit` table of the company's control database.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

LIST_REL = ("packages", "shared", "src", "ai-credits", "supported-countries.ts")
# The countries and territories that are on no list of supported-countries.ts, so that a mistyped code (UK for GB) is refused and a real one is not. XK is what is used for Kosovo.
OTHERS = frozenset(
    [
        "AF",
        "AQ",
        "BV",
        "BY",
        "CK",
        "CN",
        "CU",
        "EH",
        "GS",
        "HK",
        "HM",
        "IO",
        "IR",
        "KP",
        "MM",
        "MO",
        "NU",
        "RU",
        "SY",
        "TF",
        "UM",
        "VE",
        "XK",
        "YE",
    ]
)


class CountryError(Exception):
    """A refusal, in one line."""


def offered(root: pathlib.Path | None = None) -> frozenset[str]:
    """The codes Rediacc AI is offered in, read from the file the servers are built with."""
    path = (root or paths.repo_root()).joinpath(*LIST_REL)
    text = path.read_text(encoding="utf-8")
    codes = re.findall(r"^  ([A-Z]{2}): ['\"]", text, re.MULTILINE)
    lands = re.search(r"SUPPORTED_TERRITORIES[^=]*= \{(.*?)^\};", text, re.MULTILINE | re.DOTALL)
    if not codes or lands is None:
        raise CountryError("%s has no list of countries" % "/".join(LIST_REL))
    return frozenset(codes) | frozenset(re.findall(r"'([A-Z]{2})'", lands.group(1)))


def check(country: str) -> str:
    """The code, or a CountryError when it is none."""
    if not re.fullmatch(r"[A-Z]{2}", country or "") or country not in offered() | OTHERS:
        raise CountryError(
            "%r is not a country code: two capitals of ISO 3166-1, such as DE, US or GB" % country
        )
    return country


def note(country: str) -> str:
    """What the country means for Rediacc AI, for the line a command prints."""
    return "" if country in offered() else "; Rediacc AI is not offered there"
