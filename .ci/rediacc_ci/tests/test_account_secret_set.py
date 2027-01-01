"""Every path that pushes secrets to an account Worker pushes the full set (`account_secret_set.FULL`) or its declared subset.

The class this closes: each deploy target kept its own copy of the account Worker's secret list, so the report signing pair (commit 5c8df02173) reached the paths someone remembered. Each reader below takes a path's pushed names from the table that path really sends, never a restated list.
"""

from __future__ import annotations

import importlib

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import account_secret_set as secret_set
from rediacc_ci.deploy import account_secrets_local, preview_keys, set_preview_worker_secrets
from rediacc_ci.deploy import set_account_worker_secrets as pusher
from rediacc_ci.enterprise import secrets as enterprise_secrets
from rediacc_ci.ops import deploy_bench
from rediacc_ci.quality import region_consistency_offline as offline
from rediacc_ci.tests import test_ops_deploy_bench as bench_helper


def _bench_keys() -> list[str]:
    text = (paths.repo_root() / offline.BENCH_DEPLOY_REL).read_text(encoding="utf-8")
    return offline.bench_payload_keys(text)


# Path id -> the names that path pushes, read from the table it sends.
READERS = {
    "shared": lambda: [key for key, _var, _source in pusher.KEYS],
    "local": account_secrets_local.push_keys,
    "bench": _bench_keys,
    "release-preview": lambda: [key for key, _var in set_preview_worker_secrets.KEYS],
    "pr-preview": lambda: [*preview_keys.GENERATED_NAMES, *preview_keys.PASSTHROUGH_NAMES],
    "enterprise": lambda: list(enterprise_secrets.PAYLOAD_KEYS),
}

REPORT = ("REPORT_ED25519_PRIVATE_KEY", "REPORT_ED25519_PUBLIC_KEY")
FULL_PATHS = ("shared", "local", "bench")


def test_every_declared_path_has_a_reader_and_every_reader_a_declaration() -> None:
    assert set(READERS) == set(secret_set.PATHS)


@pytest.mark.parametrize("path", sorted(READERS))
def test_the_path_pushes_its_declared_set(path: str) -> None:
    assert secret_set.problems(path, READERS[path]()) == []


@pytest.mark.parametrize("path", sorted(READERS))
def test_each_omission_names_real_keys_once_with_a_reason(path: str) -> None:
    omitted = secret_set.omitted(path)
    assert len(omitted) == len(set(omitted)), "a key is omitted twice on %s" % path
    assert set(omitted) <= set(secret_set.FULL)
    assert all(len(o.reason) >= 20 for o in secret_set.PATHS[path])


def test_the_full_set_reads_the_shared_pushers_table(monkeypatch: pytest.MonkeyPatch) -> None:
    """A key added to the pusher's table reaches FULL on its own, so no second list has to be kept."""
    assert set(REPORT) <= set(secret_set.FULL)
    with monkeypatch.context() as patched:
        patched.setattr(
            pusher, "KEYS", (*pusher.KEYS, ("NEW_ACCOUNT_SECRET", "NEW_ACCOUNT_SECRET", "secret"))
        )
        assert "NEW_ACCOUNT_SECRET" in importlib.reload(secret_set).FULL
    assert "NEW_ACCOUNT_SECRET" not in importlib.reload(secret_set).FULL


@pytest.mark.parametrize("path", FULL_PATHS)
def test_the_production_shaped_paths_omit_nothing(path: str) -> None:
    assert secret_set.omitted(path) == ()
    assert set(REPORT) <= set(READERS[path]())


def test_every_path_without_the_report_pair_declares_why() -> None:
    for path, read in READERS.items():
        if not set(REPORT) <= set(read()):
            assert set(REPORT) <= set(secret_set.omitted(path)), path


def test_no_path_carries_a_gap() -> None:
    assert secret_set.gaps() == []


# --- controls -----------------------------------------------------------------


def test_control_a_full_set_passes() -> None:
    assert secret_set.problems("shared", list(secret_set.FULL)) == []
    secret_set.check("bench", list(secret_set.FULL))


def test_control_a_path_missing_the_report_pair_fails() -> None:
    pushed = [k for k in secret_set.FULL if k not in REPORT]
    found = secret_set.problems("bench", pushed)
    assert len(found) == 2
    assert all(any(k in line for k in REPORT) for line in found)
    with pytest.raises(secret_set.SecretSetError):
        secret_set.check("bench", pushed)


def test_control_an_undeclared_key_or_a_declared_one_pushed_fails() -> None:
    assert secret_set.problems("shared", [*secret_set.FULL, "ACCOUNT_ED25519_PRIVATE_KEY"])
    assert secret_set.problems("pr-preview", [*secret_set.declared("pr-preview"), REPORT[0]])


def test_an_optional_setting_is_admitted_where_nothing_is_omitted_and_demanded_nowhere() -> None:
    assert secret_set.OPTIONAL
    for path in secret_set.PATHS:
        assert secret_set.problems(path, secret_set.declared(path)) == []
        found = secret_set.problems(path, [*secret_set.declared(path), *secret_set.OPTIONAL])
        assert len(found) == (0 if path in FULL_PATHS else len(secret_set.OPTIONAL)), path


def test_control_a_key_added_to_the_pusher_fails_every_path_until_decided(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(secret_set, "FULL", (*secret_set.FULL, "NEW_ACCOUNT_SECRET"))
    for path, read in READERS.items():
        if path in ("shared", "local"):
            continue
        assert any("NEW_ACCOUNT_SECRET" in line for line in secret_set.problems(path, read())), path


def test_an_unknown_path_is_refused() -> None:
    with pytest.raises(secret_set.SecretSetError):
        secret_set.declared("nowhere")


def test_the_bench_payload_meets_the_set_at_run_time(monkeypatch: pytest.MonkeyPatch) -> None:
    bench_helper._bench_env(monkeypatch)
    secret_set.check("bench", list(deploy_bench.secrets_payload()))


def test_control_the_bench_deploy_refuses_a_key_it_lacks(monkeypatch: pytest.MonkeyPatch) -> None:
    bench_helper._bench_env(monkeypatch)
    monkeypatch.setattr(secret_set, "FULL", (*secret_set.FULL, "NEW_ACCOUNT_SECRET"))
    with pytest.raises(deploy_bench.DeployError, match="NEW_ACCOUNT_SECRET"):
        deploy_bench.secrets_payload()
