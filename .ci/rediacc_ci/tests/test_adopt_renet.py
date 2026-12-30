"""`adopt-renet` takes the engine a build job made for this same commit, and nothing else."""

import pytest

from rediacc_ci.core import local_common as lc

HEAD = "0123456789abcdef0123456789abcdef01234567"


@pytest.fixture
def renet(tmp_path, monkeypatch):
    directory = tmp_path / "private" / "renet"
    (directory / "bin").mkdir(parents=True)
    monkeypatch.setattr(lc, "local_root_dir", lambda _env: str(tmp_path))
    monkeypatch.setattr(lc, "resolve_renet_account_key", lambda _dir, _env: "key")
    monkeypatch.setattr(lc, "renet_head", lambda _dir: HEAD)
    monkeypatch.setattr(lc, "git_tree_fingerprint", lambda _dir, _paths, _env: "source")
    monkeypatch.setattr(lc, "renet_key_refusal", lambda _bin, _key: None)
    return directory


def built(directory, content):
    path = directory / "bin" / "renet-linux-amd64"
    path.write_bytes(content)
    return str(path)


def test_the_engine_of_this_commit_is_taken_and_not_built_again(renet, monkeypatch):
    assert lc.adopt_renet(built(renet, b"x " + HEAD.encode() + b" y")) is True
    monkeypatch.setattr(lc, "check_go_installed", lambda: None)
    monkeypatch.setattr(lc, "_run", lambda *_a, **_k: pytest.fail("renet was built again"))
    assert lc.ensure_renet_built() is True


@pytest.mark.parametrize("why", ["another commit", "another key", "no file", "no commit"])
def test_any_other_engine_is_refused_and_nothing_is_written(renet, monkeypatch, why):
    path = built(renet, b"f" * 40 if why == "another commit" else HEAD.encode())
    if why == "no commit":
        monkeypatch.setattr(lc, "renet_head", lambda _dir: "")
    if why == "another key":
        monkeypatch.setattr(lc, "renet_key_refusal", lambda _bin, _key: "another key")
    assert lc.adopt_renet("" if why == "no file" else path) is False
    assert not (renet / "bin" / "renet").exists()
    assert not (renet / "bin" / lc.RENET_STAMP_NAME).exists()
