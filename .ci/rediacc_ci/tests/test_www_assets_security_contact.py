"""The public security contact reaches the website: a `dist/*` glob skips `.well-known`, so /.well-known/security.txt answered 404 in production until 2026-12-22."""

from __future__ import annotations

import datetime
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

COPIES = (
    (".ci", "rediacc_ci", "release", "local.py"),
    (".github", "workflows", "cd-deploy-worker.yml"),
)


@pytest.mark.parametrize("parts", COPIES, ids=lambda parts: parts[-1])
def test_each_copy_of_the_built_site_takes_the_security_contact_along(
    parts: tuple[str, ...],
) -> None:
    text = paths.from_root(*parts).read_text(encoding="utf-8")
    lines = [line for line in text.splitlines() if "cp -r packages/www/dist/" in line]
    assert lines, "the copy of the built site is gone from %s" % parts[-1]
    for line in lines:
        assert "packages/www/dist/.well-known" in line, line
        assert "dist/. " not in line, "the internal .prerender folder would be published"


def test_the_site_ships_a_security_contact() -> None:
    text = paths.from_root("packages", "www", "public", ".well-known", "security.txt").read_text(
        encoding="utf-8"
    )
    assert "Contact:" in text
    assert "Expires:" in text
    expires = next(
        line.removeprefix("Expires:").strip()
        for line in text.splitlines()
        if line.startswith("Expires:")
    )
    assert datetime.datetime.fromisoformat(expires) > datetime.datetime.now(datetime.UTC), (
        "the security contact expired at %s" % expires
    )


def test_an_expired_security_contact_is_refused(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    contact = tmp_path / "security.txt"
    contact.write_text(
        "Contact: mailto:a@example.com\nExpires: 2000-01-01T00:00:00.000Z\n", encoding="utf-8"
    )
    monkeypatch.setattr(paths, "from_root", lambda *_parts: contact)
    with pytest.raises(AssertionError, match="expired"):
        test_the_site_ships_a_security_contact()
