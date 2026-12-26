"""The `i18n-hashes` registry entry names the account-web surface, and the registry gate can see inside the submodule that holds it.

Red first: before the entry listed the account-web locale inputs and manifest, a change to an account-web locale file was no input of any artifact, so a missing lock went unnamed (1148 keys landed unlocked and the i18n gates went red on the tip). The www and cli surfaces are the control and behave as before.
"""

from __future__ import annotations

import json
import pathlib
from typing import Any

from rediacc_ci.quality import generated_artifacts as gate

ROOT = pathlib.Path(__file__).resolve().parents[3]
WEB = "private/account/web/src/i18n/locales"


def _entry() -> Any:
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


def test_the_www_source_is_an_input_and_the_english_texts_of_rdc_are_not():
    entry = _entry()
    assert gate.GA.is_input(entry, "packages/www/src/i18n/translations/en.json")
    # rdc is English only, so no hash table watches its texts.
    assert not gate.GA.is_input(entry, "packages/cli/src/i18n/locales/en/cli.json")
    assert not gate.GA.is_input(entry, "packages/www/README.md")


def test_the_entry_stays_hand_reviewed():
    raw = json.loads((ROOT / gate.GA.REGISTRY_REL).read_text(encoding="utf-8"))
    entry = next(a for a in raw["artifacts"] if a["id"] == "i18n-hashes")
    assert entry["hand_reviewed"] is True
    assert entry["when"] == "pre-push"


def test_the_registry_gate_lists_the_submodule_files_its_globs_name():
    assert (ROOT / WEB / "en").is_dir(), (
        "private/account is not checked out: init the submodule, this test never skips (review 2c74f939.1)"
    )
    tracked = gate.tracked_files(ROOT)
    assert WEB + "/.translation-hashes.json" in tracked
    assert any(p.startswith(WEB + "/en/") for p in tracked)
