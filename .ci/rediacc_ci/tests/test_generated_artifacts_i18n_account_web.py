"""The `i18n-hashes` registry entry names the account-web surface, and the registry gate can see inside the submodule that holds it.

Red first: before the entry listed the account-web locale inputs and manifest, a change to an account-web locale file was no input of any artifact, so a missing lock went unnamed (1148 keys landed unlocked and check:i18n went red on the tip). The www and cli surfaces are the control and behave as before.
"""

from __future__ import annotations

import json
import os
import pathlib

import pytest

from rediacc_ci.quality import generated_artifacts as gate

ROOT = pathlib.Path(__file__).resolve().parents[3]
WEB = "private/account/web/src/i18n/locales"


def _entry() -> object:
    artifacts, problems = gate.GA.parse((ROOT / gate.GA.REGISTRY_REL).read_text(encoding="utf-8"))
    assert not problems
    return next(a for a in artifacts if a.id == "i18n-hashes")


def test_an_account_web_locale_change_is_an_input_of_the_hash_entry():
    entry = _entry()
    assert gate.GA.is_input(entry, WEB + "/de/common.json")
    assert gate.GA.is_input(entry, WEB + "/en/auth.json")


def test_the_account_web_manifest_is_an_output_of_the_hash_entry():
    entry = _entry()
    assert WEB + "/.translation-hashes.json" in entry.outputs
    assert gate.GA.is_input(entry, WEB + "/.translation-hashes.json")


def test_www_and_cli_inputs_behave_as_before():
    entry = _entry()
    assert gate.GA.is_input(entry, "packages/www/src/i18n/translations/en.json")
    assert gate.GA.is_input(entry, "packages/cli/src/i18n/locales/en/common.json")
    assert not gate.GA.is_input(entry, "packages/cli/src/i18n/locales/de/common.json")
    assert not gate.GA.is_input(entry, "packages/www/README.md")


def test_the_entry_stays_hand_reviewed():
    raw = json.loads((ROOT / gate.GA.REGISTRY_REL).read_text(encoding="utf-8"))
    entry = next(a for a in raw["artifacts"] if a["id"] == "i18n-hashes")
    assert entry["hand_reviewed"] is True
    assert entry["when"] == "pre-push"


def _may_skip(checked_out, env):
    """A checkout without the private submodule may skip the listing test; CI checks every submodule out, so a missing one there fails instead of passing as skipped (review 2c74f939.1)."""
    return not checked_out and not env.get("GITHUB_ACTIONS")


def _skip_unless_checked_out(checked_out, env):
    return pytest.mark.skipif(
        _may_skip(checked_out, env),
        reason="private/account is not checked out, so there is no submodule listing to exercise",
    )


def test_a_missing_submodule_skips_locally_and_fails_in_ci():
    assert _may_skip(False, {}) is True
    assert _may_skip(False, {"GITHUB_ACTIONS": "true"}) is False
    assert _may_skip(True, {}) is False


def test_the_decorator_built_for_the_listing_test_follows_the_same_rule():
    """The mark the listing test carries is built by `_skip_unless_checked_out`, so a decorator that went back to a bare is-dir condition fails here."""
    assert _skip_unless_checked_out(False, {}).args == (True,)
    assert _skip_unless_checked_out(False, {"GITHUB_ACTIONS": "true"}).args == (False,)
    assert _skip_unless_checked_out(True, {}).args == (False,)


@_skip_unless_checked_out((ROOT / WEB / "en").is_dir(), os.environ)
def test_the_registry_gate_lists_the_submodule_files_its_globs_name():
    tracked = gate.tracked_files(ROOT)
    assert WEB + "/.translation-hashes.json" in tracked
    assert any(p.startswith(WEB + "/en/") for p in tracked)
