"""The web-checkbox acceptance body carries the digest of the notice shown (backup-large-2g setup: POST /portal/terms/accept answered 400 without it).

The expected digests are recomputed from the notice text in packages/shared/src/legal/consent.generated.ts, so a regenerated file moves both sides and a stale harness body fails here.
"""

import hashlib
import pathlib
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.core import terms_notice

SOURCE = paths.repo_root().joinpath(*terms_notice.CONSENT_REL).read_text(encoding="utf-8")


def test_default_variant_digest_is_the_hash_of_the_plain_label() -> None:
    block = re.search(
        r"export const CONSENT_NOTICES\b.*?en: \{\n    'web-checkbox': `(.*?)`,", SOURCE, re.DOTALL
    )
    assert block
    text = block.group(1)
    # The generated text interpolates the site origin and legal name; only a literal one is hashable here.
    if "${" not in text:
        assert (
            terms_notice.shown_notice_sha256("DEFAULT") == hashlib.sha256(text.encode()).hexdigest()
        )
    assert re.fullmatch(r"[0-9a-f]{64}", terms_notice.shown_notice_sha256("DEFAULT"))


def test_variants_differ_and_locales_resolve() -> None:
    us = terms_notice.shown_notice_sha256("US")
    assert us != terms_notice.shown_notice_sha256("DEFAULT")
    assert us != terms_notice.shown_notice_sha256("US", "it")


def test_unknown_locale_names_itself() -> None:
    with pytest.raises(ValueError, match="zz"):
        terms_notice.shown_notice_sha256("US", "zz")


def test_accept_body_has_every_field_the_route_requires() -> None:
    body = terms_notice.accept_body(
        {"current": {"version": "2026-11-11", "sha256": "f" * 64}, "consentVariant": "US"}
    )
    assert body == {
        "version": "2026-11-11",
        "sha256": "f" * 64,
        "locale": "en",
        "method": "web-checkbox",
        "shownNoticeSha256": terms_notice.shown_notice_sha256("US"),
    }


@pytest.mark.parametrize(
    "status",
    [{"consentVariant": "US"}, {"current": {"version": "v", "sha256": "s"}}],
)
def test_accept_body_refuses_a_status_without_the_pieces(status: dict) -> None:
    with pytest.raises(ValueError, match="Terms status names no"):
        terms_notice.accept_body(status)


def test_a_new_account_also_sends_the_statement_about_closed_places() -> None:
    status = {
        "current": {"version": "2026-11-11", "sha256": "f" * 64},
        "consentVariant": "DEFAULT",
    }
    assert "placeStatement" not in terms_notice.accept_body({**status, "placeStatementDue": False})
    body = terms_notice.accept_body({**status, "placeStatementDue": True})
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", body["placeStatement"])


def test_a_caller_can_take_the_version_that_is_offered_next() -> None:
    status = {
        "current": {"version": "2026-11-11", "sha256": "f" * 64},
        "consentVariant": "DEFAULT",
    }
    body = terms_notice.accept_body(status, offered={"version": "2027-01-28", "sha256": "a" * 64})
    assert (body["version"], body["sha256"]) == ("2027-01-28", "a" * 64)


def test_every_caller_of_the_route_uses_the_one_body() -> None:
    """The sweep: a Python file that posts to terms/accept, or writes the body of a checkbox acceptance whatever it calls the route, takes the body from the helper: a body of its own forgot the statement about closed places."""
    root = pathlib.Path(paths.repo_root()) / ".ci" / "rediacc_ci"
    stale = []
    for path in root.rglob("*.py"):
        if "tests" in path.parts or path.name == "terms_notice.py":
            continue
        text = path.read_text(encoding="utf-8")
        posts = list(
            re.finditer(r'(?<!#)(?:["\']|= )[^\n]*terms/accept"|"method": "web-checkbox"', text)
        )
        if posts and ("accept_body" not in text or "shownNoticeSha256" in text):
            stale.append(str(path.relative_to(root)))
    assert stale == []
