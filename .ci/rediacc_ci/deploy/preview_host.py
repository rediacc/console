"""The Cloudflare account and workers.dev host of a pull-request preview Worker, defined in one place (PLAN-openbao-migration OB8).

Previews deploy into the rediacc-pr-preview Cloudflare account, never the main one. `.ci/config/preview-account.json` holds its id and its workers.dev subdomain; the workflow steps read both through this module's command line, so no workflow names the account or the host itself. While the subdomain is empty (the operator has not registered it yet), previews fall back to today's behaviour: the main account (`CLOUDFLARE_ACCOUNT_ID`) and the `rediacc` subdomain, with one notice line. The environment variable `CLOUDFLARE_PREVIEW_WORKERS_SUBDOMAIN` overrides the file (the test suite sets it).
"""

from __future__ import annotations

import json
import os
import sys

from rediacc_ci import paths

ENV = "CLOUDFLARE_PREVIEW_WORKERS_SUBDOMAIN"
TLD = "workers.dev"
CONFIG = "preview-account.json"
# The single fallback, in force until `workers_subdomain` is set: previews keep deploying into the main account under its subdomain.
FALLBACK_SUBDOMAIN = "rediacc"
_UNSET = "workers_subdomain in .ci/config/preview-account.json is empty"


class PreviewHostError(RuntimeError):
    """The preview account is not configured."""


def _config() -> dict:
    path = paths.repo_root() / ".ci" / "config" / CONFIG
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise PreviewHostError("cannot read %s (%s)" % (path, exc)) from None


def _configured_subdomain() -> str:
    return os.environ.get(ENV, "").strip() or str(_config().get("workers_subdomain", "")).strip()


def account_id() -> str:
    """The preview account's id; while the subdomain is unset, the main account's (`CLOUDFLARE_ACCOUNT_ID`), with one notice."""
    if not _configured_subdomain():
        main = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
        if not main:
            raise PreviewHostError(
                "CLOUDFLARE_ACCOUNT_ID is not set, and the preview subdomain is unset, so the main-account fallback has no account id"
            )
        print(
            "preview_host: notice: %s; previews still use the main account" % _UNSET,
            file=sys.stderr,
        )
        return main
    value = str(_config().get("account_id", "")).strip()
    if not value:
        raise PreviewHostError("%s names no account_id" % CONFIG)
    return value


def subdomain() -> str:
    """The configured subdomain, or the main account's `rediacc` while none is set."""
    return _configured_subdomain() or FALLBACK_SUBDOMAIN


def suffix() -> str:
    """`<subdomain>.workers.dev`, the part after a preview Worker's name."""
    return "%s.%s" % (subdomain(), TLD)


def host(name: str) -> str:
    """The preview Worker `name`'s host."""
    return "%s.%s" % (name, suffix())


def url(name: str) -> str:
    return "https://" + host(name)


def main(argv: list[str]) -> int:
    """`account-id` | `subdomain` | `url <name>`: one value on stdout, for the workflow steps."""
    try:
        if argv == ["account-id"]:
            print(account_id())
        elif argv == ["subdomain"]:
            print(subdomain())
        elif len(argv) == 2 and argv[0] == "url":
            print(url(argv[1]))
        else:
            print(
                "usage: preview_host account-id | subdomain | url <preview worker name>",
                file=sys.stderr,
            )
            return 2
    except PreviewHostError as exc:
        print("preview_host: %s" % exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
