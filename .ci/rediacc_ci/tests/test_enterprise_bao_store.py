"""enterprise.secrets.BaoStore and lifecycle_adapters.BaoDeleter: company secrets at `enterprise/<company>/<KEY>` in OpenBao, driven over fakes.

Nothing here reaches the live store: the read, write, exists and delete transports are recording fakes, and the `from_env` tests point BAO_ADDR at a closed loopback port behind a fake client.
"""

from __future__ import annotations

import os
import pathlib
import re
import stat

import pytest

from rediacc_ci.core import bao_env
from rediacc_ci.enterprise import cli, lifecycle_adapters, secrets

CID = "c0123456789abcdef"
OTHER = "cfedcba9876543210"


class FakeKv:
    def __init__(self, initial: dict[str, str] | None = None) -> None:
        self.rows = dict(initial or {})
        self.writes: list[tuple[str, str]] = []
        self.deleted: list[str] = []

    def read(self, path: str) -> str | None:
        return self.rows.get(path)

    def write(self, path: str, value: str) -> str | None:
        self.writes.append((path, value))
        self.rows[path] = value
        return None

    def exists(self, path: str) -> bool:
        return path in self.rows

    def delete(self, path: str) -> int:
        self.deleted.append(path)
        self.rows.pop(path, None)
        return 0


def test_path_of_places_a_store_name_under_the_company_segment():
    assert secrets.bao_path_of("enterprise", CID + "_ACCOUNT_SERVER_API_KEY") == (
        "enterprise/%s/ACCOUNT_SERVER_API_KEY" % CID
    )
    assert secrets.bao_path_of("enterprise/" + CID, CID + "_X_Y") == "enterprise/%s/X_Y" % CID


@pytest.mark.parametrize(
    "base",
    [
        "",
        "ci",
        "ci/release",
        "enterprise/",
        "enterprise/_shared",
        "enterprise/acme",
        "enterprise/" + CID + "/x",
        "admin/" + CID,
    ],
)
def test_a_base_outside_the_enterprise_company_space_is_refused(base):
    with pytest.raises(secrets.SecretsError, match="--bao-path"):
        secrets.BaoStore(base, read=FakeKv().read, write=FakeKv().write)


def test_a_company_bound_base_refuses_another_company():
    store = secrets.BaoStore("enterprise/" + CID, read=FakeKv().read, write=FakeKv().write)
    with pytest.raises(secrets.SecretsError, match="another company"):
        store.put(OTHER + "_KEY", "v")


def test_store_reads_only_wanted_names_at_their_own_paths():
    kv = FakeKv({"enterprise/%s/A" % CID: "va", "enterprise/%s/B" % CID: "vb"})
    store = secrets.BaoStore("enterprise", read=kv.read, write=kv.write)
    assert store.read([CID + "_A", CID + "_Z"]) == {CID + "_A": "va"}


def test_store_writes_the_value_at_the_path_and_never_in_an_error():
    kv = FakeKv()
    store = secrets.BaoStore("enterprise", read=kv.read, write=kv.write)
    store.create(CID + "_KEY", "s3cr3t-value")
    store.put(CID + "_KEY", "second-value")
    assert kv.writes == [
        ("enterprise/%s/KEY" % CID, "s3cr3t-value"),
        ("enterprise/%s/KEY" % CID, "second-value"),
    ]
    failing = secrets.BaoStore("enterprise", read=kv.read, write=lambda _p, _v: "HTTP 403")
    with pytest.raises(secrets.SecretsError) as err:
        failing.put(CID + "_KEY", "s3cr3t-value")
    assert "s3cr3t-value" not in str(err.value)
    assert "HTTP 403" in str(err.value)


def test_store_refuses_a_non_opaque_name():
    store = secrets.BaoStore("enterprise", read=FakeKv().read, write=FakeKv().write)
    with pytest.raises(secrets.SecretsError, match="non-opaque"):
        store.put("ACME_KEY", "v")
    with pytest.raises(secrets.SecretsError, match="non-opaque"):
        store.create("../" + CID + "_KEY", "v")


def test_deleter_deletes_only_the_named_entry_and_reports_absence():
    kv = FakeKv({"enterprise/%s/KEY" % CID: "v", "enterprise/%s/KEEP" % OTHER: "v"})
    deleter = lifecycle_adapters.BaoDeleter("enterprise", exists=kv.exists, delete=kv.delete)
    assert deleter.delete(CID + "_KEY") is True
    assert deleter.delete(CID + "_KEY") is False
    assert kv.deleted == ["enterprise/%s/KEY" % CID]
    assert "enterprise/%s/KEEP" % OTHER in kv.rows


def test_deleter_refuses_a_bad_base_a_non_opaque_name_and_a_failed_delete():
    kv = FakeKv({"enterprise/%s/KEY" % CID: "v"})
    with pytest.raises(lifecycle_adapters.LifecycleError, match="--bao-path"):
        lifecycle_adapters.BaoDeleter("", exists=kv.exists, delete=kv.delete)
    deleter = lifecycle_adapters.BaoDeleter("enterprise", exists=kv.exists, delete=kv.delete)
    with pytest.raises(lifecycle_adapters.LifecycleError, match="non-opaque"):
        deleter.delete("ACME_KEY")
    bad = lifecycle_adapters.BaoDeleter("enterprise", exists=kv.exists, delete=lambda _p: 7)
    with pytest.raises(lifecycle_adapters.LifecycleError, match="failed"):
        bad.delete(CID + "_KEY")


def _tokens(tmp_path, monkeypatch, *, admin: bool, mode: int = 0o600):
    cfg = tmp_path / "rediacc"
    cfg.mkdir(mode=0o700)
    if admin:
        f = cfg / "bao-admin-token"
        f.write_text("hvs.%s\n" % ("a" * 30))
        f.chmod(mode)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    monkeypatch.setenv("BAO_RETRY_DELAYS", "0")
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")


def test_from_env_without_an_admin_bao_token_refuses_naming_the_file(tmp_path, monkeypatch):
    _tokens(tmp_path, monkeypatch, admin=False)
    with pytest.raises(secrets.SecretsError, match="bao-admin-token"):
        secrets.BaoStore.from_env("enterprise")
    with pytest.raises(lifecycle_adapters.LifecycleError, match="bao-admin-token"):
        lifecycle_adapters.BaoDeleter.from_env("enterprise")
    with pytest.raises(RuntimeError, match="bao-admin-token"):
        cli._live_bao(RuntimeError)


def test_from_env_refuses_a_group_readable_token_file(tmp_path, monkeypatch):
    _tokens(tmp_path, monkeypatch, admin=True, mode=0o640)
    assert stat.S_IMODE(os.stat(tmp_path / "rediacc" / "bao-admin-token").st_mode) == 0o640
    with pytest.raises(secrets.SecretsError, match="chmod"):
        secrets.BaoStore.from_env("enterprise")


def test_from_env_reads_through_bao_env_with_the_admin_token(tmp_path, monkeypatch):
    _tokens(tmp_path, monkeypatch, admin=True)
    seen: list[tuple[str, str]] = []

    def fake_read(_doc, token, path):
        seen.append((token, path))
        return "the-value"

    monkeypatch.setattr(bao_env, "read_value", fake_read)
    store = secrets.BaoStore.from_env("enterprise")
    assert store.read([CID + "_KEY"]) == {CID + "_KEY": "the-value"}
    assert seen == [("hvs." + "a" * 30, "enterprise/%s/KEY" % CID)]


def test_the_enterprise_package_has_no_bitwarden_store_path_left():
    """Clean break: no `--bws-project`, no bws store class and no bws project variable survive in the package."""
    pkg = pathlib.Path(secrets.__file__).parent
    banned = re.compile(
        r"--bws-project|bws_project|BwsStore|BwsDeleter|ENTERPRISE_PROOF_BWS_PROJECT"
    )
    hits = [p.name for p in pkg.glob("*.py") if banned.search(p.read_text(encoding="utf-8"))]
    assert hits == []
