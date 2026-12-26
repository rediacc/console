"""The token files are named by the Bitwarden machine account they belong to (operator ruling 2026-12-08).

Three accounts, three local files, one directory: `bws-release-token` (the `release` account, the default token every repo tool reads), `bws-admin-token` (the `admin` account, only through `token_file` and the enterprise store), and `bws-ci-pr-token` (the `ci-pr` account). The retired names `bws-access-token` and `bws-rotation-token`, and the retired variable `BWS_ACCESS_TOKEN_FILE`, are refused with one line naming the rename, never read as a fallback.
"""

import pytest

from rediacc_ci.core import bws_env


def _env(tmp_path) -> dict:
    xdg = tmp_path / "xdg"
    (xdg / "rediacc").mkdir(parents=True)
    (xdg / "rediacc").chmod(0o700)
    return {"HOME": str(tmp_path), "XDG_CONFIG_HOME": str(xdg)}


def _write(path, value: str = "fixture-not-a-credential") -> None:
    path.write_text(value + "\n", encoding="utf-8")
    path.chmod(0o600)


def test_the_three_account_files_are_named_by_account() -> None:
    assert bws_env.BOOTSTRAP_FILE_NAME == "bws-release-token"
    assert bws_env.BOOTSTRAP_FILE_ENV == "BWS_RELEASE_TOKEN_FILE"
    assert bws_env.ADMIN_FILE_NAME == "bws-admin-token"
    assert bws_env.CI_PR_FILE_NAME == "bws-ci-pr-token"
    assert "bws-release-token" in "\n".join(bws_env.NO_TOKEN)
    assert "bws-access-token" not in "\n".join(bws_env.NO_TOKEN)


def test_the_default_token_is_the_release_file(tmp_path) -> None:
    env = _env(tmp_path)
    assert bws_env.token_path(env) == str(tmp_path / "xdg" / "rediacc" / "bws-release-token")
    _write(tmp_path / "xdg" / "rediacc" / "bws-release-token", "release-v")
    assert bws_env.read_token(env) == "release-v"


@pytest.mark.parametrize(
    ("old", "new"),
    [("bws-access-token", "bws-release-token"), ("bws-rotation-token", "bws-admin-token")],
)
def test_a_retired_file_is_refused_with_its_rename(tmp_path, old, new) -> None:
    env = _env(tmp_path)
    _write(tmp_path / "xdg" / "rediacc" / old)

    def read() -> str:
        if new == "bws-release-token":
            return bws_env.read_token(env)
        return bws_env.read_profile_token(new, env)

    with pytest.raises(bws_env.RefusalError) as refused:
        read()
    assert len(refused.value.lines) == 1
    line = refused.value.lines[0]
    assert old in line
    assert new in line
    assert "mv " in line
    assert "fixture-not-a-credential" not in line


def test_a_retired_file_is_refused_even_beside_the_new_one(tmp_path) -> None:
    env = _env(tmp_path)
    _write(tmp_path / "xdg" / "rediacc" / "bws-release-token", "release-v")
    _write(tmp_path / "xdg" / "rediacc" / "bws-access-token", "old-v")
    with pytest.raises(bws_env.RefusalError):
        bws_env.read_token(env)


def test_the_retired_variable_is_refused(tmp_path) -> None:
    env = dict(_env(tmp_path), BWS_ACCESS_TOKEN_FILE=str(tmp_path / "t"))
    with pytest.raises(bws_env.RefusalError) as refused:
        bws_env.read_token(env)
    assert "BWS_ACCESS_TOKEN_FILE" in refused.value.lines[0]
    assert "BWS_RELEASE_TOKEN_FILE" in refused.value.lines[0]


def test_the_environment_token_wins_without_any_file_check(tmp_path) -> None:
    env = dict(_env(tmp_path), BWS_ACCESS_TOKEN="from-env")
    _write(tmp_path / "xdg" / "rediacc" / "bws-access-token")
    assert bws_env.read_token(env) == "from-env"


def test_with_admin_token_reads_only_the_admin_file(tmp_path) -> None:
    env = dict(_env(tmp_path), BWS_ACCESS_TOKEN="release-from-env")
    with pytest.raises(bws_env.RefusalError) as refused:
        bws_env.with_admin_token(env)
    assert "bws-admin-token" in "\n".join(refused.value.lines)
    _write(tmp_path / "xdg" / "rediacc" / "bws-admin-token", "admin-v")
    out = bws_env.with_admin_token(env)
    assert out[bws_env.ACCESS_ENV] == "admin-v", (
        "the admin store is never reached with the release token"
    )
