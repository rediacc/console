"""The body of a `POST /portal/terms/accept` web-checkbox acceptance.

The route (private/account/src/routes/terms.ts, schema private/account/src/types/terms.ts) takes version, sha256, locale, method and, for `web-checkbox`, `shownNoticeSha256`: the sha256 of the consent notice the card showed. The server resolves the notice variant itself and answers 400 TERMS_ACCEPTANCE_INVALID when the digest is missing, 409 TERMS_NOTICE_CHANGED when it differs. The digests live in packages/shared/src/legal/consent.generated.ts, which is the file read here, so no digest is copied into the harness; the variant comes from the `consentVariant` of the `GET /portal/terms` status."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from rediacc_ci import paths

if TYPE_CHECKING:
    from collections.abc import Mapping

CONSENT_REL = ("packages", "shared", "src", "legal", "consent.generated.ts")
_HEX = r"[0-9a-f]{64}"


def _block(text: str, name: str) -> str:
    found = re.search(r"export const %s\b[^=]*=\s*\{(.*?)\n\};" % re.escape(name), text, re.DOTALL)
    if not found:
        raise ValueError("%s not found in %s" % (name, "/".join(CONSENT_REL)))
    return found.group(1)


def shown_notice_sha256(variant: str, locale: str = "en", root=None) -> str:
    """The digest of the web-checkbox notice for `variant` in `locale`: the US variant shows the label plus the arbitration line, every other variant the plain label."""
    path = (root or paths.repo_root()).joinpath(*CONSENT_REL)
    text = path.read_text(encoding="utf-8")
    if variant == "US":
        body = _block(text, "CONSENT_WEB_US_SHA256")
        found = re.search(r"\b%s:\s*'(%s)'" % (re.escape(locale), _HEX), body)
    else:
        body = _block(text, "CONSENT_NOTICE_SHA256")
        found = re.search(
            r"\b%s:\s*\{[^}]*'web-checkbox':\s*'(%s)'" % (re.escape(locale), _HEX), body, re.DOTALL
        )
    if not found:
        raise ValueError("no %s web-checkbox notice digest for variant %s" % (locale, variant))
    return found.group(1)


PLACES_REL = ("packages", "shared", "src", "legal", "closed-places.ts")


def place_statement_version(root=None) -> str:
    """The version of the statement about closed places that a new account ticks beside the Terms."""
    text = (root or paths.repo_root()).joinpath(*PLACES_REL).read_text(encoding="utf-8")
    found = re.search(r"export const PLACE_STATEMENT = \{\s*version: '([^']+)'", text)
    if not found:
        raise ValueError("PLACE_STATEMENT not found in %s" % "/".join(PLACES_REL))
    return found.group(1)


def accept_body(
    status: Mapping[str, object], root=None, offered: Mapping[str, str] | None = None
) -> dict[str, str]:
    """The acceptance body for the Terms named by a `GET /portal/terms` answer: its current version, or `offered` when the caller takes another one."""
    current = offered or status.get("current")
    if not isinstance(current, dict) or not current.get("version") or not current.get("sha256"):
        raise ValueError("the Terms status names no current version")
    variant = status.get("consentVariant")
    if not isinstance(variant, str) or not variant:
        raise ValueError("the Terms status names no consentVariant")
    body = {
        "version": str(current["version"]),
        "sha256": str(current["sha256"]),
        "locale": "en",
        "method": "web-checkbox",
        "shownNoticeSha256": shown_notice_sha256(variant, "en", root),
    }
    # A new account owes this too; without it the route answers 400 and records nothing.
    if status.get("placeStatementDue") is True:
        body["placeStatement"] = place_statement_version(root)
    return body
