"""`check:ci-config-parity` (`.ci/scripts/quality/check_config_parity.py`): every production [vars] key of the account Worker exists in each bench config and in the PR preview config.

The gate runs by path against `--root` at a tmp tree holding copies of the six account configs and the allowlist, so a plant never touches the real tree. The unplanted copy must pass first, so a red on a plant is the plant's doing. The real tree is judged by the gate itself (`npm run check:ci-config-parity`) and by the first case below.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import typing

from rediacc_ci import paths
from rediacc_ci.well_known import BENCH_ORIGIN

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
GATE = ROOT / ".ci" / "scripts" / "quality" / "check_config_parity.py"
CONFIGS = ROOT / "workers" / "account"
ALLOWLIST = ROOT / ".ci" / "config" / "config-parity-allowlist.json"
TOMLS = (
    "wrangler.eu.toml",
    "wrangler.us.toml",
    "wrangler.asia.toml",
    "wrangler.bench-eu.toml",
    "wrangler.bench-us.toml",
    "wrangler.bench-asia.toml",
)


def _run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(GATE), *args], capture_output=True, text=True, check=False, cwd=ROOT
    )


def _tree(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "root"
    (root / "workers" / "account").mkdir(parents=True)
    (root / ".ci" / "config").mkdir(parents=True)
    for name in TOMLS:
        shutil.copy(CONFIGS / name, root / "workers" / "account" / name)
    shutil.copy(ALLOWLIST, root / ".ci" / "config" / ALLOWLIST.name)
    return root


def _edit(root: pathlib.Path, name: str, old: str, new: str) -> None:
    path = root / "workers" / "account" / name
    text = path.read_text(encoding="utf-8")
    assert old in text, "the plant's anchor %r is not in %s; fix the control first" % (old, name)
    path.write_text(text.replace(old, new, 1), encoding="utf-8")


def _exempt(root: pathlib.Path, target: str, key: str) -> None:
    """One exemption row in the tree copy's allowlist, which the real tree keeps empty."""
    path = root / ".ci" / "config" / ALLOWLIST.name
    doc = json.loads(path.read_text(encoding="utf-8"))
    doc["exemptions"].append({"target": target, "key": key, "reason": "BLOCKER: a test plant"})
    path.write_text(json.dumps(doc), encoding="utf-8")


def test_the_real_tree_is_clean_and_prints_its_shape_and_every_exemption() -> None:
    proc = _run()
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "3 production configs" in proc.stdout
    exemptions = json.loads(ALLOWLIST.read_text(encoding="utf-8"))["exemptions"]
    assert proc.stdout.count("EXEMPT ") == len(exemptions)
    assert "%d exemption(s)" % len(exemptions) in proc.stdout


def test_the_selftest_passes() -> None:
    proc = _run("--selftest")
    assert proc.returncode == 0, proc.stderr
    assert "selftest OK" in proc.stdout


def test_an_unplanted_copy_passes(tmp_path) -> None:
    proc = _run("--root", str(_tree(tmp_path)))
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_a_key_deleted_from_a_bench_config_reds_naming_file_and_key(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(
        root,
        "wrangler.bench-eu.toml",
        'WEBAUTHN_RP_ID = "%s"\n' % BENCH_ORIGIN.removeprefix("https://"),
        "",
    )
    proc = _run("--root", str(root))
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert "P1 wrangler.bench-eu.toml lacks the [vars] key WEBAUTHN_RP_ID" in proc.stderr
    assert "Do not add it to the allowlist" in proc.stderr


def _run_with_preview_without(root: pathlib.Path, line: str) -> subprocess.CompletedProcess[str]:
    """The gate in a child process with `deploy_www.PREVIEW_TOML` stripped of one line, so the preview side is judged on the planted text."""
    code = (
        "import sys; sys.path.insert(0, %r); sys.argv = [%r]\n"
        "from rediacc_ci.deploy import deploy_www\n"
        "assert %r in deploy_www.PREVIEW_TOML\n"
        "deploy_www.PREVIEW_TOML = deploy_www.PREVIEW_TOML.replace(%r, '', 1)\n"
        "import runpy; runpy.run_path(%r, run_name='__main__')\n"
    ) % (str(GATE.parent), str(GATE), line, line, str(GATE))
    env = {**os.environ, "PYTHONPATH": str(ROOT / ".ci")}
    return subprocess.run(
        [sys.executable, "-c", code, "--root", str(root)],
        capture_output=True,
        text=True,
        check=False,
        cwd=ROOT,
        env=env,
    )


def test_a_key_missing_from_the_preview_config_reds_naming_the_key(tmp_path) -> None:
    root = _tree(tmp_path)
    proc = _run_with_preview_without(root, 'ACCOUNT_FORENSICS_S3_BUCKET = ""\n')
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert (
        "P1 deploy_www PREVIEW_TOML lacks the [vars] key ACCOUNT_FORENSICS_S3_BUCKET" in proc.stderr
    )


def test_the_unplanted_preview_config_carries_every_production_key(tmp_path) -> None:
    proc = _run_with_preview_without(_tree(tmp_path), "")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "PREVIEW_TOML lacks" not in proc.stderr


def test_the_real_allowlist_is_empty_so_no_bench_or_preview_key_is_exempt() -> None:
    assert json.loads(ALLOWLIST.read_text(encoding="utf-8"))["exemptions"] == []


def test_an_exempted_missing_key_is_clean_and_printed(tmp_path) -> None:
    """Control for the exemption path: the same plant that reds without a row is clean with one, and the row is printed."""
    root = _tree(tmp_path)
    _edit(
        root,
        "wrangler.bench-eu.toml",
        'ACCOUNT_FORENSICS_S3_REGION = "auto"\n',
        "",
    )
    assert _run("--root", str(root)).returncode == 1
    _exempt(root, "wrangler.bench-eu.toml", "ACCOUNT_FORENSICS_S3_REGION")
    proc = _run("--root", str(root))
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "EXEMPT wrangler.bench-eu.toml ACCOUNT_FORENSICS_S3_REGION" in proc.stdout


def test_a_forensics_key_missing_from_each_bench_config_reds(tmp_path) -> None:
    for name, bucket in (
        ("wrangler.bench-eu.toml", "forensics-bench"),
        ("wrangler.bench-us.toml", "forensics-bench-us"),
        ("wrangler.bench-asia.toml", "forensics-bench-asia"),
    ):
        root = _tree(tmp_path / name)
        _edit(root, name, 'ACCOUNT_FORENSICS_S3_BUCKET = "%s"\n' % bucket, "")
        proc = _run("--root", str(root))
        assert proc.returncode == 1, proc.stdout + proc.stderr
        assert "P1 %s lacks the [vars] key ACCOUNT_FORENSICS_S3_BUCKET" % name in proc.stderr


def test_a_new_production_key_reds_every_target_that_lacks_it(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, "wrangler.us.toml", 'REGION = "us"\n', 'REGION = "us"\nBOOT_PLANT = "1"\n')
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert proc.stderr.count("lacks the [vars] key BOOT_PLANT") == 4


def test_a_differing_value_alone_is_clean(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, "wrangler.bench-us.toml", 'REGION = "us"\n', 'REGION = "elsewhere"\n')
    assert _run("--root", str(root)).returncode == 0


def test_an_exemption_the_target_no_longer_needs_reds_stale_and_drains(tmp_path) -> None:
    root = _tree(tmp_path)
    _exempt(root, "wrangler.bench-eu.toml", "ACCOUNT_FORENSICS_S3_BUCKET")
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert "P3 STALE exemption wrangler.bench-eu.toml ACCOUNT_FORENSICS_S3_BUCKET" in proc.stderr
    allowlist = root / ".ci" / "config" / ALLOWLIST.name
    before = json.loads(allowlist.read_text(encoding="utf-8"))["exemptions"]
    assert _run("--root", str(root), "--drain").returncode == 0
    after = json.loads(allowlist.read_text(encoding="utf-8"))["exemptions"]
    assert len(after) == len(before) - 1
    assert all(row in before for row in after), "a drain added an entry"
    assert _run("--root", str(root)).returncode == 0


def test_an_exemption_without_a_blocker_reason_reds(tmp_path) -> None:
    root = _tree(tmp_path)
    allowlist = root / ".ci" / "config" / ALLOWLIST.name
    _exempt(root, "wrangler.bench-eu.toml", "ACCOUNT_FORENSICS_S3_BUCKET")
    doc = json.loads(allowlist.read_text(encoding="utf-8"))
    doc["exemptions"][0]["reason"] = "bench is different"
    allowlist.write_text(json.dumps(doc), encoding="utf-8")
    proc = _run("--root", str(root))
    assert proc.returncode == 1
    assert "P2 exemption 1" in proc.stderr


def test_zero_production_configs_is_cannot_run(tmp_path) -> None:
    root = _tree(tmp_path)
    for name in TOMLS[:3]:
        (root / "workers" / "account" / name).unlink()
    proc = _run("--root", str(root))
    assert proc.returncode == 2
    assert "CANNOT RUN" in proc.stderr


def test_dump_json_carries_every_subject_with_vars_and_bindings() -> None:
    proc = _run("--dump-json")
    assert proc.returncode == 0, proc.stderr
    doc = json.loads(proc.stdout)
    assert sorted(doc) == sorted([*TOMLS, "deploy_www PREVIEW_TOML"])
    assert doc["wrangler.eu.toml"]["vars"]["ACCOUNT_FORENSICS_S3_BUCKET"] == "forensics-eu"
    assert "LICENSE_SIGNER" in doc["wrangler.eu.toml"]["bindings"]["services"]
    assert doc["deploy_www PREVIEW_TOML"]["vars"]["SIGNERLESS_PREVIEW"] == "true"


def test_a_drain_does_not_hide_a_missing_production_key(tmp_path) -> None:
    """`--drain` removes stale exemptions only; a target still lacking a production key must keep the exit red."""
    root = _tree(tmp_path)
    _exempt(root, "wrangler.bench-eu.toml", "ACCOUNT_FORENSICS_S3_BUCKET")
    _edit(root, "wrangler.us.toml", 'REGION = "us"\n', 'REGION = "us"\nBOOT_PLANT = "1"\n')
    allowlist = root / ".ci" / "config" / ALLOWLIST.name
    before = json.loads(allowlist.read_text(encoding="utf-8"))["exemptions"]
    proc = _run("--root", str(root), "--drain")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert "lacks the [vars] key BOOT_PLANT" in proc.stderr
    assert "--drain left" in proc.stderr
    after = json.loads(allowlist.read_text(encoding="utf-8"))["exemptions"]
    assert len(after) == len(before) - 1, "the stale exemption is still drained"


def test_a_drain_with_a_missing_key_and_nothing_stale_still_reds(tmp_path) -> None:
    root = _tree(tmp_path)
    _edit(root, "wrangler.us.toml", 'REGION = "us"\n', 'REGION = "us"\nBOOT_PLANT = "1"\n')
    proc = _run("--root", str(root), "--drain")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert "nothing to drain" in proc.stdout
    assert "lacks the [vars] key BOOT_PLANT" in proc.stderr


def test_a_drain_of_a_clean_tree_stays_green(tmp_path) -> None:
    """Control: no finding besides the drained stale ones means exit 0 and no FAIL line."""
    proc = _run("--root", str(_tree(tmp_path)), "--drain")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "FAIL" not in proc.stderr
