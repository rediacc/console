"""rediacc_ci.ops.bench_ai_provider with a fake rdc: sets once, idempotent, bench-only, the key only on stdin."""

import json

import pytest

from rediacc_ci.ops import bench_ai_provider as sut
from rediacc_ci.ops import login_bench

TOKEN = "sk-ant-oat01-SECRET-VALUE-0123456789"


class FakeRdc:
    def __init__(self, present=()):
        self.present = set(present)
        self.calls = []

    def __call__(self, argv, env, stdin):
        self.calls.append((list(argv), dict(env), stdin))
        pointer = argv[argv.index("--pointer") + 1]
        if "get" in argv:
            return (0 if pointer in self.present else sut.POINTER_ABSENT_RC), ""
        self.present.add(pointer)
        return 0, ""


def _env(**extra):
    return {"PATH": "/usr/bin", sut.CREDENTIAL_ENV: TOKEN, "RDC_DEV": "1", **extra}


def test_sets_provider_once_with_the_key_on_stdin_only():
    rdc = FakeRdc()
    target = login_bench.target_for("eu")
    assert sut.seed(target, _env(), rdc) == "created"
    writes = [c for c in rdc.calls if "set" in c[0]]
    assert [w[0][w[0].index("--pointer") + 1] for w in writes] == [
        sut.PROVIDER_POINTER,
        sut.DEFAULT_POINTER,
    ]
    sent = json.loads(writes[0][2])
    assert sent["key"] == TOKEN
    assert sent["authScheme"] == "bearer"
    assert writes[0][0][-2:] == ["--new", "-"]
    for argv, env, _ in rdc.calls:
        assert TOKEN not in " ".join(argv)
        assert TOKEN not in env.values()
        assert "RDC_DEV" not in env
    assert all(w[0][2] == "eu-bench" for w in writes)


def test_a_failed_read_is_never_taken_for_an_absent_provider():
    """Review f01bc005.1: a get that fails for another reason (network, auth) must not make seed overwrite a provider the config already holds."""

    class Flaky(FakeRdc):
        def __call__(self, argv, env, stdin):
            if "get" in argv:
                self.calls.append((list(argv), dict(env), stdin))
                return 6, ""
            return super().__call__(argv, env, stdin)

    rdc = Flaky(present={sut.PROVIDER_POINTER})
    with pytest.raises(login_bench.LoginError, match=r"reading .* failed"):
        sut.seed(login_bench.target_for("eu"), _env(), rdc)
    assert not [c for c in rdc.calls if "set" in c[0]]


def test_second_run_is_a_no_op():
    rdc = FakeRdc()
    target = login_bench.target_for("eu")
    sut.seed(target, _env(), rdc)
    rdc.calls.clear()
    assert sut.seed(target, _env(), rdc) == "exists"
    assert not [c for c in rdc.calls if "set" in c[0]]


@pytest.mark.parametrize(
    "server",
    ["https://account.rediacc.com", "https://eu.rediacc.cloud", "https://bench.rediacc.cloud"],
)
def test_refuses_a_non_bench_target(server):
    rdc = FakeRdc()
    bad = login_bench.Target("eu", server, "rediacc", None, None)
    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(bad, _env(), rdc)
    assert err.value.rc == 2
    assert rdc.calls == []
    assert TOKEN not in str(err.value)


def test_unset_or_placeholder_token_skips():
    rdc = FakeRdc()
    target = login_bench.target_for("eu")
    assert sut.seed(target, {"PATH": "/usr/bin"}, rdc) == "skipped"
    assert sut.seed(target, _env(**{sut.CREDENTIAL_ENV: login_bench.PLACEHOLDER}), rdc) == "skipped"
    assert rdc.calls == []


def test_a_failed_write_names_no_secret():
    def failing(argv, _env, _stdin):
        return (1, "") if "get" in argv else (3, TOKEN)

    with pytest.raises(login_bench.LoginError) as err:
        sut.seed(login_bench.target_for("eu"), _env(), failing)
    assert TOKEN not in str(err.value)
