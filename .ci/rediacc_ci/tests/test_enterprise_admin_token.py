"""Every enterprise store reader and deleter reaches the `admin` Bitwarden project with the `admin` account's token only.

After the 2026-12-08 reorganisation the `release` account cannot read the `admin` project, so the company secrets are listed, written and deleted with `bws-admin-token` (`bws_env.with_admin_token`), and the release token in `BWS_ACCESS_TOKEN` is never what reaches the store. The `enterprise` and `enterprise-mint` profiles name the same file, so their hydrate fetches with it too. `bws` is never run: `binary` and `listing` are faked and record the token they were handed.
"""

import json
import pathlib

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bws_env
from rediacc_ci.enterprise import cli, lifecycle_adapters, secrets

RELEASE = "fixture-release-token-not-a-credential"
ADMIN = "fixture-admin-token-not-a-credential"


@pytest.fixture
def seen(tmp_path, monkeypatch):
    xdg = tmp_path / "xdg"
    (xdg / "rediacc").mkdir(parents=True)
    (xdg / "rediacc").chmod(0o700)
    admin = xdg / "rediacc" / "bws-admin-token"
    admin.write_text(ADMIN + "\n", encoding="utf-8")
    admin.chmod(0o600)
    monkeypatch.delenv(bws_env.BOOTSTRAP_FILE_ENV, raising=False)
    got: list[str] = []
    monkeypatch.setattr(bws_env, "binary", lambda _env: "/bin/true")

    def listing(_bws, env):
        got.append(env.get(bws_env.ACCESS_ENV, ""))
        return []

    monkeypatch.setattr(bws_env, "listing", listing)
    env = {"HOME": str(tmp_path), "XDG_CONFIG_HOME": str(xdg), bws_env.ACCESS_ENV: RELEASE}
    return got, env, admin


def test_the_company_store_lists_with_the_admin_token(seen) -> None:
    got, env, _admin = seen
    secrets.BwsStore.from_env("8dced6da-0624-43e7-ae25-b501006a8123", env).read(["c0_X"])
    assert got == [ADMIN]


def test_the_lifecycle_deleter_lists_with_the_admin_token(seen) -> None:
    got, env, _admin = seen
    deleter = lifecycle_adapters.BwsDeleter.from_env("8dced6da-0624-43e7-ae25-b501006a8123", env)
    deleter.delete("c0123456789abcdef_ACCOUNT_JWT_SECRET")
    assert got == [ADMIN]


def test_the_cli_store_pair_lists_with_the_admin_token(seen) -> None:
    got, env, _admin = seen
    list_rows, _delete = cli._live_bws(RuntimeError, env)
    list_rows()
    assert got == [ADMIN]


def test_without_the_admin_file_the_store_refuses_and_never_uses_the_release_token(seen) -> None:
    got, env, admin = seen
    admin.unlink()
    with pytest.raises(secrets.SecretsError, match="bws-admin-token"):
        secrets.BwsStore.from_env("8dced6da-0624-43e7-ae25-b501006a8123", env)
    with pytest.raises(lifecycle_adapters.LifecycleError, match="bws-admin-token"):
        lifecycle_adapters.BwsDeleter.from_env("8dced6da-0624-43e7-ae25-b501006a8123", env)
    with pytest.raises(RuntimeError, match="bws-admin-token"):
        cli._live_bws(RuntimeError, env)
    assert got == []


def test_the_enterprise_profiles_fetch_with_the_admin_token_file() -> None:
    supply = json.loads(
        (pathlib.Path(paths.repo_root()) / ".ci" / "config" / "secret-supply.json").read_text(
            encoding="utf-8"
        )
    )
    consumers = supply["consumers"]
    for name in ("enterprise", "enterprise-mint", "rotation"):
        assert consumers[name].get("token_file") == bws_env.ADMIN_FILE_NAME, name
