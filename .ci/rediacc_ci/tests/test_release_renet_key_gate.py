"""`rediacc_ci.release.renet_key_gate`: the verdicts over fake `go version -m` output, the image path over a fake docker, and the cached-path ldflags carrying the key. Every key here is an arbitrary well-formed SPKI ED25519 key, never a real one."""

from __future__ import annotations

import base64
import hashlib
import re
import subprocess

import pytest

from rediacc_ci import paths
from rediacc_ci.build import build_renet
from rediacc_ci.build import extract_renet_from_image as extract
from rediacc_ci.release import local
from rediacc_ci.release import renet_key_gate as gate
from rediacc_ci.testrun import start_backup_plane as plane
from rediacc_ci.well_known import RENET_REPO


def spki(seed: bytes) -> str:
    return base64.b64encode(gate.SPKI_ED25519_HEADER + hashlib.sha256(seed).digest()).decode()


def fp(key: str) -> str:
    return hashlib.sha256(base64.b64decode(key)[-32:]).hexdigest()[:16]


PROD = spki(b"production")
DEV = spki(b"dev")
OTHER = spki(b"other")
# The real pinned set, read before the autouse fixture swaps in the synthetic DEV key.
REAL_RETIRED = gate.RETIRED_FINGERPRINTS


def buildinfo(
    key: str | None, *, tags: str = "", version: str = "1.2.3", empty: bool = False
) -> str:
    """`go version -m` output shaped as a real renet build prints it. `empty` bakes `-X sym=` with no value."""
    ldflags = "-s -w -X main.Version=%s " % version
    if empty:
        ldflags += build_renet.KEY_SYMBOL
    elif key:
        ldflags += build_renet.KEY_SYMBOL + key
    lines = [
        "/r/renet: go1.26.6",
        "\tpath\tgithub.com/%s/cmd/renet" % RENET_REPO,
        "\tmod\tgithub.com/%s\t(devel)\t" % RENET_REPO,
        '\tbuild\t-ldflags="%s"' % ldflags,
    ]
    if tags:
        lines.append("\tbuild\t-tags=%s" % tags)
    lines += ["\tbuild\tCGO_ENABLED=0", "\tbuild\tGOOS=linux", ""]
    return "\n".join(lines)


def fake_go(outputs: dict[str, str]):
    """A `run` seam answering `go version -m <binary>` from `outputs`; an unknown binary fails like a non-Go file."""

    def run(argv, **_kw):
        assert argv[:3] == ["go", "version", "-m"]
        text = outputs.get(argv[3])
        if text is None:
            return subprocess.CompletedProcess(argv, 1, "", "could not read Go build info")
        return subprocess.CompletedProcess(argv, 0, text, "")

    return run


def verdict(info_text: str) -> tuple[list[str], str | None]:
    return gate.refusals(gate.parse_build_info(info_text), fp(PROD))


@pytest.fixture(autouse=True)
def retired_dev(monkeypatch: pytest.MonkeyPatch) -> None:
    """The synthetic DEV key stands in for the real retired fingerprint, so no real fingerprint shapes a verdict here."""
    monkeypatch.setattr(gate, "RETIRED_FINGERPRINTS", (fp(DEV),))


# --------------------------------------------------------------------------- The verdicts


def test_the_production_key_passes() -> None:
    reasons, have = verdict(buildinfo(PROD))
    assert reasons == []
    assert have == fp(PROD)


def test_no_key_ldflag_is_refused() -> None:
    reasons, have = verdict(buildinfo(None))
    assert reasons == ["no key ldflag"]
    assert have is None


def test_an_empty_key_is_refused() -> None:
    info = gate.parse_build_info(buildinfo(None, empty=True))
    assert info.key == ""
    reasons, _ = gate.refusals(info, fp(PROD))
    assert reasons == ["empty key"]


def test_a_retired_key_is_refused_by_name() -> None:
    reasons, have = verdict(buildinfo(DEV))
    assert reasons == ["retired key %s" % fp(DEV)]
    assert have == fp(DEV)


def test_another_key_is_refused_with_both_fingerprints() -> None:
    reasons, _ = verdict(buildinfo(OTHER))
    assert reasons == ["key %s is not the production key %s" % (fp(OTHER), fp(PROD))]


def test_any_build_tag_is_refused_even_with_the_production_key() -> None:
    """No renet build carries a tag (operator ruling 2026-10-30): one that compiles the licence checks out and one that adds a test key read the same here."""
    for tags in ("nolicense", "netgo,nolicense", "onpremtestkey"):
        reasons, _ = verdict(buildinfo(PROD, tags=tags))
        assert reasons == ["tags=%s" % tags]
    assert verdict(buildinfo(PROD))[0] == []


def _with_ldflag(text: str, flag: str) -> str:
    """`text` with one more linker flag in front of the baked key."""
    return text.replace("Version=1.2.3 ", "Version=1.2.3 %s " % flag)


def test_a_second_licence_key_is_refused_beside_the_production_key() -> None:
    package = build_renet.KEY_SYMBOL.rpartition(".")[0]
    for name in ("ProductionMLDSAPublicKey", "OnPremTestPublicKey"):
        text = _with_ldflag(buildinfo(PROD), "%s.%s=%s" % (package, name, OTHER))
        reasons, have = verdict(text)
        assert reasons == ["second licence key keys.%s" % name]
        assert have == fp(PROD)
        assert OTHER not in reasons[0]
    # The linker keeps the last value of a symbol set twice, so the first one is hidden from the baked key; it is named all the same.
    twice = _with_ldflag(buildinfo(PROD), build_renet.KEY_SYMBOL + OTHER)
    assert verdict(twice)[0] == ["second licence key keys.ProductionPublicKey"]


def test_an_empty_or_unrelated_key_flag_is_no_second_key() -> None:
    package = build_renet.KEY_SYMBOL.rpartition(".")[0]
    assert verdict(_with_ldflag(buildinfo(PROD), package + ".ProductionMLDSAPublicKey="))[0] == []
    model = "-X github.com/%s/pkg/models/keys.ModelPublicKey=%s" % (RENET_REPO, OTHER)
    assert verdict(_with_ldflag(buildinfo(PROD), model))[0] == []
    assert verdict(_with_ldflag(buildinfo(PROD), build_renet.KEY_SYMBOL + PROD))[0] == []


def test_a_malformed_baked_key_is_refused_without_printing_it() -> None:
    reasons, have = verdict(buildinfo("bm90YWtleQ=="))
    assert have is None
    assert len(reasons) == 1
    assert reasons[0].startswith("baked key unreadable")
    assert "bm90YWtleQ" not in reasons[0]


def test_the_last_key_ldflag_wins_as_in_the_linker() -> None:
    text = buildinfo(PROD).replace(
        "Version=1.2.3 ", "Version=1.2.3 %s%s " % (build_renet.KEY_SYMBOL, DEV)
    )
    assert gate.parse_build_info(text).key == PROD


def test_parse_reads_the_version() -> None:
    assert gate.parse_build_info(buildinfo(PROD, version="2.5.0")).version == "2.5.0"


def test_fingerprint_matches_renet_for_raw_and_spki_keys() -> None:
    raw = base64.b64encode(base64.b64decode(PROD)[-32:]).decode()
    assert gate.key_fingerprint(PROD) == gate.key_fingerprint(raw) == fp(PROD)
    with pytest.raises(gate.KeyGateError):
        gate.key_fingerprint("bm90IGEga2V5")


# --------------------------------------------------------------------------- The retired fingerprints and the expected key


def test_the_retired_set_is_the_dev_fingerprint_and_only_fingerprints() -> None:
    """PLAN-production-key-only D5: the parked DEV keypair, pinned as its 16-hex fingerprint, never a key; the production key (fb37f1ae16f8b7c0) is not in it."""
    assert REAL_RETIRED == ("e7987a5718cad9a6",)
    assert all(re.fullmatch(r"[0-9a-f]{16}", f) for f in REAL_RETIRED)
    assert "fb37f1ae16f8b7c0" not in REAL_RETIRED


def test_the_gate_reads_no_public_key_cache() -> None:
    """The cache now holds the production key; reading it as "the DEV key" would refuse every release."""
    for gone in ("DEV_KEY_CACHE", "dev_fingerprint", "dev_fingerprint_at"):
        assert not hasattr(gate, gone)


def test_the_expected_key_must_be_set_and_not_retired() -> None:
    assert gate.expected_fingerprint(PROD) == fp(PROD)
    with pytest.raises(gate.KeyGateError, match="is not set"):
        gate.expected_fingerprint("")
    with pytest.raises(gate.KeyGateError, match="is a retired key"):
        gate.expected_fingerprint(DEV)
    with pytest.raises(gate.KeyGateError):
        gate.expected_fingerprint("bm90IGEga2V5")


# --------------------------------------------------------------------------- main, end to end over the seams


def test_main_reports_every_binary_and_refuses_on_any(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", PROD)
    run = fake_go(
        {
            "/b/prod": buildinfo(PROD),
            "/b/empty": buildinfo(None, empty=True),
            "/b/dev": buildinfo(DEV),
            "/b/nolicense": buildinfo(PROD, tags="nolicense"),
        }
    )
    code = gate.main(["/b/prod", "/b/empty", "/b/dev", "/b/nolicense", "/b/missing"], run)
    out = capsys.readouterr()
    assert code == 1
    assert "ok      /b/prod: production key %s, version 1.2.3" % fp(PROD) in out.out
    assert "REFUSED /b/empty: empty key" in out.out
    assert "REFUSED /b/dev: retired key %s" % fp(DEV) in out.out
    assert "REFUSED /b/nolicense: tags=nolicense" in out.out
    assert "REFUSED /b/missing: cannot read the build info" in out.out
    for key in (PROD, DEV):
        assert key not in out.out + out.err


def test_main_passes_only_when_every_binary_passes(monkeypatch: pytest.MonkeyPatch, capsys) -> None:
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", PROD)
    assert (
        gate.main(["/b/a", "/b/b"], fake_go({"/b/a": buildinfo(PROD), "/b/b": buildinfo(PROD)}))
        == 0
    )
    assert PROD not in capsys.readouterr().out


def test_main_refuses_a_missing_or_retired_expected_key(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    monkeypatch.delenv("ACCOUNT_ED25519_PUBLIC_KEY", raising=False)
    assert gate.main(["/b/a"], fake_go({"/b/a": buildinfo(PROD)})) == 1
    assert "is not set" in capsys.readouterr().err
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", DEV)
    assert gate.main(["/b/a"], fake_go({"/b/a": buildinfo(DEV)})) == 1
    err = capsys.readouterr().err
    assert "is a retired key" in err
    assert DEV not in err


def test_main_refuses_a_retired_baked_key_and_passes_the_expected_one(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    """K4: a binary baking a retired fingerprint is refused by name with no cache anywhere; control: the expected key passes."""
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", PROD)
    assert gate.main(["/b/a"], fake_go({"/b/a": buildinfo(DEV)})) == 1
    out = capsys.readouterr()
    assert "REFUSED /b/a: retired key %s" % fp(DEV) in out.out
    assert DEV not in out.out + out.err
    assert gate.main(["/b/a"], fake_go({"/b/a": buildinfo(PROD)})) == 0
    assert "ok      /b/a: production key %s" % fp(PROD) in capsys.readouterr().out


def test_the_local_release_hands_the_gate_no_cache() -> None:
    (row,) = [s for s in local.STEPS if s.id == "renet-key-gate"]
    assert "--dev-cache" not in row.argv[-1]
    assert all(name != "DEV_CACHE" for name, _ in row.env)
    ctx = local.base_context(paths.repo_root(), ["eu"], False)
    assert "dev_cache" not in ctx


def test_a_missing_docker_is_a_refused_verdict_not_a_traceback(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", PROD)

    def run(argv, **_kw):
        if argv[0] == "docker":
            raise FileNotFoundError("docker")
        return fake_go({})(argv)

    assert gate.main(["--image", "ghcr.io/x/renet:t"], run) == 1
    out = capsys.readouterr()
    assert "REFUSED ghcr.io/x/renet:t: cannot run docker" in out.out
    assert "renet_key_gate: REFUSED" in out.err


def test_usage_errors_exit_2(capsys) -> None:
    assert gate.main([]) == 2
    assert gate.main(["--image"]) == 2
    assert gate.main(["--bogus"]) == 2
    assert gate.main(["/b/a", "--dev-cache", "x"]) == 2
    capsys.readouterr()


def test_image_mode_copies_every_renet_and_removes_the_container(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", PROD)
    docker: list[list[str]] = []
    copied: dict[str, str] = {}

    def run(argv, **_kw):
        if argv[0] == "docker":
            docker.append(argv[1:])
            if argv[1] == "create":
                return subprocess.CompletedProcess(argv, 0, "cid123\n", "")
            if argv[1] == "cp":
                inside = argv[2].split(":", 1)[1]
                if inside == "/opt/renet/renet-linux-arm64":
                    return subprocess.CompletedProcess(argv, 1, "", "no such file")
                copied[argv[3]] = buildinfo(PROD) if inside == "/app/renet" else buildinfo(DEV)
                return subprocess.CompletedProcess(argv, 0, "", "")
            return subprocess.CompletedProcess(argv, 0, "", "")
        return fake_go(copied)(argv)

    assert gate.main(["--image", "ghcr.io/x/renet:t"], run) == 1
    out = capsys.readouterr().out
    assert "ok      ghcr.io/x/renet:t:/app/renet: production key" in out
    assert "REFUSED ghcr.io/x/renet:t:/opt/renet/renet-linux-amd64: retired key %s" % fp(DEV) in out
    assert "REFUSED ghcr.io/x/renet:t:/opt/renet/renet-linux-arm64: not in the image" in out
    assert docker[0] == ["create", "ghcr.io/x/renet:t"]
    assert docker[-1] == ["rm", "cid123"]


def test_start_backup_plane_uses_this_reader() -> None:
    assert plane.SPKI_ED25519_HEADER is gate.SPKI_ED25519_HEADER
    assert plane.key_fingerprint(PROD) == gate.key_fingerprint(PROD)


# --------------------------------------------------------------------------- The cached path's ldflags carry the key


def test_the_cached_path_ldflags_are_build_renets_and_pass_the_gate() -> None:
    """What `extract_renet_from_image` hands `go build` for darwin/windows is `build_renet.ldflags`, and a binary built with it reads back as the production key."""
    flags = build_renet.ldflags("2.5.0", PROD)
    assert flags.startswith("-ldflags=-s -w -X main.Version=2.5.0 ")
    text = buildinfo(None).replace(
        '-ldflags="-s -w -X main.Version=1.2.3 "', '-ldflags="%s"' % flags[len("-ldflags=") :]
    )
    info = gate.parse_build_info(text)
    assert info.key == PROD
    assert info.version == "2.5.0"
    assert gate.refusals(info, fp(PROD))[0] == []
    # And the cached path refuses rather than build without either input.
    assert extract.cross_refusal("cross", "2.5.0", PROD) is None
    assert extract.cross_refusal("cross", "", PROD) is not None
    assert extract.cross_refusal("all", "2.5.0", "") is not None
